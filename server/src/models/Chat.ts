import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

const chatSchema = new Schema(
  {
    participants: {
      type: [{ type: Schema.Types.ObjectId, ref: 'User', required: true }],
      required: true,
      validate: {
        validator: (value: unknown[]) => Array.isArray(value) && value.length === 2,
        message: 'A chat must have exactly two participants.',
      },
    },
    // Deterministic sorted pair key so a 1:1 chat can never be duplicated.
    pairKey: { type: String, required: true, unique: true, select: false },
    lastMessage: { type: Schema.Types.ObjectId, ref: 'Message', default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

chatSchema.index({ participants: 1 });

export type Chat = InferSchemaType<typeof chatSchema>;
export type ChatDocument = HydratedDocument<Chat>;

export const ChatModel = model('Chat', chatSchema);
