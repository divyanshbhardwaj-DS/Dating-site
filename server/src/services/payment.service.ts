import { randomBytes } from 'node:crypto';
import mongoose, { type ClientSession } from 'mongoose';
import { Types } from 'mongoose';
import QRCode from 'qrcode';
import { AppError } from '../errors.js';
import { PaymentOrderModel, type PaymentOrder, type PaymentOrderDocument } from '../models/PaymentOrder.js';
import { UpiConfigModel, UPI_CONFIG_ID } from '../models/UpiConfig.js';
import { PlanModel } from '../models/Plan.js';
import { PurchaseModel } from '../models/Purchase.js';
import { SubscriptionModel } from '../models/Subscription.js';
import { UserModel } from '../models/User.js';
import { WalletTransactionModel } from '../models/WalletTransaction.js';
import { emitToUser } from '../sockets/io.js';
import { isObjectIdString } from '../utils/ids.js';
import {
  creditWallet,
  ensureCatalogSeeded,
  ensureWallet,
  recordTransaction,
  serializeSubscription,
} from './wallet.service.js';

/**
 * Manual UPI QR payment flow.
 *
 * There is no payment gateway: the user scans a QR code, pays with their UPI
 * app and submits the UTR. An admin verifies the credit against the bank
 * statement (optionally via CSV reconciliation) before any coins are credited.
 * A generated QR or a submitted UTR is never treated as proof of payment.
 */

/** Order lifetime. Pending orders past `expiresAt` are lazily marked expired. */
const ORDER_TTL_MINUTES = (() => {
  const raw = Number.parseInt(process.env.PAYMENT_ORDER_TTL_MINUTES || '', 10);
  return Number.isFinite(raw) && raw >= 5 && raw <= 1440 ? raw : 30;
})();

const VPA_PATTERN = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9.-]{2,64}$/;
const UTR_PATTERN = /^[A-Z0-9]{10,30}$/;

const QR_OPTIONS: QRCode.QRCodeToDataURLOptions = {
  width: 384,
  margin: 1,
  errorCorrectionLevel: 'M',
  // Explicit high-contrast colors so the QR scans reliably in any lighting.
  color: { dark: '#000000', light: '#FFFFFF' },
};

function toIso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function normalizeUtr(raw: unknown): string {
  return String(raw ?? '').replace(/\s+/g, '').toUpperCase();
}

function formatInr(paise: number): string {
  return `₹${(paise / 100).toFixed(2)}`;
}

function generateOrderRef(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = randomBytes(5).toString('hex').toUpperCase();
  return `MLG${stamp}${rand}`.slice(0, 24);
}

function buildUpiUri(vpa: string, payeeName: string, amountCents: number, orderRef: string): string {
  const amount = (amountCents / 100).toFixed(2);
  // `vpa` only contains URI-safe characters (enforced by VPA_PATTERN).
  return `upi://pay?pa=${vpa}&pn=${encodeURIComponent(payeeName)}&am=${amount}&cu=INR&tn=${encodeURIComponent(orderRef)}`;
}

async function generateQr(upiUri: string): Promise<string> {
  return QRCode.toDataURL(upiUri, QR_OPTIONS);
}

/** Mark pending orders past their expiry as expired (scoped to one user if given). */
export async function expireStaleOrders(userId?: string): Promise<number> {
  const filter: Record<string, any> = { status: 'pending', expiresAt: { $lte: new Date() } };
  if (userId && isObjectIdString(userId)) filter.userId = userId;
  const result = await PaymentOrderModel.updateMany(filter, { $set: { status: 'expired' } });
  return result.modifiedCount ?? 0;
}

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

