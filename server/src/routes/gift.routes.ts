import { Router } from 'express';
import { getBox, getHistory, getLeaderboard } from '../controllers/gift.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.use(authenticate);

router.get('/box', asyncHandler(getBox));
router.get('/history', asyncHandler(getHistory));
router.get('/leaderboard', asyncHandler(getLeaderboard));

export default router;
