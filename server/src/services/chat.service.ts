import { Types } from 'mongoose';
import { AppError } from '../errors.js';
import { ChatModel } from '../models/Chat.js';
import { MediaModel } from '../models/Media.js';
import { MessageModel, type MessageTypeValue } from '../models/Message.js';
import { UserModel } from '../models/User.js';
import { createNotification, markChatNotificationsRead } from './notification.service.js';
import { emailChatMessage } from './email.service.js';
import { emitToChat, emitToUser, syncChatRoomMembership } from '../sockets/io.js';
import { isObjectIdString } from '../utils/ids.js';
import { signMediaDownload } from './media.service.js';
import { resolveAvatarUrl, serializePublicUser } from './profile.service.js';
import { assertActiveAdultAccount, getEligibleTargetUser, isEligibleAdultUser } from './accountGuard.service.js';
import { assertNotBlocked, getBlockedUserIds } from './block.service.js';
import { assertNoProhibitedContent } from '../utils/contentFilter.js';
import {
  creditWallet,
  debitWallet,
  ensureCatalogSeeded,
  ensureWallet,
  getGiftOrThrow,
  getRecipientForGift,
  recordTransaction,
} from './wallet.service.js';

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return value;
  return new Date(0).toISOString();
}

export interface ChatRecord {
  _id: any;
  participants: any[];
  lastMessage?: any;
  createdAt?: any;
  updatedAt?: any;
}

function participantIds(chat: any): string[] {
  return (chat?.participants || []).map((id: any) => String(id));
}

function recipientIdFor(message: any, chat: any): string {
  const senderId = String(message.senderId);
  const others = participantIds(chat).filter((id) => id !== senderId);
  return others[0] || '';
}

export async function requireChatParticipant(chatId: string, userId: string): Promise<ChatRecord> {
  if (!isObjectIdString(chatId) || !isObjectIdString(userId)) {
    throw new AppError(404, 'CHAT_NOT_FOUND', 'Chat not found.');
  }
  const chat = await ChatModel.findById(chatId).lean();
  if (!chat) {
    throw new AppError(404, 'CHAT_NOT_FOUND', 'Chat not found.');
  }
  const ids = participantIds(chat);
  if (!ids.includes(userId)) {
    throw new AppError(403, 'FORBIDDEN', 'You are not part of this chat.');
  }
  // Only active, onboarded adults can read or send messages, and a block in
  // either direction cuts off the conversation immediately.
  await assertActiveAdultAccount(userId, { requireOnboarded: true });
  const otherId = ids.find((id) => id !== userId);
  if (otherId) await assertNotBlocked(userId, otherId);
  return chat as unknown as ChatRecord;
}

interface MessageMediaContext {
  mediaById: Map<string, any>;
  signedUrlById: Map<string, string | null>;
}

async function buildMediaContext(messages: any[]): Promise<MessageMediaContext> {
  const mediaIds = Array.from(
    new Set(
      messages
        .map((message) => (message.mediaId ? String(message.mediaId) : ''))
        .filter((id) => isObjectIdString(id))
    )
  );

  const mediaById = new Map<string, any>();
  const signedUrlById = new Map<string, string | null>();
  if (mediaIds.length === 0) return { mediaById, signedUrlById };

  const mediaDocs = await MediaModel.find({
    _id: { $in: mediaIds.map((id) => new Types.ObjectId(id)) },
    status: 'ready',
  }).lean();

  await Promise.all(
    mediaDocs.map(async (media: any) => {
      const id = String(media._id);
      mediaById.set(id, media);
      try {
        const signed = await signMediaDownload(media);
        signedUrlById.set(id, signed.url);
      } catch {
        signedUrlById.set(id, null);
      }
    })
  );

  return { mediaById, signedUrlById };
}

