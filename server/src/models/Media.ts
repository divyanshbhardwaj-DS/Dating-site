import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

export type MediaScopeValue = 'profile' | 'gallery' | 'cover' | 'post' | 'chat' | 'payment';
export type MediaTypeValue = 'image' | 'video' | 'audio' | 'voice' | 'document';
export type MediaStatusValue = 'pending' | 'ready' | 'deleted';

const mediaSchema = new Schema(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    chatId: { type: Schema.Types.ObjectId, ref: 'Chat', default: null },
    bucket: { type: String, required: true },
    objectKey: { type: String, required: true, unique: true },
    originalFileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    fileSize: { type: Number, required: true, min: 0 },
    mediaType: {
      type: String,
      enum: ['image', 'video', 'audio', 'voice', 'document'],
      required: true,
    },
    scope: {
      type: String,
      enum: ['profile', 'gallery', 'cover', 'post', 'chat', 'payment'],
      required: true,
    },
    durationMs: { type: Number, default: null },
    status: {
      type: String,
      enum: ['pending', 'ready', 'deleted'],
      default: 'pending',
    },
    completedAt: { type: Date, default: null },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

mediaSchema.index({ ownerId: 1, createdAt: -1 });
mediaSchema.index({ chatId: 1, createdAt: -1 });
mediaSchema.index({ status: 1, createdAt: 1 });

export type Media = InferSchemaType<typeof mediaSchema>;
export type MediaDocument = HydratedDocument<Media, {}, { versionKey: false }>;

export const MediaModel = model('Media', mediaSchema);
