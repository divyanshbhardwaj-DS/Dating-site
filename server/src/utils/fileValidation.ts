import path from 'node:path';
import { AppError } from '../errors.js';
import {
  GALLERY_IMAGE_MAX_BYTES,
  MAX_FILE_SIZES,
  PROFILE_IMAGE_MAX_BYTES,
  maxFileSizeLabel,
} from '../config/limits.js';

export type MediaScope = 'profile' | 'gallery' | 'chat';
export type MediaCategory = 'image' | 'video' | 'audio' | 'voice' | 'document';

export const MEDIA_SCOPES: MediaScope[] = ['profile', 'gallery', 'chat'];
export const MEDIA_CATEGORIES: MediaCategory[] = ['image', 'video', 'audio', 'voice', 'document'];

const SCOPE_CATEGORIES: Record<MediaScope, MediaCategory[]> = {
  profile: ['image'],
  gallery: ['image', 'video'],
  chat: ['image', 'video', 'audio', 'voice', 'document'],
};

/**
 * Canonical MIME type -> file extension allowlist. Deliberately an allowlist:
 * executables, HTML, SVG (script-capable) and unknown types are rejected.
 */
export const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'image/avif': '.avif',

  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'video/ogg': '.ogv',
  'video/x-matroska': '.mkv',

  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/aac': '.aac',

  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.ms-powerpoint': '.ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'text/plain': '.txt',
  'text/csv': '.csv',
  'application/zip': '.zip',
  'application/json': '.json',
};

export interface ValidatedUpload {
  scope: MediaScope;
  category: MediaCategory;
  fileName: string;
  mimeType: string;
  extension: string;
  size: number;
  maxBytes: number;
}

export function normalizeMimeType(contentType: string): string {
  return String(contentType || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
}

export function sanitizeFileName(input: string, fallback = 'file'): string {
  const base = path.basename(String(input || '').replace(/\\/g, '/'));
  const withoutControlChars = Array.from(base)
    .filter((char) => {
      const code = char.charCodeAt(0);
      return code >= 0x20 && code !== 0x7f;
    })
    .join('');
  const cleaned = withoutControlChars.replace(/\s+/g, ' ').trim().slice(0, 200);
  return cleaned || fallback;
}

export function categoryFromMimeType(contentType: string): MediaCategory | null {
  const mime = normalizeMimeType(contentType);
  if (!MIME_EXTENSIONS[mime]) return null;
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  return 'document';
}

export function isValidScope(scope: unknown): scope is MediaScope {
  return typeof scope === 'string' && (MEDIA_SCOPES as string[]).includes(scope);
}

export function isValidCategory(category: unknown): category is MediaCategory {
  return typeof category === 'string' && (MEDIA_CATEGORIES as string[]).includes(category);
}

export function scopeAllowsCategory(scope: MediaScope, category: MediaCategory): boolean {
  return SCOPE_CATEGORIES[scope].includes(category);
}

/** Category-specific max bytes, including the stricter profile/gallery image limits. */
export function maxBytesForUpload(scope: MediaScope, category: MediaCategory): number {
  if (scope === 'profile') {
    return category === 'image' ? PROFILE_IMAGE_MAX_BYTES : 0;
  }
  if (scope === 'gallery' && category === 'image') {
    return GALLERY_IMAGE_MAX_BYTES;
  }
  return MAX_FILE_SIZES[category];
}

/**
 * Server-side validation for presigned upload requests. Never trust a
 * client-provided MIME type, size, extension or file path.
 */
export function validateMediaUpload(input: {
  scope: unknown;
  category: unknown;
  fileName?: unknown;
  contentType: unknown;
  size: unknown;
}): ValidatedUpload {
  if (!isValidScope(input.scope)) {
    throw new AppError(400, 'INVALID_SCOPE', 'scope must be one of: profile, gallery, chat.');
  }
  const scope = input.scope;

  if (!isValidCategory(input.category)) {
    throw new AppError(
      400,
      'INVALID_CATEGORY',
      'category must be one of: image, video, audio, voice, document.'
    );
  }
  const category = input.category;

  if (!scopeAllowsCategory(scope, category)) {
    throw new AppError(
      400,
      'CATEGORY_NOT_ALLOWED',
      `${category} uploads are not allowed for scope "${scope}".`
    );
  }

  const mimeType = normalizeMimeType(String(input.contentType || ''));
  const extension = MIME_EXTENSIONS[mimeType];
  if (!mimeType || !extension) {
    throw new AppError(
      400,
      'UNSUPPORTED_MEDIA_TYPE',
      'Unsupported file type. Allowed types include JPEG/PNG/WebP/GIF images, MP4/WebM/MOV videos, MP3/WAV/OGG/M4A/WebM audio, and PDF/Office/TXT/CSV/ZIP documents.'
    );
  }

  const mimeCategory = categoryFromMimeType(mimeType);
  const categoryMatches =
    category === 'voice' || category === 'audio'
      ? mimeType.startsWith('audio/')
      : mimeCategory === category;
  if (!categoryMatches) {
    throw new AppError(
      400,
      'MIME_CATEGORY_MISMATCH',
      `The supplied content type (${mimeType}) does not match category "${category}".`
    );
  }

  const size = typeof input.size === 'number' ? input.size : Number(input.size);
  const maxBytes = maxBytesForUpload(scope, category);
  if (!Number.isFinite(size) || size <= 0 || !Number.isInteger(size)) {
    throw new AppError(400, 'INVALID_FILE_SIZE', 'size must be a positive integer number of bytes.');
  }
  if (size > maxBytes) {
    throw new AppError(
      413,
      'FILE_TOO_LARGE',
      `${category} uploads for ${scope} must be ${maxFileSizeLabel(maxBytes)} or smaller.`
    );
  }

  return {
    scope,
    category,
    fileName: sanitizeFileName(String(input.fileName || 'file')),
    mimeType,
    extension,
    size,
    maxBytes,
  };
}

/** Classify a multipart upload's MIME type for the legacy chat upload endpoint. */
export function classifyUploadMime(
  contentType: string,
  durationMs?: number | null
): MediaCategory | null {
  const mime = normalizeMimeType(contentType);
  if (!MIME_EXTENSIONS[mime]) return null;
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) {
    return typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs > 0
      ? 'voice'
      : 'audio';
  }
  return 'document';
}

export function describeSizeLimits(): string {
  return `Profile pictures up to ${maxFileSizeLabel(PROFILE_IMAGE_MAX_BYTES)}, gallery images up to ${maxFileSizeLabel(
    GALLERY_IMAGE_MAX_BYTES
  )}, chat images ${maxFileSizeLabel(MAX_FILE_SIZES.image)}, videos ${maxFileSizeLabel(
    MAX_FILE_SIZES.video
  )}, audio/voice ${maxFileSizeLabel(MAX_FILE_SIZES.audio)}, documents ${maxFileSizeLabel(
    MAX_FILE_SIZES.document
  )}.`;
}
