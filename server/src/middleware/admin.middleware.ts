import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors.js';
import { UserModel } from '../models/User.js';
import { isAdminEmail } from '../services/profile.service.js';

declare global {
  namespace Express {
    interface Request {
      admin?: { id: string; email: string };
    }
  }
}

/**
 * Admin identities come from environment configuration only — no credentials
 * are ever stored in payment documents or exposed through the API:
 *  - `User.role === 'admin'` (persistent), or
 *  - an email listed in the comma-separated `ADMIN_EMAILS` env variable
 *    (promoted to `role: 'admin'` on first admin request).
 *
 * Must run after `authenticate`.
 */
export async function requireAdmin(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await UserModel.findById(req.user!.id).select('email role').lean();
    if (!user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Please sign in again.');
    }

    const email = String(user.email || '').toLowerCase();
    const listedInEnv = isAdminEmail(email);

    if (user.role !== 'admin' && !listedInEnv) {
      throw new AppError(403, 'FORBIDDEN', 'Admin access is required for this action.');
    }

    if (user.role !== 'admin' && listedInEnv) {
      await UserModel.updateOne({ _id: user._id }, { $set: { role: 'admin' } });
    }

    req.admin = { id: String(user._id), email };
    next();
  } catch (err) {
    next(err);
  }
}
