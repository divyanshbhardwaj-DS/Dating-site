import type { Request, Response } from 'express';
import {
  cancelSubscription,
  getWalletPayload,
  listGifts,
  listPlans,
} from '../services/wallet.service.js';

export async function getWallet(req: Request, res: Response): Promise<void> {
  const payload = await getWalletPayload(req.user!.id);
  res.json(payload);
}

export async function getGifts(_req: Request, res: Response): Promise<void> {
  res.json({ gifts: await listGifts() });
}

export async function getPlans(_req: Request, res: Response): Promise<void> {
  res.json({ plans: await listPlans() });
}

export async function buyPlan(req: Request, res: Response): Promise<void> {
  void req;
  res.status(409).json({
    error: 'UPI_PAYMENT_REQUIRED',
    message:
      'Coins are purchased through UPI QR payment. Create a payment order, pay the exact amount, then submit your UTR for verification.',
  });
}

export async function cancelPlanSubscription(req: Request, res: Response): Promise<void> {
  const payload = await cancelSubscription(req.user!.id, String(req.params.subscriptionId || ''));
  res.json(payload);
}
