import { Router } from 'express';
import { z } from 'zod';
import { deleteMe, login, me, register } from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authLimiter } from '../middleware/rateLimit.middleware.js';
import { validateBody } from '../middleware/validation.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

const registerSchema = z.object({
  email: z.string().min(3).max(254).email(),
  password: z.string().min(6).max(200),
  name: z.string().trim().min(1).max(60).optional(),
});

const loginSchema = z.object({
  email: z.string().min(3).max(254).email(),
  password: z.string().min(1).max(200),
});

router.post('/register', authLimiter, validateBody(registerSchema), asyncHandler(register));
router.post('/login', authLimiter, validateBody(loginSchema), asyncHandler(login));
router.get('/me', authenticate, asyncHandler(me));
router.delete('/me', authenticate, asyncHandler(deleteMe));

export default router;
