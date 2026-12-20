import { Router } from 'express';
import {
  follow,
  getFollowers,
  getFollowing,
  unfollow,
} from '../controllers/follow.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { socialLimiter } from '../middleware/rateLimit.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.use(authenticate);

router.post('/:userId/follow', socialLimiter, asyncHandler(follow));
router.delete('/:userId/follow', socialLimiter, asyncHandler(unfollow));
router.get('/:userId/followers', asyncHandler(getFollowers));
router.get('/:userId/following', asyncHandler(getFollowing));

export default router;
