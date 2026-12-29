import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

export const REPORT_TARGET_TYPES = ['user', 'profile', 'post', 'comment', 'message', 'media'] as const;
export const REPORT_REASONS = [
  'harassment',
  'sexual_content',
  'minor_safety',
  'compensated_dating',
  'spam',
  'scam',
  'impersonation',
  'violence',
  'other',
] as const;
export const REPORT_ACTIONS = ['dismiss', 'remove_content', 'warn', 'suspend', 'ban'] as const;

const reportSchema = new Schema(
  {
    reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    /** The account being reported (for content reports this is the content owner/target). */
    targetUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    targetType: { type: String, enum: REPORT_TARGET_TYPES, required: true },
    /** For 'user'/'profile' this equals targetUserId; otherwise it is the content id. */
    targetId: { type: Schema.Types.ObjectId, required: true },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    details: { type: String, default: '', maxlength: 1000 },
    /** Small snapshot of the reported content for moderator review (text only). */
    contentSnapshot: { type: String, default: null, maxlength: 1000 },
    status: { type: String, enum: ['open', 'resolved', 'dismissed'], default: 'open', index: true },
    reviewedBy: { type: String, default: null, maxlength: 128 },
    reviewedAt: { type: Date, default: null },
    resolutionAction: { type: String, enum: [...REPORT_ACTIONS, null], default: null },
    resolutionNote: { type: String, default: null, maxlength: 500 },
    contentRemoved: { type: Boolean, default: false },
  },
  { timestamps: true, versionKey: false }
);

reportSchema.index({ status: 1, createdAt: -1 });
reportSchema.index({ targetUserId: 1, createdAt: -1 });
// Prevent a reporter from flooding duplicate open reports for the same target.
reportSchema.index(
  { reporterId: 1, targetType: 1, targetId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'open' },
  }
);

export type Report = InferSchemaType<typeof reportSchema>;
export type ReportDocument = HydratedDocument<Report>;
export const ReportModel = model('Report', reportSchema);
