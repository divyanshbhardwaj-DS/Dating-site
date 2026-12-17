import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

const walletSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    balance: { type: Number, default: 0, min: 0 },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export type Wallet = InferSchemaType<typeof walletSchema>;
export type WalletDocument = HydratedDocument<Wallet>;

export const WalletModel = model('Wallet', walletSchema);
