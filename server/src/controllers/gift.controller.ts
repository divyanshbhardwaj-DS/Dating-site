import type { Request, Response } from 'express';
import {
  getGiftBox,
  getGiftHistory,
  getGiftLeaderboard,
} from '../services/giftBox.service.js';

/** GET /api/gifts/box?userId= — own Gift Box, or an eligible member's public box. */
export async function getBox(req: Request, res: Response): Promise<void> {
  const viewerId = req.user!.id;
  const raw = req.query.userId;
  const requested = Array.isArray(raw) ? raw[0] : raw;
  const targetId = requested ? String(requested) : viewerId;
  const payload = await getGiftBox(targetId, viewerId);
  res.json(payload);
}

/** GET /api/gifts/history?page=&limit= — gifts the signed-in member received. */
export async function getHistory(req: Request, res: Response): Promise<void> {
  const payload = await getGiftHistory(req.user!.id, {
    page: req.query.page,
    limit: req.query.limit,
  });
  res.json(payload);
}

/** GET /api/gifts/leaderboard?period=weekly|monthly|all_time&page=&limit= */
export async function getLeaderboard(req: Request, res: Response): Promise<void> {
  const payload = await getGiftLeaderboard(req.user!.id, {
    period: req.query.period,
    page: req.query.page,
    limit: req.query.limit,
  });
  res.json(payload);
}
