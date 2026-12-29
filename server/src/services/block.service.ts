import { Types } from 'mongoose';
import { AppError } from '../errors.js';
import { BlockModel } from '../models/Block.js';
import { FollowModel } from '../models/Follow.js';
import { ProfileLikeModel } from '../models/ProfileLike.js';
import { UserModel } from '../models/User.js';
import { isObjectIdString } from '../utils/ids.js';

/** All user ids blocked in either direction relative to this user. */
export async function getBlockedUserIds(userId: string): Promise<Set<string>> {
  if (!isObjectIdString(userId)) return new Set();
  const rows = await BlockModel.find({
    $or: [{ blockerId: userId }, { blockedId: userId }],
  })
    .select('blockerId blockedId')
    .lean();
  const ids = new Set<string>();
  for (const row of rows as any[]) {
    const blocker = String(row.blockerId);
    const blocked = String(row.blockedId);
    ids.add(blocker === userId ? blocked : blocker);
  }
  return ids;
}

/** Ids the user has explicitly blocked (for block lists). */
export async function getIdsBlockedByUser(userId: string): Promise<string[]> {
  if (!isObjectIdString(userId)) return [];
  const rows = await BlockModel.find({ blockerId: userId }).select('blockedId').sort({ createdAt: -1 }).lean();
  return rows.map((row: any) => String(row.blockedId));
}

export async function isBlockedBetween(userA: string, userB: string): Promise<boolean> {
  if (!isObjectIdString(userA) || !isObjectIdString(userB) || userA === userB) return false;
  const exists = await BlockModel.exists({
    $or: [
      { blockerId: userA, blockedId: userB },
      { blockerId: userB, blockedId: userA },
    ],
  });
  return Boolean(exists);
}

export async function assertNotBlocked(userA: string, userB: string): Promise<void> {
  if (await isBlockedBetween(userA, userB)) {
    throw new AppError(
      403,
      'USER_BLOCKED',
      'You cannot interact with this member because one of you has blocked the other.'
    );
  }
}

export async function blockUser(blockerId: string, blockedId: string) {
  if (!isObjectIdString(blockedId)) {
    throw new AppError(400, 'INVALID_USER_ID', 'Invalid user id.');
  }
  if (blockerId === blockedId) {
    throw new AppError(400, 'CANNOT_BLOCK_SELF', 'You cannot block yourself.');
  }
  const target = await UserModel.findById(blockedId).select('_id').lean();
  if (!target) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  }
  try {
    await BlockModel.updateOne(
      { blockerId: new Types.ObjectId(blockerId), blockedId: new Types.ObjectId(blockedId) },
      {
        $setOnInsert: {
          blockerId: new Types.ObjectId(blockerId),
          blockedId: new Types.ObjectId(blockedId),
        },
      },
      { upsert: true }
    );
  } catch (err: any) {
    if (err?.code !== 11000) throw err;
  }
  // Blocking ends any follow / profile-like relationship in both directions.
  await Promise.all([
    FollowModel.deleteMany({
      $or: [
        { followerId: blockerId, followingId: blockedId },
        { followerId: blockedId, followingId: blockerId },
      ],
    }),
    ProfileLikeModel.deleteMany({
      $or: [
        { likerId: blockerId, targetId: blockedId },
        { likerId: blockedId, targetId: blockerId },
      ],
    }),
  ]).catch(() => {});

  return { blocked: true, user_id: blockedId };
}

export async function unblockUser(blockerId: string, blockedId: string) {
  if (!isObjectIdString(blockedId)) {
    throw new AppError(400, 'INVALID_USER_ID', 'Invalid user id.');
  }
  await BlockModel.deleteOne({
    blockerId: new Types.ObjectId(blockerId),
    blockedId: new Types.ObjectId(blockedId),
  });
  return { blocked: false, user_id: blockedId };
}
