import { AppError } from '../errors.js';
import { MediaModel } from '../models/Media.js';
import { UserModel, type UserDocument } from '../models/User.js';
import { isSupabaseConfigured } from '../config/supabase.js';
import { createSignedDownloadUrl } from './storage.service.js';
import { getWalletPayload } from './wallet.service.js';

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

export async function resolveAvatarUrl(user: any): Promise<string | null> {
  if (user?.profileImageId && isSupabaseConfigured) {
    try {
      const media = await MediaModel.findOne({
        _id: user.profileImageId,
        status: 'ready',
      }).lean();
      if (media) {
        const signed = await createSignedDownloadUrl(media.objectKey, { disposition: 'inline' });
        return signed.url;
      }
    } catch {
      // Fall back to any legacy avatarUrl below.
    }
  }
  return user?.avatarUrl || null;
}

export function serializeProfile(user: any, avatarUrl: string | null) {
  return {
    id: String(user._id),
    firebase_uid: String(user._id),
    email: user.email ?? null,
    display_name: user.name || '',
    gender: user.gender ?? null,
    avatar_url: avatarUrl,
    onboarded: Boolean(user.onboarded),
    created_at: toIso(user.createdAt),
    updated_at: toIso(user.updatedAt),
  };
}

/** Only allow absolute http(s) avatar URLs; never persist script/data URLs. */
function normalizeAvatarUrl(value: string | null | undefined): string | null {
  if (value === undefined) return null;
  if (value === null || value === '') return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('unsupported protocol');
    }
    return parsed.toString();
  } catch {
    throw new AppError(400, 'INVALID_AVATAR_URL', 'avatar_url must be an http(s) URL or null.');
  }
}

export function serializePublicUser(user: any, avatarUrl: string | null) {
  return {
    id: String(user._id),
    display_name: user.name || '',
    gender: user.gender ?? null,
    avatar_url: avatarUrl,
    onboarded: Boolean(user.onboarded),
    created_at: toIso(user.createdAt),
  };
}

export async function getPublicUsers(excludeUserId?: string) {
  const filter: Record<string, any> = { onboarded: true };
  if (excludeUserId) filter._id = { $ne: excludeUserId };
  const users = await UserModel.find(filter).sort({ createdAt: -1 }).limit(200).lean();
  const avatarUrls = await Promise.all(users.map((user) => resolveAvatarUrl(user)));
  return users.map((user, index) => serializePublicUser(user, avatarUrls[index]));
}

/**
 * Public-safe profile for a single member. Only onboarded users are exposed so
 * the directory never reveals half-finished accounts.
 */
export async function getPublicUser(userId: string, viewerId?: string) {
  if (viewerId && viewerId === userId) {
    const self = await UserModel.findById(userId).lean();
    if (!self) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
    return serializePublicUser(self, await resolveAvatarUrl(self));
  }

  const user = await UserModel.findOne({ _id: userId, onboarded: true }).lean();
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  return serializePublicUser(user, await resolveAvatarUrl(user));
}

export async function getUserProfilePayload(userId: string) {
  const user = await UserModel.findById(userId);
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  }
  const profile = serializeProfile(user.toObject(), await resolveAvatarUrl(user.toObject()));
  const { wallet, subscription } = await getWalletPayload(userId);
  return { profile, wallet, subscription };
}

export async function updateUserProfile(
  userId: string,
  patch: {
    display_name?: string;
    gender?: 'male' | 'female' | 'other';
    avatar_url?: string | null;
    avatarMediaId?: string | null;
  }
) {
  const user = await UserModel.findById(userId);
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  }

  if (typeof patch.display_name === 'string') {
    user.name = patch.display_name.trim();
  }
  if (patch.gender) {
    user.gender = patch.gender;
  }
  if (patch.avatar_url !== undefined) {
    user.avatarUrl = normalizeAvatarUrl(patch.avatar_url);
  }
  if (patch.avatarMediaId !== undefined) {
    if (patch.avatarMediaId === null || patch.avatarMediaId === '') {
      user.profileImageId = null;
    } else {
      const media = await MediaModel.findById(patch.avatarMediaId).lean();
      if (!media || media.status !== 'ready') {
        throw new AppError(404, 'MEDIA_NOT_FOUND', 'Profile image not found.');
      }
      if (String(media.ownerId) !== userId) {
        throw new AppError(403, 'FORBIDDEN', 'You can only use your own uploads as a profile picture.');
      }
      if (media.scope !== 'profile' && media.scope !== 'gallery') {
        throw new AppError(400, 'INVALID_PROFILE_MEDIA', 'Choose a profile or gallery image upload.');
      }
      if (media.mediaType !== 'image') {
        throw new AppError(400, 'INVALID_PROFILE_MEDIA', 'Profile pictures must be images.');
      }
      user.profileImageId = media._id as any;
    }
  }

  if (user.name.trim() && user.gender) {
    user.onboarded = true;
  }
  await user.save();

  return getUserProfilePayload(userId);
}

export function assertUserExists(user: UserDocument | null): asserts user is UserDocument {
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
}
