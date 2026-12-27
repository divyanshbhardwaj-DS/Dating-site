import { Router } from 'express';
import { z } from 'zod';
import {
  getMe,
  getUser,
  likeUser,
  listUsers,
  updateMe,
  usernameAvailable,
} from '../controllers/profile.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { socialLimiter } from '../middleware/rateLimit.middleware.js';
import { validateBody } from '../middleware/validation.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

const updateSchema = z.object({
  display_name: z.string().trim().min(1).max(40).optional(),
  username: z.string().trim().min(3).max(24).optional(),
  bio: z.string().max(150).nullable().optional(),
  gender: z.enum(['male', 'female', 'other']).nullable().optional(),
  date_of_birth: z.string().max(20).nullable().optional(),
  location: z.string().max(80).nullable().optional(),
  website: z.string().max(2048).nullable().optional(),
  show_gender: z.boolean().optional(),
  show_age: z.boolean().optional(),
  avatar_url: z.string().max(2048).nullable().optional(),
  avatarMediaId: z.string().max(128).nullable().optional(),
  coverMediaId: z.string().max(128).nullable().optional(),
});

router.use(authenticate);

router.get('/me', asyncHandler(getMe));
router.put('/me', validateBody(updateSchema), asyncHandler(updateMe));
router.get('/username-available', asyncHandler(usernameAvailable));
router.get('/users', asyncHandler(listUsers));
router.get('/users/:userId', asyncHandler(getUser));
router.post('/users/:userId/like', socialLimiter, asyncHandler(likeUser));

export default router;
