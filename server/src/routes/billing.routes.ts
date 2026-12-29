import { Router } from 'express';
import { z } from 'zod';
import {
  getBillingConfigHandler,
  googlePlayRtdnHandler,
  listGooglePlayPurchasesHandler,
  restoreGooglePlayPurchasesHandler,
  verifyGooglePlayPurchaseHandler,
} from '../controllers/billing.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { paymentLimiter } from '../middleware/rateLimit.middleware.js';
import { validateBody } from '../middleware/validation.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

const verifySchema = z.object({
  planId: z.string().min(1).max(128).optional(),
  plan_id: z.string().min(1).max(128).optional(),
  productId: z.string().min(1).max(128).optional(),
  product_id: z.string().min(1).max(128).optional(),
  purchaseToken: z.string().min(1).max(4096).optional(),
  purchase_token: z.string().min(1).max(4096).optional(),
}).refine(
  (value) => Boolean((value.productId || value.product_id) && (value.purchaseToken || value.purchase_token)),
  { message: 'productId and purchaseToken are required.' }
);

const restoreSchema = z.object({
  purchases: z
    .array(
      z.object({
        planId: z.string().min(1).max(128).nullable().optional(),
        plan_id: z.string().min(1).max(128).nullable().optional(),
        productId: z.string().min(1).max(128),
        product_id: z.string().min(1).max(128).optional(),
        purchaseToken: z.string().min(1).max(4096),
        purchase_token: z.string().min(1).max(4096).optional(),
      })
    )
    .max(25)
    .optional(),
});

// Server-to-server RTDN push verification uses its own shared secret (no user JWT).
router.post('/google/rtdn', asyncHandler(googlePlayRtdnHandler));

router.use(paymentLimiter, authenticate);

router.get('/config', asyncHandler(getBillingConfigHandler));
router.post('/google/verify', validateBody(verifySchema), asyncHandler(verifyGooglePlayPurchaseHandler));
router.post('/google/restore', validateBody(restoreSchema), asyncHandler(restoreGooglePlayPurchasesHandler));
router.get('/google/purchases', asyncHandler(listGooglePlayPurchasesHandler));

export default router;
