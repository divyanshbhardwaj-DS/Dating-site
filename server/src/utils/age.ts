/** Minimum age required to use Mingloo (Google Play dating app policy). */
export const MIN_AGE = 18;
export const MAX_AGE = 120;

export function calculateAge(dateOfBirth: unknown, now: Date = new Date()): number | null {
  if (!dateOfBirth) return null;
  const dob = dateOfBirth instanceof Date ? dateOfBirth : new Date(String(dateOfBirth));
  if (Number.isNaN(dob.getTime())) return null;
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - dob.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  if (age < 0 || age > 130) return null;
  return age;
}

export function isAdultDateOfBirth(dateOfBirth: unknown, now: Date = new Date()): boolean {
  const age = calculateAge(dateOfBirth, now);
  return age !== null && age >= MIN_AGE && age <= MAX_AGE;
}

/**
 * Latest date of birth that belongs to someone aged 18 or older right now.
 * Use as a MongoDB filter: `dateOfBirth: { $lte: adultCutoffDate(), $ne: null }`.
 */
export function adultCutoffDate(now: Date = new Date()): Date {
  const cutoff = new Date(Date.UTC(now.getUTCFullYear() - MIN_AGE, now.getUTCMonth(), now.getUTCDate()));
  return cutoff;
}