function serializeMessageWithContext(
  message: any,
  chat: any,
  ctx: MessageMediaContext
) {
  const mediaId = message.mediaId ? String(message.mediaId) : null;
  const media = mediaId ? ctx.mediaById.get(mediaId) || null : null;
  const mediaType = media?.mediaType as string | undefined;
  const messageType = message.type === 'document' ? 'file' : message.type;

  return {
    id: String(message._id),
    conversation_id: String(message.chatId),
    sender_id: String(message.senderId),
    recipient_id: recipientIdFor(message, chat),
    type: messageType,
    content:
      message.type === 'gift'
        ? message.giftEmoji || message.text || ''
        : message.text || '',
    gift_id: message.giftId ?? null,
    gift_name: message.giftName ?? null,
    gift_emoji: message.giftEmoji ?? null,
    coin_cost: Number(message.coinCost ?? 0),
    media_url: mediaId ? ctx.signedUrlById.get(mediaId) ?? null : null,
    file_name: media?.originalFileName ?? null,
    mime_type: media?.mimeType ?? null,
    duration_ms: media?.durationMs ?? null,
    media_id: mediaId,
    media_size: media?.fileSize ?? null,
    media_type: mediaType ?? null,
    read_by: (message.readBy || []).map((id: any) => String(id)),
    created_at: toIso(message.createdAt),
  };
}

async function serializeMessages(messages: any[], chat: any) {
  const ctx = await buildMediaContext(messages);
  return messages.map((message) => serializeMessageWithContext(message, chat, ctx));
}

async function serializeSingleMessage(message: any, chat: any) {
  const serialized = await serializeMessages([message], chat);
  return serialized[0];
}

async function broadcastNewMessage(chat: ChatRecord, serializedMessage: any) {
  const chatId = String(chat._id);
  const ids = participantIds(chat);
  await syncChatRoomMembership(chatId, ids);

  emitToChat(chatId, 'message:new', {
    conversationId: chatId,
    message: serializedMessage,
  });

  const recipientIds = ids.filter((id) => id !== serializedMessage.sender_id);
  if (recipientIds.length === 0) return;

  const sender = await UserModel.findById(serializedMessage.sender_id).select('name').lean();
  const senderName = String(sender?.name || 'Someone');
  const body = serializedMessage.type === 'text'
    ? String(serializedMessage.content || 'Sent you a message').slice(0, 450)
    : serializedMessage.type === 'gift'
      ? `Sent you ${serializedMessage.gift_name || 'a gift'} ${serializedMessage.gift_emoji || ''}`.trim()
      : `Sent you ${serializedMessage.type === 'file' ? 'an attachment' : `a ${serializedMessage.type}`}`;

  const recipients = await UserModel.find({ _id: { $in: recipientIds } })
    .select('name email')
    .lean();
  const recipientById = new Map(recipients.map((user: any) => [String(user._id), user]));

  await Promise.allSettled(
    recipientIds.map(async (participantId) => {
      await createNotification({
        recipientType: 'user',
        recipientId: participantId,
        type: 'chat_message',
        title: `New message from ${senderName}`,
        body,
        referenceId: chatId,
      }).catch((error: any) => {
        console.error('[NOTIFICATION] Could not persist chat notification:', error?.message || error);
      });

      const recipient = recipientById.get(participantId);
      const email = String(recipient?.email || '').trim();
      if (!email) return;
      // Do not hold up the chat message response on an email provider call.
      void emailChatMessage({
        to: email,
        recipientName: String(recipient?.name || 'there'),
        senderName,
        preview: body,
        chatId,
      }).catch((error: any) => {
        console.error('[EMAIL] Could not send chat notification email:', error?.message || error);
      });
    })
  );
}

export async function getMessagesForChat(chatId: string, userId: string) {
  const chat = await requireChatParticipant(chatId, userId);
  const messages = await MessageModel.find({ chatId: chat._id })
    .sort({ createdAt: 1 })
    .limit(500)
    .lean();
  const serialized = await serializeMessages(messages, chat);
  return { chat, messages: serialized };
}

