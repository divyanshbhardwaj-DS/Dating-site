import type { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import { AppError } from '../errors.js';
import { UserModel } from '../models/User.js';
import { SIGNUP_BONUS_COINS } from '../config/limits.js';
import { signAuthToken } from '../utils/jwt.js';
import {
  generateUniqueUsername,
  getUserProfilePayload,
  serializeProfile,
} from '../services/profile.service.js';
import {
  creditWallet,
  ensureWallet,
  getAuthWalletSummary,
  recordTransaction,
} from '../services/wallet.service.js';
import { adminDeleteUser } from '../services/adminUser.service.js';
import { effectiveAccountStatus } from '../services/accountGuard.service.js';

/** Valid bcrypt hash used only to equalize timing when an email is unknown. */
const DUMMY_PASSWORD_HASH =
  '$2b$12$YBSftRqpxd2p26grVdU8meDQdRNzhkXP.6F1v91H8b8QUD0IaCN5i';

function bcryptRounds(): number {
  const raw = Number.parseInt(process.env.BCRYPT_ROUNDS || '12', 10);
  if (!Number.isFinite(raw)) return 12;
  return Math.min(Math.max(raw, 4), 15);
}

export async function register(req: Request, res: Response): Promise<void> {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const rawName = typeof req.body.name === 'string' ? req.body.name.trim() : '';

  if (Buffer.byteLength(password, 'utf8') > 72) {
    throw new AppError(400, 'PASSWORD_TOO_LONG', 'Password must be 72 bytes or fewer.');
  }

  const existing = await UserModel.findOne({ email }).select('_id').lean();
  if (existing) {
    throw new AppError(409, 'EMAIL_IN_USE', 'An account with this email already exists.');
  }

  const fallbackName = email.split('@')[0]?.slice(0, 60) || 'User';
  const passwordHash = await bcrypt.hash(password, bcryptRounds());

  let user: any = null;
  let lastCreateError: any = null;
  for (let attempt = 0; attempt < 5 && !user; attempt += 1) {
    const username = await generateUniqueUsername(rawName || fallbackName);
    try {
      user = await UserModel.create({
        name: rawName || fallbackName,
        username,
        email,
        passwordHash,
        onboarded: false,
      });
    } catch (err: any) {
      lastCreateError = err;
      if (err?.code === 11000 && (err?.keyPattern?.username || err?.keyValue?.username)) {
        continue;
      }
      if (err?.code === 11000) {
        throw new AppError(409, 'EMAIL_IN_USE', 'An account with this email already exists.');
      }
      throw err;
    }
  }
  if (!user) {
    throw lastCreateError || new AppError(500, 'ACCOUNT_CREATE_FAILED', 'Could not create account.');
  }

  await ensureWallet(String(user._id));
  const bonus = Math.max(0, SIGNUP_BONUS_COINS);
  if (bonus > 0) {
    await creditWallet(String(user._id), bonus);
    await recordTransaction({
      userId: String(user._id),
      amount: bonus,
      kind: 'signup_bonus',
      description: 'Welcome bonus',
    });
  }

  const token = signAuthToken({
    id: String(user._id),
    email: user.email,
    tokenVersion: Number((user as any).tokenVersion || 0),
  });
  const { wallet, subscription } = await getAuthWalletSummary(String(user._id));
  const profile = serializeProfile(user.toObject(), null);

  res.status(201).json({
    token,
    user: profile,
    profile,
    wallet,
    subscription,
    isNewUser: true,
    bonusAwarded: bonus > 0,
    signupBonusCoins: bonus,
  });
}

export async function login(req: Request, res: Response): Promise<void> {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  const user = await UserModel.findOne({ email }).select('+passwordHash');
  const hash = user?.passwordHash || DUMMY_PASSWORD_HASH;
  const valid = await bcrypt.compare(password, hash);
  if (!user || !valid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  // Banned / suspended members cannot sign back in even with valid credentials.
  const accountStatus = effectiveAccountStatus(user as any);
  if (accountStatus === 'banned') {
    throw new AppError(
      403,
      'ACCOUNT_BANNED',
      'This account has been permanently banned for violating our Community Guidelines. Contact support if you believe this is a mistake.'
    );
  }
  if (accountStatus === 'suspended') {
    const until = user.suspendedUntil ? new Date(user.suspendedUntil) : null;
    const suffix =
      until && !Number.isNaN(until.getTime())
        ? ` This suspension ends on ${until.toISOString().slice(0, 10)}.`
        : '';
    throw new AppError(
      403,
      'ACCOUNT_SUSPENDED',
      `This account is suspended for violating our Community Guidelines.${suffix}`
    );
  }

  user.lastLoginAt = new Date();
  await user.save();

  const token = signAuthToken({
    id: String(user._id),
    email: user.email,
    tokenVersion: Number((user as any).tokenVersion || 0),
  });
  const { profile, wallet, subscription } = await getUserProfilePayload(String(user._id));

  res.json({
    token,
    user: profile,
    profile,
    wallet,
    subscription,
    isNewUser: false,
    bonusAwarded: false,
    signupBonusCoins: 0,
  });
}

export async function me(req: Request, res: Response): Promise<void> {
  const userId = req.user!.id;
  const { profile, wallet, subscription } = await getUserProfilePayload(userId);
  res.json({
    user: profile,
    profile,
    wallet,
    subscription,
  });
}

/** Permanently delete the signed-in member's account and all related data. */
export async function deleteMe(req: Request, res: Response): Promise<void> {
  await adminDeleteUser(req.user!.id);
  res.json({ success: true, message: 'Your account was permanently deleted.' });
}
