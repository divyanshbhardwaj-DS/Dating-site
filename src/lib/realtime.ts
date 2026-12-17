import { io, type Socket } from 'socket.io-client';
import { getSocketBaseUrl } from '../api/client';

export interface RealtimeEvent {
  type: string;
  payload?: any;
}

type Listener = (event: RealtimeEvent) => void;

let socket: Socket | null = null;
let currentToken = '';
const listeners = new Set<Listener>();
const statusListeners = new Set<(connected: boolean) => void>();
let connected = false;

function setConnected(value: boolean) {
  if (connected === value) return;
  connected = value;
  for (const fn of statusListeners) fn(value);
}

function openSocket() {
  if (!currentToken) return;

  const next = io(getSocketBaseUrl(), {
    auth: { token: currentToken },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 15000,
    timeout: 12000,
  });

  next.on('connect', () => setConnected(true));
  next.on('disconnect', () => setConnected(false));
  next.on('connect_error', () => setConnected(false));

  // Every server event is surfaced to consumers in the legacy
  // `{ type, payload }` envelope so existing UI code keeps working.
  next.onAny((event: string, payload: any) => {
    for (const fn of listeners) fn({ type: event, payload });
  });

  socket = next;
}

export function connectRealtime(token: string) {
  if (!token) return;
  if (currentToken === token && socket) return;
  disconnectRealtime(false);
  currentToken = token;
  openSocket();
}

export function disconnectRealtime(clearToken = true) {
  if (clearToken) currentToken = '';
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
  setConnected(false);
}

export function sendRealtimeMessage(message: { type: string; [key: string]: any }): boolean {
  if (!socket?.connected) return false;
  try {
    socket.emit('realtime:message', message);
    return true;
  } catch {
    return false;
  }
}

export function addRealtimeListener(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function addRealtimeStatusListener(listener: (connected: boolean) => void): () => void {
  statusListeners.add(listener);
  listener(connected);
  return () => statusListeners.delete(listener);
}
