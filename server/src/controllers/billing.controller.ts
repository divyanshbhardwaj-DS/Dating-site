import { timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import { AppError } from '../errors.js';
import {
  getBillingConfig,
  handleGooglePlayRtdn,
  listGooglePlayPurchases,
  restoreGooglePlayPurchases,
  verifyGooglePlayPurchase,
} from '../services/googlePlay.service.js';

export async function getBillingConfigHandler(_req: Request, res: Response): Promise<void> {
  res.json(await getBillingConfig());
}

export async function verifyGooglePlayPurchaseHandler(req: Request, res: Response): Promise<void> {
  const result = await verifyGooglePlayPurchase(req.user!.id, {
    planId: req.body.planId || req.body.plan_id || null,
    productId: String(req.body.productId || req.body.product_id || ''),
    purchaseToken: String(req.body.purchaseToken || req.body.purchase_token || ''),
  });
  res.json(result);
}

export async function restoreGooglePlayPurchasesHandler(req: Request, res: Response): Promise<void> {
  const raw = req.body?.purchases;
  const items = Array.isArray(raw)
    ? raw.map((item: any) => ({
        planId: item?.planId || item?.plan_id || null,
        productId: String(item?.productId || item?.product_id || ''),
        purchaseToken: String(item?.purchaseToken || item?.purchase_token || ''),
      }))
    : null;
  const result = await restoreGooglePlayPurchases(req.user!.id, items);
  res.json(result);
}

export async function listGooglePlayPurchasesHandler(req: Request, res: Response): Promise<void> {
  const purchases = await listGooglePlayPurchases(req.user!.id);
  res.json({ purchases });
}

function safeSecretEquals(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/**
 * Pub/Sub push endpoint for Google Play Real-time Developer Notifications.
 * Configure the Pub/Sub push URL with `?token=<GOOGLE_PLAY_RTDN_SECRET>`.
 */
export async function googlePlayRtdnHandler(req: Request, res: Response): Promise<void> {
  const expected = String(process.env.GOOGLE_PLAY_RTDN_SECRET || '').trim();
  if (!expected) {
    throw new AppError(
      503,
      'GOOGLE_PLAY_RTDN_NOT_CONFIGURED',
      'Google Play RTDN secret is not configured on the server.'
    );
  }
  const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
  const headerToken = String(req.headers['x-rtdn-secret'] || '');
  const provided = queryToken || headerToken;
  if (!provided || !safeSecretEquals(provided, expected)) {
    throw new AppError(401, 'INVALID_RTDN_TOKEN', 'Invalid RTDN verification token.');
  }
  const result = await handleGooglePlayRtdn(req.body);
  // Always 200 for authenticated notifications so Pub/Sub does not retry
  // events that are irrelevant or already processed.
  res.json(result);
}