export function serializePaymentOrder(
  order: any,
  extra: { userEmail?: string | null } = {}
) {
  const isPending = order.status === 'pending';
  return {
    id: String(order._id),
    user_id: String(order.userId),
    ...(extra.userEmail !== undefined ? { user_email: extra.userEmail } : {}),
    order_ref: order.orderRef,
    plan_id: order.planId,
    plan_name: order.planName,
    interval: order.interval,
    coins: Number(order.coins),
    amount_cents: Number(order.amountCents),
    currency: order.currency || 'inr',
    status: order.status,
    utr: order.utr ?? null,
    utr_submitted_at: toIso(order.utrSubmittedAt),
    created_at: toIso(order.createdAt),
    expires_at: toIso(order.expiresAt),
    reviewed_at: toIso(order.reviewedAt),
    reject_reason: order.rejectReason ?? null,
    credited_at: toIso(order.creditedAt),
    // Payment details are only exposed while the order can still be paid.
    upi_uri: isPending ? order.upiUri ?? null : null,
    qr_data_url: isPending ? order.qrDataUrl ?? null : null,
    upi_vpa: isPending ? order.upiVpa ?? null : null,
    payee_name: isPending ? order.upiPayeeName ?? null : null,
  };
}

export type SerializedPaymentOrder = ReturnType<typeof serializePaymentOrder>;

// ---------------------------------------------------------------------------
// UPI configuration (admin)
// ---------------------------------------------------------------------------

/**
 * First-run bootstrap from the environment: while no configuration has been
 * saved from the admin panel, `UPI_VPA` + `UPI_PAYEE_NAME` seed the singleton
 * document once. A later save from `/admin` always wins, because the seed only
 * applies while the document does not exist.
 */
