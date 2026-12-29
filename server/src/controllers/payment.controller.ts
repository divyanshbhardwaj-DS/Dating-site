import type { Request, Response } from 'express';
import {
  adminListOrders,
  adminReconcile,
  adminRejectOrder,
  adminRetryCredit,
  adminVerifyOrder,
  createPaymentOrder,
  getOrderForUser,
  getUpiConfigForAdmin,
  listUserOrders,
  serializePaymentOrder,
  submitUtr,
  submitPaymentProof,
  upsertUpiConfig,
} from '../services/payment.service.js';

// ---------------------------------------------------------------------------
// User-facing payment endpoints
// ---------------------------------------------------------------------------

export async function createOrder(req: Request, res: Response): Promise<void> {
  // The Android app distributed through Google Play must use Play Billing and
  // never expose the external UPI QR flow inside the app.
  if (String(req.headers['x-client-platform'] || '').toLowerCase() === 'android') {
    res.status(403).json({
      error: 'USE_GOOGLE_PLAY_BILLING',
      message: 'Coin and subscription purchases in the Android app are handled by Google Play Billing.',
    });
    return;
  }
  const order = await createPaymentOrder(req.user!.id, String(req.body.planId || ''));
  // Always serialize: the document must match the shape every other payment
  // endpoint returns (snake_case, `id` instead of `_id`).
  res.status(201).json({ order: serializePaymentOrder(order) });
}

export async function getMyOrders(req: Request, res: Response): Promise<void> {
  const orders = await listUserOrders(req.user!.id);
  res.json({ orders });
}

export async function getMyOrder(req: Request, res: Response): Promise<void> {
  const order = await getOrderForUser(req.user!.id, String(req.params.orderId || ''));
  res.json({ order });
}

export async function postUtr(req: Request, res: Response): Promise<void> {
  const order = await submitUtr(
    req.user!.id,
    String(req.params.orderId || ''),
    String(req.body.utr || '')
  );
  res.json({ order });
}

export async function postPaymentProof(req: Request, res: Response): Promise<void> {
  const result = await submitPaymentProof(
    req.user!.id,
    String(req.params.orderId || ''),
    String(req.body.mediaId || ''),
    req.body.utr ? String(req.body.utr) : undefined
  );
  res.json(result);
}

// ---------------------------------------------------------------------------
// Admin endpoints
// ---------------------------------------------------------------------------

export async function getConfig(_req: Request, res: Response): Promise<void> {
  res.json({ config: await getUpiConfigForAdmin() });
}

export async function putConfig(req: Request, res: Response): Promise<void> {
  const config = await upsertUpiConfig(
    {
      vpa: String(req.body.vpa || ''),
      accountHolderName: String(req.body.accountHolderName || ''),
      ...(req.body.qrImageDataUrl !== undefined
        ? { qrImageDataUrl: req.body.qrImageDataUrl as string | null }
        : {}),
    },
    req.admin!.id
  );
  res.json({
    config: {
      configured: true,
      vpa: config.vpa,
      account_holder_name: config.accountHolderName,
      qr_image_data_url: config.qrImageDataUrl ?? null,
      updated_at: (config as any).updatedAt ?? null,
    },
  });
}

export async function listOrders(req: Request, res: Response): Promise<void> {
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const page = Number.parseInt(String(req.query.page || '1'), 10) || 1;
  const limit = Number.parseInt(String(req.query.limit || '25'), 10) || 25;
  res.json(await adminListOrders({ status, page, limit }));
}

export async function verifyOrder(req: Request, res: Response): Promise<void> {
  const payload = await adminVerifyOrder(String(req.params.orderId || ''), req.admin!.id);
  res.json(payload);
}

export async function rejectOrder(req: Request, res: Response): Promise<void> {
  const order = await adminRejectOrder(
    String(req.params.orderId || ''),
    req.admin!.id,
    String(req.body.reason || '')
  );
  res.json({ order });
}

export async function retryCredit(req: Request, res: Response): Promise<void> {
  const payload = await adminRetryCredit(String(req.params.orderId || ''), req.admin!.id);
  res.json(payload);
}

export async function reconcile(req: Request, res: Response): Promise<void> {
  const payload = await adminReconcile(String(req.body.csv || ''), req.admin!.id);
  res.json(payload);
}
