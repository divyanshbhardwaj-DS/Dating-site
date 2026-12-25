import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

const subscriptionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    planId: { type: String, ref: 'Plan', required: true },
    paymentOrderRef: { type: String, default: null },
    status: {
      type: String,
      enum: ['active', 'cancelled', 'expired'],
      default: 'active',
    },
    startedAt: { type: Date, required: true },
    currentPeriodEnd: { type: Date, required: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

subscriptionSchema.index({ userId: 1, status: 1 });
subscriptionSchema.index(
  { paymentOrderRef: 1 },
  { unique: true, partialFilterExpression: { paymentOrderRef: { $type: 'string' } } }
);

export type Subscription = InferSchemaType<typeof subscriptionSchema>;
export type SubscriptionDocument = HydratedDocument<Subscription>;

export const SubscriptionModel = model('Subscription', subscriptionSchema);