async function seedUpiConfigFromEnv(): Promise<void> {
  const vpa = process.env.UPI_VPA?.trim();
  const accountHolderName = process.env.UPI_PAYEE_NAME?.trim();
  if (!vpa && !accountHolderName) return;

  if (!vpa || !accountHolderName) {
    throw new AppError(
      500,
      'UPI_CONFIG_INVALID',
      'UPI payments are not configured correctly: set both UPI_VPA and UPI_PAYEE_NAME in the server environment, or save the UPI setup from the admin panel.'
    );
  }
  if (!VPA_PATTERN.test(vpa)) {
    throw new AppError(
      500,
      'UPI_CONFIG_INVALID',
      'UPI payments are not configured correctly: UPI_VPA is not a valid UPI ID (for example name@bank).'
    );
  }
  if (accountHolderName.length < 2) {
    throw new AppError(
      500,
      'UPI_CONFIG_INVALID',
      'UPI payments are not configured correctly: UPI_PAYEE_NAME must be the account holder / merchant name.'
    );
  }

  const existing = await UpiConfigModel.findById(UPI_CONFIG_ID).select('_id').lean();
  if (existing) return;

  await UpiConfigModel.findByIdAndUpdate(
    UPI_CONFIG_ID,
    { $set: { vpa, accountHolderName } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
}

export async function getUpiConfigForAdmin() {
  await seedUpiConfigFromEnv();
  const config = await UpiConfigModel.findById(UPI_CONFIG_ID).lean();
  if (!config) {
    return {
      configured: false,
      vpa: null,
      account_holder_name: null,
      qr_image_data_url: null,
      updated_at: null,
    };
  }
  return {
    configured: true,
    vpa: config.vpa,
    account_holder_name: config.accountHolderName,
    qr_image_data_url: config.qrImageDataUrl ?? null,
    updated_at: toIso((config as any).updatedAt),
  };
}

export async function upsertUpiConfig(
  input: { vpa: string; accountHolderName: string; qrImageDataUrl?: string | null },
  adminId: string
) {
  const vpa = String(input.vpa).trim();
  if (!VPA_PATTERN.test(vpa)) {
    throw new AppError(400, 'INVALID_VPA', 'Enter a valid UPI ID (for example name@bank).');
  }

  const accountHolderName = String(input.accountHolderName).trim();
  if (accountHolderName.length < 2) {
    throw new AppError(400, 'INVALID_PAYEE_NAME', 'Enter the account holder / merchant name.');
  }

  let qrUpdate: Record<string, unknown> = {};
  if (input.qrImageDataUrl !== undefined) {
    if (input.qrImageDataUrl === null) {
      qrUpdate = { qrImageDataUrl: null };
    } else {
      const raw = String(input.qrImageDataUrl);
      if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=\s]+$/.test(raw)) {
        throw new AppError(
          400,
          'INVALID_QR_IMAGE',
          'The reference QR image must be a PNG, JPEG or WebP data URL.'
        );
      }
      if (raw.length > 900_000) {
        throw new AppError(413, 'QR_IMAGE_TOO_LARGE', 'The reference QR image must be under ~650 KB.');
      }
      qrUpdate = { qrImageDataUrl: raw };
    }
  }

  const config = await UpiConfigModel.findByIdAndUpdate(
    UPI_CONFIG_ID,
    { $set: { vpa, accountHolderName, updatedBy: new Types.ObjectId(adminId), ...qrUpdate } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  return config;
}

async function getUpiConfigOrThrow() {
  await seedUpiConfigFromEnv();
  const config = await UpiConfigModel.findById(UPI_CONFIG_ID);
  if (!config) {
    throw new AppError(
      409,
      'UPI_NOT_CONFIGURED',
      'Payments are not configured yet. Please try again later or contact support.'
    );
  }
  return config;
}

// ---------------------------------------------------------------------------
// User-facing order flow
// ---------------------------------------------------------------------------

export async function createPaymentOrder(userId: string, planId: string) {
  await ensureCatalogSeeded();
  await expireStaleOrders(userId);

  const plan = await PlanModel.findOne({ _id: planId, active: true }).lean();
  if (!plan) {
    throw new AppError(404, 'PLAN_NOT_FOUND', 'That coin plan is not available.');
  }

  const config = await getUpiConfigOrThrow();

  // The price always comes from the backend plan record — never from a client.
  const amountCents = Number(plan.priceCents);
  const coins = Number(plan.coins) + Number(plan.bonusCoins ?? 0);

  // Reuse an unexpired pending order for the same package & price so repeated
  // taps do not create a pile of orders; refresh its QR if the VPA changed.
  const existing = await PaymentOrderModel.findOne({
    userId,
    planId,
    status: 'pending',
    amountCents,
  })
    .sort({ createdAt: -1 })
    .lean();

  if (existing) {
    if (existing.upiVpa !== config.vpa || existing.upiPayeeName !== config.accountHolderName) {
      const upiUri = buildUpiUri(config.vpa, config.accountHolderName, amountCents, existing.orderRef);
      const qrDataUrl = await generateQr(upiUri);
      const refreshed = await PaymentOrderModel.findByIdAndUpdate(
        existing._id,
        { $set: { upiUri, qrDataUrl, upiVpa: config.vpa, upiPayeeName: config.accountHolderName } },
        { new: true }
      );
      if (refreshed) return refreshed;
    }
    return PaymentOrderModel.findById(existing._id) as Promise<PaymentOrderDocument>;
  }

  const orderRef = generateOrderRef();
  const upiUri = buildUpiUri(config.vpa, config.accountHolderName, amountCents, orderRef);
  const qrDataUrl = await generateQr(upiUri);

  const [order] = await PaymentOrderModel.create([
    {
      userId,
      planId,
      planName: plan.name,
      interval: plan.interval,
      coins,
      amountCents,
      currency: plan.currency || 'inr',
      orderRef,
      expiresAt: new Date(Date.now() + ORDER_TTL_MINUTES * 60_000),
      upiUri,
      qrDataUrl,
      upiVpa: config.vpa,
      upiPayeeName: config.accountHolderName,
    },
  ]);
  return order;
}

export async function listUserOrders(userId: string): Promise<SerializedPaymentOrder[]> {
  await expireStaleOrders(userId);
  const orders = await PaymentOrderModel.find({ userId })
    .sort({ createdAt: -1 })
    .limit(30)
    .lean();
  return orders.map((order) => serializePaymentOrder(order));
}

export async function getOrderForUser(
  userId: string,
  orderId: string
): Promise<SerializedPaymentOrder> {
  await expireStaleOrders(userId);
  const order = await PaymentOrderModel.findOne({ _id: orderId, userId }).lean();
  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'Payment order not found.');
  }
  return serializePaymentOrder(order);
}

/**
 * Attach a UTR to a pending order. This does NOT verify anything — the order
 * stays `pending` until an admin matches it against the bank statement.
 */
