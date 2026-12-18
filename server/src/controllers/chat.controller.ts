import type { Request, Response } from 'express';
import {
  createChatMessage,
  createOrGetChat,
  getMessagesForChat,
  listConversationsForUser,
  sendGiftMessage,
} from '../services/chat.service.js';
import { resolveAvatarUrl, serializePublicUser } from '../services/profile.service.js';

function userId(req: Request): string {
  return req.user!.id;
}

export async function listChats(req: Request, res: Response): Promise<void> {
  const conversations = await listConversationsForUser(userId(req));
  res.json({ chats: conversations });
}

export async function listConversations(req: Request, res: Response): Promise<void> {
  const conversations = await listConversationsForUser(userId(req));
  res.json({ conversations });
}

async function createChatResponse(req: Request, res: Response, status: number): Promise<void> {
  const otherId = String(req.body.userId || req.body.participantId || '').trim();
  const { chat, otherUser } = await createOrGetChat(userId(req), otherId);
  const avatarUrl = await resolveAvatarUrl(otherUser);
  const chatPayload = {
    id: String(chat._id),
    participants: (chat.participants || []).map((id: any) => String(id)),
    created_at: chat.createdAt,
    updated_at: chat.updatedAt,
  };
  res.status(status).json({
    chat: chatPayload,
    conversation: { id: String(chat._id) },
    other: serializePublicUser(otherUser, avatarUrl),
  });
}

export async function createChat(req: Request, res: Response): Promise<void> {
  await createChatResponse(req, res, 201);
}

export async function startConversation(req: Request, res: Response): Promise<void> {
  await createChatResponse(req, res, 200);
}

export async function getMessages(req: Request, res: Response): Promise<void> {
  const chatId = req.params.chatId || req.params.conversationId;
  const { messages, chat } = await getMessagesForChat(String(chatId), userId(req));
  res.json({
    messages,
    chat: {
      id: String(chat._id),
      participants: (chat.participants || []).map((id: any) => String(id)),
    },
  });
}

export async function postMessage(req: Request, res: Response): Promise<void> {
  const chatId = req.params.chatId || req.params.conversationId;
  const text = req.body.text ?? req.body.content;
  const message = await createChatMessage({
    chatId: String(chatId),
    senderId: userId(req),
    text,
    mediaId: req.body.mediaId || null,
  });
  res.status(201).json({ message });
}

export async function sendGift(req: Request, res: Response): Promise<void> {
  const chatId = req.params.conversationId || req.params.chatId;
  const result = await sendGiftMessage(userId(req), String(chatId), String(req.body.giftId || ''));
  res.status(201).json(result);
}

/** Media messages are created after a direct Supabase upload via /upload/complete:
 *  POST /chats/conversations/:conversationId/messages with { mediaId }. */
