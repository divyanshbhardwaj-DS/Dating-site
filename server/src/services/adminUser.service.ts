import { Types } from 'mongoose';
import { AppError } from '../errors.js';
import { isSupabaseConfigured } from '../config/supabase.js';
import { ChatModel } from '../models/Chat.js';
import { CommentModel } from '../models/Comment.js';
import { FollowModel } from '../models/Follow.js';
import { MediaModel } from '../models/Media.js';
import { NotificationModel } from '../models/Notification.js';
import { MessageModel } from '../models/Message.js';
import { PaymentOrderModel } from '../models/PaymentOrder.js';
import { PostLikeModel } from '../models/PostLike.js';
import { PostModel } from '../models/Post.js';
import { ProfileLikeModel } from '../models/ProfileLike.js';
import { PurchaseModel } from '../models/Purchase.js';
import { PushSubscriptionModel } from '../models/PushSubscription.js';
import { SubscriptionModel } from '../models/Subscription.js';
import { UserModel } from '../models/User.js';
import { WalletModel } from '../models/Wallet.js';
import { WalletTransactionModel } from '../models/WalletTransaction.js';
import { BlockModel } from '../models/Block.js';
import { GooglePlayPurchaseModel } from '../models/GooglePlayPurchase.js';
import { ModerationActionModel } from '../models/ModerationAction.js';
import { ReportModel } from '../models/Report.js';
import { effectiveAccountStatus } from './accountGuard.service.js';
import { calculateAge } from '../utils/age.js';
import { buildPagination } from '../utils/pagination.js';
import { isObjectIdString } from '../utils/ids.js';
import { disconnectUserSockets } from '../sockets/io.js';
import { clearSignedUrlCache, deleteObjectsFromStorage } from './storage.service.js';

function toIso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface AdminUserSummary {
  id: string;
  email: string;
  display_name: string;
  username: string | null;
  gender: 'male' | 'female' | 'other' | null;
  verified: boolean;
  onboarded: boolean;
  role: string;
  created_at: string | null;
  last_login_at: string | null;
  wallet_balance: number;
  posts_count: number;
  media_count: number;
  account_status: 'active' | 'suspended' | 'banned';
  suspended_until: string | null;
  status_reason: string | null;
  date_of_birth: string | null;
  age: number | null;
  open_reports_count: number;
  strikes: number;
}

/** List member accounts for the admin panel without exposing password hashes. */
export async function adminListUsers(opts: {
  search?: string;
  page: number;
  limit: number;
}) {
  const search = String(opts.search || '').trim();
  if (search.length > 100) {
    throw new AppError(400, 'SEARCH_TOO_LONG', 'Search text must be 100 characters or fewer.');
  }

  const filter: Record<string, any> = {};
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [
      { name: regex },
      { username: regex },
      { email: regex },
      ...(isObjectIdString(search) ? [{ _id: new Types.ObjectId(search) }] : []),
    ];
  }

  const page = Math.max(1, opts.page);
  const limit = Math.min(50, Math.max(1, opts.limit));

  const [users, total] = await Promise.all([
    UserModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select(
        'name username email gender verified onboarded role createdAt lastLoginAt accountStatus suspendedUntil statusReason dateOfBirth'
      )
      .lean(),
    UserModel.countDocuments(filter),
  ]);

  const userIds = users.map((user: any) => new Types.ObjectId(String(user._id)));
  const userIdStrings = users.map((user: any) => String(user._id));
  const [walletRows, postRows, mediaRows, reportRows, strikeRows] = userIds.length
    ? await Promise.all([
        WalletModel.aggregate([
          { $match: { userId: { $in: userIds } } },
          { $group: { _id: '$userId', balance: { $first: '$balance' } } },
        ]),
        PostModel.aggregate([
          { $match: { userId: { $in: userIds } } },
          { $group: { _id: '$userId', count: { $sum: 1 } } },
        ]),
        MediaModel.aggregate([
          { $match: { ownerId: { $in: userIds } } },
          { $group: { _id: '$ownerId', count: { $sum: 1 } } },
        ]),
        ReportModel.aggregate([
          { $match: { targetUserId: { $in: userIds }, status: 'open' } },
          { $group: { _id: '$targetUserId', count: { $sum: 1 } } },
        ]),
        ModerationActionModel.aggregate([
          {
            $match: {
              targetUserId: { $in: userIdStrings },
              action: { $in: ['remove_content', 'warn_user', 'suspend_user', 'ban_user'] },
            },
          },
          { $group: { _id: '$targetUserId', count: { $sum: 1 } } },
        ]),
      ])
    : [[], [], [], [], []];

  const balances = new Map(
    (walletRows as any[]).map((row) => [String(row._id), Number(row.balance || 0)])
  );
  const postCounts = new Map(
    (postRows as any[]).map((row) => [String(row._id), Number(row.count || 0)])
  );
  const mediaCounts = new Map(
    (mediaRows as any[]).map((row) => [String(row._id), Number(row.count || 0)])
  );
  const openReports = new Map(
    (reportRows as any[]).map((row) => [String(row._id), Number(row.count || 0)])
  );
  const strikes = new Map(
    (strikeRows as any[]).map((row) => [String(row._id), Number(row.count || 0)])
  );

  const serialized: AdminUserSummary[] = users.map((user: any) => {
    const id = String(user._id);
    return {
      id,
      email: String(user.email || ''),
      display_name: String(user.name || ''),
      username: user.username ? String(user.username) : null,
      gender: (user.gender as AdminUserSummary['gender']) ?? null,
      verified: Boolean(user.verified),
      onboarded: Boolean(user.onboarded),
      role: String(user.role || 'user'),
      created_at: toIso(user.createdAt),
      last_login_at: toIso(user.lastLoginAt),
      wallet_balance: balances.get(id) || 0,
      posts_count: postCounts.get(id) || 0,
      media_count: mediaCounts.get(id) || 0,
      account_status: effectiveAccountStatus(user),
      suspended_until: toIso(user.suspendedUntil),
      status_reason: user.statusReason ?? null,
      date_of_birth: user.dateOfBirth ? new Date(user.dateOfBirth).toISOString().slice(0, 10) : null,
      age: calculateAge(user.dateOfBirth),
      open_reports_count: openReports.get(id) || 0,
      strikes: strikes.get(id) || 0,
    };
  });

  return { users: serialized, pagination: buildPagination(total, { page, limit }) };
}