export async function submitUtr(
  userId: string,
  orderId: string,
  rawUtr: string
): Promise<SerializedPaymentOrder> {
  const utr = normalizeUtr(rawUtr);
  if (!UTR_PATTERN.test(utr)) {
    throw new AppError(
      400,
      'INVALID_UTR',
      'Enter the 10-30 character UTR / transaction reference shown in your payment app.'
    );
  }

  await expireStaleOrders(userId);

  const duplicate = await PaymentOrderModel.findOne({ utr, _id: { $ne: orderId } })
    .select('orderRef')
    .lean();
  if (duplicate) {
    throw new AppError(
      409,
      'DUPLICATE_UTR',
      `This UTR is already linked to payment order ${duplicate.orderRef}.`
    );
  }

  const now = new Date();
  let updated: PaymentOrderDocument | null = null;
  try {
    updated = await PaymentOrderModel.findOneAndUpdate(
      { _id: orderId, userId, status: 'pending', expiresAt: { $gt: now } },
      { $set: { utr, utrSubmittedAt: now } },
      { new: true }
    );
  } catch (err: any) {
    if (err?.code === 11000) {
      throw new AppError(409, 'DUPLICATE_UTR', 'This UTR is already linked to another payment order.');
    }
    throw err;
  }

  if (!updated) {
    const current = await PaymentOrderModel.findOne({ _id: orderId, userId }).lean();
    if (!current) throw new AppError(404, 'ORDER_NOT_FOUND', 'Payment order not found.');
    if (current.status === 'expired') {
      throw new AppError(
        409,
        'ORDER_EXPIRED',
        'This payment order has expired. Create a new order to make a payment.'
      );
    }
    if (current.status === 'verified') {
      throw new AppError(409, 'ORDER_ALREADY_VERIFIED', 'This order has already been verified.');
    }
    if (current.status === 'rejected') {
      throw new AppError(
        409,
        'ORDER_REJECTED',
        'This order was rejected. Create a new order to make a payment.'
      );
    }
    throw new AppError(409, 'ORDER_NOT_PENDING', 'This order can no longer accept a UTR.');
  }

  return serializePaymentOrder(updated);
}

// ---------------------------------------------------------------------------
// Admin: order management
// ---------------------------------------------------------------------------

const ORDER_STATUSES = ['pending', 'verified', 'rejected', 'expired'] as const;

export async function adminListOrders(opts: { status?: string; page: number; limit: number }) {
  await expireStaleOrders();

  const filter: Record<string, any> = {};
  if (opts.status && (ORDER_STATUSES as readonly string[]).includes(opts.status)) {
    filter.status = opts.status;
  }

  const page = Math.max(1, opts.page);
  const limit = Math.min(100, Math.max(1, opts.limit));

  const [orders, total] = await Promise.all([
    PaymentOrderModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    PaymentOrderModel.countDocuments(filter),
  ]);

  const userIds = [...new Set(orders.map((order) => String(order.userId)))];
  const users = await UserModel.find({ _id: { $in: userIds } })
    .select('email name')
    .lean();
  const emailById = new Map(users.map((user) => [String(user._id), String(user.email || '')]));

  return {
    orders: orders.map((order) =>
      serializePaymentOrder(order, { userEmail: emailById.get(String(order.userId)) ?? null })
    ),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      hasMore: page * limit < total,
    },
  };
}

export interface CreditOutcome {
  credited: boolean;
  alreadyCredited: boolean;
  creditInFlight?: boolean;
  wallet?: { balance: number } | null;
  subscription?: Record<string, unknown> | null;
}

/**
 * Standalone MongoDB (local dev) does not support multi-document transactions
 * or retryable writes; detect those deployments and fall back to sequential
 * atomic writes instead of surfacing a 500.
 */
function isNoTransactionSupport(err: any): boolean {
  const message = String(err?.message || '');
  return (
    err?.code === 20 ||
    /Transaction numbers are only allowed/i.test(message) ||
    /does not support transactions/i.test(message) ||
    /does not support retryable writes/i.test(message) ||
    /retryWrites=false/i.test(message)
  );
}

