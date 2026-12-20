import type { Request, Response } from 'express';
import {
  getPublicUser,
  getPublicUsers,
  getUserProfilePayload,
  updateUserProfile,
} from '../services/profile.service.js';

export async function getMe(req: Request, res: Response): Promise<void> {
  const payload = await getUserProfilePayload(req.user!.id);
  res.json(payload);
}

export async function updateMe(req: Request, res: Response): Promise<void> {
  const payload = await updateUserProfile(req.user!.id, {
    display_name: req.body.display_name,
    gender: req.body.gender,
    avatar_url: req.body.avatar_url,
    avatarMediaId: req.body.avatarMediaId,
  });
  res.json(payload);
}

export async function listUsers(req: Request, res: Response): Promise<void> {
  const users = await getPublicUsers(req.user!.id);
  res.json({ users });
}

export async function getUser(req: Request, res: Response): Promise<void> {
  const raw = req.params.userId;
  const userId = Array.isArray(raw) ? raw[0] : raw;
  const user = await getPublicUser(String(userId || ''), req.user!.id);
  res.json({ user });
}
