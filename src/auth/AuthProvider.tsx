import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiClient,
  ApiError,
  type AuthSession,
  type UpdateProfileInput,
  type UserProfile,
  type WalletInfo,
} from '../api/client';
import {
  connectRealtime,
  disconnectRealtime,
  addRealtimeListener,
} from '../lib/realtime';
import { AuthContext, type AuthStatus } from './AuthContext';
import { AUTH_EXPIRED_EVENT, AUTH_TOKEN_KEY } from '../lib/auth-storage';

const TOKEN_KEY = AUTH_TOKEN_KEY;
const SESSION_CACHE_KEY = 'mingloo_session_cache_v1';
const SESSION_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface CachedSession {
  token: string;
  profile: UserProfile;
  wallet: WalletInfo;
  cachedAt: number;
}

function readCachedSession(token: string): { profile: UserProfile; wallet: WalletInfo } | null {
  try {
    const raw = localStorage.getItem(SESSION_CACHE_KEY);
    if (!raw) return null;
    const cached = JSON.parse(raw) as Partial<CachedSession> | null;
    const age = typeof cached?.cachedAt === 'number' ? Date.now() - cached.cachedAt : Number.POSITIVE_INFINITY;
    if (
      !cached ||
      cached.token !== token ||
      !cached.profile ||
      typeof cached.profile.id !== 'string' ||
      typeof cached.profile.onboarded !== 'boolean' ||
      !cached.wallet ||
      typeof cached.wallet.balance !== 'number' ||
      age < 0 ||
      age > SESSION_CACHE_TTL_MS
    ) {
      localStorage.removeItem(SESSION_CACHE_KEY);
      return null;
    }
    return { profile: cached.profile, wallet: cached.wallet };
  } catch {
    try {
      localStorage.removeItem(SESSION_CACHE_KEY);
    } catch {
      // Storage may be blocked; session restore still falls back to /auth/me.
    }
    return null;
  }
}

function writeCachedSession(token: string, profile: UserProfile, wallet: WalletInfo) {
  try {
    localStorage.setItem(
      SESSION_CACHE_KEY,
      JSON.stringify({ token, profile, wallet, cachedAt: Date.now() } satisfies CachedSession)
    );
  } catch {
    // A full/blocked localStorage should never break a valid session.
  }
}

