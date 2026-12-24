import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors.js';
import { verifyAdminToken } from '../utils/jwt.js';

declare global {
  namespace Express {
    interface Request {
      admin?: { id: string };
    }
  }
}

/**
 * Admin panel access is a separate, short-lived session obtained from
 * `POST /api/admin/login` using the server-only `ADMIN_ID` + `ADMIN_PASSWORD`
 * environment variables. Regular user JWTs are never accepted here, and no
 * admin credentials are stored in the database or returned by other APIs.
 */
export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  try {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      throw new AppError(401, 'ADMIN_AUTH_REQUIRED', 'Admin sign-in required.');
    }

    const token = header.slice('Bearer '.length).trim();
    const payload = token ? verifyAdminToken(token) : null;
    if (!payload) {
      throw new AppError(
        401,
        'ADMIN_SESSION_INVALID',
        'Admin session is invalid or expired. Please sign in again.'
      );
    }

    req.admin = { id: payload.adminId };
    next();
  } catch (err) {
    next(err);
  }
}
