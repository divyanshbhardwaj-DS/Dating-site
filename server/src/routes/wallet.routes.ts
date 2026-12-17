import { Router } from 'express';
import { z } from 'zod';
import {
  buyPlan,
  cancelPlanSubscription,
  getGifts,
  getPlans,
  getWallet,
} from '../controllers/wallet.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { validateBody } from '../middleware/validation.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

const purchaseSchema = z.object({
  planId: z.string().min(1).max(128),
});

router.use(authenticate);

router.get('/', asyncHandler(getWallet));
router.get('/gifts', asyncHandler(getGifts));
router.get('/plans', asyncHandler(getPlans));
router.post('/purchase', validateBody(purchaseSchema), asyncHandler(buyPlan));
router.post('/subscriptions/:subscriptionId/cancel', asyncHandler(cancelPlanSubscription));

export default router;
