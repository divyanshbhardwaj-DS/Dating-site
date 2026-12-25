import type { NextFunction, Request, Response } from 'express';
import { UserModel } from '../models/User.js';
import { isObjectIdString } from '../utils/ids.js';
import { verifyAuthToken, type AuthTokenPayload } from '../utils/jwt.js';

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
    // Deleted accounts must lose access immediately, even if an old JWT has
    // not expired yet (there is no server-side session store to revoke).
    const exists = await UserModel.exists({ _id: payload.id });
    if (!exists) {
      res.status(401).json({
        error: 'ACCOUNT_UNAVAILABLE',
        message: 'This account no longer exists. Please sign in again.',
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
