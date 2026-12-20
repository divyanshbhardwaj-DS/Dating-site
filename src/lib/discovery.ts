/**
 * Discovery helpers for the Mingloo home feed.
 *
 * Distances are deliberately simulated for now: there is no geolocation
 * stored yet, so every member gets a stable pseudo-distance within 10 km.
 * The value is derived from the user id, which keeps it consistent between
 * the swipe deck and the profile page.
 */

export function initials(name?: string | null): string {
  return (name || '?')
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

/** FNV-1a hash -> stable fraction in [0, 1). */
function hashFraction(seed: string): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 4294967296;
}

/** Stable simulated distance in the 0.4 – 9.9 km range. */
export function simulatedDistanceKm(userId: string): number {
  const value = 0.4 + hashFraction(userId) * 9.5;
  return Math.round(value * 10) / 10;
}

export function formatDistance(km: number): string {
  return `${km.toFixed(1)} km away`;
}

const PROFILE_GRADIENTS = [
  'linear-gradient(150deg, #7c3aed 0%, #db2777 100%)',
  'linear-gradient(150deg, #0ea5e9 0%, #6366f1 55%, #a855f7 100%)',
  'linear-gradient(150deg, #f59e0b 0%, #ec4899 100%)',
  'linear-gradient(150deg, #10b981 0%, #0ea5e9 100%)',
  'linear-gradient(150deg, #ef4444 0%, #7c3aed 100%)',
  'linear-gradient(150deg, #14b8a6 0%, #6366f1 100%)',
];

export function profileGradient(seed: string): string {
  return PROFILE_GRADIENTS[Math.floor(hashFraction(`gradient:${seed}`) * PROFILE_GRADIENTS.length)];
}

export function memberSince(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}
