import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

const giftSchema = new Schema(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true },
    emoji: { type: String, required: true },
    coinCost: { type: Number, required: true, min: 1 },
    sortOrder: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  {
    versionKey: false,
  }
);

export type Gift = InferSchemaType<typeof giftSchema>;
export type GiftDocument = HydratedDocument<Gift>;

export const GiftModel = model('Gift', giftSchema);
