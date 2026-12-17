import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  createChat,
  getMessages,
  listChats,
  listConversations,
  postMessage,
  sendGift,
  startConversation,
  uploadChatMedia,
} from '../controllers/chat.controller.js';
import { MAX_FILE_SIZES } from '../config/limits.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { validateBody } from '../middleware/validation.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZES.video, files: 1 },
});

const startChatSchema = z.object({
  userId: z.string().min(1).max(128).optional(),
  participantId: z.string().min(1).max(128).optional(),
}).refine((value) => Boolean(value.userId || value.participantId), {
  message: 'userId is required.',
});

const messageSchema = z.object({
  text: z.string().max(2000).optional(),
  content: z.string().max(2000).optional(),
  mediaId: z.string().min(1).max(128).nullable().optional(),
});

const giftSchema = z.object({
  giftId: z.string().min(1).max(128),
});

router.use(authenticate);

// Frontend-compatible conversation aliases.
router.get('/conversations', asyncHandler(listConversations));
router.post('/conversations', validateBody(startChatSchema), asyncHandler(startConversation));
router.get('/conversations/:conversationId/messages', asyncHandler(getMessages));
router.post(
  '/conversations/:conversationId/messages',
  validateBody(messageSchema),
  asyncHandler(postMessage)
);
router.post(
  '/conversations/:conversationId/media',
  upload.single('file'),
  asyncHandler(uploadChatMedia)
);
router.post(
  '/conversations/:conversationId/gifts',
  validateBody(giftSchema),
  asyncHandler(sendGift)
);

// Canonical routes required by the API contract.
router.get('/', asyncHandler(listChats));
router.post('/', validateBody(startChatSchema), asyncHandler(createChat));
router.get('/:chatId/messages', asyncHandler(getMessages));
router.post('/:chatId/messages', validateBody(messageSchema), asyncHandler(postMessage));

export default router;
