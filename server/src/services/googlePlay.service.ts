import { AppError } from '../errors.js';
import { GooglePlayPurchaseModel } from '../models/GooglePlayPurchase.js';
import { PlanModel } from '../models/Plan.js';
import { PurchaseModel } from '../models/Purchase.js';
import { SubscriptionModel } from '../models/Subscription.js';
import { WalletModel } from '../models/Wallet.js';
import { WalletTransactionModel } from '../models/WalletTransaction.js';
import { emitToUser } from '../sockets/io.js';
import {
  getGooglePlayApi,
  getGooglePlayPackageName,
  isGooglePlayConfigured,
  type GoogleOneTimePurchase,
  type GoogleSubscriptionV2,
} from './googlePlay.client.js';
import { assertActiveAdultAccount } from './accountGuard.service.js';
import { createNotification } from './notification.service.js';
import {
  ensureCatalogSeeded,
  ensureWallet,
  recordTransaction,
  serializePlan,
  serializeSubscription,
  getWalletPayload,
} from './wallet.service.js';

function toIso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function parseDate(value: unknown): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function serializePlayPurchase(doc: any) {
  return {
    id: String(doc._id),
    plan_id: doc.planId,
    product_id: doc.productId,
    product_type: doc.productType,
    order_id: doc.orderId ?? null,
    purchase_state: doc.purchaseState ?? null,
    status: doc.status,
    acknowledged: Boolean(doc.acknowledged),
    consumed: Boolean(doc.consumed),
    coins_credited: Number(doc.coinsCredited || 0),
    credited_at: toIso(doc.creditedAt),
    expiry_time: toIso(doc.expiryTime),
    auto_renewing: Boolean(doc.autoRenewing),
    purchase_time: toIso(doc.purchaseTime),
    last_synced_at: toIso(doc.lastSyncedAt),
    refunded_at: toIso(doc.refundedAt),
    created_at: toIso(doc.createdAt),
  };
}

export async function getBillingConfig() {
  await ensureCatalogSeeded();
  const plans = await PlanModel.find({ active: true }).sort({ sortOrder: 1, priceCents: 1 }).lean();
  const packageName = getGooglePlayPackageName();
  return {
    provider: 'google_play',
    enabled: isGooglePlayConfigured(),
    package_name: packageName || null,
    products: plans
      .filter((plan: any) => Boolean(plan.googlePlayProductId))
      .map((plan: any) => ({
        plan_id: String(plan._id),
        product_id: plan.googlePlayProductId,
        product_type: plan.interval === 'one_time' ? 'inapp' : 'subs',
        interval: plan.interval,
        plan: serializePlan(plan),
      })),
    all_plans: plans.map(serializePlan),
  };
}

interface NormalizedSubscription {
  state: 'active' | 'canceled' | 'expired' | 'pending' | 'on_hold' | 'paused';
  orderId: string | null;
  purchaseTime: Date | null;
  expiryTime: Date | null;
  autoRenewing: boolean;
  acknowledged: boolean;
}

