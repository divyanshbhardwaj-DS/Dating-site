import type { Request, Response } from 'express';
import { AppError } from '../errors.js';
import {
  createChatMessage,
  createOrGetChat,
  getMessagesForChat,
  listConversationsForUser,
  sendGiftMessage,
} from '../services/chat.service.js';
import { storeBufferUpload } from '../services/media.service.js';
import { resolveAvatarUrl, serializePublicUser } from '../services/profile.service.js';
import { classifyUploadMime } from '../utils/fileValidation.js';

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

export async function uploadChatMedia(req: Request, res: Response): Promise<void> {
  const chatId = String(req.params.conversationId || req.params.chatId || '');
  if (!req.file) {
    throw new AppError(400, 'FILE_REQUIRED', 'A file is required.');
  }
  const durationRaw = req.body?.durationMs;
  const durationMs = durationRaw !== undefined && durationRaw !== '' ? Number(durationRaw) : null;
  const category = classifyUploadMime(req.file.mimetype, durationMs);
  if (!category) {
    throw new AppError(400, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported file type.');
  }

  const media = await storeBufferUpload({
    ownerId: userId(req),
    chatId,
    category,
    buffer: req.file.buffer,
    fileName: req.file.originalname || 'file',
    contentType: req.file.mimetype,
    durationMs,
  });

  const message = await createChatMessage({
    chatId,
    senderId: userId(req),
    mediaId: String(media._id),
  });
  res.status(201).json({ message });
}