function clearCachedSession() {
  try {
    localStorage.removeItem(SESSION_CACHE_KEY);
  } catch {
    // ignore
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [initial] = useState(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    return { token, cached: token ? readCachedSession(token) : null };
  });
  const [profile, setProfile] = useState<UserProfile | null>(initial.cached?.profile ?? null);
  const [wallet, setWallet] = useState<WalletInfo | null>(initial.cached?.wallet ?? null);
  const [jwt, setJwt] = useState<string | null>(initial.token);
  const [status, setStatus] = useState<AuthStatus>(() => {
    if (!initial.token) return 'loading';
    if (!initial.cached) return 'loading';
    return initial.cached.profile.onboarded ? 'authenticated' : 'needs-profile';
  });
  const [profileLoading, setProfileLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const sessionSeq = useRef(0);

  const clearSessionState = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    clearCachedSession();
    disconnectRealtime();
    setJwt(null);
    setProfile(null);
    setWallet(null);
    setProfileLoading(false);
  }, []);

  const applySession = useCallback((session: AuthSession) => {
    localStorage.setItem(TOKEN_KEY, session.token);
    writeCachedSession(session.token, session.profile, session.wallet);
    setJwt(session.token);
    setProfile(session.profile);
    setWallet(session.wallet);
    setStatus(session.profile.onboarded ? 'authenticated' : 'needs-profile');
  }, []);

  // Restore an existing JWT session on first load. When a cached snapshot is
  // available the app opens immediately and this request revalidates it in the
  // background; without a cache it still blocks behind the loading screen.
  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) {
      clearCachedSession();
      setStatus('unauthenticated');
      setProfileLoading(false);
      return;
    }

    let active = true;
    const seq = ++sessionSeq.current;
    const cached = readCachedSession(token);
    if (!cached) {
      setProfileLoading(true);
    }
    ApiClient.getMe()
      .then((me) => {
        if (!active || seq !== sessionSeq.current) return;
        writeCachedSession(token, me.profile, me.wallet);
        setJwt(token);
        setProfile(me.profile);
        setWallet(me.wallet);
        setStatus(me.profile.onboarded ? 'authenticated' : 'needs-profile');
      })
      .catch((err: any) => {
        if (!active || seq !== sessionSeq.current) return;
        console.warn('[AUTH] Session restore failed:', err?.message || err);
        const authFailure = err instanceof ApiError && (err.status === 401 || err.status === 403);
        if (authFailure) {
          clearSessionState();
          setStatus('unauthenticated');
        } else if (cached) {
          // Keep the hydrated snapshot for transient network/database outages.
          // Every protected API request still verifies the token server-side.
          setStatus(cached.profile.onboarded ? 'authenticated' : 'needs-profile');
        } else {
          // Keep the token so a transient outage does not sign the user out
          // permanently; a reload will retry the session restore.
          setJwt(null);
          setProfile(null);
          setWallet(null);
          setStatus('unauthenticated');
          setError('Could not reach the server to restore your session. Please try signing in again.');
        }
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });

    return () => {
      active = false;
    };
  }, [clearSessionState]);

  // Realtime connection + live wallet balance updates.
  useEffect(() => {
    if (!jwt) return;
    connectRealtime(jwt);
    const remove = addRealtimeListener((event) => {
      if (event.type === 'wallet:updated' && typeof event.payload?.balance === 'number') {
        setWallet((prev) => (prev ? { ...prev, balance: event.payload.balance } : prev));
      }
    });
    return () => remove();
  }, [jwt]);

  // Any API request that receives a 401 clears the token and dispatches this
  // event, so the whole app drops back to the unauthenticated state.
  useEffect(() => {
    const onExpired = () => {
      sessionSeq.current += 1;
      clearSessionState();
      setProfileLoading(false);
      setStatus('unauthenticated');
      setError('Your session expired. Please sign in again.');
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
  }, [clearSessionState]);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    setError(null);
    setNotice(null);
    try {
      const session = await ApiClient.login(email.trim().toLowerCase(), password);
      applySession(session);
    } catch (err: any) {
      const message = err?.message || 'Authentication failed. Please try again.';
      setError(message);
      throw new Error(message);
    }
  }, [applySession]);

  const signupWithEmail = useCallback(async (email: string, password: string) => {
    setError(null);
    setNotice(null);
    try {
      const session = await ApiClient.register(email.trim().toLowerCase(), password);
      applySession(session);
      if (session.bonusAwarded && (session.signupBonusCoins || 0) > 0) {
        setNotice(`Welcome! ${session.signupBonusCoins} free coins were added to your wallet.`);
      }
    } catch (err: any) {
      const message = err?.message || 'Could not create your account. Please try again.';
      setError(message);
      throw new Error(message);
    }
  }, [applySession]);

  const resetPassword = useCallback(async (_email: string) => {
    const message =
      'Password reset email is not configured on this server yet. Please contact support to reset your password.';
    setError(message);
    throw new Error(message);
  }, []);

  const logout = useCallback(async () => {
    sessionSeq.current += 1;
    clearSessionState();
    setNotice(null);
    setError(null);
    setStatus('unauthenticated');
  }, [clearSessionState]);

  const deleteAccount = useCallback(async () => {
    await ApiClient.deleteMe();
    sessionSeq.current += 1;
    clearSessionState();
    setNotice(null);
    setError(null);
    setStatus('unauthenticated');
  }, [clearSessionState]);

  const refreshProfile = useCallback(async () => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) return;
    try {
      const me = await ApiClient.getMe();
      writeCachedSession(token, me.profile, me.wallet);
      setProfile(me.profile);
      setWallet(me.wallet);
      setStatus(me.profile.onboarded ? 'authenticated' : 'needs-profile');
    } catch (err) {
      console.warn('[AUTH] Profile refresh failed:', err);
    }
  }, []);

  const updateProfile = useCallback(async (patch: UpdateProfileInput) => {
    const result = await ApiClient.updateMe(patch);
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) writeCachedSession(token, result.profile, result.wallet);
    setProfile(result.profile);
    setWallet(result.wallet);
    setStatus(result.profile.onboarded ? 'authenticated' : 'needs-profile');
    return result.profile;
  }, []);

  const setWalletBalance = useCallback((balance: number) => {
    setWallet((prev) => (prev ? { ...prev, balance } : { user_id: profile?.id || '', balance, updated_at: new Date().toISOString() }));
  }, [profile?.id]);

  const clearError = useCallback(() => setError(null), []);
  const clearNotice = useCallback(() => setNotice(null), []);

  const value = useMemo(
    () => ({
      profile,
      wallet,
      jwt,
      status,
      loading: status === 'loading' || profileLoading,
      profileLoading,
      error,
      notice,
      loginWithEmail,
      signupWithEmail,
      resetPassword,
      logout,
      deleteAccount,
      refreshProfile,
      updateProfile,
      setWalletBalance,
      clearError,
      clearNotice,
    }),
    [
      profile,
      wallet,
      jwt,
      status,
      profileLoading,
      error,
      notice,
      loginWithEmail,
      signupWithEmail,
      resetPassword,
      logout,
      deleteAccount,
      refreshProfile,
      updateProfile,
      setWalletBalance,
      clearError,
      clearNotice,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
