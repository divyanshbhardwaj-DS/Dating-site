import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

const postLikeSchema = new Schema(
  {
    postId: { type: Schema.Types.ObjectId, ref: 'Post', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

postLikeSchema.index({ postId: 1, userId: 1 }, { unique: true });
postLikeSchema.index({ postId: 1, createdAt: -1 });
postLikeSchema.index({ userId: 1, createdAt: -1 });

export type PostLike = InferSchemaType<typeof postLikeSchema>;
export type PostLikeDocument = HydratedDocument<PostLike>;

export const PostLikeModel = model('PostLike', postLikeSchema);
