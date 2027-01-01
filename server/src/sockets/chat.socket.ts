import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { getAllowedOrigins } from '../config/cors.js';
import { UserModel } from '../models/User.js';
import {
  createChatMessage,
  createOrGetChat,
  getUserChatIds,
  markMessagesRead,
  requireChatParticipant,
  usersShareChat,
} from '../services/chat.service.js';
import { verifyAuthToken } from '../utils/jwt.js';
import { isObjectIdString } from '../utils/ids.js';
import { isAdultDateOfBirth } from '../utils/age.js';
import { effectiveAccountStatus, isEligibleAdultUser } from '../services/accountGuard.service.js';
import { isBlockedBetween } from '../services/block.service.js';
import {
  chatRoom,
  emitToUser,
  isUserOnline,
  markUserConnected,
  markUserDisconnected,
  setIO,
  userRoom,
} from './io.js';

const CALL_SIGNAL_TYPES = new Set([
  'call:invite',
  'call:accept',
  'call:reject',
  'call:offer',
  'call:answer',
  'call:ice',
  'call:end',
]);

function extractToken(socket: Socket): string {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === 'string' && authToken.trim()) return authToken.trim();
  const queryToken = socket.handshake.query?.token;
  if (typeof queryToken === 'string' && queryToken.trim()) return queryToken.trim();
  const header = socket.handshake.headers.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    return header.slice('Bearer '.length).trim();
  }
  return '';
}

function userIdOf(socket: Socket): string {
  return String((socket.data as any).userId || '');
}

type Ack = ((response: any) => void) | undefined;

function safeAck(ack: Ack, response: any): void {
  if (typeof ack === 'function') {
    try {
      ack(response);
    } catch {
      // ignore client acknowledgement errors
    }
  }
}

