import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

const purchaseSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    planId: { type: String, ref: 'Plan', required: true },
    coins: { type: Number, required: true },
    amountCents: { type: Number, required: true },
    paymentOrderRef: { type: String, default: null },
    status: { type: String, enum: ['paid', 'pending', 'failed'], default: 'paid' },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

purchaseSchema.index({ userId: 1, createdAt: -1 });
purchaseSchema.index(
  { paymentOrderRef: 1 },
  { unique: true, partialFilterExpression: { paymentOrderRef: { $type: 'string' } } }
);

export type Purchase = InferSchemaType<typeof purchaseSchema>;
export type PurchaseDocument = HydratedDocument<Purchase>;

export const PurchaseModel = model('Purchase', purchaseSchema);
