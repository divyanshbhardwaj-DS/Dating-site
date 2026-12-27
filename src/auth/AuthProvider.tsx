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

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [wallet, setWallet] = useState<WalletInfo | null>(null);
  const [jwt, setJwt] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [profileLoading, setProfileLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const sessionSeq = useRef(0);

  const clearSessionState = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    disconnectRealtime();
    setJwt(null);
    setProfile(null);
    setWallet(null);
  }, []);

  const applySession = useCallback((session: AuthSession) => {
    localStorage.setItem(TOKEN_KEY, session.token);
    setJwt(session.token);
    setProfile(session.profile);
    setWallet(session.wallet);
    setStatus(session.profile.onboarded ? 'authenticated' : 'needs-profile');
  }, []);

  // Restore an existing JWT session on first load.
  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) {
      setStatus('unauthenticated');
      setProfileLoading(false);
      return;
    }

    let active = true;
    const seq = ++sessionSeq.current;
    setProfileLoading(true);
    ApiClient.getMe()
      .then((me) => {
        if (!active || seq !== sessionSeq.current) return;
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
        } else {
          // Keep the token so a transient network/database outage does not sign
          // the user out permanently; a reload will retry the session restore.
          setJwt(null);
          setProfile(null);
          setWallet(null);
          setStatus('unauthenticated');
          setError('Could not reach the server to restore your session. Please try signing in again.');
        }
      })
      .finally(() => {
        if (active && seq === sessionSeq.current) setProfileLoading(false);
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
    if (!localStorage.getItem(TOKEN_KEY)) return;
    try {
      const me = await ApiClient.getMe();
      setProfile(me.profile);
      setWallet(me.wallet);
      setStatus(me.profile.onboarded ? 'authenticated' : 'needs-profile');
    } catch (err) {
      console.warn('[AUTH] Profile refresh failed:', err);
    }
  }, []);

  const updateProfile = useCallback(async (patch: UpdateProfileInput) => {
    const result = await ApiClient.updateMe(patch);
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
