import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
import { ApiClient, ApiError, uploadFileDirect, type PaymentOrder } from '../../api/client';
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
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);

  const isPending = order.status === 'pending';
  const canSubmitProof = isPending || order.status === 'expired';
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

  async function handleSubmitProof(event: React.FormEvent) {
    event.preventDefault();
    if (submitting || !proofFile) {
      if (!proofFile) setError('Upload the screenshot from your UPI app to continue.');
      return;
    }
    setError(null);
    if (!proofFile.type.startsWith('image/')) {
      setError('Choose an image screenshot (PNG, JPG or WebP).');
      return;
    }
    if (cleanedUtr && !/^[A-Z0-9]{10,30}$/.test(cleanedUtr)) {
      setError('Enter a 10-30 character UTR / transaction reference, or leave it blank.');
      return;
    }
    setSubmitting(true);
    setUploadProgress(0);
    try {
      const uploaded = await uploadFileDirect(
        {
          scope: 'payment',
          category: 'image',
          fileName: proofFile.name,
          contentType: proofFile.type,
          size: proofFile.size,
        },
        proofFile,
        undefined,
        setUploadProgress
      );
      const res = await ApiClient.submitPaymentProof(order.id, uploaded.media.id, cleanedUtr || undefined);
      onOrderChange(res.order);
      onSubmitted?.();
      setProofFile(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not upload the payment screenshot. Try again.');
    } finally {
      setSubmitting(false);
      setUploadProgress(0);
    }
  }

  const amountLabel = formatPrice(order.amount_cents, order.currency);

  return createPortal(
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
          <div className="mt-4 px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-sm text-[var(--m-text-primary)] flex items-start gap-2">
            <BadgeCheck size={16} className="mt-0.5 shrink-0" />
            <span>
              Payment verified and {formatCoins(order.coins)} coins were credited to your wallet.
              {order.reviewed_at ? ` Reviewed ${formatDateTime(order.reviewed_at)}.` : ''}
            </span>
          </div>
        )}
        {order.status === 'provisional' && (
          <div className="mt-4 px-4 py-3 rounded-xl bg-violet-500/10 border border-violet-400/30 text-sm text-[var(--m-text-primary)] flex items-start gap-2">
            <ShieldCheck size={16} className="mt-0.5 shrink-0" />
            <span>
              {formatCoins(order.coins)} coins were added to your wallet provisionally{order.interval !== 'one_time' ? ` and your ${order.plan_name} plan is active provisionally` : ''}. An admin is checking your screenshot against the bank payment. If no matching payment is found, these coins{order.interval !== 'one_time' ? ' and the subscription' : ''} will be reversed.
            </span>
          </div>
        )}
        {order.status === 'rejected' && (
          <div className="mt-4 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-[var(--m-text-primary)] flex items-start gap-2">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <span>
              This order was rejected{order.reject_reason ? `: ${order.reject_reason}` : '.'}{order.reversed_at ? ` The provisional ${formatCoins(order.coins)}-coin credit${order.interval !== 'one_time' ? ' and subscription were' : ' was'} reversed.` : ' No coins were credited.'}
              Create a new order to pay again.
            </span>
          </div>
        )}
        {order.status === 'expired' && (
          <div className="mt-4 px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-sm text-[var(--m-text-primary)] flex items-start gap-2">
            <Clock size={16} className="mt-0.5 shrink-0" />
            <span>
              This order expired. If you already paid, upload the payment screenshot below for a late review.
            </span>
          </div>
        )}

        {canSubmitProof && (
          <>
            {/* Amount + QR */}
            {isPending && <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 sm:p-4">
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
                    <p className="mt-1 text-xs text-red-300">{isPending ? 'Expiring…' : 'Order expired'}</p>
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

                <div className="w-full rounded-xl border border-[var(--m-card-border)] bg-[var(--m-input-bg)] px-3 py-2.5 text-center">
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
            </div>}

            {/* Instructions */}
            {isPending && <ol className="mt-4 space-y-2 text-sm text-white/60 list-decimal list-inside">
              <li>Open any UPI app and scan the QR (or use the UPI ID above).</li>
              <li>
                Pay the <span className="text-white font-semibold">{amountLabel}</span> exactly — no more, no less.
              </li>
              <li>After payment, upload its screenshot below. Adding a UTR is optional.</li>
            </ol>}

            {isPending && <div className="mt-4 px-4 py-3 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-white/55 flex items-start gap-2">
              <ShieldCheck size={15} className="mt-0.5 shrink-0 text-primary" />
              <span>
                Screenshot upload adds your coins provisionally. Admin checks the bank entry later and may reverse the coins if the payment is not received. Never send money to any other account.
              </span>
            </div>}

            {error && (
              <div className="mt-3 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-[var(--m-text-primary)]">
                {error}
              </div>
            )}

            {/* Payment screenshot upload */}
            <form onSubmit={handleSubmitProof} className="mt-4">
              <label htmlFor="payment-proof" className="text-xs uppercase tracking-[0.18em] text-white/45">
                Payment screenshot <span className="text-primary">required</span>
              </label>
              <input
                id="payment-proof"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/heic,image/heif,image/avif"
                onChange={(event) => setProofFile(event.target.files?.[0] || null)}
                disabled={submitting}
                className="mt-2 block w-full rounded-xl bg-[var(--m-input-bg)] border border-[var(--m-card-border)] px-3 py-2.5 text-xs text-white/70 file:mr-3 file:rounded-lg file:border-0 file:bg-primary/20 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
              />
              {proofFile && <p className="mt-1 text-[11px] text-white/45 truncate">{proofFile.name} · {(proofFile.size / (1024 * 1024)).toFixed(1)} MB</p>}
              {submitting && <p className="mt-2 text-xs text-white/55">Uploading screenshot {uploadProgress}%…</p>}
              <label htmlFor="utr-input" className="mt-4 block text-xs uppercase tracking-[0.18em] text-white/45">
                UTR / transaction reference <span className="normal-case tracking-normal">(optional)</span>
              </label>
              <input
                id="utr-input"
                value={utr}
                onChange={(event) => setUtr(event.target.value.toUpperCase())}
                placeholder="e.g. 415823679012"
                maxLength={64}
                autoComplete="off"
                className="mt-2 w-full px-3.5 py-3 rounded-xl bg-[var(--m-input-bg)] border border-[var(--m-card-border)] text-sm font-mono text-white placeholder:text-white/30 focus:border-primary/60 focus:outline-none"
              />
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="submit"
                  disabled={submitting || !proofFile}
                  className="min-w-0 flex-1 inline-flex items-center justify-center gap-2 px-3 sm:px-4 py-3 rounded-xl bg-gradient-to-r from-primary to-accent text-sm font-semibold shadow-lg shadow-primary/20 hover:opacity-95 disabled:opacity-50 transition"
                >
                  {submitting && <Loader2 size={15} className="animate-spin" />}
                  {submitting ? 'Uploading and adding coins…' : 'Upload proof and add coins'}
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

          </>
        )}

        {(order.status === 'rejected' || order.status === 'expired') && (
          <div className="mt-4 flex items-center gap-2 text-xs text-white/45">
            <CheckCircle2 size={13} />
            Created {formatDateTime(order.created_at)}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
