import { Router } from 'express';
import { z } from 'zod';
import { getMe, getUser, listUsers, updateMe } from '../controllers/profile.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { validateBody } from '../middleware/validation.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

const updateSchema = z.object({
  display_name: z.string().trim().min(1).max(40).optional(),
  gender: z.enum(['male', 'female', 'other']).optional(),
  avatar_url: z.string().max(2048).nullable().optional(),
  avatarMediaId: z.string().max(128).nullable().optional(),
});

router.use(authenticate);

router.get('/me', asyncHandler(getMe));
router.put('/me', validateBody(updateSchema), asyncHandler(updateMe));
router.get('/users', asyncHandler(listUsers));
router.get('/users/:userId', asyncHandler(getUser));

export default router;
