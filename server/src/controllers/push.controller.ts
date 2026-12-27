import type { Request, Response } from 'express';
import { getPushConfig, removePushSubscription, savePushSubscription, type BrowserPushSubscription } from '../services/push.service.js';

export function getPushConfiguration(_req: Request, res: Response): void {
  res.json(getPushConfig());
}

export async function upsertMyPushSubscription(req: Request, res: Response): Promise<void> {
  await savePushSubscription(req.user!.id, req.body as BrowserPushSubscription);
  res.status(204).end();
}

export async function deleteMyPushSubscription(req: Request, res: Response): Promise<void> {
  await removePushSubscription(req.user!.id, String(req.body.endpoint));
  res.status(204).end();
}
