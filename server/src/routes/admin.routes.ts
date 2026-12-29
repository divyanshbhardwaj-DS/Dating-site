import { Router } from 'express';
import { z } from 'zod';
import { adminLogin } from '../controllers/adminAuth.controller.js';
import { listAdminNotifications, readAdminNotification } from '../controllers/notification.controller.js';
import { deleteUser, listUsers, notifyAgeDetails } from '../controllers/adminUser.controller.js';
import {
  adminListModerationActionsHandler,
  adminListReportsHandler,
  adminResolveReportHandler,
  adminSetUserStatusHandler,
} from '../controllers/safety.controller.js';
import {
  getConfig,
  listOrders,
  putConfig,
  reconcile,
  rejectOrder,
  retryCredit,
  verifyOrder,
} from '../controllers/payment.controller.js';
import { requireAdmin } from '../middleware/admin.middleware.js';
import { adminLoginLimiter } from '../middleware/rateLimit.middleware.js';
import { validateBody } from '../middleware/validation.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

const adminLoginSchema = z.object({
  adminId: z.string().min(1).max(128),
  password: z.string().min(1).max(256),
});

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

const resolveReportSchema = z.object({
  action: z.enum(['dismiss', 'remove_content', 'warn', 'suspend', 'ban']),
  note: z.string().max(500).nullable().optional(),
  suspendDays: z.number().int().min(1).max(365).nullable().optional(),
  removeContent: z.boolean().nullable().optional(),
});

const userStatusSchema = z.object({
  status: z.enum(['active', 'suspended', 'banned']),
  reason: z.string().max(500).nullable().optional(),
  suspendDays: z.number().int().min(1).max(365).nullable().optional(),
});

const notifyAgeSchema = z.object({
  sendEmails: z.boolean().optional(),
  skipExisting: z.boolean().optional(),
});

// Public: exchange ADMIN_ID + ADMIN_PASSWORD for a short-lived admin token.
router.post('/login', adminLoginLimiter, validateBody(adminLoginSchema), asyncHandler(adminLogin));

// Everything below requires the admin token (regular user JWTs are rejected).
router.use(requireAdmin);

// Member account management (list/search and full cascade delete).
router.get('/users', asyncHandler(listUsers));
router.post('/users/notify-age', validateBody(notifyAgeSchema), asyncHandler(notifyAgeDetails));
router.delete('/users/:userId', asyncHandler(deleteUser));

// UGC moderation dashboard: report queue, actions, audit trail.
router.get('/moderation/reports', asyncHandler(adminListReportsHandler));
router.post(
  '/moderation/reports/:reportId/resolve',
  validateBody(resolveReportSchema),
  asyncHandler(adminResolveReportHandler)
);
router.get('/moderation/actions', asyncHandler(adminListModerationActionsHandler));
router.post(
  '/moderation/users/:userId/status',
  validateBody(userStatusSchema),
  asyncHandler(adminSetUserStatusHandler)
);

router.get('/notifications', asyncHandler(listAdminNotifications));
router.post('/notifications/:notificationId/read', asyncHandler(readAdminNotification));

router.get('/payments/config', asyncHandler(getConfig));
router.put('/payments/config', validateBody(upiConfigSchema), asyncHandler(putConfig));

router.get('/payments/orders', asyncHandler(listOrders));
router.post('/payments/orders/:orderId/verify', asyncHandler(verifyOrder));
router.post('/payments/orders/:orderId/reject', validateBody(rejectSchema), asyncHandler(rejectOrder));
router.post('/payments/orders/:orderId/retry-credit', asyncHandler(retryCredit));

router.post('/payments/reconcile', validateBody(reconcileSchema), asyncHandler(reconcile));

export default router;
