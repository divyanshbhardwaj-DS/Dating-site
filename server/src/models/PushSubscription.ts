import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

const pushSubscriptionSchema = new Schema(
  {
    userId: { type: String, required: true, maxlength: 128 },
    endpoint: { type: String, required: true, maxlength: 2048, unique: true },
    expirationTime: { type: Number, default: null },
    keys: {
      p256dh: { type: String, required: true, maxlength: 256 },
      auth: { type: String, required: true, maxlength: 128 },
    },
  },
  { timestamps: true, versionKey: false }
);

pushSubscriptionSchema.index({ userId: 1, createdAt: -1 });

export type PushSubscription = InferSchemaType<typeof pushSubscriptionSchema>;
export type PushSubscriptionDocument = HydratedDocument<PushSubscription>;
export const PushSubscriptionModel = model('PushSubscription', pushSubscriptionSchema);
