import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

export const MODERATION_ACTIONS = [
  'dismiss_report',
  'remove_content',
  'warn_user',
  'suspend_user',
  'unsuspend_user',
  'ban_user',
  'unban_user',
  'set_active',
  'resolve_report',
] as const;

/** Append-only admin audit trail for every moderation decision. */
const moderationActionSchema = new Schema(
  {
    adminId: { type: String, required: true, maxlength: 128 },
    action: { type: String, enum: MODERATION_ACTIONS, required: true },
    reportId: { type: Schema.Types.ObjectId, ref: 'Report', default: null },
    targetType: { type: String, required: true, maxlength: 32 },
    targetId: { type: String, required: true, maxlength: 128 },
    targetUserId: { type: String, default: null, maxlength: 128, index: true },
    reason: { type: String, default: null, maxlength: 500 },
    metadata: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
);

moderationActionSchema.index({ createdAt: -1 });
moderationActionSchema.index({ targetUserId: 1, createdAt: -1 });

export type ModerationAction = InferSchemaType<typeof moderationActionSchema>;
export type ModerationActionDocument = HydratedDocument<ModerationAction>;
export const ModerationActionModel = model('ModerationAction', moderationActionSchema);
