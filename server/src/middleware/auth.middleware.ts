import type { NextFunction, Request, Response } from 'express';
import { UserModel } from '../models/User.js';
import { isObjectIdString } from '../utils/ids.js';
import { verifyAuthToken, type AuthTokenPayload } from '../utils/jwt.js';
import { effectiveAccountStatus } from '../services/accountGuard.service.js';

export interface AuthenticatedUser {
  id: string;
  email?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

/**
 * Verify the Authorization: Bearer <jwt> header issued by our auth endpoints
 * and attach the authenticated user to req.user.
 *
 * The user record is loaded on every request so deleted, banned, suspended
 * and token-revoked accounts lose access immediately.
 */
export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'Authentication required. Please sign in.',
    });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Authentication required. Please sign in.' });
    return;
  }

  let payload: AuthTokenPayload;
  try {
    payload = verifyAuthToken(token);
    if (!isObjectIdString(payload.id)) {
      throw new Error('Token subject is not a valid user id.');
    }
  } catch (err: any) {
    if (err?.name === 'TokenExpiredError') {
      res.status(401).json({ error: 'TOKEN_EXPIRED', message: 'Your session expired. Please sign in again.' });
      return;
    }
    res.status(401).json({ error: 'INVALID_TOKEN', message: 'Invalid session token. Please sign in again.' });
    return;
  }

  try {
    const user = await UserModel.findById(payload.id)
      .select('tokenVersion accountStatus suspendedUntil statusReason')
      .lean();
    if (!user) {
      res.status(401).json({
        error: 'ACCOUNT_UNAVAILABLE',
        message: 'This account no longer exists. Please sign in again.',
      });
      return;
    }
    const currentVersion = Number((user as any).tokenVersion || 0);
    if (currentVersion !== payload.tokenVersion) {
      res.status(401).json({
        error: 'SESSION_REVOKED',
        message: 'Your session was ended for security reasons. Please sign in again.',
      });
      return;
    }
    const status = effectiveAccountStatus(user as any);
    if (status === 'banned') {
      res.status(403).json({
        error: 'ACCOUNT_BANNED',
        message:
          'This account has been permanently banned for violating our Community Guidelines. Contact support if you believe this is a mistake.',
      });
      return;
    }
    if (status === 'suspended') {
      const until = (user as any).suspendedUntil ? new Date((user as any).suspendedUntil) : null;
      const suffix =
        until && !Number.isNaN(until.getTime())
          ? ` This suspension ends on ${until.toISOString().slice(0, 10)}.`
          : '';
      res.status(403).json({
        error: 'ACCOUNT_SUSPENDED',
        message: `This account is suspended for violating our Community Guidelines.${suffix}`,
      });
      return;
    }
    req.user = { id: payload.id, email: payload.email };
    next();
  } catch (err) {
    next(err);
  }
}

export const requireAuth = authenticate;
