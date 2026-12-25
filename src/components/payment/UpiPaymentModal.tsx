import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  ExternalLink,
  Loader2,
  QrCode,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ApiClient, ApiError, type PaymentOrder } from '../../api/client';
import { formatCoins, formatDateTime, formatPrice } from '../../lib/format';

interface UpiPaymentModalProps {
  order: PaymentOrder;
  onClose: () => void;
  onOrderChange: (order: PaymentOrder) => void;
  /** Called after a UTR is submitted so the page can refresh its history. */
  onSubmitted?: () => void;
}

function useCountdown(expiresAt: string | null, active: boolean) {
  const [remaining, setRemaining] = useState(() =>
    expiresAt ? Math.max(0, new Date(expiresAt).getTime() - Date.now()) : 0
  );

  useEffect(() => {
    if (!active || !expiresAt) return;
    const tick = () => setRemaining(Math.max(0, new Date(expiresAt).getTime() - Date.now()));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [expiresAt, active]);

  const minutes = Math.floor(remaining / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  return { remaining, label: `${minutes}:${String(seconds).padStart(2, '0')}` };
}

export default function UpiPaymentModal({ order, onClose, onOrderChange, onSubmitted }: UpiPaymentModalProps) {
  const [utr, setUtr] = useState(order.utr || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [checking, setChecking] = useState(false);

  const isPending = order.status === 'pending';
  const awaitingVerification = isPending && Boolean(order.utr);
  const countdown = useCountdown(order.expires_at, isPending);
  const cleanedUtr = utr.replace(/\s+/g, '').toUpperCase();

  const refresh = useCallback(async () => {
    setChecking(true);
    try {
      const res = await ApiClient.getPaymentOrder(order.id);
      onOrderChange(res.order);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ORDER_EXPIRED') {
        onOrderChange({ ...order, status: 'expired' });
      }
    } finally {
      setChecking(false);
    }
  }, [order, onOrderChange]);

  // The countdown just ran out — re-check the order so the UI shows "expired".
  const expiredShown = useRef(false);
  useEffect(() => {
    if (isPending && countdown.remaining === 0 && !expiredShown.current) {
      expiredShown.current = true;
      void refresh();
    }
  }, [isPending, countdown.remaining, refresh]);

  async function copyVpa() {
    const value = order.upi_vpa || '';
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Could not copy automatically — please copy the UPI ID manually.');
    }
  }

  async function handleSubmitUtr(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    if (cleanedUtr.length < 10) {
      setError('Enter the full UTR / transaction reference from your payment app.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await ApiClient.submitPaymentUtr(order.id, cleanedUtr);
      onOrderChange(res.order);
      onSubmitted?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not submit the UTR. Try again.');
    } finally {
      setSubmitting(false);
    }
  }

  // Allow fixing a typo while the order is still pending: once an admin
  // verifies or rejects it the backend locks the order.
  const sameUtrAsSubmitted = Boolean(order.utr) && cleanedUtr === order.utr;
  const submitDisabled = submitting || (awaitingVerification && sameUtrAsSubmitted);

  const amountLabel = formatPrice(order.amount_cents, order.currency);

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 p-3 backdrop-blur-md sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="UPI payment"
      onClick={onClose}
    >
      <div
        className="glass-panel w-full max-w-lg max-h-[92dvh] overflow-y-auto overscroll-contain p-4 sm:p-6 relative"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-2.5 right-2.5 sm:top-3 sm:right-3 p-2 rounded-xl text-white/45 hover:text-white hover:bg-white/10 transition"
          aria-label="Close payment"
        >
          <X size={17} />
        </button>

        <div className="flex items-center gap-2 pr-8 text-xs uppercase tracking-[0.2em] text-white/45">
          <QrCode size={14} className="text-primary shrink-0" />
          UPI payment
        </div>

        <h2 className="mt-2 pr-8 font-display text-xl sm:text-2xl font-extrabold gradient-text break-words">
          {order.plan_name}
        </h2>
        <p className="mt-1 text-sm text-white/55 break-words">
          {formatCoins(order.coins)} coins · Order{' '}
          <span className="font-mono text-white/80 break-all">{order.order_ref}</span>
        </p>

        {/* Status banner */}
        {order.status === 'verified' && (
          <div className="mt-4 px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-200 flex items-start gap-2">
            <BadgeCheck size={16} className="mt-0.5 shrink-0" />
            <span>
              Payment verified and {formatCoins(order.coins)} coins were credited to your wallet.
              {order.reviewed_at ? ` Reviewed ${formatDateTime(order.reviewed_at)}.` : ''}
            </span>
          </div>
        )}
        {order.status === 'rejected' && (
          <div className="mt-4 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200 flex items-start gap-2">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <span>
              This order was rejected{order.reject_reason ? `: ${order.reject_reason}` : '.'} No coins were credited.
              Create a new order to pay again.
            </span>
          </div>
        )}
        {order.status === 'expired' && (
          <div className="mt-4 px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-sm text-amber-200 flex items-start gap-2">
            <Clock size={16} className="mt-0.5 shrink-0" />
            <span>
              This payment order expired. If you already paid this amount, contact support with your UTR — otherwise
              create a new order.
            </span>
          </div>
        )}

        {isPending && (
          <>
            {/* Amount + QR */}
            <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 sm:p-4">
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                <div className="min-w-0">
                  <p className="text-xs uppercase tracking-[0.18em] text-white/45">Pay exactly</p>
                  <p className="mt-1 text-2xl sm:text-3xl font-display font-extrabold text-white">
                    {amountLabel}
                  </p>
                </div>
                <div className="min-w-0 sm:text-right">
                  <p className="text-xs uppercase tracking-[0.18em] text-white/45">Order ID</p>
                  <p className="mt-1 font-mono text-sm text-white/80 break-all">{order.order_ref}</p>
                  {countdown.remaining > 0 ? (
                    <p className="mt-1 text-xs text-amber-300/90">Expires in {countdown.label}</p>
                  ) : (
                    <p className="mt-1 text-xs text-red-300">Expiring…</p>
                  )}
                </div>
              </div>

              <div className="mt-4 flex flex-col items-center gap-3">
                {order.qr_data_url ? (
                  <img
                    src={order.qr_data_url}
                    alt={`UPI QR code for order ${order.order_ref}`}
                    className="aspect-square w-full max-w-56 rounded-xl bg-[#ffffff] p-2"
                  />
                ) : (
                  <div className="aspect-square w-full max-w-56 rounded-xl bg-white/5 flex items-center justify-center text-sm text-white/45">
                    QR unavailable
                  </div>
                )}

                <div className="w-full rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-center">
                  <p className="text-[11px] uppercase tracking-[0.18em] text-white/40">UPI ID</p>
                  <p className="mt-0.5 font-mono text-sm text-white break-all">{order.upi_vpa || '—'}</p>
                  {order.payee_name && (
                    <p className="mt-0.5 text-xs text-white/50">Payable to {order.payee_name}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    onClick={() => void copyVpa()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/15 text-xs text-white/75 hover:border-primary/50 hover:text-white transition"
                  >
                    <ClipboardCopy size={13} />
                    {copied ? 'Copied' : 'Copy UPI ID'}
                  </button>
                  {order.upi_uri && (
                    <a
                      href={order.upi_uri}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-primary to-accent text-xs font-semibold shadow-lg shadow-primary/20 hover:opacity-95 transition"
                    >
                      <ExternalLink size={13} />
                      Open in UPI app
                    </a>
                  )}
                </div>
              </div>
            </div>

            {/* Instructions */}
            <ol className="mt-4 space-y-2 text-sm text-white/60 list-decimal list-inside">
              <li>Open any UPI app and scan the QR (or use the UPI ID above).</li>
              <li>
                Pay the <span className="text-white font-semibold">{amountLabel}</span> exactly — no more, no less.
              </li>
              <li>Copy the UTR / transaction reference (12 digits) shown after payment.</li>
              <li>Paste it below and submit. Your order stays pending until an admin confirms the bank credit.</li>
            </ol>

            <div className="mt-4 px-4 py-3 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-white/55 flex items-start gap-2">
              <ShieldCheck size={15} className="mt-0.5 shrink-0 text-primary" />
              <span>
                A QR code, screenshot or UTR is <span className="text-white/80 font-medium">not proof of payment</span>.
                Coins are credited only after the payment is matched against our bank statement by an admin — usually
                within a few hours. Never send money to any other account.
              </span>
            </div>

            {error && (
              <div className="mt-3 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
                {error}
              </div>
            )}

            {/* UTR form */}
            <form onSubmit={handleSubmitUtr} className="mt-4">
              <label htmlFor="utr-input" className="text-xs uppercase tracking-[0.18em] text-white/45">
                UTR / transaction reference
              </label>
              <input
                id="utr-input"
                value={utr}
                onChange={(event) => setUtr(event.target.value.toUpperCase())}
                placeholder="e.g. 415823679012"
                maxLength={64}
                autoComplete="off"
                className="mt-2 w-full px-3.5 py-3 rounded-xl bg-black/30 border border-white/12 text-sm font-mono text-white placeholder:text-white/30 focus:border-primary/60 focus:outline-none"
              />
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="submit"
                  disabled={submitDisabled}
                  className="min-w-0 flex-1 inline-flex items-center justify-center gap-2 px-3 sm:px-4 py-3 rounded-xl bg-gradient-to-r from-primary to-accent text-sm font-semibold shadow-lg shadow-primary/20 hover:opacity-95 disabled:opacity-50 transition"
                >
                  {submitting && <Loader2 size={15} className="animate-spin" />}
                  {awaitingVerification
                    ? sameUtrAsSubmitted
                      ? 'UTR submitted'
                      : 'Update UTR'
                    : 'Submit UTR'}
                </button>
                <button
                  type="button"
                  onClick={() => void refresh()}
                  disabled={checking}
                  className="px-3.5 py-3 rounded-xl border border-white/15 text-sm text-white/70 hover:border-primary/50 hover:text-white disabled:opacity-50 transition"
                  title="Check payment status"
                >
                  {checking ? <Loader2 size={15} className="animate-spin" /> : <Clock size={15} />}
                </button>
              </div>
            </form>

            {awaitingVerification && (
              <p className="mt-3 flex items-start gap-2 text-sm text-amber-200/90 break-words">
                <Loader2 size={14} className="animate-spin shrink-0 mt-0.5" />
                <span className="min-w-0">UTR {order.utr} received — awaiting verification against the bank statement.</span>
              </p>
            )}
          </>
        )}

        {(order.status === 'rejected' || order.status === 'expired') && (
          <div className="mt-4 flex items-center gap-2 text-xs text-white/45">
            <CheckCircle2 size={13} />
            Created {formatDateTime(order.created_at)}
          </div>
        )}
      </div>
    </div>
  );
}
