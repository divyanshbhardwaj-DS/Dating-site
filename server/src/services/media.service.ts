import { Types } from 'mongoose';
import { AppError } from '../errors.js';
import { ChatModel } from '../models/Chat.js';
import { MediaModel, type MediaScopeValue, type MediaTypeValue } from '../models/Media.js';
import { PostModel } from '../models/Post.js';
import { UserModel } from '../models/User.js';
import { PaymentOrderModel } from '../models/PaymentOrder.js';
import {
  FREE_TIER_STORAGE_BYTES,
  USER_STORAGE_LIMIT_BYTES,
  maxFileSizeLabel,
} from '../config/limits.js';
import {
  isSupabaseConfigured,
  signedUploadExpiresSeconds,
} from '../config/supabase.js';
import {
  clearSignedUrlCache,
  createSignedDownloadUrl,
  createSignedUploadUrl,
  deleteObjectFromStorage,
  getObjectMetadata,
} from './storage.service.js';
import {
  maxBytesForUpload,
  normalizeMimeType,
  validateMediaUpload,
  type MediaCategory,
} from '../utils/fileValidation.js';
import { buildObjectKey } from '../utils/objectKey.js';
import { isObjectIdString } from '../utils/ids.js';
import { assertActiveAdultAccount, isEligibleAdultUser } from './accountGuard.service.js';
import { assertNotBlocked, isBlockedBetween } from './block.service.js';

export interface SerializedMedia {
  id: string;
  scope: MediaScopeValue;
  chatId: string | null;
  category: MediaTypeValue;
  mediaType: MediaTypeValue;
  fileName: string;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  fileSize: number;
  durationMs: number | null;
  status: 'pending' | 'ready' | 'deleted';
  createdAt: string;
  completedAt: string | null;
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return value;
  return new Date(0).toISOString();
}

export function serializeMedia(media: any): SerializedMedia {
  const mediaType = media.mediaType as MediaTypeValue;
  return {
    id: String(media._id),
    scope: media.scope,
    chatId: media.chatId ? String(media.chatId) : null,
    category: mediaType,
    mediaType,
    fileName: media.originalFileName,
    originalFileName: media.originalFileName,
    mimeType: media.mimeType,
    sizeBytes: media.fileSize,
    fileSize: media.fileSize,
    durationMs: media.durationMs ?? null,
    status: media.status,
    createdAt: toIso(media.createdAt),
    completedAt: media.completedAt ? toIso(media.completedAt) : null,
  };
}

export function normalizeDurationMs(mediaType: MediaCategory, raw: unknown): number | null {
  if (mediaType !== 'audio' && mediaType !== 'voice') return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.min(Math.round(value), 60 * 60 * 1000);
}

export function assertStorageConfigured(): void {
  if (!isSupabaseConfigured) {
    throw new AppError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'Supabase Storage is not configured on the server.'
    );
  }
}

export async function assertChatParticipant(chatId: string, userId: string): Promise<void> {
  if (!isObjectIdString(chatId) || !isObjectIdString(userId)) {
    throw new AppError(404, 'CHAT_NOT_FOUND', 'Chat not found.');
  }
  const chat = await ChatModel.findById(chatId).select('participants').lean();
  if (!chat) {
    throw new AppError(404, 'CHAT_NOT_FOUND', 'Chat not found.');
  }
  const participantIds = (chat.participants || []).map((id: any) => String(id));
  if (!participantIds.includes(userId)) {
    throw new AppError(403, 'FORBIDDEN', 'You are not part of this chat.');
  }
  await assertActiveAdultAccount(userId, { requireOnboarded: true });
  const otherId = participantIds.find((id) => id !== userId);
  if (otherId) await assertNotBlocked(userId, otherId);
}

/**
 * Mark abandoned pending uploads as deleted and remove any object that may
 * have been uploaded without calling /upload/complete, so they stop counting
 * toward both the MongoDB quota and the Supabase free-tier storage pool.
 */
export async function cleanupStalePendingMedia(): Promise<void> {
  const cutoffMs = Math.max(signedUploadExpiresSeconds, 3600) * 1000;
  const cutoff = new Date(Date.now() - cutoffMs);
  const stale = await MediaModel.find({ status: 'pending', createdAt: { $lt: cutoff } })
    .select('_id objectKey')
    .limit(100)
    .lean();

  if (stale.length === 0) return;

  if (isSupabaseConfigured) {
    await Promise.allSettled(
      stale.map((item: any) => deleteObjectFromStorage(String(item.objectKey)))
    );
  }
  await MediaModel.updateMany(
    { _id: { $in: stale.map((item: any) => item._id) }, status: 'pending' },
    { $set: { status: 'deleted', completedAt: new Date() } }
  );
}

