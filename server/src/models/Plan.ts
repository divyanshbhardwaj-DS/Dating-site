import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

const planSchema = new Schema(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true },
    description: { type: String, default: null },
    coins: { type: Number, required: true, min: 1 },
    bonusCoins: { type: Number, default: 0, min: 0 },
    priceCents: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'usd' },
    interval: {
      type: String,
      enum: ['one_time', 'weekly', 'monthly'],
      required: true,
    },
    active: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  {
    versionKey: false,
  }
);

export type Plan = InferSchemaType<typeof planSchema>;
export type PlanDocument = HydratedDocument<Plan>;

export const PlanModel = model('Plan', planSchema);
