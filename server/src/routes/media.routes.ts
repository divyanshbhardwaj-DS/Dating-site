import { Router } from 'express';
import { deleteMedia, getMediaMetadata, getMediaUrl } from '../controllers/media.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.use(authenticate);

router.get('/:mediaId', asyncHandler(getMediaMetadata));
router.get('/:mediaId/url', asyncHandler(getMediaUrl));
router.delete('/:mediaId', asyncHandler(deleteMedia));

export default router;
