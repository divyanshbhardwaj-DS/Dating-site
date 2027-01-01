import type { Request, Response } from 'express';
import { assertActiveAdultAccount } from '../services/accountGuard.service.js';
import { likeProfile } from '../services/like.service.js';
import {
  checkUsernameAvailability,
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
    username: req.body.username,
    bio: req.body.bio,
    gender: req.body.gender,
    date_of_birth: req.body.date_of_birth,
    location: req.body.location,
    website: req.body.website,
    show_gender: req.body.show_gender,
    show_age: req.body.show_age,
    avatar_url: req.body.avatar_url,
    avatarMediaId: req.body.avatarMediaId,
    coverMediaId: req.body.coverMediaId,
  });
  res.json(payload);
}

export async function usernameAvailable(req: Request, res: Response): Promise<void> {
  const raw = req.query.username;
  const username = Array.isArray(raw) ? raw[0] : raw;
  const result = await checkUsernameAvailability(String(username || ''), req.user!.id);
  res.json(result);
}

export async function listUsers(req: Request, res: Response): Promise<void> {
  await assertActiveAdultAccount(req.user!.id);
  const users = await getPublicUsers(req.user!.id);
  res.json({ users });
}

export async function getUser(req: Request, res: Response): Promise<void> {
  await assertActiveAdultAccount(req.user!.id);
  const raw = req.params.userId;
  const userId = Array.isArray(raw) ? raw[0] : raw;
  const user = await getPublicUser(String(userId || ''), req.user!.id);
  res.json({ user });
}

export async function likeUser(req: Request, res: Response): Promise<void> {
  const raw = req.params.userId;
  const userId = Array.isArray(raw) ? raw[0] : raw;
  const result = await likeProfile(req.user!.id, String(userId || ''));
  res.json(result);
}
