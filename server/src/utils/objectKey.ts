import { randomUUID } from 'node:crypto';
import { AppError } from '../errors.js';
import type { MediaCategory, MediaScope } from './fileValidation.js';

function safeSegment(value: string | undefined | null, label: string): string {
  const trimmed = String(value || '').trim();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(trimmed)) {
    throw new AppError(400, 'INVALID_IDENTIFIER', `Invalid ${label} for storage key.`);
  }
  return trimmed;
}

const CHAT_FOLDERS: Record<MediaCategory, string> = {
  image: 'images',
  video: 'videos',
  audio: 'audio',
  voice: 'audio',
  document: 'documents',
};

/**
 * Build a collision-resistant, unguessable object key inside the private
 * Supabase bucket:
 *
 *   users/{userId}/profile/{uuid}.{ext}
 *   users/{userId}/cover/{uuid}.{ext}
 *   users/{userId}/gallery/{uuid}.{ext}
 *   users/{userId}/posts/{uuid}.{ext}
 *   chats/{chatId}/images/{uuid}.{ext}
 *   chats/{chatId}/videos/{uuid}.{ext}
 *   chats/{chatId}/audio/{uuid}.{ext}      (audio recordings + voice messages)
 *   chats/{chatId}/documents/{uuid}.{ext}
 *
 * The file extension comes only from the validated MIME allowlist; client
 * supplied paths are never accepted.
 */
export function buildObjectKey(params: {
  scope: MediaScope;
  ownerId: string;
  chatId?: string | null;
  category: MediaCategory;
  extension: string;
}): string {
  const extension = /^\.[a-z0-9]{1,10}$/i.test(params.extension)
    ? params.extension.toLowerCase()
    : '';
  const ownerId = safeSegment(params.ownerId, 'user id');
  const fileName = `${randomUUID()}${extension}`;

  if (params.scope === 'profile') {
    return `users/${ownerId}/profile/${fileName}`;
  }
  if (params.scope === 'cover') {
    return `users/${ownerId}/cover/${fileName}`;
  }
  if (params.scope === 'gallery') {
    return `users/${ownerId}/gallery/${fileName}`;
  }
  if (params.scope === 'post') {
    return `users/${ownerId}/posts/${fileName}`;
  }
  if (params.scope === 'payment') {
    return `users/${ownerId}/payments/${fileName}`;
  }
  if (!params.chatId) {
    throw new AppError(400, 'CHAT_REQUIRED', 'chatId is required for chat media uploads.');
  }
  const chatId = safeSegment(params.chatId, 'chat id');
  const folder = CHAT_FOLDERS[params.category];
  return `chats/${chatId}/${folder}/${fileName}`;
}
