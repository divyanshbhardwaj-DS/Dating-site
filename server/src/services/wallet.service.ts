import { Types, type ClientSession } from 'mongoose';
import { AppError } from '../errors.js';
import { UserModel } from '../models/User.js';
import { WalletModel } from '../models/Wallet.js';
import { WalletTransactionModel } from '../models/WalletTransaction.js';
import { GiftModel } from '../models/Gift.js';
import { PlanModel } from '../models/Plan.js';
import { SubscriptionModel } from '../models/Subscription.js';
import { emitToUser } from '../sockets/io.js';
import { isObjectIdString } from '../utils/ids.js';

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

const DEFAULT_GIFTS = [
  { _id: 'rose', name: 'Rose', emoji: '🌹', coinCost: 10, sortOrder: 1 },
  { _id: 'heart', name: 'Heart', emoji: '💖', coinCost: 25, sortOrder: 2 },
  { _id: 'teddy', name: 'Teddy', emoji: '🧸', coinCost: 50, sortOrder: 3 },
  { _id: 'ring', name: 'Ring', emoji: '💍', coinCost: 200, sortOrder: 4 },
  { _id: 'crown', name: 'Crown', emoji: '👑', coinCost: 500, sortOrder: 5 },
  { _id: 'diamond', name: 'Diamond', emoji: '💎', coinCost: 1000, sortOrder: 6 },
  { _id: 'kiss', name: 'Kiss', emoji: '💋', coinCost: 30, sortOrder: 7 },
  { _id: 'peach', name: 'Peach', emoji: '🍑', coinCost: 69, sortOrder: 8 },
  { _id: 'eggplant', name: 'Eggplant', emoji: '🍆', coinCost: 99, sortOrder: 9 },
  { _id: 'tongue', name: 'Tongue', emoji: '👅', coinCost: 149, sortOrder: 10 },
  { _id: 'wet', name: 'Wet', emoji: '💦', coinCost: 199, sortOrder: 11 },
  { _id: 'naughty', name: 'Naughty', emoji: '😈', coinCost: 250, sortOrder: 12 },
];

const DEFAULT_PLANS = [
  {
    _id: 'test-1',
    name: 'Test Pack (₹1)',
    description: '₹1 test top-up to verify UPI payments end to end.',
    coins: 1,
    bonusCoins: 0,
    priceCents: 100,
    currency: 'inr',
    interval: 'one_time' as const,
    googlePlayProductId: null,
    sortOrder: 0,
  },
  {
    _id: 'coins-500',
    name: 'Starter Pack',
    description: 'A quick coin top-up for everyday gifts.',
    coins: 500,
    bonusCoins: 0,
    priceCents: 49900,
    currency: 'inr',
    interval: 'one_time' as const,
    googlePlayProductId: 'mingloo_coins_500',
    sortOrder: 1,
  },
  {
    _id: 'coins-1200',
    name: 'Popular Pack',
    description: 'More coins with a welcome bonus.',
    coins: 1200,
    bonusCoins: 100,
    priceCents: 99900,
    currency: 'inr',
    interval: 'one_time' as const,
    googlePlayProductId: 'mingloo_coins_1200',
    sortOrder: 2,
  },
  {
    _id: 'coins-3000',
    name: 'Mega Pack',
    description: 'Best one-time value for big gift moments.',
    coins: 3000,
    bonusCoins: 500,
    priceCents: 199900,
    currency: 'inr',
    interval: 'one_time' as const,
    googlePlayProductId: 'mingloo_coins_3000',
    sortOrder: 3,
  },
  {
    _id: 'weekly-300',
    name: 'Weekly Plus',
    description: '300 coins every week.',
    coins: 300,
    bonusCoins: 0,
    priceCents: 49900,
    currency: 'inr',
    interval: 'weekly' as const,
    googlePlayProductId: 'mingloo_weekly_300',
    sortOrder: 4,
  },
  {
    _id: 'monthly-1500',
    name: 'Monthly Pro',
    description: '1,500 coins every month plus a bonus.',
    coins: 1500,
    bonusCoins: 300,
    priceCents: 149900,
    currency: 'inr',
    interval: 'monthly' as const,
    googlePlayProductId: 'mingloo_monthly_1500',
    sortOrder: 5,
  },
];

