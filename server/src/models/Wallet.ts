import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

const walletSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    // Chargebacks can create a coin debt when provisionally credited coins
    // have already been spent. New purchases remain blocked until it is repaid.
    balance: { type: Number, default: 0 },
    paymentCreditRefs: { type: [String], default: [] },
    paymentReversalRefs: { type: [String], default: [] },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export type Wallet = InferSchemaType<typeof walletSchema>;
export type WalletDocument = HydratedDocument<Wallet>;

export const WalletModel = model('Wallet', walletSchema);
