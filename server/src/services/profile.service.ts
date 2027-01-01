import { randomInt } from 'node:crypto';
import { Types } from 'mongoose';
import { AppError } from '../errors.js';
import { FollowModel } from '../models/Follow.js';
import { MediaModel } from '../models/Media.js';
import { PostModel } from '../models/Post.js';
import { UserModel, type UserDocument } from '../models/User.js';
import { isSupabaseConfigured } from '../config/supabase.js';
import { createSignedDownloadUrl } from './storage.service.js';
import { isObjectIdString } from '../utils/ids.js';
import { getWalletPayload } from './wallet.service.js';
import { MIN_AGE, isAdultDateOfBirth } from '../utils/age.js';
import { assertNoProhibitedContent } from '../utils/contentFilter.js';
import { getBlockedUserIds } from './block.service.js';
import { activeAdultUserFilter, effectiveAccountStatus } from './accountGuard.service.js';
import { isUserOnlineSync } from '../sockets/io.js';

export interface UserStats {
  posts: number;
  followers: number;
  following: number;
}

export interface PublicUserCard {
  id: string;
  username: string | null;
  display_name: string;
  avatar_url: string | null;
  verified: boolean;
  is_following: boolean;
  is_self: boolean;
}

export const USERNAME_PATTERN = /^[a-z0-9._]{3,24}$/;

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function toDateOnly(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

export function calculateAge(dateOfBirth: unknown): number | null {
  if (!dateOfBirth) return null;
  const dob = dateOfBirth instanceof Date ? dateOfBirth : new Date(String(dateOfBirth));
  if (Number.isNaN(dob.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - dob.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  if (age < 0 || age > 130) return null;
  return age;
}

async function resolveMediaUrl(mediaId: unknown): Promise<string | null> {
  if (!mediaId || !isSupabaseConfigured) return null;
  try {
    const media = await MediaModel.findOne({ _id: mediaId, status: 'ready' }).lean();
    if (!media) return null;
    const signed = await createSignedDownloadUrl(media.objectKey, { disposition: 'inline' });
    return signed.url;
  } catch {
    return null;
  }
}

export async function resolveAvatarUrl(user: any): Promise<string | null> {
  const fromMedia = await resolveMediaUrl(user?.profileImageId);
  return fromMedia || user?.avatarUrl || null;
}

export async function resolveCoverUrl(user: any): Promise<string | null> {
  return resolveMediaUrl(user?.coverImageId);
}

export function normalizeUsername(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();
}

/** Turn a display name into a URL-safe username stem. */
function usernameStem(name: unknown): string {
  const stem = normalizeUsername(name)
    .replace(/[^a-z0-9._]/g, '')
    .replace(/^[._]+|[._]+$/g, '')
    .slice(0, 18);
  return stem;
}

/**
 * Generate a unique public handle. Uniqueness is enforced by the MongoDB
 * unique index as well, this simply picks the first free candidate.
 */
export async function generateUniqueUsername(name: unknown, excludeUserId?: string): Promise<string> {
  const base = usernameStem(name) || 'member';
  for (let attempt = 0; attempt < 12; attempt += 1) {
    let candidate: string;
    if (attempt === 0 && base.length >= 3) {
      candidate = base;
    } else {
      const suffix = String(randomInt(1000, 9999));
      const stem = (base.length >= 3 ? base : 'member').slice(0, 24 - suffix.length);
      candidate = `${stem}${suffix}`.slice(0, 24);
      if (candidate.length < 3) candidate = `user${suffix}`;
    }
    const query: Record<string, unknown> = { username: candidate };
    if (excludeUserId) query._id = { $ne: excludeUserId };
    if (!(await UserModel.exists(query))) return candidate;
  }
  return `member${randomInt(100000, 999999)}`;
}

/** Lazily assign a username to accounts created before handles existed. */
export async function ensureUsername(user: any): Promise<string> {
  if (!user) return '';
  if (user.username) return String(user.username);
  const username = await generateUniqueUsername(user.name, String(user._id));
  try {
    const updated = await UserModel.findOneAndUpdate(
      {
        _id: user._id,
        $or: [{ username: { $exists: false } }, { username: null }, { username: '' }],
      },
      { $set: { username } },
      { returnDocument: 'after' }
    )
      .select('username')
      .lean();
    if (updated?.username) {
      user.username = updated.username;
      return String(updated.username);
    }
    const current = await UserModel.findById(user._id).select('username').lean();
    if (current?.username) {
      user.username = current.username;
      return String(current.username);
    }
    user.username = username;
    return username;
  } catch (err: any) {
    if (err?.code === 11000) {
      const current = await UserModel.findById(user._id).select('username').lean();
      if (current?.username) {
        user.username = current.username;
        return String(current.username);
      }
    }
    throw err;
  }
}

function normalizeStats(stats?: Partial<UserStats> | null): UserStats {
  return {
    posts: Math.max(0, Number(stats?.posts || 0)),
    followers: Math.max(0, Number(stats?.followers || 0)),
    following: Math.max(0, Number(stats?.following || 0)),
  };
}

/** Self profile payload (authenticated owner only). */
export function serializeProfile(user: any, avatarUrl: string | null, coverUrl: string | null = null) {
  return {
    id: String(user._id),
    firebase_uid: String(user._id),
    email: user.email ?? null,
    display_name: user.name || '',
    username: user.username || null,
    bio: user.bio || '',
    gender: user.gender ?? null,
    date_of_birth: toDateOnly(user.dateOfBirth),
    age: calculateAge(user.dateOfBirth),
    location: user.location || '',
    website: user.website || null,
    show_gender: user.showGender !== false,
    show_age: Boolean(user.showAge),
    avatar_url: avatarUrl,
    cover_url: coverUrl,
    verified: Boolean(user.verified),
    onboarded: Boolean(user.onboarded),
    account_status: effectiveAccountStatus(user),
    status_reason: user.statusReason ?? null,
    is_adult: isAdultDateOfBirth(user.dateOfBirth),
    minimum_age: MIN_AGE,
    is_online: isUserOnlineSync(String(user._id)),
    // No member-rating product exists yet. Keep the field nullable so the UI
    // never shows an invented rating; it will display automatically if a real
    // rating source is added later.
    rating: null as number | null,
    rating_count: 0,
    created_at: toIso(user.createdAt),
    updated_at: toIso(user.updatedAt),
  };
}

/**
 * Public-safe member representation. Never includes email, password hash,
 * date of birth (only age if the owner opted in), or internal fields.
 */
export function serializePublicUser(
  user: any,
  avatarUrl: string | null,
  extras: {
    coverUrl?: string | null;
    stats?: Partial<UserStats>;
    isFollowing?: boolean;
    isSelf?: boolean;
  } = {}
) {
  const isSelf = Boolean(extras.isSelf);
  const showGender = isSelf || user.showGender !== false;
  const showAge = isSelf || Boolean(user.showAge);
  return {
    id: String(user._id),
    username: user.username || null,
    display_name: user.name || '',
    bio: user.bio || '',
    location: user.location || '',
    website: user.website || null,
    gender: showGender ? user.gender ?? null : null,
    age: showAge ? calculateAge(user.dateOfBirth) : null,
    avatar_url: avatarUrl,
    cover_url: extras.coverUrl ?? null,
    verified: Boolean(user.verified),
    onboarded: Boolean(user.onboarded),
    created_at: toIso(user.createdAt),
    stats: normalizeStats(extras.stats),
    is_following: Boolean(extras.isFollowing),
    is_self: isSelf,
    is_online: isUserOnlineSync(String(user._id)),
    rating: null as number | null,
    rating_count: 0,
  };
}

export async function getUserStats(userId: string): Promise<UserStats> {
  if (!isObjectIdString(userId)) {
    throw new AppError(400, 'INVALID_USER_ID', 'Invalid user id.');
  }
  const objectId = new Types.ObjectId(userId);
  const [posts, followers, following] = await Promise.all([
    PostModel.countDocuments({ userId: objectId }),
    FollowModel.countDocuments({ followingId: objectId }),
    FollowModel.countDocuments({ followerId: objectId }),
  ]);
  return { posts, followers, following };
}

export async function getStatsMap(userIds: string[]): Promise<Map<string, UserStats>> {
  const map = new Map<string, UserStats>();
  for (const id of userIds) map.set(id, { posts: 0, followers: 0, following: 0 });
  const validIds = userIds.filter(isObjectIdString);
  if (validIds.length === 0) return map;
  const objectIds = validIds.map((id) => new Types.ObjectId(id));

  const [postRows, followerRows, followingRows] = await Promise.all([
    PostModel.aggregate([
      { $match: { userId: { $in: objectIds } } },
      { $group: { _id: '$userId', count: { $sum: 1 } } },
    ]),
    FollowModel.aggregate([
      { $match: { followingId: { $in: objectIds } } },
      { $group: { _id: '$followingId', count: { $sum: 1 } } },
    ]),
    FollowModel.aggregate([
      { $match: { followerId: { $in: objectIds } } },
      { $group: { _id: '$followerId', count: { $sum: 1 } } },
    ]),
  ]);

  for (const row of postRows) {
    const entry = map.get(String(row._id));
    if (entry) entry.posts = Number(row.count || 0);
  }
  for (const row of followerRows) {
    const entry = map.get(String(row._id));
    if (entry) entry.followers = Number(row.count || 0);
  }
  for (const row of followingRows) {
    const entry = map.get(String(row._id));
    if (entry) entry.following = Number(row.count || 0);
  }
  return map;
}

async function buildPublicUser(user: any, viewerId?: string): Promise<any> {
  await ensureUsername(user);
  const userId = String(user._id);
  const isSelf = Boolean(viewerId && viewerId === userId);
  const [avatarUrl, coverUrl, stats, isFollowing] = await Promise.all([
    resolveAvatarUrl(user),
    resolveCoverUrl(user),
    getUserStats(userId),
    viewerId && !isSelf
      ? FollowModel.exists({ followerId: viewerId, followingId: userId }).then(Boolean)
      : Promise.resolve(false),
  ]);
  return serializePublicUser(user, avatarUrl, {
    coverUrl,
    stats,
    isFollowing,
    isSelf,
  });
}

export async function getPublicUsers(excludeUserId?: string) {
  const filter: Record<string, any> = activeAdultUserFilter();
  if (excludeUserId) {
    const blockedIds = await getBlockedUserIds(excludeUserId);
    const excluded = Array.from(blockedIds);
    excluded.push(excludeUserId);
    filter._id = { $nin: excluded };
  }
  const users = await UserModel.find(filter).sort({ createdAt: -1 }).limit(200).lean();
  if (users.length === 0) return [];
  const ids = users.map((user) => String(user._id));
  await Promise.all(users.map((user) => ensureUsername(user)));
  const [statsMap, followingRows, mediaUrls] = await Promise.all([
    getStatsMap(ids),
    excludeUserId
      ? FollowModel.find({ followerId: excludeUserId, followingId: { $in: ids } })
          .select('followingId')
          .lean()
      : Promise.resolve([] as any[]),
    Promise.all(
      users.map(async (user) => ({
        avatar: await resolveAvatarUrl(user),
        cover: await resolveCoverUrl(user),
      }))
    ),
  ]);
  const followingSet = new Set(followingRows.map((row: any) => String(row.followingId)));
  return users.map((user, index) =>
    serializePublicUser(user, mediaUrls[index].avatar, {
      coverUrl: mediaUrls[index].cover,
      stats: statsMap.get(String(user._id)),
      isFollowing: followingSet.has(String(user._id)),
      isSelf: false,
    })
  );
}

/**
 * Public profile for a single member. Other members must be onboarded; a
 * viewer can always fetch their own profile.
 */
export async function getPublicUser(userId: string, viewerId?: string) {
  if (!isObjectIdString(userId)) {
    throw new AppError(400, 'INVALID_USER_ID', 'Invalid user id.');
  }
  const isSelf = Boolean(viewerId && viewerId === userId);
  let user: any = null;
  if (isSelf) {
    user = await UserModel.findById(userId).lean();
  } else {
    if (viewerId) {
      const blockedIds = await getBlockedUserIds(viewerId);
      if (blockedIds.has(userId)) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
      }
    }
    user = await UserModel.findOne({ _id: userId, ...activeAdultUserFilter() }).lean();
  }
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  return buildPublicUser(user, viewerId);
}

export async function getUserProfilePayload(userId: string) {
  const user = await UserModel.findById(userId);
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  }
  await ensureUsername(user);
  const raw = user.toObject();
  const [avatarUrl, coverUrl] = await Promise.all([resolveAvatarUrl(raw), resolveCoverUrl(raw)]);
  const profile = serializeProfile(raw, avatarUrl, coverUrl);
  const { wallet, subscription } = await getWalletPayload(userId);
  return { profile, wallet, subscription };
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

function normalizeWebsite(value: string | null | undefined): string | null {
  if (value === undefined) return null;
  if (value === null) return null;
  let trimmed = String(value).trim();
  if (!trimmed) return null;
  if (trimmed.length > 2048) {
    throw new AppError(400, 'INVALID_WEBSITE', 'Website URL is too long.');
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `https://${trimmed.replace(/^\/+/, '')}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('unsupported protocol');
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      throw new Error('invalid host');
    }
    return parsed.toString();
  } catch {
    throw new AppError(400, 'INVALID_WEBSITE', 'website must be a valid http(s) URL.');
  }
}

function parseDateOfBirth(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new AppError(400, 'INVALID_DATE_OF_BIRTH', 'Date of birth must use YYYY-MM-DD format.');
  }
  const date = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== trimmed) {
    throw new AppError(400, 'INVALID_DATE_OF_BIRTH', 'Date of birth is not a valid calendar date.');
  }
  const age = calculateAge(date);
  if (age !== null && age < MIN_AGE) {
    throw new AppError(
      400,
      'AGE_RESTRICTED',
      `Mingloo is for adults aged ${MIN_AGE} and over. You must be at least ${MIN_AGE} years old to use this app.`
    );
  }
  if (age === null || age > 120) {
    throw new AppError(400, 'INVALID_DATE_OF_BIRTH', `Enter a valid date of birth for someone aged ${MIN_AGE} to 120.`);
  }
  return date;
}

async function validateOwnedReadyMedia(
  mediaId: string,
  userId: string,
  options: { scopes: string[]; types: string[]; label: string }
): Promise<any> {
  if (!isObjectIdString(mediaId)) {
    throw new AppError(400, 'INVALID_MEDIA_ID', 'Invalid media id.');
  }
  const media = await MediaModel.findById(mediaId).lean();
  if (!media) {
    throw new AppError(404, 'MEDIA_NOT_FOUND', `${options.label} not found.`);
  }
  if (String(media.ownerId) !== userId) {
    throw new AppError(403, 'FORBIDDEN', `You can only use your own uploads as ${options.label.toLowerCase()}.`);
  }
  if (media.status !== 'ready') {
    throw new AppError(400, 'MEDIA_NOT_READY', `${options.label} is not ready yet. Finish uploading it first.`);
  }
  if (!options.scopes.includes(String(media.scope))) {
    throw new AppError(
      400,
      'INVALID_MEDIA_SCOPE',
      `${options.label} must be uploaded with one of these scopes: ${options.scopes.join(', ')}.`
    );
  }
  if (!options.types.includes(String(media.mediaType))) {
    throw new AppError(400, 'INVALID_MEDIA_TYPE', `${options.label} has an unsupported media type.`);
  }
  return media;
}

export interface UpdateProfilePatch {
  display_name?: string;
  username?: string;
  bio?: string | null;
  gender?: 'male' | 'female' | 'other' | null;
  date_of_birth?: string | null;
  location?: string | null;
  website?: string | null;
  show_gender?: boolean;
  show_age?: boolean;
  avatar_url?: string | null;
  avatarMediaId?: string | null;
  coverMediaId?: string | null;
}

export async function updateUserProfile(userId: string, patch: UpdateProfilePatch) {
  const user = await UserModel.findById(userId);
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  }

  if (typeof patch.display_name === 'string') {
    const displayName = patch.display_name.trim();
    if (!displayName) {
      throw new AppError(400, 'INVALID_DISPLAY_NAME', 'Display name cannot be empty.');
    }
    if (displayName.length > 40) {
      throw new AppError(400, 'INVALID_DISPLAY_NAME', 'Display name must be 40 characters or fewer.');
    }
    assertNoProhibitedContent([displayName], 'Display name');
    user.name = displayName;
  }

  if (patch.username !== undefined) {
    const username = normalizeUsername(patch.username);
    if (!USERNAME_PATTERN.test(username)) {
      throw new AppError(
        400,
        'INVALID_USERNAME',
        'Username must be 3-24 characters using lowercase letters, numbers, dots or underscores.'
      );
    }
    if (username !== user.username) {
      const taken = await UserModel.exists({ username, _id: { $ne: user._id } });
      if (taken) {
        throw new AppError(409, 'USERNAME_TAKEN', 'That username is already taken.');
      }
      user.username = username;
    }
  }

  if (patch.bio !== undefined) {
    const bio = patch.bio === null ? '' : String(patch.bio).trim();
    if (bio.length > 150) {
      throw new AppError(400, 'INVALID_BIO', 'Bio must be 150 characters or fewer.');
    }
    assertNoProhibitedContent([bio], 'Bio');
    user.bio = bio;
  }

  if (patch.location !== undefined) {
    const location = patch.location === null ? '' : String(patch.location).trim();
    if (location.length > 80) {
      throw new AppError(400, 'INVALID_LOCATION', 'Location must be 80 characters or fewer.');
    }
    assertNoProhibitedContent([location], 'Location');
    user.location = location;
  }

  if (patch.website !== undefined) {
    assertNoProhibitedContent([patch.website], 'Website');
    user.website = normalizeWebsite(patch.website);
  }

  if (patch.gender !== undefined) {
    user.gender = patch.gender as any;
  }

  if (patch.date_of_birth !== undefined) {
    const parsed = parseDateOfBirth(patch.date_of_birth);
    if (parsed === undefined) {
      // unchanged
    } else if (parsed === null) {
      throw new AppError(
        400,
        'DATE_OF_BIRTH_REQUIRED',
        `Date of birth is required to confirm that you are at least ${MIN_AGE}.`
      );
    } else {
      user.dateOfBirth = parsed as any;
    }
  }

  if (patch.show_gender !== undefined) {
    user.showGender = Boolean(patch.show_gender);
  }
  if (patch.show_age !== undefined) {
    user.showAge = Boolean(patch.show_age);
  }

  if (patch.avatar_url !== undefined) {
    user.avatarUrl = normalizeAvatarUrl(patch.avatar_url);
  }
  if (patch.avatarMediaId !== undefined) {
    if (patch.avatarMediaId === null || patch.avatarMediaId === '') {
      user.profileImageId = null;
    } else {
      const media = await validateOwnedReadyMedia(patch.avatarMediaId, userId, {
        scopes: ['profile', 'gallery'],
        types: ['image'],
        label: 'Profile image',
      });
      user.profileImageId = media._id as any;
    }
  }
  if (patch.coverMediaId !== undefined) {
    if (patch.coverMediaId === null || patch.coverMediaId === '') {
      user.coverImageId = null;
    } else {
      const media = await validateOwnedReadyMedia(patch.coverMediaId, userId, {
        scopes: ['cover', 'profile', 'gallery'],
        types: ['image'],
        label: 'Cover image',
      });
      user.coverImageId = media._id as any;
    }
  }

  // Onboarding is only complete once the backend has verified an 18+ DOB too.
  if (user.name.trim() && user.gender && user.dateOfBirth && isAdultDateOfBirth(user.dateOfBirth)) {
    user.onboarded = true;
  } else {
    user.onboarded = false;
  }
  await user.save();

  return getUserProfilePayload(userId);
}

export async function checkUsernameAvailability(usernameInput: string, excludeUserId?: string) {
  const username = normalizeUsername(usernameInput);
  if (!USERNAME_PATTERN.test(username)) {
    throw new AppError(
      400,
      'INVALID_USERNAME',
      'Username must be 3-24 characters using lowercase letters, numbers, dots or underscores.'
    );
  }
  const query: Record<string, unknown> = { username };
  if (excludeUserId) query._id = { $ne: excludeUserId };
  const taken = await UserModel.exists(query);
  return { username, available: !taken };
}

export async function serializeUserCards(users: any[], viewerId?: string): Promise<PublicUserCard[]> {
  if (users.length === 0) return [];
  const ids = users.map((user) => String(user._id));
  await Promise.all(users.map((user) => ensureUsername(user)));
  const [avatars, followingRows] = await Promise.all([
    Promise.all(users.map((user) => resolveAvatarUrl(user))),
    viewerId
      ? FollowModel.find({ followerId: viewerId, followingId: { $in: ids } })
          .select('followingId')
          .lean()
      : Promise.resolve([] as any[]),
  ]);
  const followingSet = new Set(followingRows.map((row: any) => String(row.followingId)));
  return users.map((user, index) => {
    const id = String(user._id);
    return {
      id,
      username: user.username || null,
      display_name: user.name || '',
      avatar_url: avatars[index],
      verified: Boolean(user.verified),
      is_following: followingSet.has(id),
      is_self: Boolean(viewerId && viewerId === id),
    };
  });
}

export function assertUserExists(user: UserDocument | null): asserts user is UserDocument {
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
}
