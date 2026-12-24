import { Router } from 'express';
import { z } from 'zod';
import {
  getConfig,
  listOrders,
  putConfig,
  reconcile,
  rejectOrder,
  retryCredit,
  verifyOrder,
} from '../controllers/payment.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireAdmin } from '../middleware/admin.middleware.js';
import { validateBody } from '../middleware/validation.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

const upiConfigSchema = z.object({
  vpa: z.string().min(3).max(256),
  accountHolderName: z.string().min(2).max(100),
  qrImageDataUrl: z.string().max(1_000_000).nullable().optional(),
});

const rejectSchema = z.object({
  reason: z.string().max(300).optional(),
});

const reconcileSchema = z.object({
  csv: z.string().min(1).max(1_800_000),
});

router.use(authenticate, requireAdmin);

router.get('/config', asyncHandler(getConfig));
router.put('/config', validateBody(upiConfigSchema), asyncHandler(putConfig));

router.get('/orders', asyncHandler(listOrders));
router.post('/orders/:orderId/verify', asyncHandler(verifyOrder));
router.post('/orders/:orderId/reject', validateBody(rejectSchema), asyncHandler(rejectOrder));
router.post('/orders/:orderId/retry-credit', asyncHandler(retryCredit));

router.post('/reconcile', validateBody(reconcileSchema), asyncHandler(reconcile));

export default router;
