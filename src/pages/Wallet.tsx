import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Coins,
  CreditCard,
  Gift,
  History,
  QrCode,
  RefreshCw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  ApiClient,
  ApiError,
  type ActiveSubscription,
  type BillingConfig,
  type GooglePlayPurchaseSummary,
  type PaymentOrder,
  type Plan,
  type WalletInfo,
  type WalletTransaction,
} from '../api/client';
import { addRealtimeListener } from '../lib/realtime';
import { useAuth } from '../auth/useAuth';
import { formatCoins, formatDateTime, formatPrice } from '../lib/format';
import { isPlayBillingApp } from '../lib/platform';
import {
  getPlayPrices,
  initPlayBilling,
  onPlayBillingError,
  onPlayProductsUpdated,
  onPlayTransactionApproved,
  purchasePlayProduct,
  restorePlayPurchases,
  type PlayPriceMap,
} from '../lib/playBilling';
import UpiPaymentModal from '../components/payment/UpiPaymentModal';

const STATUS_STYLES: Record<string, string> = {
  pending: 'bg-amber-400/10 border-amber-400/30 text-amber-200',
  provisional: 'bg-violet-400/10 border-violet-400/30 text-violet-200',
  verified: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200',
  rejected: 'bg-red-500/10 border-red-500/30 text-red-200',
  expired: 'bg-white/5 border-white/15 text-white/50',
};

const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  provisional: 'Needs payment review',
  verified: 'Verified',
  rejected: 'Rejected',
  expired: 'Expired',
};

const PLAY_STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  active: 'Active',
  consumed: 'Completed',
  canceled: 'Cancelled',
  expired: 'Expired',
  refunded: 'Refunded',
  revoked: 'Revoked',
  failed: 'Failed',
};