async function performCredit(
  order: PaymentOrder | PaymentOrderDocument,
  plan: any,
  adminId: string,
  opts: { claim: boolean },
  session?: ClientSession
): Promise<CreditOutcome> {
  const userId = String(order.userId);
  const coins = Number(order.coins);
  const now = new Date();

  // Exactly-once gate: only one caller can move creditedAt from null, so an
  // order can never be credited twice even under concurrent verify requests.
  if (opts.claim) {
    const claimed = await PaymentOrderModel.findOneAndUpdate(
      { _id: (order as any)._id, creditedAt: null },
      { $set: { creditedAt: now, creditedBy: new Types.ObjectId(adminId) } },
      session ? { new: true, session } : { new: true }
    );
    if (!claimed) {
      return { credited: false, alreadyCredited: false, creditInFlight: true };
    }
  }

  const wallet = await creditWallet(userId, coins, session);

  await PurchaseModel.create(
    [
      {
        userId: order.userId,
        planId: order.planId,
        coins,
        amountCents: Number(order.amountCents),
        status: 'paid',
      },
    ],
    session ? { session } : {}
  );

  await recordTransaction(
    {
      userId,
      amount: coins,
      kind: 'topup',
      description: `${order.planName} — verified UPI payment`,
      referenceId: order.orderRef,
    },
    session
  );

  let subscription: Record<string, unknown> | null = null;
  if (order.interval !== 'one_time') {
    const periodMs = order.interval === 'weekly' ? 7 * 86_400_000 : 30 * 86_400_000;
    await SubscriptionModel.updateMany(
      { userId, status: 'active' },
      { $set: { status: 'cancelled' } },
      session ? { session } : undefined
    );
    const created = await SubscriptionModel.create(
      [
        {
          userId,
          planId: order.planId,
          status: 'active',
          startedAt: now,
          currentPeriodEnd: new Date(now.getTime() + periodMs),
        },
      ],
      session ? { session } : {}
    );
    const sub = created[0];
    subscription = plan
      ? serializeSubscription(sub.toObject(), plan)
      : serializeSubscription(sub.toObject());
  }

  return { credited: true, alreadyCredited: false, wallet, subscription };
}

/**
 * Credit a verified order exactly once.
 *
 * The claim on `creditedAt` is the atomic gate. When the deployment supports
 * multi-document transactions (MongoDB Atlas replica sets) the claim, wallet
 * increment, purchase record and transaction entry commit together; on a
 * standalone mongod the same atomic operations run sequentially.
 */
async function creditVerifiedOrder(
  order: PaymentOrder | PaymentOrderDocument,
  plan: any,
  adminId: string
): Promise<CreditOutcome> {
  // A wallet transaction with this order reference marks a completed credit.
  const existingTx = await WalletTransactionModel.findOne({
    referenceId: order.orderRef,
    kind: 'topup',
  })
    .select('_id')
    .lean();
  if (existingTx) {
    return { credited: false, alreadyCredited: true };
  }

  await ensureWallet(String(order.userId));

  try {
    const session = await mongoose.startSession();
    try {
      let outcome: CreditOutcome | null = null;
      await session.withTransaction(async () => {
        outcome = await performCredit(order, plan, adminId, { claim: true }, session);
      });
      if (outcome) return outcome;
      return { credited: false, alreadyCredited: false, creditInFlight: true };
    } finally {
      await session.endSession();
    }
  } catch (err) {
    if (!isNoTransactionSupport(err)) throw err;
    // Local standalone MongoDB: fall back to the sequential atomic writes.
    return performCredit(order, plan, adminId, { claim: true });
  }
}

/**
 * Verify an order (admin confirmed the bank credit) and credit coins.
 * Allowed from `pending` or `expired` — a late-arriving but genuine payment
 * must still be credited. Re-verifying an already-verified order is idempotent.
 */
