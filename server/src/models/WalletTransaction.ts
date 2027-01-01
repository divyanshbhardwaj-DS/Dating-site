import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

const walletTransactionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    amount: { type: Number, required: true },
    kind: {
      type: String,
      required: true,
      enum: ['signup_bonus', 'topup', 'subscription', 'gift_sent', 'gift_received', 'refund', 'payment_reversal'],
    },
    referenceId: { type: String, default: null },
    description: { type: String, default: null },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

walletTransactionSchema.index({ userId: 1, createdAt: -1 });
walletTransactionSchema.index({ referenceId: 1, kind: 1 });
walletTransactionSchema.index(
  { kind: 1, referenceId: 1 },
  { unique: true, partialFilterExpression: { kind: 'payment_reversal', referenceId: { $type: 'string' } } }
);

export type WalletTransaction = InferSchemaType<typeof walletTransactionSchema>;
export type WalletTransactionDocument = HydratedDocument<WalletTransaction>;

export const WalletTransactionModel = model('WalletTransaction', walletTransactionSchema);
