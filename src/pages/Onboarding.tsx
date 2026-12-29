import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Gift, User } from 'lucide-react';
import { useAuth } from '../auth/useAuth';
import LogoMark from '../components/LogoMark';
import SiteFooter from '../components/SiteFooter';
import ThemeToggle from '../components/ThemeToggle';
import { dateOfBirthError, MIN_AGE } from '../lib/age';

export default function Onboarding() {
  const { profile, updateProfile, logout } = useAuth();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState(profile?.display_name || '');
  const [gender, setGender] = useState<'male' | 'female' | 'other' | ''>(
    (profile?.gender as any) || ''
  );
  const [dob, setDob] = useState(profile?.date_of_birth || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!displayName.trim()) {
      setError('Please enter a display name.');
      return;
    }
    if (!gender) {
      setError('Please choose your gender.');
      return;
    }
    const birthError = dateOfBirthError(dob, true);
    if (birthError) {
      setError(birthError);
      return;
    }
    setSubmitting(true);
    try {
      await updateProfile({
        display_name: displayName,
        gender: gender as 'male' | 'female' | 'other',
        date_of_birth: dob,
      });
      navigate('/home', { replace: true });
    } catch (err: any) {
      setError(err?.message || 'Could not save your profile.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-[100dvh] w-full bg-bg-luxury text-white flex flex-col relative overflow-hidden">
      <div className="pointer-events-none absolute -top-32 -left-24 w-[420px] h-[420px] rounded-full bg-primary/20 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-32 -right-24 w-[420px] h-[420px] rounded-full bg-accent/20 blur-[120px]" />

      <div className="flex-1 flex items-center justify-center px-4 py-6">
      <div className="relative z-10 w-full max-w-lg glass-panel p-5 sm:p-8">
        <div className="flex items-center justify-between gap-3 mb-8">
          <div className="flex items-center gap-2">
            <LogoMark className="h-9 w-9" />
            <span className="font-display font-bold gradient-text">Mingloo</span>
          </div>
          <ThemeToggle />
        </div>

        <h1 className="font-display text-3xl font-bold">
          {profile?.onboarded ? 'Edit your profile' : 'Set up your profile'}
        </h1>
        <p className="mt-2 text-sm text-white/55">
          This is how you appear on Mingloo. Your gender determines whether you earn coins from
          received gifts. Mingloo is strictly for adults aged {MIN_AGE} and over.
        </p>

        <div className="mt-5 flex items-start gap-3 px-4 py-3 rounded-xl bg-accent/10 border border-accent/25">
          <Gift size={18} className="text-accent shrink-0 mt-0.5" />
          <p className="text-sm text-white/80">
            Female accounts receive the full coin value of every gift they are sent, credited in
            real time.
          </p>
        </div>

        {error && (
          <div className="mt-5 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <label className="block">
            <span className="text-xs uppercase tracking-wider text-white/50">Display name</span>
            <div className="relative mt-1.5">
              <User size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-white/35" />
              <input
                type="text"
                required
                maxLength={40}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your name"
                className="glass-input w-full pl-10"
              />
            </div>
          </label>

          <label className="block">
            <span className="text-xs uppercase tracking-wider text-white/50">Date of birth</span>
            <input
              type="date"
              required
              aria-label="Date of birth"
              aria-required="true"
              value={dob}
              onChange={(e) => setDob(e.target.value)}
              className="glass-input mt-1.5 w-full"
            />
            <span className="mt-1.5 block text-xs text-white/40">
              You must be at least {MIN_AGE} years old. Your exact birth date is never shown publicly.
            </span>
          </label>

          <div>
            <span className="text-xs uppercase tracking-wider text-white/50">Gender</span>
            <div className="mt-2 grid grid-cols-3 gap-3">
              {(['male', 'female', 'other'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setGender(option)}
                  className={`py-3 rounded-2xl border text-sm font-medium capitalize transition ${
                    gender === option
                      ? 'border-primary bg-primary/20 text-white shadow-lg shadow-primary/15'
                      : 'border-white/10 bg-white/[0.03] text-white/60 hover:border-white/25'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-2xl font-semibold bg-gradient-to-r from-primary to-accent shadow-lg shadow-primary/25 hover:opacity-95 disabled:opacity-50 transition flex items-center justify-center gap-2"
          >
            {submitting ? 'Saving...' : profile?.onboarded ? 'Save changes' : 'Continue to discover'}
            {!submitting && <ArrowRight size={16} />}
          </button>
        </form>

        <button
          type="button"
          onClick={() => void logout()}
          className="mt-4 w-full text-center text-xs text-white/40 hover:text-white/70 transition"
        >
          Sign out
        </button>
      </div>
      </div>

      <SiteFooter />
    </div>
  );
}
