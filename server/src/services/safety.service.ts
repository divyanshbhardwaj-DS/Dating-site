import { Types } from 'mongoose';
import { AppError } from '../errors.js';
import { isSupabaseConfigured } from '../config/supabase.js';
import { BlockModel } from '../models/Block.js';
import { ChatModel } from '../models/Chat.js';
import { CommentModel } from '../models/Comment.js';
import { MediaModel } from '../models/Media.js';
import { MessageModel } from '../models/Message.js';
import { ModerationActionModel } from '../models/ModerationAction.js';
import { PostLikeModel } from '../models/PostLike.js';
import { PostModel } from '../models/Post.js';
import { REPORT_ACTIONS, REPORT_REASONS, REPORT_TARGET_TYPES, ReportModel } from '../models/Report.js';
import { UserModel } from '../models/User.js';
import { disconnectUserSockets } from '../sockets/io.js';
import { isObjectIdString } from '../utils/ids.js';
import { buildPagination } from '../utils/pagination.js';
import { deleteObjectsFromStorage, clearSignedUrlCache } from './storage.service.js';
import { createNotification } from './notification.service.js';
import { effectiveAccountStatus, getEligibleTargetUser } from './accountGuard.service.js';
import { getBlockedUserIds } from './block.service.js';

const REPEAT_OFFENDER_THRESHOLD = (() => {
  const raw = Number.parseInt(process.env.REPEAT_OFFENDER_THRESHOLD || '', 10);
  return Number.isFinite(raw) && raw >= 2 && raw <= 20 ? raw : 3;
})();

export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];
export type ReportReason = (typeof REPORT_REASONS)[number];
export type ReportAction = (typeof REPORT_ACTIONS)[number];

function toIso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function serializeReport(row: any, extra: Record<string, any> = {}) {
  return {
    id: String(row._id),
    reporter_id: String(row.reporterId),
    target_user_id: String(row.targetUserId),
    target_type: row.targetType,
    target_id: String(row.targetId),
    reason: row.reason,
    details: row.details || '',
    content_snapshot: row.contentSnapshot ?? null,
    status: row.status,
    reviewed_by: row.reviewedBy ?? null,
    reviewed_at: toIso(row.reviewedAt),
    resolution_action: row.resolutionAction ?? null,
    resolution_note: row.resolutionNote ?? null,
    content_removed: Boolean(row.contentRemoved),
    created_at: toIso(row.createdAt),
    ...extra,
  };
}

