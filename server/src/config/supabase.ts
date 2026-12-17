import './../env.js';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../errors.js';

function trimEnv(value: string | undefined): string {
  return value?.trim() || '';
}

/**
 * Normalise the project URL. Users often paste the REST endpoint
 * (https://<ref>.supabase.co/rest/v1/) from the dashboard instead of the
 * project base URL; the Supabase SDK expects the base URL.
 */
function normalizeProjectUrl(raw: string): string {
  return raw
    .replace(/\/+$/, '')
    .replace(/\/rest\/v1$/i, '')
    .replace(/\/storage\/v1$/i, '')
    .replace(/\/+$/, '');
}

const projectUrl = normalizeProjectUrl(trimEnv(process.env.SUPABASE_URL));
const secretKey = trimEnv(process.env.SUPABASE_SECRET_KEY);
const publishableKey = trimEnv(process.env.SUPABASE_PUBLISHABLE_KEY);
const bucketName = trimEnv(process.env.SUPABASE_BUCKET_NAME) || 'dating-media';

function parseExpirySeconds(name: string, fallback: number, min: number, max: number): number {
  const raw = trimEnv(process.env[name]);
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}

export const signedUploadExpiresSeconds = parseExpirySeconds(
  'SUPABASE_SIGNED_UPLOAD_EXPIRES_SECONDS',
  600,
  60,
  3600
);

export const signedDownloadExpiresSeconds = parseExpirySeconds(
  'SUPABASE_SIGNED_DOWNLOAD_EXPIRES_SECONDS',
  3600,
  60,
  7 * 24 * 3600
);

/** Server-side Supabase client configuration (uses the secret key; never exposed). */
export interface SupabaseConfig {
  url: string;
  bucket: string;
  publishableKey: string;
  signedUploadExpiresSeconds: number;
  signedDownloadExpiresSeconds: number;
}

export const supabaseConfig: SupabaseConfig = {
  url: projectUrl,
  bucket: bucketName,
  publishableKey,
  signedUploadExpiresSeconds,
  signedDownloadExpiresSeconds,
};

export const isSupabaseConfigured = Boolean(projectUrl && secretKey && bucketName);

/**
 * Admin/server client. The secret key bypasses RLS and must stay on the server.
 * Session persistence and token refresh are disabled because this is a
 * server-only service client.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(projectUrl, secretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    })
  : null;

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new AppError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'Supabase Storage is not configured on the server.'
    );
  }
  return supabase;
}

/** Safe, non-secret summary for health checks and startup logs. */
export function getSupabaseStatus(): {
  provider: 'supabase';
  configured: boolean;
  bucket: string;
  projectHost: string | null;
  publishableKeyConfigured: boolean;
  signedUploadExpiresSeconds: number;
  signedDownloadExpiresSeconds: number;
} {
  let projectHost: string | null = null;
  if (projectUrl) {
    try {
      projectHost = new URL(projectUrl).host;
    } catch {
      projectHost = null;
    }
  }
  return {
    provider: 'supabase',
    configured: isSupabaseConfigured,
    bucket: isSupabaseConfigured ? bucketName : '',
    projectHost: isSupabaseConfigured ? projectHost : null,
    publishableKeyConfigured: Boolean(publishableKey),
    signedUploadExpiresSeconds,
    signedDownloadExpiresSeconds,
  };
}