export async function adminVerifyOrder(orderId: string, adminId: string) {
  await expireStaleOrders();

  let order = await PaymentOrderModel.findOneAndUpdate(
    { _id: orderId, status: { $in: ['pending', 'expired'] } },
    {
      $set: {
        status: 'verified',
        reviewedAt: new Date(),
        reviewedBy: new Types.ObjectId(adminId),
        rejectReason: null,
      },
    },
    { new: true }
  );

  if (!order) {
    const existing = await PaymentOrderModel.findById(orderId).lean();
    if (!existing) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Payment order not found.');
    }
    if (existing.status !== 'verified') {
      throw new AppError(
        409,
        'ORDER_NOT_VERIFIABLE',
        `Only pending or expired orders with a confirmed bank credit can be verified (current status: ${existing.status}).`
      );
    }
    order = existing as PaymentOrderDocument;
  }

  const plan = await PlanModel.findById(order.planId).lean();
  const credit = await creditVerifiedOrder(order, plan, adminId);
  const fresh = await PaymentOrderModel.findById(order._id).lean();

  if (credit.credited) emitCreditEvents(String(order.userId), credit);

  return { order: serializePaymentOrder(fresh ?? order), credit };
}

/** Push a completed credit to the buyer's open tabs (wallet, subscription, order list). */
function emitCreditEvents(userId: string, credit: CreditOutcome): void {
  emitToUser(userId, 'wallet:updated', {
    balance: credit.wallet?.balance ?? 0,
    reason: 'payment_verified',
  });
  if (credit.subscription) {
    emitToUser(userId, 'subscription:updated', { subscription: credit.subscription });
  }
}

/** Reject a pending order, keeping the submitted UTR for audit. */
export async function adminRejectOrder(orderId: string, adminId: string, reason: string) {
  const cleanReason = String(reason || '').trim().slice(0, 300) || 'Rejected by admin.';

  const order = await PaymentOrderModel.findOneAndUpdate(
    { _id: orderId, status: 'pending' },
    [
      {
        $set: {
          status: 'rejected',
          reviewedAt: new Date(),
          reviewedBy: new Types.ObjectId(adminId),
          rejectReason: cleanReason,
          rejectedUtr: '$utr',
          utr: null,
        },
      },
    ],
    { new: true, updatePipeline: true }
  );

  if (!order) {
    const existing = await PaymentOrderModel.findById(orderId).lean();
    if (!existing) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Payment order not found.');
    }
    throw new AppError(
      409,
      'ORDER_NOT_REJECTABLE',
      `Only pending orders can be rejected (current status: ${existing.status}).`
    );
  }

  return serializePaymentOrder(order);
}

/**
 * Recovery path for a credit that crashed between the atomic claim and the
 * wallet write. Idempotent: returns success when the credit already exists.
 */
export async function adminRetryCredit(orderId: string, adminId: string) {
  const order = await PaymentOrderModel.findById(orderId).lean();
  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'Payment order not found.');
  }
  if (order.status !== 'verified') {
    throw new AppError(409, 'ORDER_NOT_VERIFIED', 'Only verified orders can be checked for crediting.');
  }

  const existingTx = await WalletTransactionModel.findOne({
    referenceId: order.orderRef,
    kind: 'topup',
  })
    .select('_id')
    .lean();
  if (existingTx) {
    return { order: serializePaymentOrder(order), credit: { credited: false, alreadyCredited: true } as CreditOutcome };
  }

  if (!order.creditedAt) {
    // Claim never taken — run the normal verify path.
    return adminVerifyOrder(orderId, adminId);
  }

  // Grace period so a live credit in progress is never raced by a retry.
  const cutoff = new Date(Date.now() - 60_000);
  if (order.creditedAt > cutoff) {
    throw new AppError(
      409,
      'CREDIT_IN_PROGRESS',
      'The credit for this order is still in progress. Wait a moment and check again.'
    );
  }

  const plan = await PlanModel.findById(order.planId).lean();
  const claimed = await PaymentOrderModel.findOneAndUpdate(
    {
      _id: order._id,
      status: 'verified',
      $or: [{ retryClaimedAt: null }, { retryClaimedAt: { $lt: cutoff } }],
    },
    { $set: { retryClaimedAt: new Date(), retryClaimedBy: new Types.ObjectId(adminId) } },
    { new: true }
  );
  if (!claimed) {
    throw new AppError(409, 'CREDIT_IN_PROGRESS', 'A credit retry for this order is already running.');
  }

  const credit = await performCredit(order, plan, adminId, { claim: false });
  const fresh = await PaymentOrderModel.findById(order._id).lean();
  if (credit.credited) emitCreditEvents(String(order.userId), credit);
  return { order: serializePaymentOrder(fresh ?? order), credit };
}

