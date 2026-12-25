import type { Server as SocketIOServer } from 'socket.io';

let ioInstance: SocketIOServer | null = null;

export function setIO(io: SocketIOServer | null): void {
  ioInstance = io;
}

export function getIO(): SocketIOServer | null {
  return ioInstance;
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
  if (!ioInstance) return false;
  const sockets = await ioInstance.in(userRoom(String(userId))).fetchSockets();
  return sockets.length > 0;
}
