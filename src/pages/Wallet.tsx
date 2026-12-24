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
  type PaymentOrder,
  type Plan,
  type WalletInfo,
  type WalletTransaction,
} from '../api/client';
import { addRealtimeListener } from '../lib/realtime';
import { useAuth } from '../auth/useAuth';
import { formatCoins, formatDateTime, formatPrice } from '../lib/format';
import UpiPaymentModal from '../components/payment/UpiPaymentModal';

const STATUS_STYLES: Record<string, string> = {
  pending: 'bg-amber-400/10 border-amber-400/30 text-amber-200',
  verified: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200',
  rejected: 'bg-red-500/10 border-red-500/30 text-red-200',
  expired: 'bg-white/5 border-white/15 text-white/50',
};

const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  verified: 'Verified',
  rejected: 'Rejected',
  expired: 'Expired',
};

export default function Wallet() {
  const { setWalletBalance } = useAuth();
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

  useEffect(() => {
    let active = true;
    setLoading(true);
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
    return () => {
      active = false;
    };
  }, [setWalletBalance]);

  useEffect(() => {
    return addRealtimeListener((event) => {
      if (event.type === 'wallet:updated' || event.type === 'subscription:updated') {
        void loadWallet();
        void loadOrders();
      }
    });
  }, [loadWallet, loadOrders]);

  /** Prices always come from the backend: the order is created server-side. */
  async function handleBuy(plan: Plan) {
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
      setSuccess(`${formatCoins(order.coins)} coins were credited to your wallet.`);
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
      setSuccess('Subscription cancelled. You will not receive further renewals.');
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
      <div className="max-w-5xl mx-auto px-4 py-10">
        <div className="glass-panel p-8 animate-pulse h-40" />
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">
      {/* Balance + subscription */}
      <div className="grid md:grid-cols-5 gap-5">
        <div className="md:col-span-3 glass-panel p-6 relative overflow-hidden">
          <div className="pointer-events-none absolute -top-16 -right-10 w-56 h-56 rounded-full bg-primary/20 blur-3xl" />
          <p className="text-xs uppercase tracking-[0.2em] text-white/45">Coin wallet</p>
          <div className="mt-3 flex items-end gap-3">
            <span className="text-5xl font-display font-extrabold gradient-text">
              {formatCoins(wallet?.balance ?? 0)}
            </span>
            <span className="text-sm text-white/45 mb-1.5">coins</span>
          </div>
          <p className="mt-3 text-sm text-white/50">
            Use coins to send emoji gifts in chat. Female recipients receive the full gift value
            in their wallet instantly.
          </p>
        </div>

        <div className="md:col-span-2 glass-panel p-6">
          <p className="text-xs uppercase tracking-[0.2em] text-white/45">Active subscription</p>
          {subscription ? (
            <div className="mt-3">
              <p className="font-display text-xl font-bold">{subscription.plan_name || subscription.plan_id}</p>
              <p className="mt-1 text-sm text-white/50 capitalize">
                {subscription.plan_interval || subscription.plan_id} · renews{' '}
                {formatDateTime(subscription.current_period_end)}
              </p>
              <button
                onClick={() => void handleCancelSubscription()}
                disabled={cancelling}
                className="mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-white/15 text-xs text-white/70 hover:border-red-400/50 hover:text-red-200 disabled:opacity-50 transition"
              >
                <XCircle size={13} />
                {cancelling ? 'Cancelling...' : 'Cancel subscription'}
              </button>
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
        <div className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
          {error}
        </div>
      )}
      {success && (
        <div className="px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-200 flex items-center gap-2">
          <CheckCircle2 size={16} />
          {success}
        </div>
      )}

      {/* Plans */}
      <div>
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 className="font-display text-xl font-bold flex items-center gap-2">
            <CreditCard size={18} className="text-primary" />
            Get coins
          </h2>
          <span className="text-[11px] px-2.5 py-1 rounded-full border border-white/10 bg-white/5 text-white/45">
            Pay by UPI QR · verified manually
          </span>
        </div>

        <PlanGroup
          title="Top-up packs"
          subtitle="One-time coin packs, credited after payment verification."
          icon={<Coins size={15} className="text-amber-300" />}
          plans={grouped.one_time}
          purchasingId={placingOrder}
          onBuy={handleBuy}
          activePlanId={null}
        />

        <div className="grid md:grid-cols-2 gap-5 mt-5">
          <PlanGroup
            title="Weekly"
            subtitle="Recurring coins every 7 days after each verified payment."
            icon={<CalendarClock size={15} className="text-primary" />}
            plans={grouped.weekly}
            purchasingId={placingOrder}
            onBuy={handleBuy}
            activePlanId={subscription?.plan_id || null}
          />
          <PlanGroup
            title="Monthly"
            subtitle="Best value, recurring coins every 30 days after each verified payment."
            icon={<Sparkles size={15} className="text-accent" />}
            plans={grouped.monthly}
            purchasingId={placingOrder}
            onBuy={handleBuy}
            activePlanId={subscription?.plan_id || null}
          />
        </div>
      </div>

      {/* Payment history */}
      <div className="glass-panel p-5">
        <h2 className="font-display text-xl font-bold flex items-center gap-2 mb-1">
          <History size={17} className="text-primary" />
          Payment history
        </h2>
        <p className="text-xs text-white/45 mb-4">
          Coins are added only after an admin confirms the payment in our bank statement.
        </p>
        {orders.length === 0 ? (
          <p className="text-sm text-white/45">No payment orders yet.</p>
        ) : (
          <ul className="divide-y divide-white/5">
            {orders.slice(0, 20).map((order) => (
              <li key={order.id} className="py-3 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                  <QrCode size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">
                    {order.plan_name}
                    <span className="ml-2 text-xs text-white/40 font-mono">{order.order_ref}</span>
                  </p>
                  <p className="text-xs text-white/40">
                    {formatDateTime(order.created_at)}
                    {order.utr ? ` · UTR ${order.utr}` : ' · UTR not submitted'}
                    {order.reject_reason ? ` · ${order.reject_reason}` : ''}
                  </p>
                </div>
                <span className="text-sm font-semibold tabular-nums text-white/75 shrink-0">
                  {formatPrice(order.amount_cents, order.currency)}
                </span>
                <span
                  className={`text-[11px] px-2 py-0.5 rounded-full border shrink-0 ${STATUS_STYLES[order.status] || ''}`}
                >
                  {STATUS_LABELS[order.status] || order.status}
                </span>
                <button
                  onClick={() => setActiveOrder(order)}
                  className="text-xs text-white/50 hover:text-white transition shrink-0"
                >
                  View
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {activeOrder && (
        <UpiPaymentModal
          order={activeOrder}
          onClose={() => setActiveOrder(null)}
          onOrderChange={handleOrderChange}
          onSubmitted={() => void loadOrders()}
        />
      )}

      {/* Transactions */}
      <div className="glass-panel p-5">
        <h2 className="font-display text-xl font-bold flex items-center gap-2 mb-4">
          <RefreshCw size={17} className="text-primary" />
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
                    <p className="text-sm font-medium truncate">{tx.description || tx.kind.replace('_', ' ')}</p>
                    <p className="text-xs text-white/40">{formatDateTime(tx.created_at)}</p>
                  </div>
                  <span
                    className={`text-sm font-semibold tabular-nums ${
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
}: {
  title: string;
  subtitle: string;
  icon: ReactNode;
  plans: Plan[];
  purchasingId: string | null;
  onBuy: (plan: Plan) => void | Promise<void>;
  activePlanId: string | null;
}) {
  if (plans.length === 0) return null;
  return (
    <div className="mt-4 first:mt-0">
      <div className="flex items-center gap-2 mb-1">
        {icon}
        <h3 className="font-display font-bold">{title}</h3>
      </div>
      <p className="text-xs text-white/45 mb-3">{subtitle}</p>
      <div className="grid sm:grid-cols-3 gap-3">
        {plans.map((plan) => {
          const total = plan.coins + plan.bonus_coins;
          const busy = purchasingId === plan.id;
          const isActive = activePlanId === plan.id;
          return (
            <div
              key={plan.id}
              className={`rounded-2xl border p-4 flex flex-col ${
                isActive
                  ? 'border-primary/50 bg-primary/10'
                  : 'border-white/10 bg-white/[0.03] hover:border-primary/30'
              } transition`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-sm">{plan.name}</p>
                {isActive && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/25 border border-primary/30 text-white/80">
                    Active
                  </span>
                )}
              </div>
              <p className="mt-2 text-2xl font-display font-extrabold text-white">
                {formatCoins(total)}
                <span className="text-xs font-sans font-normal text-white/45 ml-1">coins</span>
              </p>
              {plan.bonus_coins > 0 && (
                <p className="text-[11px] text-accent mt-0.5">
                  Includes +{formatCoins(plan.bonus_coins)} bonus coins
                </p>
              )}
              {plan.description && (
                <p className="mt-2 text-xs text-white/45 flex-1">{plan.description}</p>
              )}
              <div className="mt-4 flex items-center justify-between gap-2">
                <span className="font-semibold">
                  {formatPrice(plan.price_cents, plan.currency)}
                  {plan.interval !== 'one_time' && (
                    <span className="text-xs font-normal text-white/45">
                      /{plan.interval === 'weekly' ? 'week' : 'month'}
                    </span>
                  )}
                </span>
                <button
                  onClick={() => void onBuy(plan)}
                  disabled={purchasingId !== null}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                    isActive
                      ? 'bg-white/10 hover:bg-white/15 text-white'
                      : 'bg-gradient-to-r from-primary to-accent shadow-lg shadow-primary/20 hover:opacity-95'
                  } disabled:opacity-50`}
                >
                  {busy ? 'Creating order...' : isActive ? 'Renew' : 'Pay'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
