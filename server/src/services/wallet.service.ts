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
  // Existing catalog kept for compatibility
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
  // Hearts & love
  { _id: 'red-heart', name: 'Red Heart', emoji: '❤️', coinCost: 15, sortOrder: 13 },
  { _id: 'ribbon-heart', name: 'Ribbon Heart', emoji: '💝', coinCost: 20, sortOrder: 14 },
  { _id: 'two-hearts', name: 'Two Hearts', emoji: '💕', coinCost: 35, sortOrder: 15 },
  { _id: 'growing-heart', name: 'Growing Heart', emoji: '💗', coinCost: 40, sortOrder: 16 },
  { _id: 'beating-heart', name: 'Beating Heart', emoji: '💓', coinCost: 45, sortOrder: 17 },
  { _id: 'heart-arrow', name: 'Heart Arrow', emoji: '💘', coinCost: 55, sortOrder: 18 },
  { _id: 'revolving-hearts', name: 'Revolving Hearts', emoji: '💞', coinCost: 60, sortOrder: 19 },
  { _id: 'love-letter', name: 'Love Letter', emoji: '💌', coinCost: 75, sortOrder: 20 },
  // Flowers & nature
  { _id: 'tulip', name: 'Tulip', emoji: '🌷', coinCost: 20, sortOrder: 21 },
  { _id: 'sunflower', name: 'Sunflower', emoji: '🌻', coinCost: 25, sortOrder: 22 },
  { _id: 'hibiscus', name: 'Hibiscus', emoji: '🌺', coinCost: 35, sortOrder: 23 },
  { _id: 'bouquet', name: 'Bouquet', emoji: '💐', coinCost: 80, sortOrder: 24 },
  { _id: 'blossom', name: 'Blossom', emoji: '🌸', coinCost: 30, sortOrder: 25 },
  { _id: 'lotus', name: 'Lotus', emoji: '🪷', coinCost: 65, sortOrder: 26 },
  { _id: 'daisy', name: 'Daisy', emoji: '🌼', coinCost: 20, sortOrder: 27 },
  { _id: 'clover', name: 'Clover', emoji: '🍀', coinCost: 15, sortOrder: 28 },
  { _id: 'herb', name: 'Herb', emoji: '🌿', coinCost: 10, sortOrder: 29 },
  // Cute gifts
  { _id: 'bear', name: 'Bear', emoji: '🐻', coinCost: 40, sortOrder: 30 },
  { _id: 'panda', name: 'Panda', emoji: '🐼', coinCost: 60, sortOrder: 31 },
  { _id: 'bunny', name: 'Bunny', emoji: '🐰', coinCost: 45, sortOrder: 32 },
  { _id: 'cat', name: 'Cat', emoji: '🐱', coinCost: 35, sortOrder: 33 },
  { _id: 'puppy', name: 'Puppy', emoji: '🐶', coinCost: 35, sortOrder: 34 },
  { _id: 'chick', name: 'Chick', emoji: '🐥', coinCost: 30, sortOrder: 35 },
  { _id: 'hatching-chick', name: 'Hatching Chick', emoji: '🐣', coinCost: 35, sortOrder: 36 },
  { _id: 'ribbon', name: 'Ribbon', emoji: '🎀', coinCost: 25, sortOrder: 37 },
  { _id: 'magic-wand', name: 'Magic Wand', emoji: '🪄', coinCost: 70, sortOrder: 38 },
  // Luxury & premium
  { _id: 'trophy', name: 'Trophy', emoji: '🏆', coinCost: 150, sortOrder: 39 },
  { _id: 'first-medal', name: 'First Medal', emoji: '🥇', coinCost: 120, sortOrder: 40 },
  { _id: 'money-bag', name: 'Money Bag', emoji: '💰', coinCost: 180, sortOrder: 41 },
  { _id: 'coin', name: 'Coin', emoji: '🪙', coinCost: 50, sortOrder: 42 },
  { _id: 'sparkles', name: 'Sparkles', emoji: '✨', coinCost: 90, sortOrder: 43 },
  { _id: 'glowing-star', name: 'Glowing Star', emoji: '🌟', coinCost: 110, sortOrder: 44 },
  { _id: 'gift-box', name: 'Gift Box', emoji: '🎁', coinCost: 75, sortOrder: 45 },
  // Fun & celebration
  { _id: 'birthday-cake', name: 'Birthday Cake', emoji: '🎂', coinCost: 60, sortOrder: 46 },
  { _id: 'chocolate', name: 'Chocolate', emoji: '🍫', coinCost: 35, sortOrder: 47 },
  { _id: 'strawberry', name: 'Strawberry', emoji: '🍓', coinCost: 25, sortOrder: 48 },
  { _id: 'cherries', name: 'Cherries', emoji: '🍒', coinCost: 30, sortOrder: 49 },
  { _id: 'lollipop', name: 'Lollipop', emoji: '🍭', coinCost: 20, sortOrder: 50 },
  { _id: 'candy', name: 'Candy', emoji: '🍬', coinCost: 15, sortOrder: 51 },
  { _id: 'donut', name: 'Donut', emoji: '🍩', coinCost: 25, sortOrder: 52 },
  { _id: 'cake-slice', name: 'Cake Slice', emoji: '🍰', coinCost: 40, sortOrder: 53 },
  { _id: 'party-popper', name: 'Party Popper', emoji: '🎉', coinCost: 55, sortOrder: 54 },
  { _id: 'confetti', name: 'Confetti', emoji: '🎊', coinCost: 65, sortOrder: 55 },
  // Special romantic gifts
  { _id: 'couple', name: 'Couple', emoji: '💑', coinCost: 80, sortOrder: 56 },
  { _id: 'smiling-hearts', name: 'Smiling Hearts', emoji: '🥰', coinCost: 45, sortOrder: 57 },
  { _id: 'heart-eyes', name: 'Heart Eyes', emoji: '😍', coinCost: 45, sortOrder: 58 },
  { _id: 'kiss-face', name: 'Kiss Face', emoji: '😘', coinCost: 35, sortOrder: 59 },
  { _id: 'kiss-couple', name: 'Kiss Couple', emoji: '💏', coinCost: 90, sortOrder: 60 },
  { _id: 'butterfly', name: 'Butterfly', emoji: '🦋', coinCost: 30, sortOrder: 61 },
  { _id: 'crescent-moon', name: 'Crescent Moon', emoji: '🌙', coinCost: 40, sortOrder: 62 },
  { _id: 'star', name: 'Star', emoji: '⭐', coinCost: 20, sortOrder: 63 },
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

