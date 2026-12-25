import { Router } from 'express';
import { z } from 'zod';
import { completeUploadHandler, presignUpload } from '../controllers/upload.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { validateBody } from '../middleware/validation.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

const presignSchema = z.object({
  scope: z.enum(['profile', 'gallery', 'cover', 'post', 'chat', 'payment']),
  chatId: z.string().min(1).max(128).optional(),
  category: z.enum(['image', 'video', 'audio', 'voice', 'document']),
  fileName: z.string().min(1).max(255),
  contentType: z.string().min(3).max(120),
  size: z.number().int().positive(),
});

const completeSchema = z.object({
  mediaId: z.string().min(1).max(128),
  durationMs: z.number().nonnegative().max(6 * 60 * 60 * 1000).optional(),
});

router.use(authenticate);

router.post('/presign', validateBody(presignSchema), asyncHandler(presignUpload));
router.post('/complete', validateBody(completeSchema), asyncHandler(completeUploadHandler));

export default router;