let catalogReady = false;

/** Ensure the default gift and coin-plan catalogs exist (idempotent). */
export async function ensureCatalogSeeded(): Promise<void> {
  if (catalogReady) return;
  await Promise.all([
    GiftModel.bulkWrite(
      DEFAULT_GIFTS.map((gift) => ({
        updateOne: {
          filter: { _id: gift._id },
          update: { $setOnInsert: { ...gift, active: true } },
          upsert: true,
        },
      }))
    ),
    PlanModel.bulkWrite(
      DEFAULT_PLANS.map(({ _id, ...plan }) => ({
        updateOne: {
          filter: { _id },
          // Keep the built-in catalog in sync so existing deployments pick up
          // pricing changes (for example USD -> INR) on restart.
          update: { $set: { ...plan, active: true } },
          upsert: true,
        },
      }))
    ),
  ]);
  catalogReady = true;
}

export async function ensureWallet(userId: string) {
  try {
    const wallet = await WalletModel.findOneAndUpdate(
      { userId },
      { $setOnInsert: { userId, balance: 0 } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    if (!wallet) throw new Error('Wallet could not be created.');
    return wallet;
  } catch (err: any) {
    if (err?.code === 11000) {
      const existing = await WalletModel.findOne({ userId });
      if (existing) return existing;
    }
    throw err;
  }
}

export function serializeWallet(wallet: any, userIdFallback?: string) {
  return {
    user_id: String(wallet?.userId ?? userIdFallback ?? ''),
    balance: Number(wallet?.balance ?? 0),
    updated_at: toIso(wallet?.updatedAt),
  };
}

export function serializeTransaction(tx: any) {
  return {
    id: String(tx._id),
    user_id: String(tx.userId),
    amount: Number(tx.amount),
    kind: tx.kind,
    reference_id: tx.referenceId ?? null,
    description: tx.description ?? null,
    created_at: toIso(tx.createdAt),
  };
}

export function serializeGift(gift: any) {
  return {
    id: String(gift._id),
    name: gift.name,
    emoji: gift.emoji,
    coin_cost: Number(gift.coinCost),
    sort_order: Number(gift.sortOrder ?? 0),
  };
}

export function serializePlan(plan: any) {
  return {
    id: String(plan._id),
    name: plan.name,
    description: plan.description ?? null,
    coins: Number(plan.coins),
    bonus_coins: Number(plan.bonusCoins ?? 0),
    price_cents: Number(plan.priceCents),
    currency: plan.currency || 'inr',
    interval: plan.interval,
    google_play_product_id: plan.googlePlayProductId ?? null,
    sort_order: Number(plan.sortOrder ?? 0),
  };
}

export function serializeSubscription(subscription: any, plan?: any) {
  return {
    id: String(subscription._id),
    user_id: String(subscription.userId),
    plan_id: String(subscription.planId),
    status: subscription.status,
    provider: subscription.provider || 'upi',
    auto_renewing: Boolean(subscription.autoRenewing),
    started_at: toIso(subscription.startedAt),
    current_period_end: toIso(subscription.currentPeriodEnd),
    created_at: toIso(subscription.createdAt),
    ...(plan ? { plan_name: plan.name, plan_interval: plan.interval } : {}),
  };
}

export async function recordTransaction(
  input: {
    userId: string;
    amount: number;
    kind: 'signup_bonus' | 'topup' | 'subscription' | 'gift_sent' | 'gift_received' | 'refund';
    description?: string | null;
    referenceId?: string | null;
  },
  session?: ClientSession
) {
  const doc = {
    userId: input.userId,
    amount: input.amount,
    kind: input.kind,
    description: input.description ?? null,
    referenceId: input.referenceId ?? null,
  };
  return session
    ? WalletTransactionModel.create([doc], { session })
    : WalletTransactionModel.create(doc);
}

export async function creditWallet(userId: string, amount: number, session?: ClientSession) {
  if (amount <= 0) return ensureWallet(userId);
  return WalletModel.findOneAndUpdate(
    { userId },
    { $inc: { balance: amount } },
    { upsert: true, new: true, setDefaultsOnInsert: true, ...(session ? { session } : {}) }
  ).exec();
}

export async function debitWallet(userId: string, amount: number) {
  if (amount <= 0) return ensureWallet(userId);
  await ensureWallet(userId);
  const wallet = await WalletModel.findOneAndUpdate(
    { userId, balance: { $gte: amount } },
    { $inc: { balance: -amount } },
    { new: true }
  ).exec();
  if (!wallet) {
    throw new AppError(402, 'INSUFFICIENT_COINS', 'You do not have enough coins. Top up in your wallet.');
  }
  return wallet;
}

/**
 * Expire subscriptions whose billing period has ended.
 *
 * Renewals deliberately do NOT credit coins automatically: coin packages are
 * paid for manually via UPI, so a new period only starts after an admin has
 * verified a fresh payment for the recurring plan (see payment.service.ts).
 */
async function expireDueSubscriptions(userId: string): Promise<void> {
  await SubscriptionModel.updateMany(
    { userId, status: 'active', currentPeriodEnd: { $lte: new Date() } },
    { $set: { status: 'expired' } }
  );
}

export async function getActiveSubscriptionForUser(userId: string) {
  await expireDueSubscriptions(userId);
  const subscription = await SubscriptionModel.findOne({ userId, status: 'active' })
    .sort({ createdAt: -1 })
    .lean();
  if (!subscription) return null;
  const plan = await PlanModel.findById(subscription.planId).lean();
  return serializeSubscription(subscription, plan || undefined);
}

export async function getWalletPayload(userId: string) {
  await ensureCatalogSeeded();
  await expireDueSubscriptions(userId);
  const wallet = await ensureWallet(userId);
  const subscription = await getActiveSubscriptionForUser(userId);
  const transactions = await WalletTransactionModel.find({ userId })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  return {
    wallet: serializeWallet(wallet),
    subscription,
    transactions: transactions.map(serializeTransaction),
  };
}

export async function listGifts() {
  await ensureCatalogSeeded();
  const gifts = await GiftModel.find({ active: true }).sort({ sortOrder: 1, coinCost: 1 }).lean();
  return gifts.map(serializeGift);
}

export async function listPlans() {
  await ensureCatalogSeeded();
  const plans = await PlanModel.find({ active: true }).sort({ sortOrder: 1, priceCents: 1 }).lean();
  return plans.map(serializePlan);
}

export async function cancelSubscription(userId: string, subscriptionId: string) {
  if (!isObjectIdString(subscriptionId)) {
    throw new AppError(404, 'SUBSCRIPTION_NOT_FOUND', 'Subscription not found.');
  }
  const existing = await SubscriptionModel.findOne({
    _id: new Types.ObjectId(subscriptionId),
    userId,
    status: 'active',
  })
    .select('provider googlePlayProductId')
    .lean();
  if (existing && (existing as any).provider === 'google_play') {
    throw new AppError(
      409,
      'GOOGLE_PLAY_SUBSCRIPTION_MANAGEMENT',
      'This subscription is billed by Google Play. Manage or cancel it in the Google Play Store app (Payments & subscriptions → Subscriptions).'
    );
  }
  const subscription = await SubscriptionModel.findOneAndUpdate(
    { _id: new Types.ObjectId(subscriptionId), userId, status: 'active' },
    { $set: { status: 'cancelled' } },
    { new: true }
  ).lean();

  if (!subscription) {
    throw new AppError(404, 'SUBSCRIPTION_NOT_FOUND', 'Active subscription not found.');
  }
  const plan = await PlanModel.findById(subscription.planId).lean();
  const payload = serializeSubscription(subscription, plan || undefined);
  const activeSubscription = await getActiveSubscriptionForUser(userId);
  emitToUser(String(userId), 'subscription:updated', { subscription: activeSubscription });
  return { subscription: payload, activeSubscription };
}

export async function getGiftOrThrow(giftId: string) {
  await ensureCatalogSeeded();
  const gift = await GiftModel.findOne({ _id: giftId, active: true }).lean();
  if (!gift) {
    throw new AppError(404, 'GIFT_NOT_FOUND', 'That gift is not available.');
  }
  return gift;
}

export async function getRecipientForGift(recipientId: string) {
  const user = await UserModel.findById(recipientId).select('gender name').lean();
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'Recipient not found.');
  }
  return user;
}