async function resolveReportTarget(
  reporterId: string,
  targetType: string,
  targetId: string
): Promise<{ targetUserId: string; snapshot: string | null }> {
  if (!(REPORT_TARGET_TYPES as readonly string[]).includes(targetType)) {
    throw new AppError(400, 'INVALID_REPORT_TARGET', 'Unsupported report target type.');
  }
  if (!isObjectIdString(targetId)) {
    throw new AppError(400, 'INVALID_REPORT_TARGET', 'Invalid report target id.');
  }
  const objectId = new Types.ObjectId(targetId);

  if (targetType === 'user' || targetType === 'profile') {
    if (targetId === reporterId) {
      throw new AppError(400, 'INVALID_REPORT_TARGET', 'You cannot report yourself.');
    }
    const user = await UserModel.findById(targetId).select('name username bio').lean();
    if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
    return {
      targetUserId: targetId,
      snapshot: String((user as any).bio || '').slice(0, 1000) || null,
    };
  }

  if (targetType === 'post') {
    const post = await PostModel.findById(objectId).select('userId caption').lean();
    if (!post) throw new AppError(404, 'POST_NOT_FOUND', 'Post not found.');
    return {
      targetUserId: String((post as any).userId),
      snapshot: String((post as any).caption || '').slice(0, 1000) || null,
    };
  }

  if (targetType === 'comment') {
    const comment = await CommentModel.findById(objectId).select('userId text postId').lean();
    if (!comment) throw new AppError(404, 'COMMENT_NOT_FOUND', 'Comment not found.');
    return {
      targetUserId: String((comment as any).userId),
      snapshot: String((comment as any).text || '').slice(0, 1000) || null,
    };
  }

  if (targetType === 'message') {
    const message = await MessageModel.findById(objectId).select('senderId text chatId type').lean();
    if (!message) throw new AppError(404, 'MESSAGE_NOT_FOUND', 'Message not found.');
    const chat = await ChatModel.findById((message as any).chatId).select('participants').lean();
    const participantIds = ((chat as any)?.participants || []).map((id: any) => String(id));
    if (!participantIds.includes(reporterId)) {
      throw new AppError(403, 'FORBIDDEN', 'You can only report messages from your own chats.');
    }
    if (String((message as any).senderId) === reporterId) {
      throw new AppError(400, 'INVALID_REPORT_TARGET', 'You cannot report your own message.');
    }
    return {
      targetUserId: String((message as any).senderId),
      snapshot: String((message as any).text || '').slice(0, 1000) || null,
    };
  }

  // media
  const media = await MediaModel.findById(objectId)
    .select('ownerId chatId scope originalFileName')
    .lean();
  if (!media) throw new AppError(404, 'MEDIA_NOT_FOUND', 'Media not found.');
  if ((media as any).scope === 'chat' && (media as any).chatId) {
    const chat = await ChatModel.findById((media as any).chatId).select('participants').lean();
    const participantIds = ((chat as any)?.participants || []).map((id: any) => String(id));
    if (!participantIds.includes(reporterId)) {
      throw new AppError(403, 'FORBIDDEN', 'You can only report media from your own chats.');
    }
  }
  if (String((media as any).ownerId) === reporterId) {
    throw new AppError(400, 'INVALID_REPORT_TARGET', 'You cannot report your own media.');
  }
  return {
    targetUserId: String((media as any).ownerId),
    snapshot: String((media as any).originalFileName || '').slice(0, 200) || null,
  };
}

export async function createReport(input: {
  reporterId: string;
  targetType: string;
  targetId: string;
  reason: string;
  details?: string | null;
}) {
  if (!(REPORT_REASONS as readonly string[]).includes(input.reason)) {
    throw new AppError(400, 'INVALID_REPORT_REASON', 'Choose a valid report reason.');
  }
  const details = String(input.details ?? '').trim();
  if (details.length > 1000) {
    throw new AppError(400, 'REPORT_DETAILS_TOO_LONG', 'Report details must be 1000 characters or fewer.');
  }
  const resolved = await resolveReportTarget(input.reporterId, input.targetType, input.targetId);
  const doc = {
    reporterId: new Types.ObjectId(input.reporterId),
    targetUserId: new Types.ObjectId(resolved.targetUserId),
    targetType: input.targetType as ReportTargetType,
    targetId: new Types.ObjectId(input.targetId),
    reason: input.reason as ReportReason,
    details,
    contentSnapshot: resolved.snapshot,
  };

  try {
    const report = await ReportModel.create(doc);
    return {
      report: serializeReport(report.toObject()),
      duplicate: false,
    };
  } catch (err: any) {
    if (err?.code === 11000) {
      const existing = await ReportModel.findOne({
        reporterId: doc.reporterId,
        targetType: doc.targetType,
        targetId: doc.targetId,
        status: 'open',
      }).lean();
      if (existing) {
        return { report: serializeReport(existing), duplicate: true };
      }
    }
    throw err;
  }
}

export async function listMyReports(reporterId: string) {
  const rows = await ReportModel.find({ reporterId })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  return rows.map((row: any) => serializeReport(row));
}

// ---------------------------------------------------------------------------
// Blocking (exposed for safety routes)
// ---------------------------------------------------------------------------

