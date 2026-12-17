import '../env.js';

/**
 * Allowed browser origins, derived from CLIENT_URL and optional CORS_ORIGIN
 * (both accept comma-separated lists). Defaults to the local Vite dev server
 * so CORS is never accidentally open to every origin.
 */
export function getAllowedOrigins(): string[] {
  const configured = [process.env.CORS_ORIGIN, process.env.CLIENT_URL]
    .flatMap((value) => (value || '').split(','))
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  const unique = Array.from(new Set(configured));
  if (unique.length > 0) return unique;
  return ['http://localhost:5173'];
}
