import { Router } from 'express';
import { z } from 'zod';
import {
  createOrder,
  getMyOrder,
  getMyOrders,
  postUtr,
  postPaymentProof,
} from '../controllers/payment.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { validateBody } from '../middleware/validation.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

const createOrderSchema = z.object({
  planId: z.string().min(1).max(128),
});

const utrSchema = z.object({
  utr: z.string().min(10).max(64),
});

const paymentProofSchema = z.object({
  mediaId: z.string().min(1).max(128),
  utr: z.string().min(10).max(64).optional(),
});

router.use(authenticate);

router.post('/orders', validateBody(createOrderSchema), asyncHandler(createOrder));
router.get('/orders', asyncHandler(getMyOrders));
router.get('/orders/:orderId', asyncHandler(getMyOrder));
router.post('/orders/:orderId/utr', validateBody(utrSchema), asyncHandler(postUtr));
router.post('/orders/:orderId/proof', validateBody(paymentProofSchema), asyncHandler(postPaymentProof));

export default router;
