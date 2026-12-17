import type { NextFunction, Request, Response } from 'express';
import { verifyAuthToken } from '../utils/jwt.js';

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
export function authenticate(req: Request, res: Response, next: NextFunction): void {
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

  try {
    const payload = verifyAuthToken(token);
    req.user = { id: payload.id, email: payload.email };
    next();
  } catch (err: any) {
    if (err?.name === 'TokenExpiredError') {
      res.status(401).json({ error: 'TOKEN_EXPIRED', message: 'Your session expired. Please sign in again.' });
      return;
    }
    res.status(401).json({ error: 'INVALID_TOKEN', message: 'Invalid session token. Please sign in again.' });
  }
}

export const requireAuth = authenticate;
