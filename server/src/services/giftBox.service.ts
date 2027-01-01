import { Types } from 'mongoose';
import { AppError } from '../errors.js';
import { ChatModel } from '../models/Chat.js';
import { MessageModel } from '../models/Message.js';
import { UserModel } from '../models/User.js';
import { isObjectIdString } from '../utils/ids.js';
import { adultCutoffDate } from '../utils/age.js';
import { assertActiveAdultAccount, getEligibleTargetUser } from './accountGuard.service.js';
import { ensureUsername, resolveAvatarUrl } from './profile.service.js';

export type LeaderboardPeriod = 'weekly' | 'monthly' | 'all_time';

export const LEADERBOARD_PERIODS: LeaderboardPeriod[] = ['weekly', 'monthly', 'all_time'];
export const LEADERBOARD_TIMEZONE = 'UTC';

/** Sorting rule documented and returned by the API, computed on the server. */
export const LEADERBOARD_RANKING_RULE =
  'gift_count desc, total gift coins desc, earliest time the total was reached asc, stable user id asc';

const DAY_MS = 24 * 60 * 60 * 1000;

export function normalizeLeaderboardPeriod(value: unknown): LeaderboardPeriod {
  return value === 'monthly' || value === 'all_time' || value === 'weekly' ? value : 'weekly';
}

/**
 * Server-side period boundaries in UTC so every client sees the same weekly
 * (Monday 00:00 UTC) and monthly (1st 00:00 UTC) windows regardless of device
 * timezone. `to` is exclusive.
 */
