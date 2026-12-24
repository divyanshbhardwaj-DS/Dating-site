/**
 * Auth storage keys shared by the API client and the auth provider.
 * Renaming the brand must not leave stale keys behind, so they live here.
 */
export const AUTH_TOKEN_KEY = 'mingloo_jwt_token';
export const AUTH_EXPIRED_EVENT = 'mingloo:auth-expired';

/** Separate, short-lived admin panel session (never mixed with user login). */
export const ADMIN_TOKEN_KEY = 'mingloo_admin_token';
export const ADMIN_EXPIRED_EVENT = 'mingloo:admin-expired';
