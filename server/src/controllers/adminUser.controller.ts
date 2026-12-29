import type { Request, Response } from 'express';
import { notifyMissingAgeDetails } from '../services/ageNotice.service.js';
import { adminDeleteUser, adminListUsers } from '../services/adminUser.service.js';

export async function listUsers(req: Request, res: Response): Promise<void> {
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const page = Number.parseInt(String(req.query.page || '1'), 10) || 1;
  const limit = Number.parseInt(String(req.query.limit || '20'), 10) || 20;
  res.json(await adminListUsers({ search, page, limit }));
}

export async function deleteUser(req: Request, res: Response): Promise<void> {
  const userId = Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId;
  res.json(await adminDeleteUser(String(userId || '')));
}

export async function notifyAgeDetails(req: Request, res: Response): Promise<void> {
  const sendEmails = req.body?.sendEmails !== false && req.body?.send_emails !== false;
  const skipExisting = req.body?.skipExisting !== false && req.body?.skip_existing !== false;
  res.json(await notifyMissingAgeDetails({ sendEmails, skipExisting }));
}
