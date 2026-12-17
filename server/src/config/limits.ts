const MB = 1024 * 1024;

function envPositiveNumber(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function envPositiveInt(name: string, fallback: number): number {
  return Math.floor(envPositiveNumber(name, fallback));
}

/**
 * Supabase free tier includes 1 GB of Storage. We enforce this total across
 * all non-deleted media (pending + ready) so the app never silently exceeds
 * the free plan. The value is configurable, e.g. to lower it further.
 */
export const FREE_TIER_STORAGE_BYTES = envPositiveInt(
  'SUPABASE_FREE_TIER_LIMIT_BYTES',
  1024 * MB
);

/** Per-user storage quota (defaults to half of the free-tier pool). */
export const USER_STORAGE_LIMIT_BYTES = envPositiveInt(
  'USER_STORAGE_LIMIT_BYTES',
  Math.min(512 * MB, FREE_TIER_STORAGE_BYTES)
);

/** Default application-level category limits (in bytes), per the free-tier policy. */
export const MAX_FILE_SIZES = {
  image: envPositiveInt('MAX_IMAGE_MB', 10) * MB,
  video: envPositiveInt('MAX_VIDEO_MB', 50) * MB,
  audio: envPositiveInt('MAX_AUDIO_MB', 10) * MB,
  voice: envPositiveInt('MAX_VOICE_MB', 10) * MB,
  document: envPositiveInt('MAX_DOCUMENT_MB', 10) * MB,
} as const;

export const PROFILE_IMAGE_MAX_BYTES = envPositiveInt('MAX_PROFILE_IMAGE_MB', 5) * MB;
export const GALLERY_IMAGE_MAX_BYTES = envPositiveInt('MAX_GALLERY_IMAGE_MB', 10) * MB;

export const SIGNUP_BONUS_COINS = Math.max(
  0,
  Number.parseInt(process.env.SIGNUP_BONUS_COINS || '100', 10) || 100
);

export function maxFileSizeLabel(bytes: number): string {
  const mb = bytes / MB;
  return Number.isInteger(mb) ? `${mb} MB` : `${mb.toFixed(1)} MB`;
}