function normalizeSubscription(raw: GoogleSubscriptionV2, productId: string): NormalizedSubscription {
  const lineItems = Array.isArray(raw.lineItems) ? raw.lineItems : [];
  const matching = lineItems.filter((item) => !item.productId || item.productId === productId);
  const expiryTimes = matching
    .map((item) => parseDate(item.expiryTime))
    .filter((date): date is Date => Boolean(date));
  const expiryTime = expiryTimes.length
    ? new Date(Math.max(...expiryTimes.map((date) => date.getTime())))
    : null;
  const autoRenewing = matching.some((item) => Boolean(item.autoRenewingPlan?.autoRenewEnabled));
  const stateRaw = String(raw.subscriptionState || '').toUpperCase();
  const now = Date.now();

  let state: NormalizedSubscription['state'];
  if (stateRaw.includes('PENDING')) {
    state = stateRaw.includes('CANCEL') ? 'canceled' : 'pending';
  } else if (stateRaw.includes('ON_HOLD')) {
    state = 'on_hold';
  } else if (stateRaw.includes('PAUSED')) {
    state = 'paused';
  } else if (stateRaw.includes('EXPIRED')) {
    state = 'expired';
  } else if (stateRaw.includes('CANCELED') || stateRaw.includes('CANCELLED')) {
    state = expiryTime && expiryTime.getTime() > now ? 'active' : 'expired';
  } else if (stateRaw.includes('ACTIVE') || stateRaw.includes('IN_GRACE_PERIOD')) {
    state = expiryTime && expiryTime.getTime() <= now ? 'expired' : 'active';
  } else {
    state = expiryTime && expiryTime.getTime() > now ? 'active' : 'expired';
  }

  return {
    state,
    orderId: raw.latestOrderId ? String(raw.latestOrderId) : null,
    purchaseTime: parseDate(raw.startTime),
    expiryTime,
    autoRenewing: state === 'expired' ? false : autoRenewing,
    acknowledged: String(raw.acknowledgementState || '').toUpperCase().includes('ACKNOWLEDGED'),
  };
}

async function assertGooglePlayUser(userId: string): Promise<void> {
  await assertActiveAdultAccount(userId);
}

async function loadPlanForProduct(productId: string, planId?: string | null) {
  await ensureCatalogSeeded();
  const plan: any = await PlanModel.findOne({ googlePlayProductId: productId, active: true }).lean();
  if (!plan) {
    throw new AppError(
      400,
      'GOOGLE_PLAY_PRODUCT_NOT_MAPPED',
      'That Google Play product is not mapped to an active Mingloo plan.'
    );
  }
  if (planId && String(plan._id) !== planId) {
    throw new AppError(
      400,
      'GOOGLE_PLAY_PRODUCT_MISMATCH',
      'The selected plan does not match this Google Play product.'
    );
  }
  return plan;
}

async function getUserWalletBalance(userId: string): Promise<number> {
  const wallet = await ensureWallet(userId);
  return Number(wallet.balance || 0);
}

/**
 * Verify a Google Play purchase token with the Android Publisher API, then
 * credit/(re)activate exactly once. Idempotent: calling this repeatedly with
 * the same token/order never grants coins twice.
 */