export interface StorageUsage {
  totalBytes: number;
  userBytes: number | null;
  freeTierLimitBytes: number;
  remainingBytes: number;
  userLimitBytes: number;
  userRemainingBytes: number | null;
  freeTierLimitMb: number;
  userLimitMb: number;
}

/** Usage tracking: sums non-deleted media metadata in MongoDB (never binaries). */
export async function getStorageUsage(
  userId?: string,
  excludeMediaId?: Types.ObjectId | string
): Promise<StorageUsage> {
  await cleanupStalePendingMedia();

  const match: Record<string, any> = { status: { $in: ['pending', 'ready'] } };
  if (excludeMediaId && isObjectIdString(String(excludeMediaId))) {
    match._id = { $ne: new Types.ObjectId(String(excludeMediaId)) };
  }

  const totalPromise = MediaModel.aggregate([
    { $match: match },
    { $group: { _id: null, total: { $sum: '$fileSize' } } },
  ]);

  const userPromise =
    userId && isObjectIdString(userId)
      ? MediaModel.aggregate([
          { $match: { ...match, ownerId: new Types.ObjectId(userId) } },
          { $group: { _id: null, total: { $sum: '$fileSize' } } },
        ])
      : Promise.resolve([] as any[]);

  const [totalAgg, userAgg] = await Promise.all([totalPromise, userPromise]);
  const totalBytes = Math.max(0, Number(totalAgg[0]?.total || 0));
  const userBytes = userId ? Math.max(0, Number(userAgg[0]?.total || 0)) : null;

  return {
    totalBytes,
    userBytes,
    freeTierLimitBytes: FREE_TIER_STORAGE_BYTES,
    remainingBytes: Math.max(0, FREE_TIER_STORAGE_BYTES - totalBytes),
    userLimitBytes: USER_STORAGE_LIMIT_BYTES,
    userRemainingBytes: userBytes === null ? null : Math.max(0, USER_STORAGE_LIMIT_BYTES - userBytes),
    freeTierLimitMb: Math.round(FREE_TIER_STORAGE_BYTES / (1024 * 1024)),
    userLimitMb: Math.round(USER_STORAGE_LIMIT_BYTES / (1024 * 1024)),
  };
}

/**
 * Enforce both the total free-tier Storage cap and the per-user cap before
 * issuing an upload URL or completing an upload. Never silently exceeds them.
 */
export async function assertStorageQuota(
  ownerId: string,
  incomingBytes: number,
  excludeMediaId?: Types.ObjectId | string
): Promise<void> {
  const usage = await getStorageUsage(ownerId, excludeMediaId);
  const userBytes = usage.userBytes ?? 0;

  if (usage.totalBytes + incomingBytes > usage.freeTierLimitBytes) {
    throw new AppError(
      507,
      'FREE_TIER_STORAGE_LIMIT_REACHED',
      `The application's free storage limit (${usage.freeTierLimitMb} MB) would be exceeded. Delete some media and try again.`
    );
  }
  if (userBytes + incomingBytes > usage.userLimitBytes) {
    throw new AppError(
      507,
      'USER_STORAGE_LIMIT_REACHED',
      `Your storage quota (${usage.userLimitMb} MB) would be exceeded. Delete some of your media and try again.`
    );
  }
}

export interface UploadTicket {
  media: SerializedMedia;
  uploadUrl: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresIn: number;
  provider: 'supabase';
  bucket: string;
  path: string;
}

/** Validate input, enforce quota, and issue a short-lived Supabase signed upload URL. */
export async function createUploadTicket(input: {
  ownerId: string;
  scope: unknown;
  chatId?: unknown;
  category: unknown;
  fileName?: unknown;
  contentType: unknown;
  size: unknown;
}): Promise<UploadTicket> {
  assertStorageConfigured();
  await assertActiveAdultAccount(input.ownerId, { requireOnboarded: true });

  const validated = validateMediaUpload({
    scope: input.scope,
    category: input.category,
    fileName: input.fileName,
    contentType: input.contentType,
    size: input.size,
  });

  let chatId: string | null = null;
  if (validated.scope === 'chat') {
    chatId = String(input.chatId || '').trim();
    if (!chatId) {
      throw new AppError(400, 'CHAT_REQUIRED', 'chatId is required for chat uploads.');
    }
    await assertChatParticipant(chatId, input.ownerId);
  } else if (input.chatId) {
    throw new AppError(400, 'CHAT_NOT_ALLOWED', 'chatId is only valid for chat uploads.');
  }

  await assertStorageQuota(input.ownerId, validated.size);

  const objectKey = buildObjectKey({
    scope: validated.scope,
    ownerId: input.ownerId,
    chatId,
    category: validated.category,
    extension: validated.extension,
  });

  const signed = await createSignedUploadUrl(objectKey, validated.mimeType);

  let media: any;
  try {
    media = await MediaModel.create({
      ownerId: input.ownerId,
      chatId,
      bucket: signed.bucket,
      objectKey,
      originalFileName: validated.fileName,
      mimeType: validated.mimeType,
      fileSize: validated.size,
      mediaType: validated.category,
      scope: validated.scope,
      durationMs: null,
      status: 'pending',
      completedAt: null,
    });
  } catch (err) {
    // A failed DB write must not leave a usable orphan signed URL behind.
    await deleteObjectFromStorage(objectKey).catch(() => {});
    throw err;
  }

  return {
    media: serializeMedia(media),
    uploadUrl: signed.uploadUrl,
    method: 'PUT',
    headers: signed.headers,
    expiresIn: signed.expiresIn,
    provider: 'supabase',
    bucket: signed.bucket,
    path: signed.path,
  };
}

