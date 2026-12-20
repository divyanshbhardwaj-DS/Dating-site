import { AppError } from '../errors.js';
import { FollowModel } from '../models/Follow.js';
import { UserModel } from '../models/User.js';
import { isObjectIdString } from '../utils/ids.js';
import { buildPagination, type PaginationInput } from '../utils/pagination.js';
import { serializeUserCards } from './profile.service.js';

async function requireVisibleUser(userId: string, viewerId: string): Promise<any> {
  if (!isObjectIdString(userId)) {
    throw new AppError(400, 'INVALID_USER_ID', 'Invalid user id.');
  }
  const filter: Record<string, unknown> = { _id: userId };
  if (userId !== viewerId) filter.onboarded = true;
  const user = await UserModel.findOne(filter).lean();
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  return user;
}

export async function followUser(viewerId: string, targetId: string) {
  if (!isObjectIdString(targetId)) {
    throw new AppError(400, 'INVALID_USER_ID', 'Invalid user id.');
  }
  if (targetId === viewerId) {
    throw new AppError(400, 'CANNOT_FOLLOW_SELF', 'You cannot follow yourself.');
  }
  await requireVisibleUser(targetId, viewerId);
  try {
    await FollowModel.updateOne(
      { followerId: viewerId, followingId: targetId },
      { $setOnInsert: { followerId: viewerId, followingId: targetId } },
      { upsert: true }
    );
  } catch (err: any) {
    // Concurrent duplicate follow requests hit the unique compound index;
    // the desired relationship already exists, so treat it as success.
    if (err?.code !== 11000) throw err;
  }
  const followersCount = await FollowModel.countDocuments({ followingId: targetId });
  return { following: true, followers_count: followersCount };
}

export async function unfollowUser(viewerId: string, targetId: string) {
  if (!isObjectIdString(targetId)) {
    throw new AppError(400, 'INVALID_USER_ID', 'Invalid user id.');
  }
  await FollowModel.deleteOne({ followerId: viewerId, followingId: targetId });
  const followersCount = await FollowModel.countDocuments({ followingId: targetId });
  return { following: false, followers_count: followersCount };
}

export async function listFollowers(
  targetId: string,
  viewerId: string,
  pagination: PaginationInput
) {
  await requireVisibleUser(targetId, viewerId);
  const total = await FollowModel.countDocuments({ followingId: targetId });
  const rows = await FollowModel.find({ followingId: targetId })
    .sort({ createdAt: -1, _id: -1 })
    .skip((pagination.page - 1) * pagination.limit)
    .limit(pagination.limit)
    .select('followerId')
    .lean();
  const ids = rows.map((row: any) => String(row.followerId));
  const users = ids.length
    ? await UserModel.find({ _id: { $in: ids } }).lean()
    : [];
  const byId = new Map(users.map((user: any) => [String(user._id), user]));
  const ordered = ids.map((id) => byId.get(id)).filter(Boolean);
  return {
    users: await serializeUserCards(ordered, viewerId),
    pagination: buildPagination(total, pagination),
  };
}

export async function listFollowing(
  targetId: string,
  viewerId: string,
  pagination: PaginationInput
) {
  await requireVisibleUser(targetId, viewerId);
  const total = await FollowModel.countDocuments({ followerId: targetId });
  const rows = await FollowModel.find({ followerId: targetId })
    .sort({ createdAt: -1, _id: -1 })
    .skip((pagination.page - 1) * pagination.limit)
    .limit(pagination.limit)
    .select('followingId')
    .lean();
  const ids = rows.map((row: any) => String(row.followingId));
  const users = ids.length
    ? await UserModel.find({ _id: { $in: ids } }).lean()
    : [];
  const byId = new Map(users.map((user: any) => [String(user._id), user]));
  const ordered = ids.map((id) => byId.get(id)).filter(Boolean);
  return {
    users: await serializeUserCards(ordered, viewerId),
    pagination: buildPagination(total, pagination),
  };
}