async function findActiveSubscription(userId: string, requireCurrentPeriod = false) {
  const filter: Record<string, unknown> = { userId, status: 'active' };
  if (requireCurrentPeriod) filter.currentPeriodEnd = { $gt: new Date() };
  const subscription = await SubscriptionModel.findOne(filter)
    .sort({ createdAt: -1 })
    .lean();
  if (!subscription) return null;
  const plan = await PlanModel.findById(subscription.planId).lean();
  return serializeSubscription(subscription, plan || undefined);
}

export async function getActiveSubscriptionForUser(userId: string) {
  await expireDueSubscriptions(userId);
  return findActiveSubscription(userId);
}

/**
 * Lightweight wallet + subscription summary for session restoration and auth
 * responses. It deliberately does not seed the gift/plan catalog, expire stale
 * records or load the member's transaction history — those are only needed by
 * wallet and billing endpoints. Unexpired filtering still returns an accurate
 * active subscription for the session.
 */
export async function getAuthWalletSummary(userId: string) {
  const [wallet, subscription] = await Promise.all([
    ensureWallet(userId),
    findActiveSubscription(userId, true),
  ]);
  return {
    wallet: serializeWallet(wallet),
    subscription,
  };
}

export async function getWalletPayload(userId: string) {
  await ensureCatalogSeeded();
  const [wallet, subscription, transactions] = await Promise.all([
    ensureWallet(userId),
    getActiveSubscriptionForUser(userId),
    WalletTransactionModel.find({ userId }).sort({ createdAt: -1 }).limit(100).lean(),
  ]);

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
