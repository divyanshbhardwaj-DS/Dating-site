import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { CalendarDays, Loader2, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../auth/useAuth';
import LogoMark from './LogoMark';
import { dateOfBirthError, MIN_AGE } from '../lib/age';

/** Latest date of birth that is still 18+ today (YYYY-MM-DD). */
function maxAdultBirthDate(): string {
  const now = new Date();
  const cutoff = Date.UTC(now.getUTCFullYear() - MIN_AGE, now.getUTCMonth(), now.getUTCDate());
  return new Date(cutoff).toISOString().slice(0, 10);
}

/**
 * Blocking age-verification dialog shown to signed-in members who have not
 * provided a date of birth (or whose stored date of birth is under 18).
 * It cannot be dismissed without adding a valid 18+ date of birth or signing
 * out. The onboarding and edit-profile pages already contain a DOB field, so
 * the gate is skipped there to avoid showing two forms at once.
 */
export default function AgeVerificationGate() {
  const { profile, status, updateProfile, logout } = useAuth();
  const location = useLocation();
  const [dob, setDob] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const skipRoute =
    location.pathname.startsWith('/admin') ||
    location.pathname.startsWith('/onboarding') ||
    location.pathname.startsWith('/profile/edit');

  if (status !== 'authenticated' || !profile || skipRoute) return null;

  const missingDob = !profile.date_of_birth;
  const underage = !missingDob && profile.is_adult === false;
  if (!missingDob && !underage) return null;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const validationError = dateOfBirthError(dob, true);
    if (validationError) {
      setError(validationError);
      return;
    }
    setSubmitting(true);
    try {
      await updateProfile({ date_of_birth: dob });
    } catch (err: any) {
      setError(err?.message || 'Could not save your date of birth. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    setSigningOut(true);
    try {
      await logout();
    } finally {
      setSigningOut(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm"
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="age-gate-title"
        className="my-auto w-full max-w-md rounded-3xl border border-white/10 bg-surface-dark p-6 text-white shadow-2xl sm:p-7"
      >
        <div className="flex items-center gap-2.5">
          <LogoMark className="h-9 w-9" />
          <span className="font-display text-lg font-bold gradient-text">Mingloo</span>
        </div>

        <div className="mt-5 flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-primary/25 bg-primary/15 text-primary">
            <ShieldCheck size={20} />
          </span>
          <div className="min-w-0">
            <h2 id="age-gate-title" className="font-display text-xl font-bold">
              {underage ? `Mingloo is for adults ${MIN_AGE}+` : 'Verify your age to continue'}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-white/60">
              {underage
                ? `Your profile shows that you are under ${MIN_AGE}. Mingloo is strictly for adults aged ${MIN_AGE} and over, so this account cannot be used.`
                : `Mingloo is an adults-only (${MIN_AGE}+) app. Add your date of birth to confirm your age. Until then, your profile stays hidden from other members and social features are limited.`}
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-200"
          >
            {error}
          </div>
        )}

        {missingDob ? (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <label className="block">
              <span className="text-xs uppercase tracking-wider text-white/45">Date of birth</span>
              <div className="relative mt-1.5">
                <CalendarDays
                  size={15}
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/35"
                />
                <input
                  type="date"
                  required
                  aria-label="Date of birth"
                  aria-required="true"
                  max={maxAdultBirthDate()}
                  value={dob}
                  onChange={(event) => {
                    setDob(event.target.value);
                    setError(null);
                  }}
                  disabled={submitting}
                  autoFocus
                  className="glass-input w-full !pl-10 text-sm disabled:opacity-60"
                />
              </div>
              <p className="mt-1.5 text-xs text-white/40">
                You must be at least {MIN_AGE} years old. Your exact birth date is never shown publicly.
              </p>
            </label>

            <button
              type="submit"
              disabled={submitting || !dob}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-primary to-accent px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-primary/25 transition hover:opacity-95 disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <ShieldCheck size={16} />
              )}
              {submitting ? 'Verifying...' : 'Confirm age and continue'}
            </button>
          </form>
        ) : (
          <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-xs leading-relaxed text-white/55">
            If you believe your date of birth was entered incorrectly, please contact support. Accounts
            that do not meet the minimum age cannot use Mingloo.
          </div>
        )}

        <div className="mt-5 flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={() => void handleLogout()}
            disabled={signingOut}
            className="inline-flex items-center gap-1.5 text-white/50 transition hover:text-white disabled:opacity-50"
          >
            {signingOut ? <Loader2 size={13} className="animate-spin" /> : <LogOut size={13} />}
            {signingOut ? 'Signing out...' : 'Sign out'}
          </button>
          <Link to="/contact" className="text-primary transition hover:underline">
            Contact support
          </Link>
        </div>
      </div>
    </div>,
    document.body
  );
}