export async function signMediaDownload(media: {
  objectKey: string;
  mediaType: string;
  originalFileName: string;
}): Promise<{ url: string; expiresIn: number }> {
  return createSignedDownloadUrl(media.objectKey, {
    fileName: media.originalFileName,
    disposition: media.mediaType === 'document' ? 'attachment' : 'inline',
  });
}

export async function getMediaUrlPayload(
  media: any
): Promise<{ media: SerializedMedia; url: string; expiresIn: number }> {
  assertStorageConfigured();
  const { url, expiresIn } = await signMediaDownload(media);
  return { media: serializeMedia(media), url, expiresIn };
}

async function rejectUploadedObject(
  media: any,
  status: number,
  code: string,
  message: string
): Promise<never> {
  await deleteObjectFromStorage(media.objectKey).catch(() => {});
  media.status = 'deleted';
  media.completedAt = new Date();
  await media.save().catch(() => {});
  throw new AppError(status, code, message);
}

/** Verify the object actually exists in Supabase with valid metadata, then mark ready. */
export async function completeUpload(input: {
  mediaId: string;
  ownerId: string;
  durationMs?: unknown;
}): Promise<{ media: SerializedMedia; url: string; expiresIn: number }> {
  assertStorageConfigured();
  await assertActiveAdultAccount(input.ownerId, { requireOnboarded: true });

  const mediaId = String(input.mediaId || '').trim();
  if (!mediaId) {
    throw new AppError(400, 'MEDIA_ID_REQUIRED', 'mediaId is required.');
  }
  if (!isObjectIdString(mediaId)) {
    throw new AppError(404, 'MEDIA_NOT_FOUND', 'Media not found.');
  }

  const media = await MediaModel.findById(mediaId);
  if (!media) throw new AppError(404, 'MEDIA_NOT_FOUND', 'Media not found.');
  if (String(media.ownerId) !== input.ownerId) {
    throw new AppError(403, 'FORBIDDEN', 'You do not own this media upload.');
  }
  if (media.status === 'deleted') {
    throw new AppError(410, 'MEDIA_DELETED', 'This media upload is no longer available.');
  }
  if (media.status === 'ready') {
    return getMediaUrlPayload(media);
  }

  const metadata = await getObjectMetadata(media.objectKey);
  if (!metadata) {
    throw new AppError(
      404,
      'UPLOAD_NOT_FOUND',
      'The file has not been uploaded to Supabase Storage yet. Upload it using the signed URL first.'
    );
  }

  const maxBytes = maxBytesForUpload(media.scope, media.mediaType);
  if (!Number.isFinite(metadata.size) || metadata.size <= 0) {
    await rejectUploadedObject(media, 400, 'EMPTY_FILE', 'The uploaded file is empty.');
  }
  if (metadata.size > maxBytes) {
    await rejectUploadedObject(
      media,
      413,
      'FILE_TOO_LARGE',
      `${media.mediaType} uploads must be ${maxFileSizeLabel(maxBytes)} or smaller.`
    );
  }

  const actualMime = normalizeMimeType(metadata.contentType);
  if (
    actualMime &&
    actualMime !== 'application/octet-stream' &&
    actualMime !== normalizeMimeType(media.mimeType)
  ) {
    await rejectUploadedObject(
      media,
      400,
      'MIME_MISMATCH',
      'The uploaded file content type does not match the declared type.'
    );
  }

  // Re-check quota with the actual uploaded size (the object replaces the
  // pending reservation created at presign time).
  await assertStorageQuota(input.ownerId, metadata.size, media._id).catch(async (err) => {
    await rejectUploadedObject(media, err.status || 507, err.code || 'STORAGE_LIMIT_REACHED', err.message);
  });

  media.status = 'ready';
  media.fileSize = metadata.size;
  media.mimeType = normalizeMimeType(media.mimeType);
  media.durationMs = normalizeDurationMs(media.mediaType, input.durationMs);
  media.completedAt = new Date();
  await media.save();

  return getMediaUrlPayload(media);
}

