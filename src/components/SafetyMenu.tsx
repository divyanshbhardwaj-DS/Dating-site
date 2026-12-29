import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Flag, Loader2, MoreVertical, ShieldOff, X } from 'lucide-react';
import { ApiClient, type ReportReason, type ReportTargetType } from '../api/client';

export interface SafetyTarget {
  /** The account that owns the content (or the reported account). */
  userId: string;
  targetType: ReportTargetType;
  targetId: string;
  displayName?: string | null;
}

const REASONS: Array<{ value: ReportReason; label: string; description: string }> = [
  { value: 'harassment', label: 'Harassment or bullying', description: 'Threats, abuse, hate or unwanted sexual attention' },
  { value: 'sexual_content', label: 'Sexual content', description: 'Pornography or sexually explicit material' },
  { value: 'minor_safety', label: 'Minor safety', description: 'Any sexual exploitation or endangerment of a minor' },
  { value: 'compensated_dating', label: 'Compensated dating', description: 'Escort, sugar-dating or paid companionship solicitation' },
  { value: 'spam', label: 'Spam', description: 'Repetitive messages, ads or scams' },
  { value: 'impersonation', label: 'Impersonation', description: 'Pretending to be someone else' },
  { value: 'violence', label: 'Violence or threats', description: 'Violent content or credible threats' },
  { value: 'other', label: 'Something else', description: 'Another violation of the Community Guidelines' },
];

const TARGET_LABELS: Record<ReportTargetType, string> = {
  user: 'this member',
  profile: 'this profile',
  post: 'this post',
  comment: 'this comment',
  message: 'this message',
  media: 'this media',
};

