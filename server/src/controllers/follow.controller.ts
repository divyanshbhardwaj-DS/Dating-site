import type { Request, Response } from 'express';
import {
  followUser,
  listFollowers,
  listFollowing,
  unfollowUser,
} from '../services/follow.service.js';
import { parsePagination } from '../utils/pagination.js';

function param(req: Request, name: string): string {
  const raw = req.params[name];
  return String((Array.isArray(raw) ? raw[0] : raw) || '');
}

export async function follow(req: Request, res: Response): Promise<void> {
  const result = await followUser(req.user!.id, param(req, 'userId'));
  res.json(result);
}

export async function unfollow(req: Request, res: Response): Promise<void> {
  const result = await unfollowUser(req.user!.id, param(req, 'userId'));
  res.json(result);
}

export async function getFollowers(req: Request, res: Response): Promise<void> {
  const pagination = parsePagination(req.query, { limit: 20, maxLimit: 50 });
  const result = await listFollowers(param(req, 'userId'), req.user!.id, pagination);
  res.json(result);
}

export async function getFollowing(req: Request, res: Response): Promise<void> {
  const pagination = parsePagination(req.query, { limit: 20, maxLimit: 50 });
  const result = await listFollowing(param(req, 'userId'), req.user!.id, pagination);
  res.json(result);
}