// ---------------------------------------------------------------------------
// Admin: bank-statement CSV reconciliation
// ---------------------------------------------------------------------------

function parseCsv(text: string): string[][] {
  const src = String(text || '').replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let cells: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(cell);
      cell = '';
    } else if (ch === '\n') {
      cells.push(cell);
      rows.push(cells);
      cells = [];
      cell = '';
    } else if (ch !== '\r') {
      cell += ch;
    }
  }
  if (cell.length > 0 || cells.length > 0) {
    cells.push(cell);
    rows.push(cells);
  }
  return rows.filter((row) => row.some((value) => value.trim() !== ''));
}

/** Parse an INR amount ("₹1,234.50", "1234", "(500.00)") into paise. */
function parseAmount(raw: unknown): number | null {
  if (raw == null) return null;
  let text = String(raw).trim();
  if (!text) return null;
  // Dates/timestamps ("18/12/2026", "2026-12-18 10:22") are never amounts.
  if (/\d{1,4}[/-]\d{1,2}[/-]\d{1,4}/.test(text) || /\d{1,2}:\d{2}/.test(text)) return null;
  text = text.replace(/[()]/g, '').replace(/[^0-9.]/g, '');
  if (!text) return null;
  const value = Number(text);
  if (!Number.isFinite(value)) return null;
  return Math.round(Math.abs(value) * 100);
}

const UTR_HEADER = /utr|reference|transaction\s*id|\bref\b|narration/i;

/**
 * Pick the column holding the paid (debit) amount from a bank-statement header.
 * Outgoing columns are preferred over generic "amount"; date/balance/reference
 * columns are never chosen (so "Value Date" cannot be mistaken for an amount).
 */
function pickAmountColumn(header: string[]): number {
  const score = (raw: string): number => {
    const cell = raw.trim();
    if (!cell) return -1;
    if (/date|time|balance|narration|description|particular|utr|ref|mode|type|status/i.test(cell)) {
      return -1;
    }
    if (/withdraw|debit|paid|sent/i.test(cell)) return 4;
    if (/amount|\bamt\b/i.test(cell)) return /credit|deposit/i.test(cell) ? 2 : 3;
    if (/value/i.test(cell)) return 1;
    return -1;
  };
  let best = -1;
  let bestScore = 0;
  header.forEach((cell, index) => {
    const s = score(cell);
    if (s > bestScore) {
      bestScore = s;
      best = index;
    }
  });
  return best;
}

interface CsvColumns {
  utrCol: number;
  amountCol: number;
  dataRows: Array<{ row: number; cells: string[] }>;
}

function detectCsvColumns(rows: string[][]): CsvColumns {
  const header = rows[0].map((cell) => cell.trim());
  const headerAmountCol = pickAmountColumn(header);
  const looksLikeHeader = header.some((cell) => UTR_HEADER.test(cell)) && headerAmountCol >= 0;

  if (looksLikeHeader) {
    const utrCol = header.findIndex((cell) => UTR_HEADER.test(cell));
    if (utrCol < 0) {
      throw new AppError(400, 'CSV_NO_UTR_COLUMN', 'Could not find a UTR/reference column in the CSV header.');
    }
    return {
      utrCol,
      amountCol: headerAmountCol,
      dataRows: rows.slice(1).map((cells, index) => ({ row: index + 2, cells })),
    };
  }

  // Headerless format: first column is the UTR; use the first later column
  // that contains at least one parseable amount.
  const maxCols = Math.max(...rows.map((row) => row.length));
  let amountCol = -1;
  for (let col = 1; col < maxCols; col += 1) {
    if (rows.some((row) => parseAmount(row[col]) !== null)) {
      amountCol = col;
      break;
    }
  }
  if (amountCol < 0) {
    throw new AppError(
      400,
      'CSV_NO_AMOUNT_COLUMN',
      'Could not find an amount column. Export a CSV with UTR and amount (in ₹) columns.'
    );
  }
  return {
    utrCol: 0,
    amountCol,
    dataRows: rows.map((cells, index) => ({ row: index + 1, cells })),
  };
}

