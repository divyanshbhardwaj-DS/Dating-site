import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.middleware.js';
import { listMyNotifications, readMyNotification } from '../controllers/notification.controller.js';
import { deleteMyPushSubscription, getPushConfiguration, upsertMyPushSubscription } from '../controllers/push.controller.js';
import { validateBody } from '../middleware/validation.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { isSupportedPushEndpoint } from '../services/push.service.js';

const router = Router();
router.use(authenticate);

const pushSubscriptionSchema = z.object({
  endpoint: z.string().url().max(2048).refine(isSupportedPushEndpoint, 'Unsupported push service endpoint.'),
  expirationTime: z.number().int().positive().nullable().optional(),
  keys: z.object({
    p256dh: z.string().min(1).max(256),
    auth: z.string().min(1).max(128),
  }).strict(),
}).strict();
const deletePushSubscriptionSchema = z.object({ endpoint: z.string().url().max(2048) }).strict();

router.get('/', asyncHandler(listMyNotifications));
router.post('/:notificationId/read', asyncHandler(readMyNotification));
router.get('/push/config', getPushConfiguration);
router.post('/push/subscriptions', validateBody(pushSubscriptionSchema), asyncHandler(upsertMyPushSubscription));
router.delete('/push/subscriptions', validateBody(deletePushSubscriptionSchema), asyncHandler(deleteMyPushSubscription));
export default router;
