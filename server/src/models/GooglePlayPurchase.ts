import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

/**
 * Google Play Billing purchase state. One document per Google purchaseToken,
 * which is the primary idempotency key: a token can never be credited twice
 * for the same Google order / billing period.
 */
const googlePlayPurchaseSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    packageName: { type: String, required: true, maxlength: 128 },
    planId: { type: String, ref: 'Plan', required: true },
    productId: { type: String, required: true, maxlength: 128 },
    productType: { type: String, enum: ['inapp', 'subs'], required: true },
    purchaseToken: { type: String, required: true, unique: true, maxlength: 4096 },
    orderId: { type: String, default: null, maxlength: 256 },
    /** Latest order id whose coins were credited (subscription renewals change it). */
    lastCreditedOrderId: { type: String, default: null, maxlength: 256 },
    purchaseTime: { type: Date, default: null },
    /** Raw Google purchaseState: 0 purchased, 1 canceled, 2 pending. */
    purchaseState: { type: Number, default: null },
    status: {
      type: String,
      enum: ['pending', 'active', 'consumed', 'canceled', 'expired', 'refunded', 'revoked', 'failed'],
      default: 'pending',
      index: true,
    },
    acknowledged: { type: Boolean, default: false },
    consumed: { type: Boolean, default: false },
    coinsCredited: { type: Number, default: 0 },
    creditedAt: { type: Date, default: null },
    /** Atomic claim gate: set once before crediting to guarantee exactly-once credit. */
    creditClaimedAt: { type: Date, default: null },
    expiryTime: { type: Date, default: null },
    autoRenewing: { type: Boolean, default: false },
    lastSyncedAt: { type: Date, default: null },
    lastError: { type: String, default: null, maxlength: 500 },
    refundedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

googlePlayPurchaseSchema.index({ userId: 1, createdAt: -1 });
googlePlayPurchaseSchema.index({ orderId: 1 }, { sparse: true });

export type GooglePlayPurchase = InferSchemaType<typeof googlePlayPurchaseSchema>;
export type GooglePlayPurchaseDocument = HydratedDocument<GooglePlayPurchase>;
export const GooglePlayPurchaseModel = model('GooglePlayPurchase', googlePlayPurchaseSchema);
