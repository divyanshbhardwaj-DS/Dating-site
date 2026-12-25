import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { listMyNotifications, readMyNotification } from '../controllers/notification.controller.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();
router.use(authenticate);
router.get('/', asyncHandler(listMyNotifications));
router.post('/:notificationId/read', asyncHandler(readMyNotification));
export default router;
