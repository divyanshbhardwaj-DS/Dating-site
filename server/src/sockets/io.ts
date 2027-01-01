import type { Server as SocketIOServer } from 'socket.io';

let ioInstance: SocketIOServer | null = null;

/**
 * Number of live authenticated sockets per user. This mirrors Socket.IO room
 * membership so HTTP handlers can read real online presence synchronously
 * without fetching every socket for every profile in a list.
 */
const onlineSocketCounts = new Map<string, number>();

export function setIO(io: SocketIOServer | null): void {
  ioInstance = io;
  if (!io) onlineSocketCounts.clear();
}

export function getIO(): SocketIOServer | null {
  return ioInstance;
}

export function markUserConnected(userId: string): void {
  const key = String(userId);
  onlineSocketCounts.set(key, (onlineSocketCounts.get(key) || 0) + 1);
}

export function markUserDisconnected(userId: string): void {
  const key = String(userId);
  const next = (onlineSocketCounts.get(key) || 0) - 1;
  if (next <= 0) onlineSocketCounts.delete(key);
  else onlineSocketCounts.set(key, next);
}

export function isUserOnlineSync(userId: string): boolean {
  return (onlineSocketCounts.get(String(userId)) || 0) > 0;
}

export function userRoom(userId: string): string {
  return `user:${userId}`;
}

export function chatRoom(chatId: string): string {
  return `chat:${chatId}`;
}

export function emitToUser(userId: string, event: string, payload: unknown): void {
  ioInstance?.to(userRoom(String(userId))).emit(event, payload);
}

export function emitToChat(chatId: string, event: string, payload: unknown): void {
  ioInstance?.to(chatRoom(String(chatId))).emit(event, payload);
}

/** Disconnect every open socket belonging to a user (used after account deletion). */
export function disconnectUserSockets(userId: string): void {
  ioInstance?.in(userRoom(String(userId))).disconnectSockets(true);
}

/**
 * Ensure every currently-connected socket belonging to a chat participant is
 * joined to that chat's room. Called when a chat is created and before events
 * are emitted so newly-connected or newly-created chats still receive them.
 */
export async function syncChatRoomMembership(
  chatId: string,
  participantIds: string[]
): Promise<void> {
  if (!ioInstance) return;
  const room = chatRoom(chatId);
  for (const participantId of participantIds) {
    const sockets = await ioInstance.in(userRoom(String(participantId))).fetchSockets();
    for (const socket of sockets) {
      socket.join(room);
    }
  }
}

export async function isUserOnline(userId: string): Promise<boolean> {
  if (isUserOnlineSync(userId)) return true;
  if (!ioInstance) return false;
  const sockets = await ioInstance.in(userRoom(String(userId))).fetchSockets();
  return sockets.length > 0;
}