export function SafetyDialog({
  open,
  target,
  initialStep = 'menu',
  onClose,
  onBlocked,
}: {
  open: boolean;
  target: SafetyTarget;
  initialStep?: 'menu' | 'report' | 'block';
  onClose: () => void;
  onBlocked?: () => void;
}) {
  const [step, setStep] = useState<'menu' | 'report' | 'block' | 'done'>(initialStep);
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState('');
  const blockedRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setStep(initialStep);
    setReason('');
    setDetails('');
    setBusy(false);
    setError(null);
    setDoneMessage('');
    blockedRef.current = false;
  }, [open, initialStep]);

  const close = () => {
    const wasBlocked = blockedRef.current;
    onClose();
    if (wasBlocked) onBlocked?.();
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  if (!open) return null;

  const label = target.displayName || TARGET_LABELS[target.targetType];

  async function submitReport() {
    if (!reason) {
      setError('Choose a reason for your report.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await ApiClient.reportContent({
        target_type: target.targetType,
        target_id: target.targetId,
        reason,
        details: details.trim() ? details.trim() : null,
      });
      setDoneMessage(
        result.duplicate
          ? 'You already have an open report for this. Our moderation team will review it.'
          : 'Thank you. Our moderation team will review this report and take action if it breaks our Community Guidelines.'
      );
      setStep('done');
    } catch (err: any) {
      setError(err?.message || 'Could not send your report. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function submitBlock() {
    setBusy(true);
    setError(null);
    try {
      await ApiClient.blockUser(target.userId);
      setDoneMessage(
        `You blocked ${target.displayName || 'this member'}. They can no longer message you, and you will not see each other on Mingloo.`
      );
      blockedRef.current = true;
      setStep('done');
    } catch (err: any) {
      setError(err?.message || 'Could not block this member. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Report or block"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) close();
      }}
    >
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-surface-dark p-5 text-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold">
              {step === 'report'
                ? `Report ${TARGET_LABELS[target.targetType]}`
                : step === 'block'
                  ? `Block ${target.displayName || 'this member'}`
                  : 'Safety options'}
            </h2>
            <p className="mt-0.5 truncate text-xs text-white/45">{label}</p>
          </div>
          <button
            type="button"
            onClick={close}
            disabled={busy}
            className="rounded-xl p-2 text-white/50 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {step === 'menu' && (
          <div className="mt-4 space-y-2.5">
            <button
              type="button"
              onClick={() => setStep('report')}
              className="flex w-full items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-left transition hover:border-amber-400/40 hover:bg-amber-400/10"
            >
              <Flag size={17} className="mt-0.5 shrink-0 text-amber-300" />
              <span>
                <span className="block text-sm font-semibold">Report {TARGET_LABELS[target.targetType]}</span>
                <span className="mt-0.5 block text-xs text-white/45">
                  Tell our moderation team what is wrong. Reports are confidential.
                </span>
              </span>
            </button>
            {target.userId && (
              <button
                type="button"
                onClick={() => setStep('block')}
                className="flex w-full items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-left transition hover:border-red-400/40 hover:bg-red-500/10"
              >
                <ShieldOff size={17} className="mt-0.5 shrink-0 text-red-300" />
                <span>
                  <span className="block text-sm font-semibold">Block this member</span>
                  <span className="mt-0.5 block text-xs text-white/45">
                    Cuts off messaging, following and profile visibility in both directions.
                  </span>
                </span>
              </button>
            )}
          </div>
        )}

        {step === 'report' && (
          <div className="mt-4 space-y-3">
            <div className="space-y-1.5" role="radiogroup" aria-label="Report reason">
              {REASONS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  role="radio"
                  aria-checked={reason === item.value}
                  onClick={() => setReason(item.value)}
                  className={`w-full rounded-xl border px-3 py-2.5 text-left transition ${
                    reason === item.value
                      ? 'border-primary bg-primary/15'
                      : 'border-white/10 bg-white/[0.02] hover:border-white/25'
                  }`}
                >
                  <span className="block text-sm font-medium">{item.label}</span>
                  <span className="mt-0.5 block text-[11px] text-white/45">{item.description}</span>
                </button>
              ))}
            </div>
            <label className="block">
              <span className="text-xs uppercase tracking-wider text-white/45">Details (optional)</span>
              <textarea
                value={details}
                onChange={(event) => setDetails(event.target.value)}
                maxLength={1000}
                rows={3}
                placeholder="Anything else our moderators should know?"
                className="glass-input mt-1.5 w-full resize-none text-sm"
              />
            </label>
            {error && (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep('menu');
                }}
                disabled={busy}
                className="rounded-xl border border-white/15 px-4 py-2.5 text-sm text-white/70 transition hover:bg-white/5 disabled:opacity-40"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => void submitReport()}
                disabled={busy}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary to-accent px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-50"
              >
                {busy && <Loader2 size={14} className="animate-spin" />}
                {busy ? 'Sending...' : 'Submit report'}
              </button>
            </div>
          </div>
        )}

        {step === 'block' && (
          <div className="mt-4 space-y-3">
            <p className="text-sm leading-relaxed text-white/70">
              Blocking {target.displayName || 'this member'} removes their profile and chats from your view and
              prevents both of you from following, liking or messaging each other. They are not notified.
            </p>
            {error && (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep('menu');
                }}
                disabled={busy}
                className="rounded-xl border border-white/15 px-4 py-2.5 text-sm text-white/70 transition hover:bg-white/5 disabled:opacity-40"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => void submitBlock()}
                disabled={busy}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-500/85 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500 disabled:opacity-50"
              >
                {busy && <Loader2 size={14} className="animate-spin" />}
                {busy ? 'Blocking...' : 'Block member'}
              </button>
            </div>
          </div>
        )}

        {step === 'done' && (
          <div className="mt-4 space-y-4">
            <p className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm leading-relaxed text-emerald-100">
              {doneMessage}
            </p>
            <button
              type="button"
              onClick={close}
              className="w-full rounded-xl bg-gradient-to-r from-primary to-accent px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-95"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

/**
 * "⋮" safety menu (report / block) used on profiles, chats and posts.
 * The dialog is rendered in a portal so it is never clipped by scroll containers.
 */
export default function SafetyMenu({
  target,
  buttonClassName,
  align = 'right',
  onBlocked,
}: {
  target: SafetyTarget;
  buttonClassName?: string;
  align?: 'left' | 'right';
  onBlocked?: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [initialStep, setInitialStep] = useState<'menu' | 'report' | 'block'>('menu');
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  function openDialog(step: 'menu' | 'report' | 'block') {
    setMenuOpen(false);
    setInitialStep(step);
    setDialogOpen(true);
  }

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setMenuOpen((open) => !open)}
        aria-label="Report or block"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        title="Report or block"
        className={
          buttonClassName ||
          'inline-flex items-center justify-center rounded-full border border-white/15 bg-white/[0.04] p-2.5 text-white/70 transition hover:border-white/30 hover:text-white'
        }
      >
        <MoreVertical size={17} />
      </button>
      {menuOpen && (
        <div
          role="menu"
          className={`app-popover absolute top-full z-40 mt-2 w-52 max-w-[calc(100vw-2rem)] rounded-2xl border border-white/10 bg-surface-dark p-1.5 shadow-2xl ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => openDialog('report')}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm text-white/80 transition hover:bg-white/[0.06] hover:text-white"
          >
            <Flag size={15} className="text-amber-300" /> Report
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => openDialog('block')}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm text-red-300 transition hover:bg-red-500/10"
          >
            <ShieldOff size={15} /> Block member
          </button>
        </div>
      )}
      <SafetyDialog
        open={dialogOpen}
        target={target}
        initialStep={initialStep}
        onClose={() => setDialogOpen(false)}
        onBlocked={onBlocked}
      />
    </div>
  );
}

/** Compact one-tap report trigger for individual comments/messages. */
export function ReportOnlyButton({
  target,
  className,
  title = 'Report',
}: {
  target: SafetyTarget;
  className?: string;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className || 'shrink-0 rounded-lg p-1 text-white/30 transition hover:bg-white/10 hover:text-amber-200'}
        aria-label={title}
        title={title}
      >
        <Flag size={12} />
      </button>
      <SafetyDialog
        open={open}
        target={target}
        initialStep="report"
        onClose={() => setOpen(false)}
      />
    </>
  );
}
