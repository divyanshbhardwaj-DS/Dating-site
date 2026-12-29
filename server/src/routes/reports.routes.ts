import { Router } from 'express';
import { z } from 'zod';
import { getMyReports, postReport } from '../controllers/safety.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { socialLimiter } from '../middleware/rateLimit.middleware.js';
import { validateBody } from '../middleware/validation.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

const reportSchema = z.object({
  target_type: z.enum(['user', 'profile', 'post', 'comment', 'message', 'media']),
  target_id: z.string().min(1).max(128),
  reason: z.enum([
    'harassment',
    'sexual_content',
    'minor_safety',
    'compensated_dating',
    'spam',
    'scam',
    'impersonation',
    'violence',
    'other',
  ]),
  details: z.string().max(1000).nullable().optional(),
});

router.use(authenticate);

router.get('/mine', asyncHandler(getMyReports));
router.post('/', socialLimiter, validateBody(reportSchema), asyncHandler(postReport));

export default router;
