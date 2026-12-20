import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

const followSchema = new Schema(
  {
    followerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    followingId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

// One follow edge per pair, enforced by the database.
followSchema.index({ followerId: 1, followingId: 1 }, { unique: true });
followSchema.index({ followingId: 1, createdAt: -1 });
followSchema.index({ followerId: 1, createdAt: -1 });

export type Follow = InferSchemaType<typeof followSchema>;
export type FollowDocument = HydratedDocument<Follow>;

export const FollowModel = model('Follow', followSchema);
