import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, Mail } from 'lucide-react';
import { useAuth } from '../auth/useAuth';
import LogoMark from '../components/LogoMark';
import SiteFooter from '../components/SiteFooter';
import ThemeToggle from '../components/ThemeToggle';

export default function Login() {
  const { loginWithEmail, resetPassword, error, clearError } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [info, setInfo] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    clearError();
    setInfo(null);
    setSubmitting(true);
    try {
      await loginWithEmail(email, password);
      navigate('/home', { replace: true });
    } catch {
      // error surfaced through auth context
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReset() {
    if (!email.trim()) {
      setInfo('Enter your email address first, then click "Forgot password".');
      return;
    }
    clearError();
    setInfo(null);
    try {
      await resetPassword(email);
      setInfo('Password reset email sent. Check your inbox.');
    } catch {
      // error surfaced through auth context
    }
  }

  return (
    <div className="min-h-[100dvh] w-full bg-bg-luxury text-white flex flex-col relative overflow-hidden">
      <div className="pointer-events-none absolute -top-32 -left-24 w-[420px] h-[420px] rounded-full bg-primary/20 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-32 -right-24 w-[420px] h-[420px] rounded-full bg-accent/20 blur-[120px]" />

      <div className="flex-1 flex items-center justify-center px-4 py-6">
      <div className="relative z-10 w-full max-w-md glass-panel p-5 sm:p-8">
        <div className="mb-8 flex items-center justify-between gap-3">
          <Link to="/" className="inline-flex items-center gap-2">
            <LogoMark className="h-9 w-9" />
            <span className="font-display font-bold gradient-text">Mingloo</span>
          </Link>
          <ThemeToggle />
        </div>

        <h1 className="font-display text-3xl font-bold">Welcome back</h1>
        <p className="mt-2 text-sm text-white/55">Sign in with your email to continue chatting.</p>

        {error && (
          <div className="mt-5 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
            {error}
          </div>
        )}
        {info && (
          <div className="mt-5 px-4 py-3 rounded-xl bg-primary/10 border border-primary/30 text-sm text-white/85">
            {info}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <label className="block">
            <span className="text-xs uppercase tracking-wider text-white/50">Email</span>
            <div className="relative mt-1.5">
              <Mail size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-white/35" />
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="glass-input w-full pl-10"
              />
            </div>
          </label>

          <label className="block">
            <span className="text-xs uppercase tracking-wider text-white/50">Password</span>
            <div className="relative mt-1.5">
              <Lock size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-white/35" />
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="glass-input w-full pl-10"
              />
            </div>
          </label>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleReset}
              className="text-xs text-white/45 hover:text-primary transition"
            >
              Forgot password?
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-2xl font-semibold bg-gradient-to-r from-primary to-accent shadow-lg shadow-primary/25 hover:opacity-95 disabled:opacity-50 transition flex items-center justify-center gap-2"
          >
            {submitting ? 'Signing in...' : 'Sign in'}
            {!submitting && <ArrowRight size={16} />}
          </button>
        </form>

        <p className="mt-6 text-sm text-white/50 text-center">
          New here?{' '}
          <Link to="/signup" className="text-primary hover:underline">
            Create an account
          </Link>
        </p>
      </div>
      </div>

      <SiteFooter />
    </div>
  );
}
