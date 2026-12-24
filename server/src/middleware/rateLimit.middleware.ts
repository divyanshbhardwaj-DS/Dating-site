import rateLimit from 'express-rate-limit';

const isTest = () => process.env.NODE_ENV === 'test';

/** General API protection: 300 requests per minute per IP. */
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: isTest,
  message: { error: 'RATE_LIMITED', message: 'Rate limit exceeded. Please slow down requests.' },
});

/** Stricter protection for register/login endpoints against credential stuffing. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50,
  standardHeaders: true,
  legacyHeaders: false,
  skip: isTest,
  message: { error: 'RATE_LIMITED', message: 'Too many authentication attempts. Please try again later.' },
});

/** Anti-spam limit for follows, posts, likes and comments. */
export const socialLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  skip: isTest,
  message: { error: 'RATE_LIMITED', message: 'Too many actions. Please slow down and try again later.' },
});

/** Admin panel login attempts — strict to slow down password guessing. */
export const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: isTest,
  message: {
    error: 'RATE_LIMITED',
    message: 'Too many admin login attempts. Please try again later.',
  },
});

/** Payment actions (order creation, UTR submission, admin review) — stricter. */
export const paymentLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  skip: isTest,
  message: {
    error: 'RATE_LIMITED',
    message: 'Too many payment requests. Please wait a moment and try again.',
  },
});
