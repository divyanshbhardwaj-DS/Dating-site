import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

export type MessageTypeValue =
  | 'text'
  | 'gift'
  | 'image'
  | 'video'
  | 'audio'
  | 'voice'
  | 'document';

const messageSchema = new Schema(
  {
    chatId: { type: Schema.Types.ObjectId, ref: 'Chat', required: true },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: {
      type: String,
      enum: ['text', 'gift', 'image', 'video', 'audio', 'voice', 'document'],
      required: true,
      default: 'text',
    },
    text: { type: String, default: '', maxlength: 2000 },
    mediaId: { type: Schema.Types.ObjectId, ref: 'Media', default: null },
    readBy: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },

    // Gift message fields (existing coin/gift feature).
    giftId: { type: String, default: null },
    giftName: { type: String, default: null },
    giftEmoji: { type: String, default: null },
    coinCost: { type: Number, default: 0 },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

// Chat history lookup, sender lookups and timestamp ordering.
messageSchema.index({ chatId: 1, createdAt: 1 });
messageSchema.index({ chatId: 1, senderId: 1 });
messageSchema.index({ chatId: 1, senderId: 1, readBy: 1 });
messageSchema.index({ type: 1, createdAt: -1 });
messageSchema.index({ createdAt: -1 });
messageSchema.index({ mediaId: 1 });

export type Message = InferSchemaType<typeof messageSchema>;
export type MessageDocument = HydratedDocument<Message>;

export const MessageModel = model('Message', messageSchema);
