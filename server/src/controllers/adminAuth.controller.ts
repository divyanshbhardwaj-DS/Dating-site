import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import { AppError } from '../errors.js';
import { getAdminCredentials, signAdminToken } from '../utils/jwt.js';

/** Constant-time comparison (hash first so different lengths never leak). */
function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a, 'utf8').digest();
  const hb = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(ha, hb);
}

/**
 * POST /api/admin/login — exchange the server-configured ADMIN_ID and
 * ADMIN_PASSWORD for a short-lived admin session token. The credentials are
 * read from the environment only; nothing is written to the database.
 */
export async function adminLogin(req: Request, res: Response): Promise<void> {
  const { adminId, password } = getAdminCredentials();
  if (!adminId || !password) {
    throw new AppError(
      503,
      'ADMIN_LOGIN_NOT_CONFIGURED',
      'Admin login is not configured on the server. Set ADMIN_ID and ADMIN_PASSWORD in the environment.'
    );
  }

  const inputId = String(req.body?.adminId ?? '').trim();
  const inputPassword = String(req.body?.password ?? '');

  // Always evaluate both comparisons so timing does not reveal which failed.
  const idOk = safeEqual(inputId, adminId);
  const passwordOk = safeEqual(inputPassword, password);
  if (!idOk || !passwordOk) {
    throw new AppError(401, 'INVALID_ADMIN_CREDENTIALS', 'Invalid admin ID or password.');
  }

  const { token, expiresAt } = signAdminToken(adminId);
  res.json({ token, expiresAt, admin: { id: adminId } });
}