export async function listBlockedUsers(userId: string) {
  const blockedIds = await getBlockedUserIds(userId);
  const rows = await BlockModel.find({ blockerId: userId })
    .sort({ createdAt: -1 })
    .select('blockedId createdAt')
    .lean();
  const ids = rows.map((row: any) => new Types.ObjectId(String(row.blockedId)));
  const users = ids.length
    ? await UserModel.find({ _id: { $in: ids } })
        .select('name username avatarUrl accountStatus')
        .lean()
    : [];
  const byId = new Map(users.map((user: any) => [String(user._id), user]));
  return {
    blocked_user_ids: Array.from(blockedIds),
    users: rows
      .map((row: any) => {
        const user: any = byId.get(String(row.blockedId));
        if (!user) return null;
        return {
          id: String(user._id),
          display_name: user.name || '',
          username: user.username || null,
          avatar_url: user.avatarUrl || null,
          blocked_at: toIso(row.createdAt),
        };
      })
      .filter(Boolean),
  };
}

// ---------------------------------------------------------------------------
// Moderation content removal
// ---------------------------------------------------------------------------

async function deleteStorageObjects(objectKeys: string[]) {
  const keys = objectKeys.filter(Boolean);
  if (keys.length === 0) return;
  if (!isSupabaseConfigured) {
    throw new AppError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'Supabase Storage is not configured, so media content cannot be removed.'
    );
  }
  await deleteObjectsFromStorage(keys);
  clearSignedUrlCache();
}

/** Remove the content attached to a report (idempotent). */
export async function removeReportedContent(report: any): Promise<{ removed: boolean; detail: string }> {
  const targetId = new Types.ObjectId(String(report.targetId));
  const targetType = String(report.targetType);

  if (targetType === 'post') {
    const post = await PostModel.findById(targetId).select('mediaIds').lean();
    if (!post) return { removed: false, detail: 'Post already removed.' };
    const mediaIds: any[] = (post as any).mediaIds || [];
    if (mediaIds.length) {
      const mediaDocs = await MediaModel.find({ _id: { $in: mediaIds } }).select('objectKey').lean();
      await deleteStorageObjects(mediaDocs.map((m: any) => String(m.objectKey || '')).filter(Boolean));
      await MediaModel.updateMany(
        { _id: { $in: mediaIds }, status: { $ne: 'deleted' } },
        { $set: { status: 'deleted', completedAt: new Date() } }
      );
    }
    await Promise.all([
      PostLikeModel.deleteMany({ postId: targetId }),
      CommentModel.deleteMany({ postId: targetId }),
      PostModel.deleteOne({ _id: targetId }),
    ]);
    return { removed: true, detail: 'Post and its media were removed.' };
  }

  if (targetType === 'comment') {
    const result = await CommentModel.deleteOne({ _id: targetId });
    return {
      removed: (result.deletedCount ?? 0) > 0,
      detail: (result.deletedCount ?? 0) > 0 ? 'Comment removed.' : 'Comment already removed.',
    };
  }

  if (targetType === 'message') {
    const message = await MessageModel.findById(targetId).select('chatId').lean();
    if (!message) return { removed: false, detail: 'Message already removed.' };
    await MessageModel.deleteOne({ _id: targetId });
    const chat = await ChatModel.findById((message as any).chatId).select('lastMessage').lean();
    if (chat && String((chat as any).lastMessage || '') === String(targetId)) {
      const previous = await MessageModel.findOne({ chatId: (message as any).chatId })
        .sort({ createdAt: -1 })
        .select('_id')
        .lean();
      await ChatModel.updateOne(
        { _id: (message as any).chatId },
        { $set: { lastMessage: previous ? (previous as any)._id : null } }
      );
    }
    return { removed: true, detail: 'Message removed.' };
  }

  if (targetType === 'media') {
    const media = await MediaModel.findById(targetId).select('objectKey status').lean();
    if (!media) return { removed: false, detail: 'Media already removed.' };
    if ((media as any).status !== 'deleted') {
      await deleteStorageObjects([String((media as any).objectKey || '')]);
      await MediaModel.updateOne(
        { _id: targetId },
        { $set: { status: 'deleted', completedAt: new Date() } }
      );
    }
    return { removed: true, detail: 'Media removed.' };
  }

  if (targetType === 'user' || targetType === 'profile') {
    const result = await UserModel.updateOne(
      { _id: targetId },
      { $set: { bio: '', location: '' } }
    );
    return {
      removed: (result.modifiedCount ?? 0) > 0,
      detail: 'Profile bio and location were cleared.',
    };
  }

  return { removed: false, detail: 'Unsupported target type.' };
}

