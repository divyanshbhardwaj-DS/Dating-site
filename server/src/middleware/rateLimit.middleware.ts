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
