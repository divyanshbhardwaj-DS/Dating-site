import type { Request, Response } from 'express';
import {
  createComment as createCommentService,
  createPost as createPostService,
  deleteComment as deleteCommentService,
  deletePost as deletePostService,
  getPost as getPostService,
  likePost as likePostService,
  listComments as listCommentsService,
  listUserPosts as listUserPostsService,
  unlikePost as unlikePostService,
} from '../services/post.service.js';
import { parsePagination } from '../utils/pagination.js';

function param(req: Request, name: string): string {
  const raw = req.params[name];
  return String((Array.isArray(raw) ? raw[0] : raw) || '');
}

export async function createPost(req: Request, res: Response): Promise<void> {
  const post = await createPostService(req.user!.id, {
    caption: req.body.caption,
    mediaIds: req.body.mediaIds,
  });
  res.status(201).json({ post });
}

export async function listUserPosts(req: Request, res: Response): Promise<void> {
  const pagination = parsePagination(req.query, { limit: 12, maxLimit: 48 });
  const result = await listUserPostsService(param(req, 'userId'), req.user!.id, pagination);
  res.json(result);
}

export async function getPost(req: Request, res: Response): Promise<void> {
  const post = await getPostService(param(req, 'postId'), req.user!.id);
  res.json({ post });
}

export async function deletePost(req: Request, res: Response): Promise<void> {
  const result = await deletePostService(param(req, 'postId'), req.user!.id);
  res.json(result);
}

export async function likePost(req: Request, res: Response): Promise<void> {
  const result = await likePostService(param(req, 'postId'), req.user!.id);
  res.json(result);
}

export async function unlikePost(req: Request, res: Response): Promise<void> {
  const result = await unlikePostService(param(req, 'postId'), req.user!.id);
  res.json(result);
}

export async function listComments(req: Request, res: Response): Promise<void> {
  const pagination = parsePagination(req.query, { limit: 30, maxLimit: 100 });
  const result = await listCommentsService(param(req, 'postId'), req.user!.id, pagination);
  res.json(result);
}

export async function createComment(req: Request, res: Response): Promise<void> {
  const result = await createCommentService(
    param(req, 'postId'),
    req.user!.id,
    req.body.text
  );
  res.status(201).json(result);
}

export async function deleteComment(req: Request, res: Response): Promise<void> {
  const result = await deleteCommentService(
    param(req, 'postId'),
    param(req, 'commentId'),
    req.user!.id
  );
  res.json(result);
}
