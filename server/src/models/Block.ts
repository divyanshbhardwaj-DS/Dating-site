import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

const blockSchema = new Schema(
  {
    blockerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    blockedId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
);

blockSchema.index({ blockerId: 1, blockedId: 1 }, { unique: true });
blockSchema.index({ blockedId: 1, blockerId: 1 });

export type Block = InferSchemaType<typeof blockSchema>;
export type BlockDocument = HydratedDocument<Block>;
export const BlockModel = model('Block', blockSchema);