export async function verifyGooglePlayPurchase(
  userId: string,
  input: { planId?: string | null; productId: string; purchaseToken: string }
) {
  await assertGooglePlayUser(userId);
  const productId = String(input.productId || '').trim();
  const purchaseToken = String(input.purchaseToken || '').trim();
  if (!productId || !purchaseToken) {
    throw new AppError(400, 'INVALID_GOOGLE_PLAY_PURCHASE', 'productId and purchaseToken are required.');
  }
  if (purchaseToken.length > 4096) {
    throw new AppError(400, 'INVALID_GOOGLE_PLAY_PURCHASE', 'purchaseToken is too long.');
  }
  const plan = await loadPlanForProduct(productId, input.planId || null);
  const planId = String(plan._id);
  const productType: 'inapp' | 'subs' = plan.interval === 'one_time' ? 'inapp' : 'subs';
  const packageName = getGooglePlayPackageName();
  if (!packageName) {
    throw new AppError(503, 'GOOGLE_PLAY_NOT_CONFIGURED', 'Google Play billing is not configured on the server yet.');
  }
  const api = getGooglePlayApi();
  if (!api) {
    throw new AppError(
      503,
      'GOOGLE_PLAY_NOT_CONFIGURED',
      'Google Play billing is not configured on the server yet. Add the Play service account and package name to enable it.'
    );
  }

  // Fetch the authoritative purchase state from Google (never trust the client).
  let rawOneTime: GoogleOneTimePurchase | null = null;
  let subscription: NormalizedSubscription | null = null;
  if (productType === 'inapp') {
    try {
      rawOneTime = await api.fetchOneTimePurchase(productId, purchaseToken);
    } catch (err: any) {
      throw new AppError(502, 'GOOGLE_PLAY_VERIFICATION_FAILED', err?.message || 'Could not verify the Google Play purchase.');
    }
    if (!rawOneTime) {
      throw new AppError(404, 'GOOGLE_PLAY_PURCHASE_NOT_FOUND', 'Google Play could not find this purchase for this account.');
    }
  } else {
    let rawSub: GoogleSubscriptionV2 | null = null;
    try {
      rawSub = await api.fetchSubscription(purchaseToken);
    } catch (err: any) {
      throw new AppError(502, 'GOOGLE_PLAY_VERIFICATION_FAILED', err?.message || 'Could not verify the Google Play subscription.');
    }
    if (!rawSub) {
      throw new AppError(404, 'GOOGLE_PLAY_PURCHASE_NOT_FOUND', 'Google Play could not find this subscription purchase.');
    }
    const lineProductIds = (rawSub.lineItems || [])
      .map((item) => item.productId)
      .filter((id): id is string => Boolean(id));
    if (lineProductIds.length > 0 && !lineProductIds.includes(productId)) {
      throw new AppError(
        400,
        'GOOGLE_PLAY_PRODUCT_MISMATCH',
        'This Google Play purchase is for a different product than the selected plan.'
      );
    }
    subscription = normalizeSubscription(rawSub, productId);
  }

  const now = new Date();
  let doc: any = await GooglePlayPurchaseModel.findOne({ purchaseToken });
  if (doc && String(doc.userId) !== userId) {
    throw new AppError(
      409,
      'PURCHASE_TOKEN_IN_USE',
      'This Google Play purchase token is already linked to another account.'
    );
  }
  if (doc && (String(doc.productId) !== productId || String(doc.planId) !== planId)) {
    throw new AppError(
      409,
      'PURCHASE_TOKEN_MISMATCH',
      'This Google Play purchase token is already linked to a different product.'
    );
  }
  if (!doc) {
    try {
      doc = await GooglePlayPurchaseModel.create({
        userId,
        packageName,
        planId,
        productId,
        productType,
        purchaseToken,
        status: 'pending',
      });
    } catch (err: any) {
      if (err?.code === 11000) {
        doc = await GooglePlayPurchaseModel.findOne({ purchaseToken });
        if (!doc || String(doc.userId) !== userId) {
          throw new AppError(
            409,
            'PURCHASE_TOKEN_IN_USE',
            'This Google Play purchase token is already linked to another account.'
          );
        }
      } else {
        throw err;
      }
    }
  }

  doc.packageName = packageName;
  doc.lastSyncedAt = now;
  doc.lastError = null;

  // -------------------------------------------------------------------------
  // One-time in-app product (coin package)
  // -------------------------------------------------------------------------
  if (productType === 'inapp') {
    const purchaseState = Number(rawOneTime?.purchaseState ?? 0);
    const orderId = rawOneTime?.orderId ? String(rawOneTime.orderId) : null;
    doc.orderId = orderId;
    doc.purchaseState = purchaseState;
    doc.purchaseTime = parseDate(rawOneTime?.purchaseTime);

    if (purchaseState === 2) {
      doc.status = 'pending';
      await doc.save();
      return {
        status: 'pending',
        credited: false,
        already_credited: false,
        message: 'Google Play is still processing this payment. Coins will be added once it completes.',
        purchase: serializePlayPurchase(doc),
      };
    }
    if (purchaseState !== 0) {
      doc.status = 'canceled';
      await doc.save();
      return {
        status: 'canceled',
        credited: false,
        already_credited: false,
        message: 'This Google Play purchase was canceled and was not charged.',
        purchase: serializePlayPurchase(doc),
      };
    }

    const coins = Number(plan.coins) + Number(plan.bonusCoins ?? 0);
    // Exactly-once claim. Concurrent verify calls for the same token/order
    // race on creditClaimedAt so only one grants coins.
    const claimed = await GooglePlayPurchaseModel.findOneAndUpdate(
      { _id: doc._id, creditClaimedAt: null },
      {
        $set: {
          creditClaimedAt: now,
          creditedAt: now,
          coinsCredited: coins,
          orderId,
          purchaseState,
          status: 'active',
        },
      },
      { new: true }
    );
    let credited = false;
    let walletCredited = false;
    if (claimed) {
      try {
        await ensureWallet(userId);
        await WalletModel.updateOne({ userId }, { $inc: { balance: coins } });
        walletCredited = true;
        const reference = `google-play:${orderId || doc._id}`;
        await PurchaseModel.findOneAndUpdate(
          { paymentOrderRef: reference },
          {
            $set: { status: 'paid' },
            $setOnInsert: {
              userId,
              planId,
              coins,
              amountCents: Number(plan.priceCents),
              paymentOrderRef: reference,
              provider: 'google_play',
              googlePlayPurchaseToken: purchaseToken.slice(0, 4000),
              googlePlayOrderId: orderId ? orderId.slice(0, 250) : null,
            },
          },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );
        await recordTransaction({
          userId,
          amount: coins,
          kind: 'topup',
          description: `${plan.name} — Google Play purchase`,
          referenceId: reference,
        });
        credited = true;
        doc = claimed;
      } catch (err: any) {
        // Release the claim so the client can retry safely (no coins moved if
        // the wallet write failed; if it succeeded the reference/transaction
        // check below prevents a second credit).
        if (!walletCredited) {
          await GooglePlayPurchaseModel.updateOne(
            { _id: doc._id },
            { $unset: { creditClaimedAt: 1, creditedAt: 1 }, $set: { coinsCredited: 0, lastError: String(err?.message || err).slice(0, 500) } }
          );
          throw err;
        }
        // Wallet coins moved; never release the claim (would risk double credit).
        await GooglePlayPurchaseModel.updateOne(
          { _id: doc._id },
          { $set: { lastError: `post-credit: ${String(err?.message || err).slice(0, 450)}` } }
        );
        credited = true;
        doc = (await GooglePlayPurchaseModel.findById(doc._id)) || claimed;
      }
    } else {
      doc = (await GooglePlayPurchaseModel.findById(doc._id)) || doc;
      if (doc.orderId !== orderId) {
        doc.orderId = orderId;
      }
    }

    // Consume (or at least acknowledge) the purchase so it can be bought again
    // and is not auto-refunded by Google after three days.
    if (claimed || doc.status === 'active') {
      if (!doc.consumed) {
        try {
          await api.consumeOneTime(productId, purchaseToken);
          doc.consumed = true;
          doc.acknowledged = true;
          doc.status = 'consumed';
        } catch (err: any) {
          doc.lastError = `consume: ${String(err?.message || err).slice(0, 450)}`;
          if (!doc.acknowledged) {
            try {
              await api.acknowledgeOneTime(productId, purchaseToken);
              doc.acknowledged = true;
            } catch (ackErr: any) {
              doc.lastError = `acknowledge: ${String(ackErr?.message || ackErr).slice(0, 450)}`;
            }
          }
          if (doc.acknowledged) doc.status = 'active';
        }
      }
      await doc.save();
    } else {
      await doc.save();
    }

    if (credited) {
      emitToUser(userId, 'wallet:updated', {
        balance: await getUserWalletBalance(userId),
        reason: 'google_play_purchase',
      });
    }
    const { wallet } = await getWalletPayload(userId);
    return {
      status: doc.status,
      credited,
      already_credited: !credited,
      message: credited
        ? `${coins} coins added to your wallet.`
        : 'This purchase was already credited.',
      purchase: serializePlayPurchase(doc),
      wallet,
      subscription: null,
    };
  }

  // -------------------------------------------------------------------------
  // Subscription (weekly / monthly)
  // -------------------------------------------------------------------------
  const sub = subscription!;
  doc.orderId = sub.orderId;
  doc.purchaseState = sub.state === 'pending' ? 2 : sub.state === 'expired' ? 1 : 0;
  doc.purchaseTime = sub.purchaseTime;
  doc.expiryTime = sub.expiryTime;
  doc.autoRenewing = sub.autoRenewing;
  doc.acknowledged = sub.acknowledged;

  if (sub.state === 'pending' || sub.state === 'on_hold' || sub.state === 'paused') {
    doc.status = 'pending';
    doc.lastError = sub.state.toUpperCase();
    await doc.save();
    return {
      status: sub.state,
      credited: false,
      already_credited: false,
      message:
        sub.state === 'pending'
          ? 'Google Play is still processing this subscription.'
          : 'This subscription is on hold or paused in Google Play. Update your payment method in Google Play to restore it.',
      purchase: serializePlayPurchase(doc),
      wallet: null,
      subscription: null,
    };
  }

  if (sub.state === 'expired') {
    doc.status = 'expired';
    await doc.save();
    await SubscriptionModel.updateMany(
      { googlePlayPurchaseToken: purchaseToken },
      { $set: { status: 'expired', autoRenewing: false } }
    );
    const { wallet, subscription: activeSubscription } = await getWalletPayload(userId);
    return {
      status: 'expired',
      credited: false,
      already_credited: false,
      message: 'This Google Play subscription has expired.',
      purchase: serializePlayPurchase(doc),
      wallet,
      subscription: activeSubscription,
    };
  }

  // active (including canceled-but-not-yet-expired, which keeps access until
  // currentPeriodEnd with autoRenewing = false).
  const expiryTime = sub.expiryTime || new Date(now.getTime() + (plan.interval === 'weekly' ? 7 : 30) * 86_400_000);
  const creditKey = sub.orderId || `expiry:${expiryTime.toISOString()}`;
  const reference = `google-play:${creditKey}`;
  const coins = Number(plan.coins) + Number(plan.bonusCoins ?? 0);

  const claimed = await GooglePlayPurchaseModel.findOneAndUpdate(
    { _id: doc._id, lastCreditedOrderId: { $ne: creditKey } },
    {
      $set: {
        lastCreditedOrderId: creditKey,
        creditClaimedAt: now,
        creditedAt: now,
        expiryTime,
        autoRenewing: sub.autoRenewing,
        purchaseState: 0,
        status: 'active',
      },
      $inc: { coinsCredited: coins },
    },
    { new: true }
  );

  let credited = false;
  let subscriptionWalletCredited = false;
  if (claimed) {
    try {
      await ensureWallet(userId);
      await WalletModel.updateOne({ userId }, { $inc: { balance: coins } });
      subscriptionWalletCredited = true;
      await PurchaseModel.findOneAndUpdate(
        { paymentOrderRef: reference },
        {
          $set: { status: 'paid' },
          $setOnInsert: {
            userId,
            planId,
            coins,
            amountCents: Number(plan.priceCents),
            paymentOrderRef: reference,
            provider: 'google_play',
            googlePlayPurchaseToken: purchaseToken.slice(0, 4000),
            googlePlayOrderId: sub.orderId ? sub.orderId.slice(0, 250) : null,
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      await recordTransaction({
        userId,
        amount: coins,
        kind: 'topup',
        description: `${plan.name} — Google Play subscription`,
        referenceId: reference,
      });
      credited = true;
      doc = claimed;
    } catch (err: any) {
      if (!subscriptionWalletCredited) {
        await GooglePlayPurchaseModel.updateOne(
          { _id: doc._id },
          {
            $set: { lastCreditedOrderId: null, lastError: String(err?.message || err).slice(0, 500) },
            $unset: { creditClaimedAt: 1, creditedAt: 1 },
            $inc: { coinsCredited: -coins },
          }
        );
        throw err;
      }
      await GooglePlayPurchaseModel.updateOne(
        { _id: doc._id },
        { $set: { lastError: `post-credit: ${String(err?.message || err).slice(0, 450)}` } }
      );
      credited = true;
      doc = (await GooglePlayPurchaseModel.findById(doc._id)) || claimed;
    }
  } else {
    doc = (await GooglePlayPurchaseModel.findById(doc._id)) || doc;
  }

  // Create or update the active subscription record for this Play token.
  let subRecord: any = await SubscriptionModel.findOne({ googlePlayPurchaseToken: purchaseToken });
  if (!subRecord) {
    await SubscriptionModel.updateMany(
      { userId, status: 'active', googlePlayPurchaseToken: { $ne: purchaseToken } },
      { $set: { status: 'cancelled', autoRenewing: false } }
    );
    try {
      subRecord = await SubscriptionModel.create({
        userId,
        planId,
        provider: 'google_play',
        googlePlayPurchaseToken: purchaseToken,
        googlePlayProductId: productId,
        autoRenewing: sub.autoRenewing,
        status: 'active',
        startedAt: sub.purchaseTime || now,
        currentPeriodEnd: expiryTime,
      });
    } catch (err: any) {
      if (err?.code === 11000) {
        subRecord = await SubscriptionModel.findOne({ googlePlayPurchaseToken: purchaseToken });
      } else {
        throw err;
      }
    }
  }
  if (subRecord) {
    subRecord.planId = planId;
    subRecord.provider = 'google_play';
    subRecord.googlePlayProductId = productId;
    subRecord.autoRenewing = sub.autoRenewing;
    subRecord.status = 'active';
    subRecord.currentPeriodEnd = expiryTime;
    await subRecord.save();
  }

  if (!doc.acknowledged) {
    try {
      await api.acknowledgeSubscription(productId, purchaseToken);
      doc.acknowledged = true;
    } catch (err: any) {
      doc.lastError = `acknowledge: ${String(err?.message || err).slice(0, 450)}`;
    }
  }
  doc.status = 'active';
  doc.creditClaimedAt = doc.creditClaimedAt || now;
  await doc.save();

  if (credited) {
    emitToUser(userId, 'wallet:updated', {
      balance: await getUserWalletBalance(userId),
      reason: 'google_play_subscription',
    });
  }
  const { wallet } = await getWalletPayload(userId);
  const serializedSub = subRecord ? serializeSubscription(subRecord.toObject(), plan) : null;
  if (serializedSub) emitToUser(userId, 'subscription:updated', { subscription: serializedSub });

  return {
    status: 'active',
    credited,
    already_credited: !credited,
    message: credited
      ? `${plan.name} is active. ${coins} coins were added to your wallet.` +
        (sub.autoRenewing ? '' : ' Auto-renew is off; your subscription stays active until the period ends.')
      : 'This subscription period was already credited.',
    purchase: serializePlayPurchase(doc),
    wallet,
    subscription: serializedSub,
  };
}

export async function listGooglePlayPurchases(userId: string) {
  const rows = await GooglePlayPurchaseModel.find({ userId }).sort({ createdAt: -1 }).limit(50).lean();
  return rows.map(serializePlayPurchase);
}

export async function restoreGooglePlayPurchases(
  userId: string,
  items?: Array<{ planId?: string | null; productId: string; purchaseToken: string }> | null
) {
  await assertGooglePlayUser(userId);
  const results: any[] = [];
  const seen = new Set<string>();
  const queue: Array<{ planId?: string | null; productId: string; purchaseToken: string }> = [];

  if (Array.isArray(items) && items.length > 0) {
    for (const item of items.slice(0, 25)) {
      const productId = String(item?.productId || '').trim();
      const purchaseToken = String(item?.purchaseToken || '').trim();
      if (!productId || !purchaseToken || purchaseToken.length > 4096) continue;
      queue.push({ planId: item.planId || null, productId, purchaseToken });
    }
  }
  // Always resync the member's known Play purchases too (renewals, pending fixes).
  const known = await GooglePlayPurchaseModel.find({
    userId,
    status: { $in: ['pending', 'active', 'failed', 'consumed'] },
  })
    .sort({ createdAt: -1 })
    .limit(25)
    .lean();
  for (const doc of known as any[]) {
    queue.push({ planId: doc.planId, productId: doc.productId, purchaseToken: doc.purchaseToken });
  }

  for (const item of queue) {
    if (seen.has(item.purchaseToken)) continue;
    seen.add(item.purchaseToken);
    try {
      const result = await verifyGooglePlayPurchase(userId, item);
      results.push({ ok: true, product_id: item.productId, ...result });
    } catch (err: any) {
      results.push({
        ok: false,
        product_id: item.productId,
        error: err?.code || 'VERIFY_FAILED',
        message: err?.message || 'Could not restore this purchase.',
      });
    }
  }
  return { results };
}

/** Reverse coins for a refunded/revoked Google Play purchase (idempotent). */
async function reversePurchase(input: {
  doc: any;
  orderId?: string | null;
  status: 'refunded' | 'revoked';
  reasonLabel: string;
}) {
  const { doc, status } = input;
  const userId = String(doc.userId);
  const purchaseFilter: Record<string, any> = {
    googlePlayPurchaseToken: doc.purchaseToken,
    provider: 'google_play',
    status: { $in: ['paid', 'pending'] },
  };
  if (input.orderId) purchaseFilter.googlePlayOrderId = input.orderId.slice(0, 250);
  const purchases = await PurchaseModel.find(purchaseFilter).lean();

  let reversedAny = false;
  for (const purchase of purchases as any[]) {
    const purchaseId = String(purchase._id);
    const referenceKey = `google-play-refund:${purchaseId}`;
    const existing = await WalletTransactionModel.findOne({
      kind: 'refund',
      referenceId: referenceKey,
    }).lean();
    if (!existing) {
      const coins = Number(purchase.coins || 0);
      await ensureWallet(userId);
      if (status === 'revoked' || status === 'refunded') {
        // Same debt semantics as the existing UPI reversal: subtract the
        // granted coins (balance may go negative if they were already spent).
        await WalletModel.updateOne(
          { userId, paymentReversalRefs: { $ne: referenceKey } },
          { $inc: { balance: -coins }, $addToSet: { paymentReversalRefs: referenceKey } }
        );
        await recordTransaction({
          userId,
          amount: -coins,
          kind: 'refund',
          description: `Google Play ${input.reasonLabel} — ${purchase.coins} coins reversed`,
          referenceId: referenceKey,
        });
      }
      reversedAny = true;
    }
    await PurchaseModel.updateOne({ _id: purchase._id }, { $set: { status } });
  }

  // Also reverse if the purchase record was created under a slightly different
  // order id (voided notification without order id) - handled above by token.
  await GooglePlayPurchaseModel.updateOne(
    { _id: doc._id },
    {
      $set: {
        status,
        autoRenewing: false,
        lastSyncedAt: new Date(),
        refundedAt: new Date(),
      },
    }
  );

  if (doc.productType === 'subs') {
    await SubscriptionModel.updateMany(
      { googlePlayPurchaseToken: doc.purchaseToken },
      { $set: { status: 'expired', autoRenewing: false } }
    );
  }

  if (reversedAny) {
    emitToUser(userId, 'wallet:updated', {
      balance: await getUserWalletBalance(userId),
      reason: 'google_play_refund',
    });
    await createNotification({
      recipientType: 'user',
      recipientId: userId,
      type: 'purchase_refunded',
      title: status === 'revoked' ? 'Google Play purchase revoked' : 'Google Play purchase refunded',
      body: `A Google Play purchase was ${input.reasonLabel}. The corresponding coins were reversed.`,
      referenceId: String(doc._id),
    }).catch(() => {});
  }
  return { status, reversed: reversedAny };
}

async function refreshKnownPurchaseFromGoogle(doc: any) {
  try {
    const api = getGooglePlayApi();
    if (!api) return;
    const result = await verifyGooglePlayPurchase(String(doc.userId), {
      planId: String(doc.planId),
      productId: String(doc.productId),
      purchaseToken: String(doc.purchaseToken),
    });
    return result;
  } catch (err: any) {
    await GooglePlayPurchaseModel.updateOne(
      { _id: doc._id },
      { $set: { lastError: String(err?.message || err).slice(0, 500), lastSyncedAt: new Date() } }
    ).catch(() => {});
    return null;
  }
}

/**
 * Google Play Real-time Developer Notifications (Pub/Sub push).
 * Notification type codes:
 *  One-time: 1 = canceled, 2 = purchased.
 *  Subscription: 1 recovered, 2 renewed, 3 canceled, 4 purchased, 5 on hold,
 *  6 in grace period, 7 restarted, 10 paused, 12 revoked, 13 expired.
 */
export async function handleGooglePlayRtdn(payload: any) {
  const message = payload?.message;
  if (!message || typeof message.data !== 'string') {
    return { ok: true, handled: false };
  }
  let event: any;
  try {
    event = JSON.parse(Buffer.from(message.data, 'base64').toString('utf8'));
  } catch {
    return { ok: true, handled: false };
  }
  const configuredPackage = getGooglePlayPackageName();
  if (configuredPackage && event.packageName && event.packageName !== configuredPackage) {
    return { ok: true, handled: false };
  }

  if (event.testNotification) {
    return { ok: true, handled: true, test: true };
  }

  if (event.oneTimeProductNotification) {
    const note = event.oneTimeProductNotification;
    const purchaseToken = String(note.purchaseToken || '');
    const doc = purchaseToken
      ? await GooglePlayPurchaseModel.findOne({ purchaseToken }).lean()
      : null;
    if (!doc) return { ok: true, handled: false };
    const notificationType = Number(note.notificationType);
    if (notificationType === 2) {
      await refreshKnownPurchaseFromGoogle(doc);
      return { ok: true, handled: true };
    }
    if (notificationType === 1) {
      // Pending purchase canceled before completion: no coins were granted.
      if (!doc.creditClaimedAt) {
        await GooglePlayPurchaseModel.updateOne(
          { _id: (doc as any)._id },
          { $set: { status: 'canceled', lastSyncedAt: new Date() } }
        );
      } else {
        await refreshKnownPurchaseFromGoogle(doc);
      }
      return { ok: true, handled: true };
    }
    return { ok: true, handled: true };
  }

  if (event.subscriptionNotification) {
    const note = event.subscriptionNotification;
    const purchaseToken = String(note.purchaseToken || '');
    const doc = purchaseToken
      ? await GooglePlayPurchaseModel.findOne({ purchaseToken }).lean()
      : null;
    if (!doc) return { ok: true, handled: false };
    const notificationType = Number(note.notificationType);
    if (notificationType === 12) {
      const reversed = await reversePurchase({
        doc,
        orderId: null,
        status: 'revoked',
        reasonLabel: 'revoked',
      });
      return { ok: true, handled: true, ...reversed };
    }
    if (notificationType === 13) {
      await GooglePlayPurchaseModel.updateOne(
        { _id: (doc as any)._id },
        { $set: { status: 'expired', autoRenewing: false, lastSyncedAt: new Date() } }
      );
      await SubscriptionModel.updateMany(
        { googlePlayPurchaseToken: purchaseToken },
        { $set: { status: 'expired', autoRenewing: false } }
      );
      return { ok: true, handled: true };
    }
    await refreshKnownPurchaseFromGoogle(doc);
    return { ok: true, handled: true };
  }

  if (event.voidedPurchaseNotification) {
    const note = event.voidedPurchaseNotification;
    const purchaseToken = String(note.purchaseToken || '');
    const doc = purchaseToken
      ? await GooglePlayPurchaseModel.findOne({ purchaseToken }).lean()
      : null;
    if (!doc) return { ok: true, handled: false };
    // refundType: 1 = full refund, 2 = partial refund (quantity-based).
    const isRevocation = Number(note.refundType) === 1;
    const reversed = await reversePurchase({
      doc,
      orderId: note.orderId ? String(note.orderId) : null,
      status: isRevocation ? 'refunded' : 'revoked',
      reasonLabel: isRevocation ? 'refunded' : 'revoked',
    });
    return { ok: true, handled: true, ...reversed };
  }

  return { ok: true, handled: false };
}
