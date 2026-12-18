import jwt, { type SignOptions } from 'jsonwebtoken';

export interface AuthTokenPayload {
  id: string;
  email?: string;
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
    return 'aura_chat_dev_only_jwt_secret_change_me';
  }
  return secret;
}

export function signAuthToken(user: { id: string; email: string }): string {
  const expiresIn = (process.env.JWT_EXPIRES_IN?.trim() || '7d') as SignOptions['expiresIn'];
  return jwt.sign(
    { id: user.id, email: user.email },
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
  };
  const id = String(decoded.sub || decoded.id || '').trim();
  if (!id) {
    throw new Error('Token is missing a subject.');
  }
  return { id, email: typeof decoded.email === 'string' ? decoded.email : undefined };
}
