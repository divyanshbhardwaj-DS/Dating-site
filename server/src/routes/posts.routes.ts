import { Router } from 'express';
import { z } from 'zod';
import {
  createComment,
  createPost,
  deleteComment,
  deletePost,
  getPost,
  likePost,
  listComments,
  listUserPosts,
  unlikePost,
} from '../controllers/post.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { socialLimiter } from '../middleware/rateLimit.middleware.js';
import { validateBody } from '../middleware/validation.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

const createPostSchema = z.object({
  caption: z.string().max(2200).nullable().optional(),
  mediaIds: z.array(z.string().min(1).max(128)).min(1).max(10),
});

const commentSchema = z.object({
  text: z.string().trim().min(1).max(500),
});

router.use(authenticate);

router.post('/', socialLimiter, validateBody(createPostSchema), asyncHandler(createPost));
router.get('/user/:userId', asyncHandler(listUserPosts));
router.get('/:postId/comments', asyncHandler(listComments));
router.post(
  '/:postId/comments',
  socialLimiter,
  validateBody(commentSchema),
  asyncHandler(createComment)
);
router.delete('/:postId/comments/:commentId', socialLimiter, asyncHandler(deleteComment));
router.post('/:postId/like', socialLimiter, asyncHandler(likePost));
router.delete('/:postId/like', socialLimiter, asyncHandler(unlikePost));
router.get('/:postId', asyncHandler(getPost));
router.delete('/:postId', socialLimiter, asyncHandler(deletePost));

export default router;
