import { lazy, type ComponentType } from 'react';

const RELOAD_GUARD_KEY = 'mingloo_chunk_reload_at';
const RELOAD_GUARD_WINDOW_MS = 15_000;

/**
 * True for errors raised when a lazy route chunk cannot be fetched, which
 * usually happens after a new deployment replaces the hashed asset files.
 */
export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error ?? '');
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Loading chunk [\w-]+ failed|Unable to preload CSS|Failed to load module script/i.test(
    message
  );
}

/**
 * Reload the page once to pick up the current deployment. A short session
 * guard prevents an endless reload loop if the error keeps happening.
 */
export function reloadOnceForChunkError(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const last = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || 0);
    if (Number.isFinite(last) && Date.now() - last < RELOAD_GUARD_WINDOW_MS) return false;
    sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    // Without sessionStorage we cannot guarantee a reload won't loop.
    return false;
  }
  window.location.reload();
  return true;
}

/** React.lazy with one automatic reload when a chunk is missing after deploy. */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      return await factory();
    } catch (error) {
      if (isChunkLoadError(error) && reloadOnceForChunkError()) {
        // Keep Suspense's fallback on screen until the page reloads.
        return await new Promise<never>(() => {});
      }
      throw error;
    }
  });
}
