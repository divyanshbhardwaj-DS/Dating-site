import { AppError } from '../errors.js';
import { UserModel } from '../models/User.js';
import { isObjectIdString } from '../utils/ids.js';
import { MIN_AGE, adultCutoffDate, calculateAge } from '../utils/age.js';

export type EffectiveAccountStatus = 'active' | 'suspended' | 'banned';

type UserLike = {
  _id?: any;
  accountStatus?: string | null;
  suspendedUntil?: Date | string | null;
  dateOfBirth?: Date | string | null;
  onboarded?: boolean | null;
  tokenVersion?: number | null;
  email?: string | null;
  name?: string | null;
};

/** Resolve suspension expiry lazily so expired suspensions automatically end. */
export function effectiveAccountStatus(user: UserLike | null | undefined): EffectiveAccountStatus {
  if (!user) return 'active';
  if (user.accountStatus === 'banned') return 'banned';
  if (user.accountStatus === 'suspended') {
    if (user.suspendedUntil) {
      const until = new Date(user.suspendedUntil).getTime();
      if (Number.isFinite(until) && until <= Date.now()) return 'active';
    }
    return 'suspended';
  }
  return 'active';
}

export function isAdultUserRecord(user: UserLike | null | undefined): boolean {
  if (!user || !user.dateOfBirth) return false;
  const age = calculateAge(user.dateOfBirth);
  return age !== null && age >= MIN_AGE;
}

/** True only for an active (or expiry-lapsed suspended), onboarded adult. */
export function isEligibleAdultUser(user: UserLike | null | undefined): boolean {
  if (!user) return false;
  return effectiveAccountStatus(user) === 'active' && Boolean(user.onboarded) && isAdultUserRecord(user);
}

/**
 * MongoDB filter matching accounts that are eligible for discovery, matching,
 * messaging and public profile viewing: onboarded, 18+, and not banned or
 * currently suspended.
 */
export function activeAdultUserFilter(now: Date = new Date()): Record<string, any> {
  return {
    onboarded: true,
    dateOfBirth: { $ne: null, $lte: adultCutoffDate(now) },
    $or: [
      { accountStatus: 'active' },
      // Accounts created before the moderation status field existed have no
      // accountStatus stored; treat missing/null the same as 'active'.
      { accountStatus: null },
      { accountStatus: 'suspended', suspendedUntil: { $ne: null, $lte: now } },
    ],
  };
}

export function assertAccountUsable(user: UserLike | null | undefined): void {
  const status = effectiveAccountStatus(user);
  if (status === 'banned') {
    throw new AppError(
      403,
      'ACCOUNT_BANNED',
      'This account has been permanently banned for violating our Community Guidelines. Contact support if you believe this is a mistake.'
    );
  }
  if (status === 'suspended') {
    const until = user?.suspendedUntil ? new Date(user.suspendedUntil) : null;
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
}

/**
 * Central guard for every dating/social action: the account must exist, not be
 * banned/suspended, and have a backend-verified date of birth proving 18+.
 */
export async function assertActiveAdultAccount(
  userId: string,
  options: { requireOnboarded?: boolean } = {}
): Promise<any> {
  if (!isObjectIdString(userId)) {
    throw new AppError(401, 'ACCOUNT_UNAVAILABLE', 'Your session is no longer valid. Please sign in again.');
  }
  const user = await UserModel.findById(userId)
    .select('accountStatus suspendedUntil dateOfBirth onboarded tokenVersion name email')
    .lean();
  if (!user) {
    throw new AppError(401, 'ACCOUNT_UNAVAILABLE', 'This account no longer exists. Please sign in again.');
  }
  assertAccountUsable(user);
  if (!user.dateOfBirth) {
    throw new AppError(
      403,
      'DATE_OF_BIRTH_REQUIRED',
      `Add your date of birth to confirm that you are at least ${MIN_AGE}. Mingloo is for adults aged 18 and over.`
    );
  }
  const age = calculateAge(user.dateOfBirth);
  if (age === null || age < MIN_AGE) {
    throw new AppError(
      403,
      'AGE_RESTRICTED',
      'Mingloo is restricted to adults aged 18 and over. Under-18 accounts cannot use discovery, matching, chat or social features.'
    );
  }
  if (options.requireOnboarded && !user.onboarded) {
    throw new AppError(403, 'PROFILE_SETUP_REQUIRED', 'Please finish setting up your profile first.');
  }
  return user;
}

/** Public profiles/matching targets must be active, onboarded adults. */
export async function getEligibleTargetUser(targetId: string): Promise<any> {
  if (!isObjectIdString(targetId)) {
    throw new AppError(400, 'INVALID_USER_ID', 'Invalid user id.');
  }
  const user = await UserModel.findById(targetId)
    .select('accountStatus suspendedUntil dateOfBirth onboarded tokenVersion name email gender bio username verified avatarUrl profileImageId')
    .lean();
  if (!user || effectiveAccountStatus(user as any) !== 'active') {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  }
  const age = calculateAge((user as any).dateOfBirth);
  if (!(user as any).onboarded || age === null || age < MIN_AGE) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  }
  return user;
}