export async function createChatMessage(input: {
  chatId: string;
  senderId: string;
  text?: string | null;
  mediaId?: string | null;
}) {
  const chat = await requireChatParticipant(input.chatId, input.senderId);

  assertNoProhibitedContent(
    [typeof input.text === 'string' ? input.text : null],
    'This message'
  );

  let type: MessageTypeValue = 'text';
  let text = '';
  let media: any = null;

  if (input.mediaId) {
    if (!isObjectIdString(input.mediaId)) {
      throw new AppError(404, 'MEDIA_NOT_FOUND', 'Media not found.');
    }
    media = await MediaModel.findById(input.mediaId).lean();
    if (!media || media.status !== 'ready') {
      throw new AppError(404, 'MEDIA_NOT_FOUND', 'Media not found or not ready.');
    }
    if (String(media.ownerId) !== input.senderId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only send media that you uploaded.');
    }
    if (media.scope !== 'chat' || String(media.chatId) !== String(chat._id)) {
      throw new AppError(400, 'MEDIA_CHAT_MISMATCH', 'That upload does not belong to this chat.');
    }
    type = media.mediaType as MessageTypeValue;
    const caption = typeof input.text === 'string' ? input.text.trim() : '';
    if (caption.length > 2000) {
      throw new AppError(400, 'MESSAGE_TOO_LONG', 'Messages can be up to 2000 characters.');
    }
    text = caption;
  } else {
    const content = typeof input.text === 'string' ? input.text.trim() : '';
    if (!content) {
      throw new AppError(400, 'MESSAGE_EMPTY', 'Message text is required.');
    }
    if (content.length > 2000) {
      throw new AppError(400, 'MESSAGE_TOO_LONG', 'Messages can be up to 2000 characters.');
    }
    text = content;
  }

  const message = await MessageModel.create({
    chatId: chat._id,
    senderId: input.senderId,
    type,
    text,
    mediaId: media ? media._id : null,
    readBy: [input.senderId],
  });

  await ChatModel.findByIdAndUpdate(chat._id, { $set: { lastMessage: message._id } });

  const serialized = await serializeSingleMessage(message.toObject(), chat);
  await broadcastNewMessage(chat, serialized);
  return serialized;
}

