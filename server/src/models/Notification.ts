import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

const notificationSchema = new Schema(
  {
    recipientType: { type: String, enum: ['user', 'admin'], required: true },
    recipientId: { type: String, required: true, maxlength: 128 },
    type: { type: String, required: true, maxlength: 64 },
    title: { type: String, required: true, maxlength: 160 },
    body: { type: String, required: true, maxlength: 500 },
    referenceId: { type: String, default: null, maxlength: 128 },
    readAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

notificationSchema.index({ recipientType: 1, recipientId: 1, createdAt: -1 });

export type Notification = InferSchemaType<typeof notificationSchema>;
export type NotificationDocument = HydratedDocument<Notification>;
export const NotificationModel = model('Notification', notificationSchema);