export function initChatSocket(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: getAllowedOrigins(),
      credentials: true,
    },
    serveClient: false,
  });

  setIO(io);

  // Connection authentication: every socket must present a valid JWT.
  io.use(async (socket, next) => {
    try {
      const token = extractToken(socket);
      if (!token) {
        next(new Error('UNAUTHORIZED'));
        return;
      }
      const payload = verifyAuthToken(token);
      if (!isObjectIdString(payload.id)) {
        next(new Error('UNAUTHORIZED'));
        return;
      }
      const user = await UserModel.findById(payload.id)
        .select('tokenVersion accountStatus suspendedUntil dateOfBirth onboarded')
        .lean();
      if (!user) {
        next(new Error('UNAUTHORIZED'));
        return;
      }
      if (Number((user as any).tokenVersion || 0) !== payload.tokenVersion) {
        next(new Error('SESSION_REVOKED'));
        return;
      }
      const status = effectiveAccountStatus(user as any);
      if (status === 'banned') {
        next(new Error('ACCOUNT_BANNED'));
        return;
      }
      if (status === 'suspended') {
        next(new Error('ACCOUNT_SUSPENDED'));
        return;
      }
      if (!(user as any).onboarded) {
        next(new Error('PROFILE_SETUP_REQUIRED'));
        return;
      }
      if (!isAdultDateOfBirth((user as any).dateOfBirth)) {
        next(new Error('AGE_RESTRICTED'));
        return;
      }
      if (!isEligibleAdultUser(user as any)) {
        next(new Error('AGE_RESTRICTED'));
        return;
      }
      socket.data.userId = payload.id;
      socket.data.email = payload.email || null;
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', async (socket) => {
    const userId = userIdOf(socket);
    if (!userId) {
      socket.disconnect(true);
      return;
    }

    // Personal room for notifications/calls + every authorized chat room.
    socket.join(userRoom(userId));
    markUserConnected(userId);
    try {
      const chatIds = await getUserChatIds(userId);
      for (const chatId of chatIds) socket.join(chatRoom(chatId));
    } catch (err) {
      console.error('[SOCKET] Failed to join chat rooms:', (err as any)?.message || err);
    }

    socket.emit('connected', { userId, time: new Date().toISOString() });

    socket.on('chat:join', async (payload: any, ack?: Ack) => {
      try {
        const chatId = String(payload?.chatId || payload?.conversationId || '');
        try {
          await requireChatParticipant(chatId, userId);
        } catch (err: any) {
          safeAck(ack, { ok: false, error: err?.code || 'FORBIDDEN' });
          return;
        }
        socket.join(chatRoom(chatId));
        safeAck(ack, { ok: true, chatId });
      } catch (err: any) {
        safeAck(ack, { ok: false, error: err?.code || 'CHAT_JOIN_FAILED' });
      }
    });

    socket.on('chat:leave', (payload: any, ack?: Ack) => {
      const chatId = String(payload?.chatId || payload?.conversationId || '');
      if (isObjectIdString(chatId)) socket.leave(chatRoom(chatId));
      safeAck(ack, { ok: true, chatId });
    });

    // Send a persisted text message into an authorized chat room.
    socket.on('message:send', async (payload: any, ack?: Ack) => {
      try {
        const text = String(payload?.text ?? payload?.content ?? '');
        let chatId = String(payload?.chatId || payload?.conversationId || '');
        if (!chatId && payload?.to) {
          const { chat } = await createOrGetChat(userId, String(payload.to));
          chatId = String(chat._id);
        }
        if (!chatId) {
          safeAck(ack, { ok: false, error: 'CHAT_REQUIRED' });
          return;
        }
        const message = await createChatMessage({ chatId, senderId: userId, text });
        socket.join(chatRoom(chatId));
        safeAck(ack, { ok: true, message });
      } catch (err: any) {
        safeAck(ack, { ok: false, error: err?.code || 'MESSAGE_FAILED', message: err?.message });
      }
    });

    // Read receipts: mark unread messages in a chat as read by this user.
    socket.on('message:read', async (payload: any, ack?: Ack) => {
      try {
        const chatId = String(payload?.chatId || payload?.conversationId || '');
        const result = await markMessagesRead({
          chatId,
          userId,
          messageId: payload?.messageId ? String(payload.messageId) : null,
        });
        safeAck(ack, { ok: true, ...result });
      } catch (err: any) {
        safeAck(ack, { ok: false, error: err?.code || 'READ_FAILED', message: err?.message });
      }
    });

    // Generic client->server envelope used by the frontend realtime helper:
    // { type: 'call:invite' | 'call:accept' | ... | 'message:read', to?, data? }
    socket.on('realtime:message', async (message: any) => {
      if (!message || typeof message !== 'object') return;
      const type = String(message.type || '');

      if (type === 'ping') {
        socket.emit('pong', { time: new Date().toISOString() });
        return;
      }

      if (type === 'message:read') {
        try {
          await markMessagesRead({
            chatId: String(message.chatId || message.payload?.chatId || ''),
            userId,
            messageId: message.messageId ? String(message.messageId) : null,
          });
        } catch {
          // ignore invalid read receipt payloads
        }
        return;
      }

      if (CALL_SIGNAL_TYPES.has(type)) {
        const to = String(message.to || '');
        if (!isObjectIdString(to) || to === userId) return;
        try {
          const target = await UserModel.findById(to)
            .select('accountStatus suspendedUntil dateOfBirth onboarded')
            .lean();
          if (!target || !isEligibleAdultUser(target as any)) {
            emitToUser(userId, 'call:unavailable', { to });
            return;
          }
          // Calls are only allowed between adult users who share a chat and
          // have not blocked one another.
          if (await isBlockedBetween(userId, to)) {
            emitToUser(userId, 'call:unavailable', { to });
            return;
          }
          if (!(await usersShareChat(userId, to))) {
            emitToUser(userId, 'call:unavailable', { to });
            return;
          }
          const online = await isUserOnline(to);
          if (!online) {
            emitToUser(userId, 'call:unavailable', { to });
            return;
          }
          emitToUser(to, 'call:signal', {
            from: userId,
            kind: type,
            data: message.data ?? message.payload ?? {},
          });
        } catch (err) {
          console.error('[SOCKET] Call signal relay failed:', (err as any)?.message || err);
        }
      }
    });

    socket.on('disconnect', () => {
      // Room memberships are cleaned up automatically by Socket.IO on disconnect.
      markUserDisconnected(userId);
    });
  });

  return io;
}
