import type { Request, Response } from 'express';
import { AppError } from '../errors.js';
import { listNotifications, markNotificationRead } from '../services/notification.service.js';

export async function listMyNotifications(req: Request, res: Response): Promise<void> {
  res.json({ notifications: await listNotifications('user', req.user!.id) });
}

export async function readMyNotification(req: Request, res: Response): Promise<void> {
  const notification = await markNotificationRead('user', req.user!.id, String(req.params.notificationId || ''));
  if (!notification) throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
  res.json({ notification });
}

export async function listAdminNotifications(req: Request, res: Response): Promise<void> {
  res.json({ notifications: await listNotifications('admin', req.admin!.id) });
}

export async function readAdminNotification(req: Request, res: Response): Promise<void> {
  const notification = await markNotificationRead('admin', req.admin!.id, String(req.params.notificationId || ''));
  if (!notification) throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
  res.json({ notification });
}