export interface ReconcileRowResult {
  row: number;
  utr: string;
  amount_paise: number | null;
  result: 'verified' | 'rejected_mismatch' | 'duplicate_utr' | 'no_order' | 'already_verified' | 'missing_amount' | 'invalid' | 'error';
  order_id?: string;
  message: string;
}

export async function adminReconcile(csvText: string, adminId: string) {
  const rows = parseCsv(csvText);
  if (rows.length === 0) {
    throw new AppError(400, 'INVALID_CSV', 'The CSV content is empty.');
  }

  const { utrCol, amountCol, dataRows } = detectCsvColumns(rows);
  if (dataRows.length === 0) {
    throw new AppError(400, 'INVALID_CSV', 'The CSV has a header but no data rows.');
  }

  const seen = new Set<string>();
  const results: ReconcileRowResult[] = [];
  const summary = {
    rows: dataRows.length,
    credited: 0,
    rejected_mismatch: 0,
    duplicate_utr: 0,
    unmatched: 0,
    already_processed: 0,
    skipped: 0,
  };

  for (const { row, cells } of dataRows) {
    const utr = normalizeUtr(cells[utrCol]);
    const amountPaise = parseAmount(cells[amountCol]);

    if (!utr || !UTR_PATTERN.test(utr)) {
      summary.skipped += 1;
      results.push({
        row,
        utr: String(cells[utrCol] ?? '').trim(),
        amount_paise: amountPaise,
        result: 'invalid',
        message: 'Missing or invalid UTR — row skipped.',
      });
      continue;
    }

    if (seen.has(utr)) {
      summary.duplicate_utr += 1;
      results.push({
        row,
        utr,
        amount_paise: amountPaise,
        result: 'duplicate_utr',
        message: 'Duplicate UTR inside this file — not processed.',
      });
      continue;
    }
    seen.add(utr);

    if (amountPaise === null) {
      summary.skipped += 1;
      results.push({
        row,
        utr,
        amount_paise: null,
        result: 'missing_amount',
        message: 'No parseable amount in this row — not processed.',
      });
      continue;
    }

    const order = await PaymentOrderModel.findOne({ utr }).lean();
    if (!order) {
      summary.unmatched += 1;
      results.push({
        row,
        utr,
        amount_paise: amountPaise,
        result: 'no_order',
        message: 'No open payment order with this UTR.',
      });
      continue;
    }

    if (order.status === 'verified') {
      summary.already_processed += 1;
      results.push({
        row,
        utr,
        amount_paise: amountPaise,
        result: 'already_verified',
        order_id: String(order._id),
        message: 'Order already verified — not credited again.',
      });
      continue;
    }

    if (amountPaise !== Number(order.amountCents)) {
      try {
        await adminRejectOrder(
          String(order._id),
          adminId,
          `Amount mismatch: expected ${formatInr(Number(order.amountCents))}, statement shows ${formatInr(amountPaise)}.`
        );
        summary.rejected_mismatch += 1;
        results.push({
          row,
          utr,
          amount_paise: amountPaise,
          order_id: String(order._id),
          result: 'rejected_mismatch',
          message: `Amount mismatch (expected ${formatInr(Number(order.amountCents))}) — order rejected.`,
        });
      } catch (err: any) {
        summary.skipped += 1;
        results.push({
          row,
          utr,
          amount_paise: amountPaise,
          order_id: String(order._id),
          result: 'error',
          message: `Amount mismatch (expected ${formatInr(Number(order.amountCents))}) but the order could not be rejected: ${
            err?.message || 'unknown error'
          }`,
        });
      }
      continue;
    }

    try {
      await adminVerifyOrder(String(order._id), adminId);
      summary.credited += 1;
      results.push({
        row,
        utr,
        amount_paise: amountPaise,
        order_id: String(order._id),
        result: 'verified',
        message: 'Amount matched — payment verified and coins credited.',
      });
    } catch (err: any) {
      summary.skipped += 1;
      results.push({
        row,
        utr,
        amount_paise: amountPaise,
        order_id: String(order._id),
        result: 'error',
        message: err?.message || 'Could not verify this order.',
      });
    }
  }

  return { summary, results };
}
