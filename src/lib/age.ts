/** Minimum age required to use Mingloo (mirrors the backend MIN_AGE). */
export const MIN_AGE = 18;

/**
 * Validate a YYYY-MM-DD date of birth for an adult account.
 * Returns an error message, or null when valid.
 */
export function dateOfBirthError(value: string, required = true): string | null {
  if (!value) {
    return required ? `Date of birth is required to confirm that you are at least ${MIN_AGE}.` : null;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'Use the YYYY-MM-DD date format.';
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return 'Enter a valid calendar date.';
  }
  const now = new Date();
  let age = now.getUTCFullYear() - date.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - date.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < date.getUTCDate())) age -= 1;
  if (age < MIN_AGE) {
    return `Mingloo is for adults aged ${MIN_AGE} and over. You must be at least ${MIN_AGE} years old to use this app.`;
  }
  if (age > 120) return `Enter a valid date of birth for someone aged ${MIN_AGE} to 120.`;
  return null;
}
