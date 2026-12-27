import { NotificationModel } from '../models/Notification.js';
import { emitToUser } from '../sockets/io.js';
import { sendPushToUser } from './push.service.js';

function serialize(notification: any) {
  return {
    id: String(notification._id),
    type: String(notification.type),
    title: String(notification.title),
    body: String(notification.body),
    reference_id: notification.referenceId ? String(notification.referenceId) : null,
    read_at: notification.readAt ? new Date(notification.readAt).toISOString() : null,
    created_at: notification.createdAt ? new Date(notification.createdAt).toISOString() : new Date().toISOString(),
  };
}

export async function createNotification(input: {
  recipientType: 'user' | 'admin';
  recipientId: string;
  type: string;
  title: string;
  body: string;
  referenceId?: string | null;
}) {
  const notification = await NotificationModel.create({
    recipientType: input.recipientType,
    recipientId: String(input.recipientId),
    type: input.type,
    title: input.title.slice(0, 160),
    body: input.body.slice(0, 500),
    referenceId: input.referenceId || null,
  });
  const result = serialize(notification);
  if (input.recipientType === 'user') {
    emitToUser(input.recipientId, 'notification:new', { notification: result });
    if (input.type === 'chat_message') {
      void sendPushToUser(input.recipientId, {
        title: result.title,
        body: result.body,
        url: result.reference_id ? `/chat/${result.reference_id}` : '/chat',
        tag: result.reference_id ? `chat-${result.reference_id}` : result.id,
      }).catch((error: any) => {
        console.error('[PUSH] Could not send chat notification:', error?.message || error);
      });
    }
  }
  return result;
}

export async function notifyAdmin(input: {
  type: string;
  title: string;
  body: string;
  referenceId?: string | null;
}) {
  const adminId = String(process.env.ADMIN_ID || '').trim();
  if (!adminId) return null;
  return createNotification({ ...input, recipientType: 'admin', recipientId: adminId });
}

export async function listNotifications(recipientType: 'user' | 'admin', recipientId: string) {
  const notifications = await NotificationModel.find({ recipientType, recipientId })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  return notifications.map(serialize);
}

export async function markNotificationRead(
  recipientType: 'user' | 'admin',
  recipientId: string,
  notificationId: string
) {
  const result = await NotificationModel.findOneAndUpdate(
    { _id: notificationId, recipientType, recipientId },
    { $set: { readAt: new Date() } },
    { new: true }
  ).lean();
  return result ? serialize(result) : null;
}

export async function markChatNotificationsRead(userId: string, chatId: string) {
  const result = await NotificationModel.updateMany(
    { recipientType: 'user', recipientId: userId, type: 'chat_message', referenceId: chatId, readAt: null },
    { $set: { readAt: new Date() } }
  );
  if ((result.modifiedCount || 0) > 0) {
    emitToUser(userId, 'notification:chat_read', { referenceId: chatId });
  }
}