export interface DeleteUserResult {
  deleted_user: {
    id: string;
    email: string;
    display_name: string;
    username: string | null;
  };
  deleted: {
    media_objects: number;
    media: number;
    posts: number;
    comments: number;
    post_likes: number;
    profile_likes: number;
    follows: number;
    chats: number;
    messages: number;
    wallet: number;
    wallet_transactions: number;
    subscriptions: number;
    purchases: number;
    payment_orders: number;
    push_subscriptions: number;
    reports: number;
    blocks: number;
    moderation_actions: number;
    google_play_purchases: number;
  };
}

/**
 * Permanently delete a member account and everything tied to it:
 * uploaded media objects in Supabase Storage, profile, posts (plus their
 * comments/likes), the member's comments/likes/follows, all 1:1 chats and
 * messages, notifications, wallet/transactions, subscriptions, purchases,
 * payment orders and browser push subscriptions.
 */
export async function adminDeleteUser(userIdRaw: string): Promise<DeleteUserResult> {
  if (!isObjectIdString(userIdRaw)) {
    throw new AppError(400, 'INVALID_USER_ID', 'Invalid user id.');
  }
  const userId = new Types.ObjectId(userIdRaw);
  const user = await UserModel.findById(userId)
    .select('name username email')
    .lean();
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  }

  const [chats, posts, paymentOrders] = await Promise.all([
    ChatModel.find({ participants: userId }).select('_id').lean(),
    PostModel.find({ userId }).select('_id mediaIds').lean(),
    PaymentOrderModel.find({ userId }).select('_id').lean(),
  ]);
  const chatIds = chats.map((chat: any) => new Types.ObjectId(String(chat._id)));
  const postIds = posts.map((post: any) => new Types.ObjectId(String(post._id)));
  const paymentOrderIds = paymentOrders.map((order: any) => String(order._id));
  const postMediaIds = Array.from(
    new Set(
      posts.flatMap((post: any) =>
        (post.mediaIds || []).map((id: any) => String(id)).filter(isObjectIdString)
      )
    )
  ).map((id) => new Types.ObjectId(id));

  // Media owned by the member, uploaded into their chats (even if sent by the
  // other participant), or attached to their posts.
  const mediaClauses: any[] = [{ ownerId: userId }];
  if (chatIds.length) mediaClauses.push({ chatId: { $in: chatIds } });
  if (postMediaIds.length) mediaClauses.push({ _id: { $in: postMediaIds } });

  const mediaDocs = await MediaModel.find({ $or: mediaClauses })
    .select('objectKey')
    .lean();
  const objectKeys = Array.from(
    new Set(mediaDocs.map((media: any) => String(media.objectKey || '')).filter(Boolean))
  );
  const notificationFilter: Record<string, any> = {
    $or: [
      { recipientType: 'user', recipientId: String(userId) },
      ...(chatIds.length ? [{ recipientType: 'user', type: 'chat_message', referenceId: { $in: chatIds.map(String) } }] : []),
      ...(paymentOrderIds.length ? [{ recipientType: 'admin', referenceId: { $in: paymentOrderIds } }] : []),
    ],
  };

  // Remove storage objects first. If Storage is unavailable the whole delete
  // aborts before any database row is removed, so the admin can safely retry.
  if (objectKeys.length > 0) {
    if (!isSupabaseConfigured) {
      throw new AppError(
        503,
        'SUPABASE_NOT_CONFIGURED',
        'This member has uploaded media, but Supabase Storage is not configured on the server, so the account cannot be fully deleted.'
      );
    }
    await deleteObjectsFromStorage(objectKeys);
  }

  const [postResult, commentResult, likeResult, profileLikeResult, followResult, messageResult, chatResult, mediaResult] =
    await Promise.all([
      PostModel.deleteMany({ userId }),
      CommentModel.deleteMany({
        $or: [{ userId }, ...(postIds.length ? [{ postId: { $in: postIds } }] : [])],
      }),
      PostLikeModel.deleteMany({
        $or: [{ userId }, ...(postIds.length ? [{ postId: { $in: postIds } }] : [])],
      }),
      ProfileLikeModel.deleteMany({ $or: [{ likerId: userId }, { targetId: userId }] }),
      FollowModel.deleteMany({ $or: [{ followerId: userId }, { followingId: userId }] }),
      MessageModel.deleteMany({
        $or: [{ senderId: userId }, ...(chatIds.length ? [{ chatId: { $in: chatIds } }] : [])],
      }),
      ChatModel.deleteMany({
        $or: [{ _id: { $in: chatIds } }, { participants: userId }],
      }),
      MediaModel.deleteMany({ $or: mediaClauses }),
      NotificationModel.deleteMany(notificationFilter),
    ]);

  // Safety net in case a message in another chat carried this user's read receipt.
  await MessageModel.updateMany({ readBy: userId }, { $pull: { readBy: userId } });

  const reportTargetClause: any[] = [{ targetUserId: userId }];
  if (postIds.length) reportTargetClause.push({ targetType: 'post', targetId: { $in: postIds } });
  if (chatIds.length) reportTargetClause.push({ targetType: 'chat', targetId: { $in: chatIds } });

  const [
    walletResult,
    txResult,
    subscriptionResult,
    purchaseResult,
    orderResult,
    pushResult,
    reportResult,
    blockResult,
    moderationResult,
    playPurchaseResult,
  ] = await Promise.all([
    WalletModel.deleteMany({ userId }),
    WalletTransactionModel.deleteMany({ userId }),
    SubscriptionModel.deleteMany({ userId }),
    PurchaseModel.deleteMany({ userId }),
    PaymentOrderModel.deleteMany({ userId }),
    PushSubscriptionModel.deleteMany({ userId: userIdRaw }),
    ReportModel.deleteMany({ $or: [{ reporterId: userId }, ...reportTargetClause] }),
    BlockModel.deleteMany({ $or: [{ blockerId: userId }, { blockedId: userId }] }),
    ModerationActionModel.deleteMany({ targetUserId: userIdRaw }),
    GooglePlayPurchaseModel.deleteMany({ userId }),
  ]);

  const userResult = await UserModel.deleteOne({ _id: userId });
  if (userResult.deletedCount === 0) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  }

  clearSignedUrlCache();
  disconnectUserSockets(userIdRaw);

  return {
    deleted_user: {
      id: userIdRaw,
      email: String(user.email || ''),
      display_name: String(user.name || ''),
      username: user.username ? String(user.username) : null,
    },
    deleted: {
      media_objects: objectKeys.length,
      media: mediaResult.deletedCount ?? 0,
      posts: postResult.deletedCount ?? 0,
      comments: commentResult.deletedCount ?? 0,
      post_likes: likeResult.deletedCount ?? 0,
      profile_likes: profileLikeResult.deletedCount ?? 0,
      follows: followResult.deletedCount ?? 0,
      chats: chatResult.deletedCount ?? 0,
      messages: messageResult.deletedCount ?? 0,
      wallet: walletResult.deletedCount ?? 0,
      wallet_transactions: txResult.deletedCount ?? 0,
      subscriptions: subscriptionResult.deletedCount ?? 0,
      purchases: purchaseResult.deletedCount ?? 0,
      payment_orders: orderResult.deletedCount ?? 0,
      push_subscriptions: pushResult.deletedCount ?? 0,
      reports: reportResult.deletedCount ?? 0,
      blocks: blockResult.deletedCount ?? 0,
      moderation_actions: moderationResult.deletedCount ?? 0,
      google_play_purchases: playPurchaseResult.deletedCount ?? 0,
    },
  };
}