/** Owner check helper used for delete. */
export async function getMediaByIdOrThrow(mediaId: string): Promise<any> {
  if (!isObjectIdString(mediaId)) {
    throw new AppError(404, 'MEDIA_NOT_FOUND', 'Media not found.');
  }
  const media = await MediaModel.findById(mediaId);
  if (!media) throw new AppError(404, 'MEDIA_NOT_FOUND', 'Media not found.');
  return media;
}

/** Access rules: owner always; profile/gallery visible to authenticated users; chat only participants. */
export async function getAuthorizedReadyMedia(
  mediaId: string,
  userId: string
): Promise<any> {
  const media = await getMediaByIdOrThrow(mediaId);
  if (media.status !== 'ready') {
    throw new AppError(404, 'MEDIA_NOT_FOUND', 'Media not found or not ready.');
  }

  if (String(media.ownerId) === userId) {
    await assertActiveAdultAccount(userId);
    return media;
  }

  // Every non-owner read requires an active adult viewer.
  await assertActiveAdultAccount(userId, { requireOnboarded: true });
  const ownerId = String(media.ownerId);
  if (await isBlockedBetween(userId, ownerId)) {
    throw new AppError(403, 'FORBIDDEN', 'You are not allowed to access this media.');
  }

  if (media.scope === 'profile' || media.scope === 'cover' || media.scope === 'gallery') {
    const owner = await UserModel.findById(ownerId)
      .select('accountStatus suspendedUntil dateOfBirth onboarded')
      .lean();
    if (isEligibleAdultUser(owner as any)) return media;
  }

  if (media.scope === 'post') {
    const [owner, post] = await Promise.all([
      UserModel.findById(ownerId).select('accountStatus suspendedUntil dateOfBirth onboarded').lean(),
      PostModel.findOne({ mediaIds: media._id }).select('_id userId').lean(),
    ]);
    if (post && String((post as any).userId) === ownerId && isEligibleAdultUser(owner as any)) {
      return media;
    }
  }

  if (media.scope === 'chat' && media.chatId && isObjectIdString(userId)) {
    const chat = await ChatModel.findById(media.chatId).select('participants').lean();
    const participantIds = (chat?.participants || []).map((id: any) => String(id));
    if (participantIds.includes(userId) && participantIds.includes(ownerId)) {
      const others = participantIds.filter((id) => id !== userId);
      for (const other of others) {
        if (await isBlockedBetween(userId, other)) {
          throw new AppError(403, 'FORBIDDEN', 'You are not allowed to access this media.');
        }
      }
      return media;
    }
  }

  throw new AppError(403, 'FORBIDDEN', 'You are not allowed to access this media.');
}

/** Owner-only delete: removes the object from Supabase and marks the record deleted. */
export async function deleteMediaForUser(
  mediaId: string,
  userId: string
): Promise<SerializedMedia> {
  const media = await getMediaByIdOrThrow(mediaId);
  if (media.status === 'deleted') {
    throw new AppError(404, 'MEDIA_NOT_FOUND', 'Media not found.');
  }
  if (String(media.ownerId) !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only delete media that you uploaded.');
  }
  await assertActiveAdultAccount(userId);
  if (media.scope === 'post') {
    const attached = await PostModel.exists({ mediaIds: media._id });
    if (attached) {
      throw new AppError(409, 'MEDIA_IN_USE', 'Delete the post that uses this media instead.');
    }
  }
  if (media.scope === 'payment') {
    const attached = await PaymentOrderModel.exists({ paymentProofMediaId: media._id });
    if (attached) {
      throw new AppError(409, 'MEDIA_IN_USE', 'This screenshot is attached to a payment order and cannot be deleted.');
    }
  }

  assertStorageConfigured();
  await deleteObjectFromStorage(media.objectKey);
  clearSignedUrlCache();

  media.status = 'deleted';
  media.completedAt = new Date();
  await media.save();

  // Detach as profile picture or cover if it was in use.
  await Promise.all([
    UserModel.updateMany({ profileImageId: media._id }, { $set: { profileImageId: null } }).catch(() => {}),
    UserModel.updateMany({ coverImageId: media._id }, { $set: { coverImageId: null } }).catch(() => {}),
  ]);

  return serializeMedia(media);
}
