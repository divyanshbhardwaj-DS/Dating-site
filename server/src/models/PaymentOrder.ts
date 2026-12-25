import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

/**
 * A manual UPI payment order for a coin package.
 *
 * Lifecycle: pending -> provisional -> verified | rejected, with expired
 * orders still accepting late payment proof. Screenshot submission grants a
 * provisional credit that an admin can confirm or reverse after reconciliation.
 */
const paymentOrderSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    planId: { type: String, ref: 'Plan', required: true },
    /** Snapshot of the package at order creation (price is never trusted from the client). */
    planName: { type: String, required: true },
    interval: { type: String, enum: ['one_time', 'weekly', 'monthly'], required: true },
    coins: { type: Number, required: true, min: 1 },
    amountCents: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'inr' },
    /** Unique customer-facing reference embedded in the UPI URI (tn parameter). */
    orderRef: { type: String, required: true, unique: true },
    status: {
      type: String,
      enum: ['pending', 'provisional', 'verified', 'rejected', 'expired'],
      default: 'pending',
    },
    /** UTR / transaction reference submitted by the user. Not proof of payment. */
    utr: { type: String, default: null, maxlength: 64 },
    utrSubmittedAt: { type: Date, default: null },
    paymentProofMediaId: { type: Schema.Types.ObjectId, ref: 'Media', default: null },
    proofSubmittedAt: { type: Date, default: null },
    /** Audit copy of the UTR kept after a rejection (clearing `utr` frees its unique index). */
    rejectedUtr: { type: String, default: null, maxlength: 64 },
    upiUri: { type: String, default: null },
    qrDataUrl: { type: String, default: null },
    upiVpa: { type: String, default: null },
    upiPayeeName: { type: String, default: null },
    expiresAt: { type: Date, required: true },
    reviewedAt: { type: Date, default: null },
    /** Admin panel ID from the server env (ADMIN_ID), not a user account. */
    reviewedBy: { type: String, default: null },
    rejectReason: { type: String, default: null, maxlength: 300 },
    reversedAt: { type: Date, default: null },
    /** Set atomically (null -> date) before crediting: exactly-once gate. */
    creditedAt: { type: Date, default: null },
    creditedBy: { type: String, default: null },
    /** Recovery gate for completing a credit that crashed between claim and wallet write. */
    retryClaimedAt: { type: Date, default: null },
    retryClaimedBy: { type: String, default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

paymentOrderSchema.index({ userId: 1, createdAt: -1 });
paymentOrderSchema.index({ status: 1, createdAt: -1 });
// A UTR can only ever be attached to one open order at a time. Rejections move
// the value to `rejectedUtr`, freeing it for legitimate resubmission.
paymentOrderSchema.index(
  { utr: 1 },
  { unique: true, partialFilterExpression: { utr: { $type: 'string' } } }
);

export type PaymentOrder = InferSchemaType<typeof paymentOrderSchema>;
export type PaymentOrderDocument = HydratedDocument<PaymentOrder>;

export const PaymentOrderModel = model('PaymentOrder', paymentOrderSchema);
