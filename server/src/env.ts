import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

// Resolve paths relative to this module so .env loading works regardless of
// whether the server is started from the repo root, from server/, via tsx,
// or from the compiled dist/ output.
const moduleDir = path.dirname(fileURLToPath(import.meta.url));

// 1. Workspace root .env (server/src or server/dist -> repo root)
dotenv.config({ path: path.resolve(moduleDir, '../../.env') });
// 2. Optional server-local .env overrides
dotenv.config({ path: path.resolve(moduleDir, '../.env'), override: true });

/**
 * Fail fast with a clear message when required configuration is missing.
 * Supabase is optional in development (media endpoints return 503), but is
 * required in production because it is the only permanent upload store.
 */
export function assertRuntimeConfig(): void {
  const isProduction = process.env.NODE_ENV === 'production';
  const missing: string[] = [];

  const require = (name: string) => {
    if (!process.env[name]?.trim()) missing.push(name);
  };

  require('MONGODB_URI');
  require('JWT_SECRET');
  if (isProduction) {
    require('CLIENT_URL');
    require('SUPABASE_URL');
    require('SUPABASE_SECRET_KEY');
    require('SUPABASE_BUCKET_NAME');
  }

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable${missing.length > 1 ? 's' : ''}: ${missing.join(
        ', '
      )}. Add them to the server environment (see server/.env.example).`
    );
  }

  const jwtSecret = process.env.JWT_SECRET?.trim() || '';
  if (isProduction && jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters long in production.');
  }
}