// ---------------------------------------------------------------------------
// Admin moderation queue + audit
// ---------------------------------------------------------------------------

export async function adminListReports(opts: {
  status?: string;
  page: number;
  limit: number;
}) {
  const filter: Record<string, any> = {};
  if (opts.status && ['open', 'resolved', 'dismissed'].includes(opts.status)) {
    filter.status = opts.status;
  }
  const page = Math.max(1, opts.page);
  const limit = Math.min(50, Math.max(1, opts.limit));
  const [rows, total, openCount, bannedCount, suspendedCount] = await Promise.all([
    ReportModel.find(filter)
      .sort({ status: 1, createdAt: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    ReportModel.countDocuments(filter),
    ReportModel.countDocuments({ status: 'open' }),
    UserModel.countDocuments({ accountStatus: 'banned' }),
    UserModel.countDocuments({ accountStatus: 'suspended' }),
  ]);

  const userIds = Array.from(
    new Set(rows.flatMap((row: any) => [String(row.reporterId), String(row.targetUserId)]))
  );
  const users = userIds.length
    ? await UserModel.find({ _id: { $in: userIds } })
        .select('name username email accountStatus dateOfBirth onboarded suspendedUntil')
        .lean()
    : [];
  const userById = new Map(users.map((user: any) => [String(user._id), user]));

  const targetUserIds = Array.from(new Set(rows.map((row: any) => new Types.ObjectId(String(row.targetUserId)))));
  const [openByUser, upheldByUser, actionByUser] = targetUserIds.length
    ? await Promise.all([
        ReportModel.aggregate([
          { $match: { targetUserId: { $in: targetUserIds }, status: 'open' } },
          { $group: { _id: '$targetUserId', count: { $sum: 1 } } },
        ]),
        ReportModel.aggregate([
          {
            $match: {
              targetUserId: { $in: targetUserIds },
              status: 'resolved',
              resolutionAction: { $in: ['remove_content', 'warn', 'suspend', 'ban'] },
            },
          },
          { $group: { _id: '$targetUserId', count: { $sum: 1 } } },
        ]),
        ModerationActionModel.aggregate([
          {
            $match: {
              targetUserId: { $in: targetUserIds.map(String) },
              action: { $in: ['remove_content', 'warn_user', 'suspend_user', 'ban_user'] },
            },
          },
          { $group: { _id: '$targetUserId', count: { $sum: 1 } } },
        ]),
      ])
    : [[], [], []];
  const openMap = new Map(openByUser.map((r: any) => [String(r._id), Number(r.count || 0)]));
  const upheldMap = new Map(upheldByUser.map((r: any) => [String(r._id), Number(r.count || 0)]));
  const actionMap = new Map(actionByUser.map((r: any) => [String(r._id), Number(r.count || 0)]));

  const reports = rows.map((row: any) => {
    const reporter: any = userById.get(String(row.reporterId));
    const target: any = userById.get(String(row.targetUserId));
    const targetUserId = String(row.targetUserId);
    const offenses = Math.max(upheldMap.get(targetUserId) || 0, actionMap.get(targetUserId) || 0);
    return serializeReport(row, {
      reporter: reporter
        ? {
            id: String(reporter._id),
            display_name: reporter.name || '',
            username: reporter.username || null,
            email: reporter.email || '',
          }
        : null,
      target_user: target
        ? {
            id: String(target._id),
            display_name: target.name || '',
            username: target.username || null,
            email: target.email || '',
            account_status: effectiveAccountStatus(target as any),
            suspended_until: toIso(target.suspendedUntil),
            onboarding_complete: Boolean(target.onboarded),
          }
        : null,
      open_reports: openMap.get(targetUserId) || 0,
      upheld_reports: offenses,
      repeat_offender: offenses >= REPEAT_OFFENDER_THRESHOLD,
    });
  });

  return {
    reports,
    stats: {
      open_reports: openCount,
      banned_users: bannedCount,
      suspended_users: suspendedCount,
      repeat_offender_threshold: REPEAT_OFFENDER_THRESHOLD,
    },
    pagination: buildPagination(total, { page, limit }),
  };
}

async function recordAudit(input: {
  adminId: string;
  action: string;
  reportId?: string | null;
  targetType: string;
  targetId: string;
  targetUserId?: string | null;
  reason?: string | null;
  metadata?: Record<string, any> | null;
}) {
  return ModerationActionModel.create({
    adminId: input.adminId,
    action: input.action as any,
    reportId: input.reportId && isObjectIdString(input.reportId) ? new Types.ObjectId(input.reportId) : null,
    targetType: input.targetType,
    targetId: input.targetId,
    targetUserId: input.targetUserId || null,
    reason: input.reason || null,
    metadata: input.metadata || null,
  });
}

export async function adminListModerationActions(opts: { page: number; limit: number }) {
  const page = Math.max(1, opts.page);
  const limit = Math.min(100, Math.max(1, opts.limit));
  const [rows, total] = await Promise.all([
    ModerationActionModel.find()
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    ModerationActionModel.countDocuments(),
  ]);
  return {
    actions: rows.map((row: any) => ({
      id: String(row._id),
      admin_id: row.adminId,
      action: row.action,
      report_id: row.reportId ? String(row.reportId) : null,
      target_type: row.targetType,
      target_id: row.targetId,
      target_user_id: row.targetUserId ?? null,
      reason: row.reason ?? null,
      metadata: row.metadata ?? null,
      created_at: toIso(row.createdAt),
    })),
    pagination: buildPagination(total, { page, limit }),
  };
}

function sanitizeNote(value: unknown): string {
  return String(value ?? '').trim().slice(0, 500);
}

export async function adminResolveReport(input: {
  reportId: string;
  adminId: string;
  action: string;
  note?: string | null;
  suspendDays?: number | null;
  removeContent?: boolean | null;
}) {
  if (!isObjectIdString(input.reportId)) {
    throw new AppError(400, 'INVALID_REPORT_ID', 'Invalid report id.');
  }
  if (!(REPORT_ACTIONS as readonly string[]).includes(input.action)) {
    throw new AppError(400, 'INVALID_MODERATION_ACTION', 'Choose a valid moderation action.');
  }
  const report = await ReportModel.findById(input.reportId);
  if (!report) {
    throw new AppError(404, 'REPORT_NOT_FOUND', 'Report not found.');
  }
  if (report.status !== 'open') {
    throw new AppError(409, 'REPORT_ALREADY_REVIEWED', 'This report has already been reviewed.');
  }
  const note = sanitizeNote(input.note);
  const targetUserId = String(report.targetUserId);
  const target = await UserModel.findById(targetUserId)
    .select('name email accountStatus suspendedUntil tokenVersion')
    .lean();
  if (!target) {
    throw new AppError(404, 'USER_NOT_FOUND', 'The reported account no longer exists.');
  }

  let removalDetail: string | null = null;
  const shouldRemove = input.action === 'remove_content' || Boolean(input.removeContent);
  if (shouldRemove) {
    const removed = await removeReportedContent(report.toObject());
    removalDetail = removed.detail;
    if (removed.removed) {
      report.contentRemoved = true;
      await recordAudit({
        adminId: input.adminId,
        action: 'remove_content',
        reportId: String(report._id),
        targetType: String(report.targetType),
        targetId: String(report.targetId),
        targetUserId,
        reason: note || 'Removed after report review',
        metadata: { detail: removed.detail },
      });
    }
  }

  let auditAction: string;
  let notifiedTitle = 'Report reviewed';
  let notifiedBody = 'Thanks for reporting. Our moderation team reviewed your report.';
  let targetTitle = 'Community Guidelines notice';
  let targetBody = '';

  if (input.action === 'dismiss') {
    report.status = 'dismissed';
    report.resolutionAction = 'dismiss';
    auditAction = 'dismiss_report';
    notifiedBody = 'Thanks for your report. After review, we did not find a Community Guidelines violation for this content.';
  } else if (input.action === 'remove_content') {
    report.status = 'resolved';
    report.resolutionAction = 'remove_content';
    auditAction = 'resolve_report';
    notifiedBody = 'Thanks for your report. The reported content was removed for violating our Community Guidelines.';
    targetTitle = 'Content removed';
    targetBody = 'Content on your account was removed because it violated our Community Guidelines.';
  } else if (input.action === 'warn') {
    report.status = 'resolved';
    report.resolutionAction = 'warn';
    auditAction = 'warn_user';
    notifiedBody = 'Thanks for your report. We issued a warning to the reported member.';
    targetBody = 'You received a warning because your activity violated our Community Guidelines. Further violations can lead to suspension or a permanent ban.';
  } else if (input.action === 'suspend') {
    const rawDays = Number(input.suspendDays ?? 7);
    const days = Number.isFinite(rawDays) ? Math.min(365, Math.max(1, Math.round(rawDays))) : 7;
    const until = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    await UserModel.updateOne(
      { _id: report.targetUserId },
      {
        $set: {
          accountStatus: 'suspended',
          suspendedUntil: until,
          statusReason: note || 'Community Guidelines violation',
          statusChangedAt: new Date(),
          statusChangedBy: input.adminId,
        },
        $inc: { tokenVersion: 1 },
      }
    );
    disconnectUserSockets(targetUserId);
    report.status = 'resolved';
    report.resolutionAction = 'suspend';
    auditAction = 'suspend_user';
    notifiedBody = 'Thanks for your report. The reported account was suspended for violating our Community Guidelines.';
    targetTitle = 'Account suspended';
    targetBody = `Your account was suspended for ${days} day${days === 1 ? '' : 's'} for violating our Community Guidelines.`;
    await recordAudit({
      adminId: input.adminId,
      action: 'suspend_user',
      reportId: String(report._id),
      targetType: 'user',
      targetId: targetUserId,
      targetUserId,
      reason: note || 'Community Guidelines violation',
      metadata: { suspend_days: days, suspended_until: until.toISOString() },
    });
  } else {
    // ban
    await UserModel.updateOne(
      { _id: report.targetUserId },
      {
        $set: {
          accountStatus: 'banned',
          suspendedUntil: null,
          statusReason: note || 'Community Guidelines violation',
          statusChangedAt: new Date(),
          statusChangedBy: input.adminId,
        },
        $inc: { tokenVersion: 1 },
      }
    );
    disconnectUserSockets(targetUserId);
    report.status = 'resolved';
    report.resolutionAction = 'ban';
    auditAction = 'ban_user';
    notifiedBody = 'Thanks for your report. The reported account was permanently banned for violating our Community Guidelines.';
    targetTitle = 'Account banned';
    targetBody = 'Your account was permanently banned for violating our Community Guidelines.';
    await recordAudit({
      adminId: input.adminId,
      action: 'ban_user',
      reportId: String(report._id),
      targetType: 'user',
      targetId: targetUserId,
      targetUserId,
      reason: note || 'Community Guidelines violation',
      metadata: null,
    });
  }

  report.reviewedBy = input.adminId;
  report.reviewedAt = new Date();
  report.resolutionNote = note || null;
  await report.save();

  await recordAudit({
    adminId: input.adminId,
    action: auditAction,
    reportId: String(report._id),
    targetType: String(report.targetType),
    targetId: String(report.targetId),
    targetUserId,
    reason: note || null,
    metadata: removalDetail ? { removal: removalDetail } : null,
  });

  await Promise.allSettled([
    createNotification({
      recipientType: 'user',
      recipientId: String(report.reporterId),
      type: 'report_reviewed',
      title: notifiedTitle,
      body: notifiedBody,
      referenceId: String(report._id),
    }),
    targetBody
      ? createNotification({
          recipientType: 'user',
          recipientId: targetUserId,
          type: 'moderation_action',
          title: targetTitle,
          body: targetBody,
          referenceId: String(report._id),
        })
      : Promise.resolve(),
  ]);

  const updated = await ReportModel.findById(report._id).lean();
  return {
    report: serializeReport(updated),
    removal: removalDetail,
  };
}

export async function adminSetUserStatus(input: {
  userId: string;
  adminId: string;
  status: 'active' | 'suspended' | 'banned';
  reason?: string | null;
  suspendDays?: number | null;
}) {
  if (!isObjectIdString(input.userId)) {
    throw new AppError(400, 'INVALID_USER_ID', 'Invalid user id.');
  }
  if (!['active', 'suspended', 'banned'].includes(input.status)) {
    throw new AppError(400, 'INVALID_ACCOUNT_STATUS', 'Choose active, suspended or banned.');
  }
  const user = await UserModel.findById(input.userId)
    .select('name email accountStatus suspendedUntil')
    .lean();
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');

  const reason = sanitizeNote(input.reason);
  const update: Record<string, any> = {
    accountStatus: input.status,
    statusReason: input.status === 'active' ? null : reason || 'Community Guidelines violation',
    statusChangedAt: new Date(),
    statusChangedBy: input.adminId,
    suspendedUntil: null,
  };
  let auditAction = 'set_active';

  if (input.status === 'suspended') {
    const rawDays = Number(input.suspendDays ?? 7);
    const days = Number.isFinite(rawDays) ? Math.min(365, Math.max(1, Math.round(rawDays))) : 7;
    update.suspendedUntil = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    auditAction = 'suspend_user';
    await recordAudit({
      adminId: input.adminId,
      action: auditAction,
      targetType: 'user',
      targetId: input.userId,
      targetUserId: input.userId,
      reason: reason || 'Community Guidelines violation',
      metadata: { suspend_days: days, suspended_until: update.suspendedUntil.toISOString() },
    });
  } else if (input.status === 'banned') {
    auditAction = 'ban_user';
    await recordAudit({
      adminId: input.adminId,
      action: auditAction,
      targetType: 'user',
      targetId: input.userId,
      targetUserId: input.userId,
      reason: reason || 'Community Guidelines violation',
      metadata: null,
    });
  } else {
    auditAction = 'set_active';
    await recordAudit({
      adminId: input.adminId,
      action: auditAction,
      targetType: 'user',
      targetId: input.userId,
      targetUserId: input.userId,
      reason: reason || 'Account restored',
      metadata: null,
    });
  }

  await UserModel.updateOne({ _id: input.userId }, { $set: update, $inc: { tokenVersion: 1 } });
  disconnectUserSockets(input.userId);

  if (input.status !== 'active') {
    await createNotification({
      recipientType: 'user',
      recipientId: input.userId,
      type: 'moderation_action',
      title: input.status === 'banned' ? 'Account banned' : 'Account suspended',
      body:
        input.status === 'banned'
          ? 'Your account was permanently banned for violating our Community Guidelines.'
          : `Your account was suspended for violating our Community Guidelines.${reason ? ` Reason: ${reason}` : ''}`,
      referenceId: null,
    }).catch(() => {});
  }

  return {
    user: {
      id: input.userId,
      account_status: input.status,
      suspended_until: update.suspendedUntil ? toIso(update.suspendedUntil) : null,
      reason: update.statusReason,
    },
  };
}

/** Exported for tests / callers that need to check block state. */
export async function getBlockedIdsForUser(userId: string): Promise<Set<string>> {
  return getBlockedUserIds(userId);
}

export { getEligibleTargetUser };
