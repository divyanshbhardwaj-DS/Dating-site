import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

const profileLikeSchema = new Schema(
  {
    likerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    targetId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    // Female members automatically greet someone who likes their profile.
    autoMessageSent: { type: Boolean, default: false },
    autoMessageChatId: { type: Schema.Types.ObjectId, ref: 'Chat', default: null },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

// One like edge per pair, so repeated likes never spam automatic messages.
profileLikeSchema.index({ likerId: 1, targetId: 1 }, { unique: true });
profileLikeSchema.index({ targetId: 1, createdAt: -1 });
profileLikeSchema.index({ likerId: 1, createdAt: -1 });

export type ProfileLike = InferSchemaType<typeof profileLikeSchema>;
export type ProfileLikeDocument = HydratedDocument<ProfileLike>;

export const ProfileLikeModel = model('ProfileLike', profileLikeSchema);
