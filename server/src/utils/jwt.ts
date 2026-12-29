import jwt, { type SignOptions } from 'jsonwebtoken';

export interface AuthTokenPayload {
  id: string;
  email?: string;
  /** User.tokenVersion at issue time; a mismatch revokes the token. */
  tokenVersion: number;
}

/**
 * Read the JWT signing secret at request time so dotenv has always loaded.
 * In production a missing secret is a fatal configuration error; in
 * development a throwaway secret keeps local runs working.
 */
export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('JWT_SECRET must be configured in production.');
    }
    return 'mingloo_dev_only_jwt_secret_change_me';
  }
  return secret;
}

export function signAuthToken(user: { id: string; email: string; tokenVersion?: number }): string {
  const expiresIn = (process.env.JWT_EXPIRES_IN?.trim() || '7d') as SignOptions['expiresIn'];
  const tokenVersion = Number.isFinite(Number(user.tokenVersion)) ? Number(user.tokenVersion) : 0;
  return jwt.sign(
    { id: user.id, email: user.email, tv: tokenVersion },
    getJwtSecret(),
    { subject: user.id, expiresIn, algorithm: 'HS256' }
  );
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  const decoded = jwt.verify(token, getJwtSecret(), {
    algorithms: ['HS256'],
  }) as jwt.JwtPayload & {
    id?: string;
    email?: string;
    tv?: number;
  };
  const id = String(decoded.sub || decoded.id || '').trim();
  if (!id) {
    throw new Error('Token is missing a subject.');
  }
  // Admin panel tokens are a separate scope and must never authenticate as a user.
  if (decoded.scope === 'admin') {
    throw new Error('Admin tokens cannot be used as user sessions.');
  }
  const tokenVersion = Number.isInteger(decoded.tv) && (decoded.tv as number) >= 0 ? (decoded.tv as number) : 0;
  return {
    id,
    email: typeof decoded.email === 'string' ? decoded.email : undefined,
    tokenVersion,
  };
}

// ---------------------------------------------------------------------------
// Admin panel session (separate from regular user accounts)
// ---------------------------------------------------------------------------

/** Server-only admin credentials (ADMIN_ID + ADMIN_PASSWORD env vars). */
export function getAdminCredentials(): { adminId: string; password: string } {
  return {
    adminId: (process.env.ADMIN_ID || '').trim(),
    password: process.env.ADMIN_PASSWORD || '',
  };
}

function adminSessionSeconds(): number {
  const hours = Number.parseInt(process.env.ADMIN_SESSION_HOURS || '', 10);
  const safeHours = Number.isFinite(hours) && hours >= 1 && hours <= 72 ? hours : 12;
  return safeHours * 3600;
}

/**
 * Issue a short-lived admin panel token. It is deliberately a different
 * scope from user JWTs, so a normal logged-in account can never call the
 */
export function signAdminToken(adminId: string): { token: string; expiresAt: string } {
  const ttlSeconds = adminSessionSeconds();
  const token = jwt.sign({ scope: 'admin', adminId }, getJwtSecret(), {
    subject: `admin:${adminId}`,
    expiresIn: ttlSeconds,
    algorithm: 'HS256',
  });
  return { token, expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString() };
}

/** Validate an admin panel token; returns the admin id or null when invalid. */
export function verifyAdminToken(token: string): { adminId: string } | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret(), {
      algorithms: ['HS256'],
    }) as jwt.JwtPayload & { scope?: string; adminId?: string };
    if (decoded.scope !== 'admin' || typeof decoded.adminId !== 'string' || !decoded.adminId) {
      return null;
    }
    // Tokens issued for a previous ADMIN_ID stop working after the env changes.
    const { adminId } = getAdminCredentials();
    if (!adminId || decoded.adminId !== adminId) return null;
    return { adminId: decoded.adminId };
  } catch {
    return null;
  }
}