export default function Wallet() {
  const { setWalletBalance } = useAuth();
  const isNativePlay = useMemo(() => isPlayBillingApp(), []);
  const [billingConfig, setBillingConfig] = useState<BillingConfig | null>(null);
  const [billingLoading, setBillingLoading] = useState(isNativePlay);
  const [billingError, setBillingError] = useState<string | null>(null);
  const [playReady, setPlayReady] = useState(false);
  const [playPrices, setPlayPrices] = useState<PlayPriceMap>({});
  const [playPurchases, setPlayPurchases] = useState<GooglePlayPurchaseSummary[]>([]);
  const [restoring, setRestoring] = useState(false);
  const [wallet, setWallet] = useState<WalletInfo | null>(null);
  const [subscription, setSubscription] = useState<ActiveSubscription | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [orders, setOrders] = useState<PaymentOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [placingOrder, setPlacingOrder] = useState<string | null>(null);
  const [activeOrder, setActiveOrder] = useState<PaymentOrder | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    try {
      const res = await ApiClient.listPaymentOrders();
      setOrders(res.orders);
      // Keep an open payment modal in sync when an admin verifies/rejects.
      setActiveOrder((current) =>
        current ? (res.orders.find((order) => order.id === current.id) ?? current) : current
      );
    } catch {
      // Payment history is secondary — never block the wallet on it.
    }
  }, []);

  const loadWallet = useCallback(async () => {
    try {
      const res = await ApiClient.getWallet();
      setWallet(res.wallet);
      setSubscription(res.subscription);
      setTransactions(res.transactions);
      setWalletBalance(res.wallet.balance);
    } catch (err: any) {
      setError(err?.message || 'Could not load wallet.');
    }
  }, [setWalletBalance]);

  const loadPlayPurchases = useCallback(async () => {
    if (!isPlayBillingApp()) return;
    try {
      const res = await ApiClient.listGooglePlayPurchases();
      setPlayPurchases(res.purchases);
    } catch {
      // Purchase history is secondary and should not block the wallet.
    }
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    if (isNativePlay) {
      Promise.all([ApiClient.getWallet(), ApiClient.getPlans(), ApiClient.listGooglePlayPurchases()])
        .then(([walletRes, planRes, purchaseRes]) => {
          if (!active) return;
          setWallet(walletRes.wallet);
          setSubscription(walletRes.subscription);
          setTransactions(walletRes.transactions);
          setPlans(planRes.plans);
          setPlayPurchases(purchaseRes.purchases);
          setWalletBalance(walletRes.wallet.balance);
        })
        .catch((err: any) => {
          if (active) setError(err?.message || 'Could not load wallet.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      Promise.all([ApiClient.getWallet(), ApiClient.getPlans(), ApiClient.listPaymentOrders()])
        .then(([walletRes, planRes, orderRes]) => {
          if (!active) return;
          setWallet(walletRes.wallet);
          setSubscription(walletRes.subscription);
          setTransactions(walletRes.transactions);
          setPlans(planRes.plans);
          setOrders(orderRes.orders);
          setWalletBalance(walletRes.wallet.balance);
        })
        .catch((err: any) => {
          if (active) setError(err?.message || 'Could not load wallet.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [isNativePlay, setWalletBalance]);

  // Initialise Google Play Billing on the native Android app only.
  useEffect(() => {
    if (!isNativePlay) return;
    let active = true;
    (async () => {
      try {
        const config = await ApiClient.getBillingConfig();
        if (!active) return;
        setBillingConfig(config);
        if (!config.enabled) {
          setBillingError(
            'Google Play purchases are not available yet. The store connection is still being configured — please try again later.'
          );
          return;
        }
        await initPlayBilling(config);
        if (!active) return;
        setPlayReady(true);
        setPlayPrices(getPlayPrices());
      } catch (err: any) {
        if (active) {
          setBillingError(err?.message || 'Google Play Billing could not be initialised on this device.');
        }
      } finally {
        if (active) setBillingLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [isNativePlay]);

  // Verify every Google Play transaction with the backend before finishing it.
  useEffect(() => {
    if (!isNativePlay) return;
    const offApproved = onPlayTransactionApproved(async (transaction: any) => {
      const productId = transaction?.products?.[0]?.id;
      const purchaseToken = transaction?.purchaseId || transaction?.transactionId;
      if (!productId || !purchaseToken) return;
      if (transaction.isPending) return;
      if (transaction.isAcknowledged) {
        // Already acknowledged/consumed by a previous verified purchase.
        try {
          await transaction.finish();
        } catch {
          // ignore
        }
        return;
      }
      const mapped = billingConfig?.products.find((item) => item.product_id === productId);
      try {
        const result = await ApiClient.verifyGooglePlayPurchase({
          productId,
          purchaseToken,
          planId: mapped?.plan_id || null,
        });
        setError(null);
        setSuccess(result.message || 'Google Play purchase verified.');
        try {
          await transaction.finish();
        } catch {
          // Backend already verified/credited; Google Play will re-acknowledge.
        }
        if (result.wallet) {
          setWallet(result.wallet);
          setWalletBalance(result.wallet.balance);
        }
        await Promise.all([loadWallet(), loadPlayPurchases()]);
      } catch (err: any) {
        setError(err?.message || 'Could not verify your Google Play purchase. It has not been delivered yet.');
      }
    });
    const offError = onPlayBillingError((message) => setError(message));
    const offProducts = onPlayProductsUpdated(() => setPlayPrices(getPlayPrices()));
    return () => {
      offApproved();
      offError();
      offProducts();
    };
  }, [isNativePlay, billingConfig, loadWallet, loadPlayPurchases, setWalletBalance]);

  useEffect(() => {
    return addRealtimeListener((event) => {
      if (
        event.type === 'wallet:updated' ||
        event.type === 'subscription:updated' ||
        event.type === 'payment:order_updated'
      ) {
        void loadWallet();
        if (isNativePlay) void loadPlayPurchases();
        else void loadOrders();
      }
    });
  }, [isNativePlay, loadWallet, loadOrders, loadPlayPurchases]);

  function productIdForPlan(plan: Plan): string | null {
    return (
      plan.google_play_product_id ||
      billingConfig?.products.find((item) => item.plan_id === plan.id)?.product_id ||
      null
    );
  }

  async function handlePlayBuy(plan: Plan) {
    setError(null);
    setSuccess(null);
    const productId = productIdForPlan(plan);
    if (!billingConfig?.enabled || !playReady) {
      setError(
        billingError ||
          'Google Play purchases are not available yet. Please check your connection and try again.'
      );
      return;
    }
    if (!productId) {
      setError('This plan is not available on Google Play yet.');
      return;
    }
    setPlacingOrder(plan.id);
    try {
      await purchasePlayProduct(productId);
    } catch (err: any) {
      const message = err?.message || 'Could not start the Google Play purchase.';
      if (!/cancelled/i.test(message)) setError(message);
    } finally {
      setPlacingOrder(null);
    }
  }

  async function handleRestorePurchases() {
    if (restoring) return;
    setRestoring(true);
    setError(null);
    setSuccess(null);
    try {
      await restorePlayPurchases();
      await Promise.all([loadWallet(), loadPlayPurchases()]);
      setSuccess('Google Play purchases restored. Any missing coins were added to your wallet.');
    } catch (err: any) {
      setError(err?.message || 'Could not restore Google Play purchases.');
    } finally {
      setRestoring(false);
    }
  }

  /** Prices always come from the backend: the order is created server-side. */
  async function handleBuy(plan: Plan) {
    if (isNativePlay) {
      await handlePlayBuy(plan);
      return;
    }
    setPlacingOrder(plan.id);
    setError(null);
    setSuccess(null);
    try {
      const res = await ApiClient.createPaymentOrder(plan.id);
      setActiveOrder(res.order);
      setOrders((prev) => {
        const rest = prev.filter((order) => order.id !== res.order.id);
        return [res.order, ...rest];
      });
    } catch (err: any) {
      if (err instanceof ApiError && err.code === 'UPI_NOT_CONFIGURED') {
        setError('UPI payments are not configured yet. Please try again later or contact support.');
      } else {
        setError(err?.message || 'Could not start the payment. Try again.');
      }
    } finally {
      setPlacingOrder(null);
    }
  }

  function handleOrderChange(order: PaymentOrder) {
    setActiveOrder(order);
    setOrders((prev) => prev.map((item) => (item.id === order.id ? order : item)));
    if (order.status === 'verified') {
      setSuccess(`${formatCoins(order.coins)} coins were credited after payment verification.`);
      void loadWallet();
    } else if (order.status === 'provisional') {
      setSuccess(`${formatCoins(order.coins)} coins${order.interval !== 'one_time' ? ' and your subscription were' : ' were'} added provisionally. An admin will check the screenshot.`);
      void loadWallet();
    }
  }

  async function handleCancelSubscription() {
    if (!subscription || cancelling) return;
    setCancelling(true);
    setError(null);
    setSuccess(null);
    try {
      await ApiClient.cancelSubscription(subscription.id);
      setSuccess('Subscription cancelled.');
      await loadWallet();
    } catch (err: any) {
      setError(err?.message || 'Could not cancel subscription.');
    } finally {
      setCancelling(false);
    }
  }

  const grouped = useMemo(
    () => ({
      one_time: plans.filter((p) => p.interval === 'one_time'),
      weekly: plans.filter((p) => p.interval === 'weekly'),
      monthly: plans.filter((p) => p.interval === 'monthly'),
    }),
    [plans]
  );

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-3 sm:px-4 py-8 sm:py-10">
        <div className="glass-panel p-6 sm:p-8 animate-pulse h-40" />
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-4 pb-10 pt-5 sm:py-6 space-y-5 sm:space-y-6">
      {/* Balance + subscription */}
      <div className="grid md:grid-cols-5 gap-4 sm:gap-5">
        <div className="wallet-balance-card md:col-span-3 glass-panel p-5 sm:p-6 relative overflow-hidden min-w-0">
          <div className="pointer-events-none absolute -top-16 -right-10 w-56 h-56 rounded-full bg-primary/20 blur-3xl" />
          <p className="text-xs uppercase tracking-[0.2em] text-white/45">Coin wallet</p>
          <div className="mt-3 flex flex-wrap items-end gap-x-3 gap-y-1">
            <span className="text-4xl sm:text-5xl font-display font-extrabold gradient-text break-words leading-none">
              {formatCoins(wallet?.balance ?? 0)}
            </span>
            <span className="text-sm text-white/45 mb-1">coins</span>
          </div>
        </div>

        <div className="md:col-span-2 glass-panel p-5 sm:p-6 min-w-0">
          <p className="text-xs uppercase tracking-[0.2em] text-white/45">Active subscription</p>
          {subscription ? (
            <div className="mt-3">
              <p className="font-display text-xl font-bold break-words">
                {subscription.plan_name || subscription.plan_id}
              </p>
              <p className="mt-1 text-sm text-white/50 capitalize break-words">
                {subscription.plan_interval || subscription.plan_id} · active until{' '}
                {formatDateTime(subscription.current_period_end)}
                {subscription.provider === 'google_play' && subscription.auto_renewing === false
                  ? ' · auto-renew off'
                  : ''}
              </p>
              {subscription.provider === 'google_play' ? (
                <p className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs leading-relaxed text-white/55">
                  Billed by Google Play. To cancel or change this subscription, open the Google Play Store app →
                  Payments &amp; subscriptions → Subscriptions.
                </p>
              ) : (
                <button
                  onClick={() => void handleCancelSubscription()}
                  disabled={cancelling}
                  className="mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-white/15 text-xs text-white/70 hover:border-red-400/50 hover:text-red-200 disabled:opacity-50 transition"
                >
                  <XCircle size={13} />
                  {cancelling ? 'Cancelling...' : 'Cancel subscription'}
                </button>
              )}
            </div>
          ) : (
            <div className="mt-3">
              <p className="font-display text-xl font-bold text-white/70">No active plan</p>
              <p className="mt-1 text-sm text-white/45">
                Subscribe weekly or monthly below for recurring coins.
              </p>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200 break-words">
          {error}
        </div>
      )}
      {success && (
        <div className="px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-200 flex items-start gap-2 break-words">
          <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
          <span className="min-w-0">{success}</span>
        </div>
      )}
      {isNativePlay && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-xs leading-relaxed text-white/55 flex flex-wrap items-center justify-between gap-3">
          <span className="min-w-0">
            {billingError
              ? billingError
              : billingLoading
                ? 'Connecting to Google Play Billing…'
                : 'Purchases in this Android app are processed securely by Google Play. Coins and subscriptions are verified by our server before they are delivered.'}
          </span>
          <button
            type="button"
            onClick={() => void handleRestorePurchases()}
            disabled={restoring || billingLoading}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-1.5 text-xs font-medium text-white/75 transition hover:border-white/30 hover:text-white disabled:opacity-50"
          >
            <RefreshCw size={12} className={restoring ? 'animate-spin' : ''} />
            {restoring ? 'Restoring...' : 'Restore purchases'}
          </button>
        </div>
      )}
      {!isNativePlay && billingConfig && !billingConfig.enabled && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-xs leading-relaxed text-white/55">
          Website payments use UPI. Google Play Billing is available inside the Android app once configured.
        </div>
      )}

      {/* Plans */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 mb-3">
          <h2 className="font-display text-xl font-bold flex items-center gap-2">
            <CreditCard size={18} className="text-primary shrink-0" />
            Get coins
          </h2>
        </div>

        <PlanGroup
          title="Top-up packs"
          subtitle={
            isNativePlay
              ? 'One-time coin packs billed securely through Google Play.'
              : 'Upload a payment screenshot to receive coins while admin checks the bank payment.'
          }
          icon={<Coins size={15} className="text-amber-300" />}
          plans={grouped.one_time}
          purchasingId={placingOrder}
          onBuy={handleBuy}
          activePlanId={null}
          nativeBilling={isNativePlay}
          billingDisabled={isNativePlay && (!playReady || !billingConfig?.enabled)}
          priceForPlan={
            isNativePlay
              ? (plan) => {
                  const productId = productIdForPlan(plan);
                  return productId ? playPrices[productId]?.price || null : null;
                }
              : undefined
          }
        />

        <div className="grid gap-5 lg:grid-cols-2 mt-5">
          <PlanGroup
            title="Weekly"
            subtitle={
              isNativePlay
                ? 'Auto-renewing subscription billed through Google Play. Cancel anytime in Google Play.'
                : 'Recurring coins every 7 days after each verified payment.'
            }
            icon={<CalendarClock size={15} className="text-primary" />}
            plans={grouped.weekly}
            purchasingId={placingOrder}
            onBuy={handleBuy}
            activePlanId={subscription?.plan_id || null}
            gridClassName="grid gap-3 min-[420px]:grid-cols-2"
            nativeBilling={isNativePlay}
            billingDisabled={isNativePlay && (!playReady || !billingConfig?.enabled)}
            priceForPlan={
              isNativePlay
                ? (plan) => {
                    const productId = productIdForPlan(plan);
                    return productId ? playPrices[productId]?.price || null : null;
                  }
                : undefined
            }
          />
          <PlanGroup
            title="Monthly"
            subtitle={
              isNativePlay
                ? 'Best value, auto-renewing subscription billed through Google Play. Cancel anytime in Google Play.'
                : 'Best value, recurring coins every 30 days after each verified payment.'
            }
            icon={<Sparkles size={15} className="text-accent" />}
            plans={grouped.monthly}
            purchasingId={placingOrder}
            onBuy={handleBuy}
            activePlanId={subscription?.plan_id || null}
            gridClassName="grid gap-3 min-[420px]:grid-cols-2"
            nativeBilling={isNativePlay}
            billingDisabled={isNativePlay && (!playReady || !billingConfig?.enabled)}
            priceForPlan={
              isNativePlay
                ? (plan) => {
                    const productId = productIdForPlan(plan);
                    return productId ? playPrices[productId]?.price || null : null;
                  }
                : undefined
            }
          />
        </div>
      </div>

      {/* Payment history */}
      <div className="glass-panel p-4 sm:p-5">
        <h2 className="font-display text-xl font-bold flex items-center gap-2 mb-1">
          <History size={17} className="text-primary shrink-0" />
          {isNativePlay ? 'Google Play purchase history' : 'Payment history'}
        </h2>
        {isNativePlay ? (
          <>
            <p className="text-xs text-white/45 mb-4">
              Purchases are verified with Google Play. Refunds and revoked purchases are handled by Google Play
              and any reversed coins are deducted from your wallet.
            </p>
            {playPurchases.length === 0 ? (
              <p className="text-sm text-white/45">No Google Play purchases yet.</p>
            ) : (
              <ul className="divide-y divide-white/5">
                {playPurchases.slice(0, 20).map((purchase) => (
                  <li key={purchase.id} className="py-3.5 flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                      <CreditCard size={16} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0 text-sm font-medium break-words">
                          {plans.find((plan) => plan.id === purchase.plan_id)?.name || purchase.product_id}
                          {purchase.order_id && (
                            <span className="ml-2 text-xs text-white/40 font-mono break-all">
                              {purchase.order_id}
                            </span>
                          )}
                        </p>
                        <span className="text-sm font-semibold tabular-nums text-emerald-300 shrink-0">
                          {purchase.coins_credited > 0 ? `+${formatCoins(purchase.coins_credited)}` : ''}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-white/40 break-words">
                        {formatDateTime(purchase.credited_at || purchase.purchase_time || purchase.created_at || '')}
                        {purchase.product_type === 'subs'
                          ? purchase.auto_renewing
                            ? ' · Subscription · auto-renewing'
                            : ' · Subscription'
                          : ' · One-time purchase'}
                        {purchase.expiry_time
                          ? ` · access until ${formatDateTime(purchase.expiry_time)}`
                          : ''}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded-full border ${
                            purchase.status === 'revoked' || purchase.status === 'refunded' || purchase.status === 'failed'
                              ? STATUS_STYLES.rejected
                              : purchase.status === 'pending'
                                ? STATUS_STYLES.pending
                                : STATUS_STYLES.verified
                          }`}
                        >
                          {PLAY_STATUS_LABELS[purchase.status] || purchase.status}
                        </span>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <>
            <p className="text-xs text-white/45 mb-4">
              Uploading a screenshot adds coins provisionally. If the payment cannot be matched, the admin can reverse those coins and you’ll get an email and site notification.
            </p>
            {orders.length === 0 ? (
              <p className="text-sm text-white/45">No payment orders yet.</p>
            ) : (
              <ul className="divide-y divide-white/5">
                {orders.slice(0, 20).map((order) => (
                  <li key={order.id} className="py-3.5 flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                      <QrCode size={16} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0 text-sm font-medium break-words">
                          {order.plan_name}
                          <span className="ml-2 text-xs text-white/40 font-mono break-all">{order.order_ref}</span>
                        </p>
                        <span className="text-sm font-semibold tabular-nums text-white/75 shrink-0">
                          {formatPrice(order.amount_cents, order.currency)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-white/40 break-words">
                        {formatDateTime(order.created_at)}
                        {order.utr
                          ? ` · UTR ${order.utr}`
                          : order.proof_submitted_at
                            ? ' · Screenshot submitted'
                            : ' · Screenshot not submitted'}
                        {order.reject_reason ? ` · ${order.reject_reason}` : ''}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded-full border ${STATUS_STYLES[order.status] || ''}`}
                        >
                          {STATUS_LABELS[order.status] || order.status}
                        </span>
                        <button
                          onClick={() => setActiveOrder(order)}
                          className="text-xs text-white/60 hover:text-white border border-white/10 hover:border-white/25 rounded-lg px-2.5 py-1 transition"
                        >
                          View details
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      {!isNativePlay && activeOrder && (
        <UpiPaymentModal
          order={activeOrder}
          onClose={() => setActiveOrder(null)}
          onOrderChange={handleOrderChange}
          onSubmitted={() => void loadOrders()}
        />
      )}

      {/* Transactions */}
      <div className="glass-panel p-4 sm:p-5">
        <h2 className="font-display text-xl font-bold flex items-center gap-2 mb-4">
          <RefreshCw size={17} className="text-primary shrink-0" />
          Coin history
        </h2>
        {transactions.length === 0 ? (
          <p className="text-sm text-white/45">No transactions yet.</p>
        ) : (
          <ul className="divide-y divide-white/5">
            {transactions.map((tx) => {
              const positive = tx.amount > 0;
              return (
                <li key={tx.id} className="py-3 flex items-center gap-3">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      tx.kind === 'gift_received'
                        ? 'bg-accent/15 text-accent'
                        : positive
                          ? 'bg-emerald-400/10 text-emerald-300'
                          : 'bg-primary/15 text-primary'
                    }`}
                  >
                    {tx.kind === 'gift_received' || tx.kind === 'gift_sent' ? (
                      <Gift size={16} />
                    ) : positive ? (
                      <ArrowDownLeft size={16} />
                    ) : (
                      <ArrowUpRight size={16} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium break-words">{tx.description || tx.kind.replace('_', ' ')}</p>
                    <p className="text-xs text-white/40">{formatDateTime(tx.created_at)}</p>
                  </div>
                  <span
                    className={`text-sm font-semibold tabular-nums shrink-0 ${
                      positive ? 'text-emerald-300' : 'text-white/70'
                    }`}
                  >
                    {positive ? '+' : ''}
                    {formatCoins(tx.amount)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function PlanGroup({
  title,
  subtitle,
  icon,
  plans,
  purchasingId,
  onBuy,
  activePlanId,
  gridClassName = 'grid gap-3 min-[420px]:grid-cols-2 md:grid-cols-3',
  nativeBilling = false,
  billingDisabled = false,
  priceForPlan,
}: {
  title: string;
  subtitle: string;
  icon: ReactNode;
  plans: Plan[];
  purchasingId: string | null;
  onBuy: (plan: Plan) => void | Promise<void>;
  activePlanId: string | null;
  gridClassName?: string;
  nativeBilling?: boolean;
  billingDisabled?: boolean;
  priceForPlan?: (plan: Plan) => string | null;
}) {
  if (plans.length === 0) return null;
  return (
    <div className="mt-4 first:mt-0">
      <div className="flex items-center gap-2 mb-1">
        {icon}
        <h3 className="font-display font-bold">{title}</h3>
      </div>
      <p className="text-xs text-white/45 mb-3">{subtitle}</p>
      <div className={gridClassName}>
        {plans.map((plan) => {
          const total = plan.coins + plan.bonus_coins;
          const busy = purchasingId === plan.id;
          const isActive = activePlanId === plan.id;
          return (
            <div
              key={plan.id}
              className={`rounded-2xl border p-3.5 sm:p-4 flex flex-col min-w-0 ${
                isActive
                  ? 'wallet-plan-card-active border-primary/50 bg-primary/10'
                  : 'wallet-plan-card border-white/10 bg-white/[0.03] hover:border-primary/30'
              } transition`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold text-sm min-w-0 break-words">{plan.name}</p>
                {isActive && (
                  <span className="shrink-0 text-[10px] px-2 py-0.5 rounded-full bg-primary/25 border border-primary/30 text-white/80">
                    Active
                  </span>
                )}
              </div>
              <p className="mt-2 text-2xl font-display font-extrabold text-white break-words">
                {formatCoins(total)}
                <span className="text-xs font-sans font-normal text-white/45 ml-1">coins</span>
              </p>
              {plan.bonus_coins > 0 && (
                <p className="text-[11px] text-accent mt-0.5 break-words">
                  Includes +{formatCoins(plan.bonus_coins)} bonus coins
                </p>
              )}
              {plan.description && (
                <p className="mt-2 text-xs text-white/45 flex-1 break-words">{plan.description}</p>
              )}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold min-w-0">
                  {priceForPlan?.(plan) || formatPrice(plan.price_cents, plan.currency)}
                  {plan.interval !== 'one_time' && (
                    <span className="text-xs font-normal text-white/45">
                      /{plan.interval === 'weekly' ? 'week' : 'month'}
                    </span>
                  )}
                </span>
                <button
                  onClick={() => void onBuy(plan)}
                  disabled={purchasingId !== null || billingDisabled}
                  className={`shrink-0 whitespace-nowrap px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                    isActive
                      ? 'bg-white/10 hover:bg-white/15 text-white'
                      : 'bg-gradient-to-r from-primary to-accent shadow-lg shadow-primary/20 hover:opacity-95'
                  } disabled:opacity-50`}
                >
                  {busy
                    ? nativeBilling
                      ? 'Opening Play…'
                      : 'Creating…'
                    : isActive
                      ? nativeBilling
                        ? 'Renew in Play'
                        : 'Renew'
                      : nativeBilling
                        ? plan.interval === 'one_time'
                          ? 'Buy on Play'
                          : 'Subscribe'
                        : 'Pay'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