export function resolveLeaderboardPeriod(
  period: LeaderboardPeriod,
  now: Date = new Date()
): { from: Date | null; to: Date | null } {
  if (period === 'all_time') return { from: null, to: null };
  if (period === 'weekly') {
    const startOfDayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const daysSinceMonday = (now.getUTCDay() + 6) % 7;
    const from = new Date(startOfDayUtc - daysSinceMonday * DAY_MS);
    return { from, to: new Date(from.getTime() + 7 * DAY_MS) };
  }
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { from, to };
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return value;
  return new Date(0).toISOString();
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function paginationMeta(page: number, limit: number, total: number) {
  return {
    page,
    limit,
    total,
    hasMore: page * limit < total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

async function chatIdsForUser(userId: string): Promise<Types.ObjectId[]> {
  const chats = await ChatModel.find({ participants: new Types.ObjectId(userId) })
    .select('_id')
    .lean();
  return chats.map((chat: any) => chat._id as Types.ObjectId);
}

/**
 * Lookup stage that removes gift messages which were refunded or reversed.
 * Gift messages are only created after a successful wallet transfer; this
 * guard keeps the leaderboard/history correct if a refund or payment reversal
 * is ever recorded against a gift message id.
 */
function excludeReversedGiftsLookup() {
  return {
    $lookup: {
      from: 'wallettransactions',
      let: { messageId: { $toString: '$_id' } },
      pipeline: [
        {
          $match: {
            $expr: {
              $and: [
                { $eq: ['$referenceId', '$$messageId'] },
                { $in: ['$kind', ['refund', 'payment_reversal']] },
              ],
            },
          },
        },
        { $limit: 1 },
      ],
      as: 'reversals',
    },
  };
}

/**
 * Received gift summary + aggregated gift list for a member's Gift Box.
 * Members can read their own box; another member's box is public only when
 * they are an eligible adult account.
 */
export async function getGiftBox(targetUserId: string, viewerId: string) {
  if (!isObjectIdString(targetUserId)) {
    throw new AppError(400, 'INVALID_USER_ID', 'Invalid user id.');
  }
  const isSelf = targetUserId === viewerId;
  await assertActiveAdultAccount(viewerId, { requireOnboarded: true });

  let targetUser: any;
  if (isSelf) {
    targetUser = await UserModel.findById(targetUserId).lean();
  } else {
    targetUser = await getEligibleTargetUser(targetUserId);
  }
  if (!targetUser) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  }
  const username = await ensureUsername(targetUser);
  const avatarUrl = await resolveAvatarUrl(targetUser);

  const chatIds = await chatIdsForUser(targetUserId);
  let gifts: Array<{
    gift_id: string;
    name: string;
    emoji: string;
    count: number;
    coin_cost: number;
    total_coins: number;
    last_received_at: string;
  }> = [];

  if (chatIds.length > 0) {
    const targetObjectId = new Types.ObjectId(targetUserId);
    const rows = await MessageModel.aggregate([
      {
        $match: {
          chatId: { $in: chatIds },
          type: 'gift',
          senderId: { $ne: targetObjectId },
        },
      },
      excludeReversedGiftsLookup(),
      { $match: { reversals: { $size: 0 } } },
      {
        $group: {
          _id: {
            giftId: { $ifNull: ['$giftId', ''] },
            name: { $ifNull: ['$giftName', 'Gift'] },
            emoji: { $ifNull: ['$giftEmoji', '🎁'] },
          },
          count: { $sum: 1 },
          coin_cost: { $max: { $ifNull: ['$coinCost', 0] } },
          total_coins: { $sum: { $ifNull: ['$coinCost', 0] } },
          last_received_at: { $max: '$createdAt' },
        },
      },
      { $sort: { count: -1, last_received_at: -1, '_id.name': 1 } },
    ]);

    gifts = rows.map((row: any) => ({
      gift_id: String(row._id?.giftId || ''),
      name: String(row._id?.name || 'Gift'),
      emoji: String(row._id?.emoji || '🎁'),
      count: Number(row.count || 0),
      coin_cost: Number(row.coin_cost || 0),
      total_coins: Number(row.total_coins || 0),
      last_received_at: toIso(row.last_received_at),
    }));
  }

  const totalReceived = gifts.reduce((sum, gift) => sum + gift.count, 0);
  const totalCoins = gifts.reduce((sum, gift) => sum + gift.total_coins, 0);

  return {
    user: {
      id: String(targetUser._id),
      display_name: String(targetUser.name || ''),
      username: username || null,
      avatar_url: avatarUrl,
      verified: Boolean(targetUser.verified),
    },
    is_self: isSelf,
    summary: {
      total_received: totalReceived,
      total_coins: totalCoins,
      unique_gifts: gifts.length,
      // No ratings product exists yet; return null instead of inventing one.
      rating: null as number | null,
      rating_count: 0,
    },
    gifts,
  };
}

/** Paginated history of gifts this member received, newest first. */
export async function getGiftHistory(
  userId: string,
  options: { page?: unknown; limit?: unknown } = {}
) {
  await assertActiveAdultAccount(userId, { requireOnboarded: true });
  const page = clampInt(options.page, 1, 1, 10_000);
  const limit = clampInt(options.limit, 20, 1, 50);
  const skip = (page - 1) * limit;

  const chatIds = await chatIdsForUser(userId);
  if (chatIds.length === 0) {
    return {
      history: [],
      pagination: paginationMeta(page, limit, 0),
    };
  }

  const viewerObjectId = new Types.ObjectId(userId);
  const [result] = await MessageModel.aggregate([
    {
      $match: {
        chatId: { $in: chatIds },
        type: 'gift',
        senderId: { $ne: viewerObjectId },
      },
    },
    excludeReversedGiftsLookup(),
    { $match: { reversals: { $size: 0 } } },
    { $sort: { createdAt: -1, _id: -1 } },
    {
      $facet: {
        rows: [{ $skip: skip }, { $limit: limit }],
        total: [{ $count: 'count' }],
      },
    },
  ]);

  const rows = (result?.rows || []) as any[];
  const total = Number(result?.total?.[0]?.count || 0);
  const senderIds = Array.from(new Set(rows.map((row) => String(row.senderId)))).filter(isObjectIdString);
  const senders = senderIds.length
    ? await UserModel.find({ _id: { $in: senderIds } })
        .select('name username avatarUrl profileImageId verified')
        .lean()
    : [];
  const senderById = new Map(senders.map((sender: any) => [String(sender._id), sender]));
  const avatarEntries = await Promise.all(
    senders.map(async (sender: any) => [String(sender._id), await resolveAvatarUrl(sender)] as const)
  );
  const avatarById = new Map(avatarEntries);

  const history = rows.map((row) => {
    const senderId = String(row.senderId);
    const sender = senderById.get(senderId);
    return {
      id: String(row._id),
      gift_id: row.giftId ? String(row.giftId) : null,
      gift_name: String(row.giftName || 'Gift'),
      gift_emoji: String(row.giftEmoji || '🎁'),
      coin_cost: Number(row.coinCost || 0),
      created_at: toIso(row.createdAt),
      sender: {
        id: senderId,
        display_name: String(sender?.name || 'Member'),
        username: sender?.username || null,
        avatar_url: avatarById.get(senderId) || null,
        verified: Boolean(sender?.verified),
      },
    };
  });

  return {
    history,
    pagination: paginationMeta(page, limit, total),
  };
}

interface LeaderboardRow {
  _id: Types.ObjectId;
  gift_count: number;
  total_coins: number;
  reached_at: Date;
  unique_senders?: number;
  rank?: number;
  user?: any;
}

function serializeLeaderboardRow(row: LeaderboardRow, avatarUrl: string | null, viewerId: string) {
  return {
    rank: Number(row.rank || 0),
    user_id: String(row._id),
    username: row.user?.username || null,
    display_name: String(row.user?.name || 'Member'),
    avatar_url: avatarUrl,
    verified: Boolean(row.user?.verified),
    gift_count: Number(row.gift_count || 0),
    total_coins: Number(row.total_coins || 0),
    unique_senders: Number(row.unique_senders || 0),
    reached_at: toIso(row.reached_at),
    is_current_user: String(row._id) === viewerId,
  };
}

/**
 * Gift Leaderboard aggregation. Every number is computed from real completed
 * gift messages (created only after a successful wallet transfer) inside the
 * server-side UTC period window. Ranking: received gift count DESC, then the
 * earliest time that total was reached ASC, then stable user id ASC.
 */
export async function getGiftLeaderboard(
  viewerId: string,
  options: { period?: unknown; page?: unknown; limit?: unknown } = {}
) {
  await assertActiveAdultAccount(viewerId, { requireOnboarded: true });
  const period = normalizeLeaderboardPeriod(options.period);
  const page = clampInt(options.page, 1, 1, 10_000);
  const limit = clampInt(options.limit, 20, 1, 100);
  const skip = (page - 1) * limit;
  const { from, to } = resolveLeaderboardPeriod(period);

  const match: Record<string, any> = { type: 'gift' };
  if (from && to) match.createdAt = { $gte: from, $lt: to };

  const viewerObjectId = new Types.ObjectId(viewerId);
  const [result] = await MessageModel.aggregate([
    { $match: match },
    {
      $lookup: {
        from: 'chats',
        localField: 'chatId',
        foreignField: '_id',
        as: 'chat',
      },
    },
    { $unwind: '$chat' },
    { $match: { 'chat.participants': { $size: 2 } } },
    {
      $addFields: {
        recipientId: {
          $arrayElemAt: [
            {
              $filter: {
                input: '$chat.participants',
                as: 'participant',
                cond: { $ne: ['$$participant', '$senderId'] },
              },
            },
            0,
          ],
        },
      },
    },
    { $match: { recipientId: { $ne: null } } },
    excludeReversedGiftsLookup(),
    { $match: { reversals: { $size: 0 } } },
    {
      $group: {
        _id: '$recipientId',
        gift_count: { $sum: 1 },
        total_coins: { $sum: { $ifNull: ['$coinCost', 0] } },
        // Timestamp at which the member's current total was reached.
        reached_at: { $max: '$createdAt' },
        senders: { $addToSet: '$senderId' },
      },
    },
    {
      $lookup: {
        from: 'users',
        localField: '_id',
        foreignField: '_id',
        as: 'user',
      },
    },
    { $unwind: '$user' },
    // Only eligible adult accounts appear on the public leaderboard: onboarded,
    // 18+, and not banned or actively suspended. This mirrors
    // activeAdultUserFilter() at the time of the request.
    {
      $match: {
        'user.onboarded': true,
        'user.dateOfBirth': { $ne: null, $lte: adultCutoffDate(new Date()) },
        $or: [
          { 'user.accountStatus': 'active' },
          { 'user.accountStatus': null },
          { 'user.accountStatus': { $exists: false } },
          {
            'user.accountStatus': 'suspended',
            'user.suspendedUntil': { $ne: null, $lte: new Date() },
          },
        ],
      },
    },
    { $addFields: { unique_senders: { $size: '$senders' } } },
    {
      // $documentNumber only accepts a single top-level sort field. Encode
      // the full ranking tuple as an embedded document so BSON comparison
      // applies all four tie-breakers in one stable sort key:
      // count DESC, total coins DESC, reached_at ASC, user id ASC.
      $addFields: {
        _rankKey: {
          c: { $multiply: ['$gift_count', -1] },
          v: { $multiply: ['$total_coins', -1] },
          t: '$reached_at',
          u: '$_id',
        },
      },
    },
    {
      $setWindowFields: {
        sortBy: { _rankKey: 1 },
        output: { rank: { $documentNumber: {} } },
      },
    },
    { $unset: '_rankKey' },
    {
      $facet: {
        entries: [{ $sort: { rank: 1 } }, { $skip: skip }, { $limit: limit }],
        total: [{ $count: 'count' }],
        me: [{ $match: { _id: viewerObjectId } }],
      },
    },
  ]);

  const entryRows = (result?.entries || []) as LeaderboardRow[];
  const meRows = (result?.me || []) as LeaderboardRow[];
  const total = Number(result?.total?.[0]?.count || 0);

  const avatarById = new Map<string, string | null>();
  const allRows = [...entryRows, ...meRows];
  await Promise.all(
    allRows.map(async (row) => {
      const id = String(row._id);
      if (avatarById.has(id)) return;
      avatarById.set(id, await resolveAvatarUrl(row.user));
    })
  );

  return {
    period,
    period_start: from ? from.toISOString() : null,
    period_end: to ? to.toISOString() : null,
    timezone: LEADERBOARD_TIMEZONE,
    ranking_rule: LEADERBOARD_RANKING_RULE,
    entries: entryRows.map((row) =>
      serializeLeaderboardRow(row, avatarById.get(String(row._id)) || null, viewerId)
    ),
    pagination: paginationMeta(page, limit, total),
    current_user: meRows[0]
      ? serializeLeaderboardRow(meRows[0], avatarById.get(String(meRows[0]._id)) || null, viewerId)
      : null,
  };
}