export async function createOrGetChat(userId: string, otherUserId: string) {
  if (!isObjectIdString(otherUserId)) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  }
  if (userId === otherUserId) {
    throw new AppError(400, 'INVALID_PARTICIPANT', 'You cannot start a chat with yourself.');
  }
  await assertActiveAdultAccount(userId, { requireOnboarded: true });
  await getEligibleTargetUser(otherUserId);
  await assertNotBlocked(userId, otherUserId);
  const otherUser = await UserModel.findById(otherUserId).lean();
  if (!otherUser) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  }

  const sorted = [userId, otherUserId].sort();
  const pairKey = sorted.join(':');

  let chat: any = null;
  try {
    chat = await ChatModel.findOneAndUpdate(
      { pairKey },
      {
        $setOnInsert: {
          pairKey,
          participants: sorted.map((id) => new Types.ObjectId(id)),
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
  } catch (err: any) {
    if (err?.code === 11000) {
      chat = await ChatModel.findOne({ pairKey }).lean();
    } else {
      throw err;
    }
  }
  if (!chat) {
    throw new AppError(500, 'CHAT_CREATE_FAILED', 'Could not create chat.');
  }

  await syncChatRoomMembership(String(chat._id), sorted);
  return { chat, otherUser };
}

export async function serializeConversationForUser(
  chat: any,
  userId: string,
  extras: { unreadCount?: number } = {}
) {
  const ids = participantIds(chat);
  const otherId = ids.find((id) => id !== userId) || '';
  const otherUser = isObjectIdString(otherId)
    ? await UserModel.findById(otherId).lean()
    : null;
  const avatarUrl = otherUser ? await resolveAvatarUrl(otherUser) : null;
  const other = otherUser
    ? serializePublicUser(otherUser, avatarUrl)
    : { id: otherId, display_name: 'Unknown user', gender: null, avatar_url: null };

  let lastMessage: any = null;
  if (chat.lastMessage) {
    const rawLast = await MessageModel.findById(chat.lastMessage).lean();
    if (rawLast) {
      const ctx = await buildMediaContext([rawLast]);
      lastMessage = serializeMessageWithContext(rawLast, chat, ctx);
    }
  }

  return {
    id: String(chat._id),
    other,
    last_message: lastMessage,
    last_message_at: toIso(lastMessage?.created_at || chat.updatedAt || chat.createdAt),
    unread_count: Math.max(0, Number(extras.unreadCount || 0)),
    created_at: toIso(chat.createdAt),
    updated_at: toIso(chat.updatedAt || chat.createdAt),
  };
}

export async function listConversationsForUser(userId: string) {
  await assertActiveAdultAccount(userId, { requireOnboarded: true });
  const blockedIds = await getBlockedUserIds(userId);
  const chats = await ChatModel.find({ participants: userId })
    .sort({ updatedAt: -1 })
    .limit(100)
    .lean();
  const visible = chats.filter((chat) => {
    const otherId = participantIds(chat).find((id) => id !== userId);
    if (!otherId || blockedIds.has(otherId)) return false;
    return true;
  });
  const otherIds = Array.from(
    new Set(visible.map((chat) => participantIds(chat).find((id) => id !== userId) || '').filter(Boolean))
  );
  const others = otherIds.length
    ? await UserModel.find({ _id: { $in: otherIds } })
        .select('accountStatus suspendedUntil dateOfBirth onboarded')
        .lean()
    : [];
  const eligible = new Set(
    others.filter((user: any) => isEligibleAdultUser(user)).map((user: any) => String(user._id))
  );
  const filtered = visible.filter((chat) => {
    const otherId = participantIds(chat).find((id) => id !== userId) || '';
    return eligible.has(otherId);
  });

  // Real unread counts: messages from the other participant that this user has
  // not read yet. One aggregate covers every visible conversation.
  const unreadByChat = new Map<string, number>();
  if (filtered.length > 0) {
    const viewerObjectId = new Types.ObjectId(userId);
    const unreadRows = await MessageModel.aggregate([
      {
        $match: {
          chatId: { $in: filtered.map((chat) => chat._id) },
          senderId: { $ne: viewerObjectId },
          readBy: { $ne: viewerObjectId },
        },
      },
      { $group: { _id: '$chatId', count: { $sum: 1 } } },
    ]);
    for (const row of unreadRows) {
      unreadByChat.set(String(row._id), Number(row.count || 0));
    }
  }

  return Promise.all(
    filtered.map((chat) =>
      serializeConversationForUser(chat, userId, { unreadCount: unreadByChat.get(String(chat._id)) || 0 })
    )
  );
}

export async function markMessagesRead(input: {
  chatId: string;
  userId: string;
  messageId?: string | null;
}) {
  const chat = await requireChatParticipant(input.chatId, input.userId);
  const filter: Record<string, any> = {
    chatId: chat._id,
    senderId: { $ne: new Types.ObjectId(input.userId) },
    readBy: { $ne: new Types.ObjectId(input.userId) },
  };
  if (input.messageId) {
    if (!isObjectIdString(input.messageId)) {
      throw new AppError(400, 'INVALID_MESSAGE_ID', 'Invalid message id.');
    }
    filter._id = new Types.ObjectId(input.messageId);
  }

  const result = await MessageModel.updateMany(filter, {
    $addToSet: { readBy: new Types.ObjectId(input.userId) },
  });

  const chatId = String(chat._id);
  await markChatNotificationsRead(input.userId, chatId).catch(() => {});
  const readAt = new Date().toISOString();
  await syncChatRoomMembership(chatId, participantIds(chat));
  emitToChat(chatId, 'message:read', {
    chatId,
    conversationId: chatId,
    userId: input.userId,
    messageId: input.messageId || null,
    readAt,
    count: result.modifiedCount,
  });

  return { chatId, userId: input.userId, messageId: input.messageId || null, readAt, count: result.modifiedCount };
}

export async function sendGiftMessage(senderId: string, chatId: string, giftId: string) {
  await ensureCatalogSeeded();
  const chat = await requireChatParticipant(chatId, senderId);
  const gift = await getGiftOrThrow(giftId);
  const ids = participantIds(chat);
  const recipientId = ids.find((id) => id !== senderId);
  if (!recipientId) {
    throw new AppError(400, 'INVALID_CHAT', 'Chat has no recipient.');
  }
  const recipient = await getRecipientForGift(recipientId);
  const cost = Number(gift.coinCost);
  if (!Number.isFinite(cost) || cost <= 0) {
    throw new AppError(400, 'INVALID_GIFT', 'Gift has an invalid coin cost.');
  }

  await ensureWallet(senderId);
  const senderWallet = await debitWallet(senderId, cost);
  let recipientCredited = false;
  let recipientBalance = 0;
  let createdMessageId: string | null = null;

  try {
    if (recipient.gender === 'female') {
      const credited = await creditWallet(recipientId, cost);
      recipientCredited = true;
      recipientBalance = Number(credited?.balance ?? 0);
    }

    const message = await MessageModel.create({
      chatId: chat._id,
      senderId,
      type: 'gift',
      text: gift.emoji,
      giftId: String(gift._id),
      giftName: gift.name,
      giftEmoji: gift.emoji,
      coinCost: cost,
      readBy: [senderId],
    });
    createdMessageId = String(message._id);

    // Reference the gift message id so a refund or reversal can be recorded
    // against a specific gift and excluded from Gift Box totals/leaderboards.
    const giftReference = String(message._id);
    await recordTransaction({
      userId: senderId,
      amount: -cost,
      kind: 'gift_sent',
      description: `Sent ${gift.name} ${gift.emoji}`,
      referenceId: giftReference,
    });
    if (recipientCredited) {
      await recordTransaction({
        userId: recipientId,
        amount: cost,
        kind: 'gift_received',
        description: `Received ${gift.name} ${gift.emoji}`,
        referenceId: giftReference,
      });
    }

    await ChatModel.findByIdAndUpdate(chat._id, { $set: { lastMessage: message._id } });
    const serialized = await serializeSingleMessage(message.toObject(), chat);
    await broadcastNewMessage(chat, serialized);

    emitToUser(senderId, 'wallet:updated', {
      balance: senderWallet?.balance ?? 0,
      reason: 'gift_sent',
    });
    if (recipientCredited) {
      emitToUser(recipientId, 'wallet:updated', {
        balance: recipientBalance,
        reason: 'gift_received',
      });
    }

    return {
      message: serialized,
      senderBalance: Number(senderWallet?.balance ?? 0),
      recipientBalance,
      recipientCredited,
    };
  } catch (err) {
    // Roll back the gift message too, so a failed transfer can never appear
    // as a received gift in Gift Box totals or the leaderboard.
    if (createdMessageId) {
      await MessageModel.deleteOne({ _id: createdMessageId }).catch(() => {});
    }
    // Compensate the wallet transfer if message persistence failed.
    await creditWallet(senderId, cost).catch(() => {});
    if (recipientCredited) {
      await debitWallet(recipientId, cost).catch(() => {});
    }
    throw err;
  }
}

export async function userIsChatParticipant(chatId: string, userId: string): Promise<boolean> {
  if (!isObjectIdString(chatId) || !isObjectIdString(userId)) return false;
  const exists = await ChatModel.exists({ _id: chatId, participants: userId });
  return Boolean(exists);
}

/**
 * True when both users are participants of at least one shared chat. Used to
 * keep WebRTC call signaling scoped to people who have actually connected in
 * the app instead of allowing arbitrary user IDs to be dialed.
 */
export async function usersShareChat(userId: string, otherUserId: string): Promise<boolean> {
  if (!isObjectIdString(userId) || !isObjectIdString(otherUserId)) return false;
  if (userId === otherUserId) return false;
  if (await getBlockedUserIds(userId).then((ids) => ids.has(otherUserId))) return false;
  const exists = await ChatModel.exists({
    participants: { $all: [userId, otherUserId] },
  });
  return Boolean(exists);
}

export async function getUserChatIds(userId: string): Promise<string[]> {
  if (!isObjectIdString(userId)) return [];
  const chats = await ChatModel.find({ participants: userId }).select('_id').lean();
  return chats.map((chat: any) => String(chat._id));
}

export async function getOtherParticipantId(chatId: string, userId: string): Promise<string | null> {
  const chat = await requireChatParticipant(chatId, userId);
  return participantIds(chat).find((id) => id !== userId) || null;
}
