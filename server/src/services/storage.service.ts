import { AppError } from '../errors.js';
import {
  requireSupabase,
  signedDownloadExpiresSeconds,
  signedUploadExpiresSeconds,
  supabaseConfig,
} from '../config/supabase.js';
import { normalizeMimeType } from '../utils/fileValidation.js';

export interface ObjectMetadata {
  size: number;
  contentType: string;
  etag: string | null;
  lastModified: Date | null;
}

export interface SignedUploadResult {
  uploadUrl: string;
  expiresIn: number;
  headers: Record<string, string>;
  provider: 'supabase';
  bucket: string;
  path: string;
}

function isNotFoundError(error: any): boolean {
  return (
    error?.status === 404 ||
    error?.code === 'NoSuchKey' ||
    error?.code === 'not_found' ||
    /not found|does not exist/i.test(String(error?.message || ''))
  );
}

function toStorageError(action: string, error: any): AppError {
  if (error instanceof AppError) return error;
  console.error(`[STORAGE] Supabase ${action} failed:`, error?.message || error);
  return new AppError(502, 'STORAGE_ERROR', `Supabase Storage ${action} failed. Please try again.`);
}

/** Generate a short-lived signed upload URL so the browser can upload directly. */
export async function createSignedUploadUrl(
  objectKey: string,
  contentType: string
): Promise<SignedUploadResult> {
  const client = requireSupabase();
  const { data, error } = await client.storage
    .from(supabaseConfig.bucket)
    .createSignedUploadUrl(objectKey, { upsert: false });

  if (error || !data?.signedUrl) {
    throw toStorageError('signed upload URL creation', error || new Error('Missing signed URL'));
  }

  return {
    uploadUrl: data.signedUrl,
    expiresIn: signedUploadExpiresSeconds,
    // The browser sends these headers on its direct PUT to the signed URL.
    // No Supabase secret is ever included.
    headers: {
      'Content-Type': contentType,
      'x-upsert': 'false',
    },
    provider: 'supabase',
    bucket: supabaseConfig.bucket,
    path: objectKey,
  };
}

/** Read actual object metadata from Supabase to verify a completed upload. */
export async function getObjectMetadata(objectKey: string): Promise<ObjectMetadata | null> {
  const client = requireSupabase();
  const { data, error } = await client.storage.from(supabaseConfig.bucket).info(objectKey);

  if (error) {
    if (isNotFoundError(error)) return null;
    throw toStorageError('metadata lookup', error);
  }
  if (!data) return null;

  const raw = data as any;
  const metadata = raw.metadata || {};
  const contentType = normalizeMimeType(
    raw.contentType || raw.content_type || metadata.mimetype || metadata.contentType || ''
  );
  const size = Number(raw.size ?? raw.contentLength ?? metadata.size ?? metadata.contentLength ?? 0);
  const lastModifiedRaw = raw.lastModified || raw.last_modified || metadata.lastModified;
  const lastModified = lastModifiedRaw ? new Date(lastModifiedRaw) : null;

  return {
    size: Number.isFinite(size) ? size : 0,
    contentType,
    etag: raw.etag ?? raw.eTag ?? metadata.eTag ?? null,
    lastModified: lastModified && !Number.isNaN(lastModified.getTime()) ? lastModified : null,
  };
}

const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

export function clearSignedUrlCache(): void {
  signedUrlCache.clear();
}

export interface SignedDownloadResult {
  url: string;
  expiresIn: number;
}

/**
 * Create a short-lived signed download URL for a private object. Results are
 * cached in memory for a fraction of their lifetime to avoid re-signing the
 * same object for every message render.
 */
export async function createSignedDownloadUrl(
  objectKey: string,
  options: {
    fileName?: string;
    disposition?: 'inline' | 'attachment';
    expiresIn?: number;
  } = {}
): Promise<SignedDownloadResult> {
  const client = requireSupabase();
  const expiresIn = options.expiresIn ?? signedDownloadExpiresSeconds;
  const attachment = options.disposition === 'attachment';
  const cacheKey = `${objectKey}|${attachment ? 'attachment' : 'inline'}|${options.fileName || ''}|${expiresIn}`;
  const cached = signedUrlCache.get(cacheKey);
  if (cached && cached.expiresAt - Date.now() > 30_000) {
    return { url: cached.url, expiresIn };
  }

  const signOptions =
    attachment && options.fileName ? { download: options.fileName } : attachment ? { download: true } : undefined;

  const { data, error } = await client.storage
    .from(supabaseConfig.bucket)
    .createSignedUrl(objectKey, expiresIn, signOptions);

  if (error || !data?.signedUrl) {
    throw toStorageError('signed download URL creation', error || new Error('Missing signed URL'));
  }

  signedUrlCache.set(cacheKey, {
    url: data.signedUrl,
    expiresAt: Date.now() + expiresIn * 1000,
  });

  // Keep the in-memory cache bounded on long-running instances.
  if (signedUrlCache.size > 1000) {
    const cutoff = Date.now() + 30_000;
    for (const [key, value] of signedUrlCache) {
      if (value.expiresAt <= cutoff) signedUrlCache.delete(key);
    }
    if (signedUrlCache.size > 2000) signedUrlCache.clear();
  }

  return { url: data.signedUrl, expiresIn };
}

/**
 * Delete several objects from the private bucket in batches. Missing objects
 * are treated as already deleted so cleanup can be safely retried.
 */
export async function deleteObjectsFromStorage(objectKeys: string[]): Promise<number> {
  const keys = Array.from(
    new Set(objectKeys.map((key) => String(key || '').trim()).filter(Boolean))
  );
  if (keys.length === 0) return 0;

  const client = requireSupabase();
  const batchSize = 100;
  for (let index = 0; index < keys.length; index += batchSize) {
    const batch = keys.slice(index, index + batchSize);
    const { error } = await client.storage.from(supabaseConfig.bucket).remove(batch);
    if (error && !isNotFoundError(error)) {
      throw toStorageError('delete', error);
    }
  }
  clearSignedUrlCache();
  return keys.length;
}

/** Delete an object from the private bucket (missing objects are treated as already deleted). */
export async function deleteObjectFromStorage(objectKey: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.storage.from(supabaseConfig.bucket).remove([objectKey]);
  if (error) {
    if (isNotFoundError(error)) return;
    throw toStorageError('delete', error);
  }
  clearSignedUrlCache();
}
