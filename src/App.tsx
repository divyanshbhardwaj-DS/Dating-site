import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation, useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { Bell, Coins, Compass, Gift, MessagesSquare, UserRound, Wallet, X } from 'lucide-react';
import { ApiClient, type SiteNotification } from './api/client';
import { useAuth } from './auth/useAuth';
import RequireAuth from './auth/RequireAuth';
import GuestRoute from './auth/GuestRoute';
import AgeVerificationGate from './components/AgeVerificationGate';
import LoadingScreen from './components/LoadingScreen';
import LogoMark from './components/LogoMark';
import PublicLayout from './components/PublicLayout';
import ThemeToggle from './components/ThemeToggle';
import UserAvatar from './components/UserAvatar';
import { lazyWithRetry } from './lib/chunkErrors';
import { formatCoins } from './lib/format';
import { addRealtimeListener } from './lib/realtime';
import {
  getDesktopNotificationPermission,
  getPushServiceWorkerRegistration,
  showBrowserNotification,
  type DesktopNotificationPermission,
} from './lib/browserNotifications';

const Landing = lazyWithRetry(() => import('./pages/Landing'));
const Login = lazyWithRetry(() => import('./pages/Login'));
const Signup = lazyWithRetry(() => import('./pages/Signup'));
const Onboarding = lazyWithRetry(() => import('./pages/Onboarding'));
const Home = lazyWithRetry(() => import('./pages/Home'));
const Profile = lazyWithRetry(() => import('./pages/Profile'));
const EditProfile = lazyWithRetry(() => import('./pages/EditProfile'));
const Chat = lazyWithRetry(() => import('./pages/Chat'));
const WalletPage = lazyWithRetry(() => import('./pages/Wallet'));
const GiftBox = lazyWithRetry(() => import('./pages/GiftBox'));
const AdminPage = lazyWithRetry(() => import('./pages/Admin'));
const Contact = lazyWithRetry(() => import('./pages/Contact'));
const Terms = lazyWithRetry(() => import('./pages/Terms'));
const CommunityGuidelines = lazyWithRetry(() => import('./pages/CommunityGuidelines'));
const Privacy = lazyWithRetry(() => import('./pages/Privacy'));
const RefundPolicy = lazyWithRetry(() => import('./pages/RefundPolicy'));
const ShippingPolicy = lazyWithRetry(() => import('./pages/ShippingPolicy'));

function Page({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<LoadingScreen />}>{children}</Suspense>;
}

/** Public (no-login) page with the shared header and full footer. */
function PublicRoute({ children }: { children: React.ReactNode }) {
  return (
    <Page>
      <PublicLayout>{children}</PublicLayout>
    </Page>
  );
}

function HomeRoute() {
  const { status, loading } = useAuth();
  if (loading || status === 'loading') return <LoadingScreen message="Checking session..." />;
  if (status === 'authenticated') return <Navigate to="/home" replace />;
  if (status === 'needs-profile') return <Navigate to="/onboarding" replace />;
  return <Page><Landing /></Page>;
}

function AppShell({ children }: { children: React.ReactNode }) {
  const { profile, wallet, notice, clearNotice } = useAuth();
  const location = useLocation();
  const onHome = location.pathname === '/home';
  const onChat = location.pathname.startsWith('/chat');
  const onWallet = location.pathname.startsWith('/wallet');
  const onProfile = location.pathname.startsWith('/profile') || location.pathname.startsWith('/gift-box');
  const [chatUnread, setChatUnread] = useState(0);

  const refreshNavUnread = useCallback(async () => {
    try {
      const result = await ApiClient.getConversations();
      setChatUnread(
        result.conversations.reduce((total, conversation) => total + (conversation.unread_count || 0), 0)
      );
    } catch {
      // Badge count is optional and must never block navigation.
    }
  }, []);

  useEffect(() => {
    void refreshNavUnread();
    const remove = addRealtimeListener((event) => {
      const type = String(event.type || '');
      if (type === 'notification:new' && (event.payload?.notification as any)?.type === 'chat_message') {
        void refreshNavUnread();
      } else if (type === 'message:read' || type === 'notification:chat_read') {
        void refreshNavUnread();
      }
    });
    const timer = window.setInterval(() => void refreshNavUnread(), 60_000);
    return () => {
      remove();
      window.clearInterval(timer);
    };
  }, [refreshNavUnread, location.pathname]);

  return (
    <div className="h-[100dvh] w-full bg-bg-luxury text-white flex flex-col overflow-hidden font-sans">
      <header className="app-header shrink-0 border-b border-white/10 bg-surface-dark/70 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 py-2 flex items-center gap-2 sm:gap-3">
          <Link to="/home" className="flex items-center gap-2 shrink-0" aria-label="Mingloo home">
            <LogoMark className="h-8 w-8" />
            <span className="font-display text-[19px] font-bold m-brand-text hidden sm:inline">Mingloo</span>
          </Link>

          <div className="flex-1 min-w-0" />

          <Link
            to="/wallet"
            className="flex items-center gap-1.5 px-2.5 sm:px-3 h-9 rounded-full border border-[color:var(--m-card-border)] bg-[var(--m-card-bg)] text-[#F5A623] m-coin-text hover:border-[#F5A623] transition min-w-0 max-w-[110px] sm:max-w-none"
            title="Your coin balance"
          >
            <Coins size={15} className="shrink-0" />
            <span className="truncate tabular-nums">{formatCoins(wallet?.balance ?? 0)}</span>
          </Link>

          <ThemeToggle />

          <NotificationBell />

          <Link
            to={profile?.id ? `/profile/${profile.id}` : '/onboarding'}
            className={`shrink-0 rounded-full ring-2 transition ${onProfile ? 'ring-[#852BEA]' : 'ring-transparent hover:ring-[#B65AEF]/60'}`}
            title="View my profile"
            aria-label="View my profile"
          >
            <UserAvatar
              name={profile?.display_name}
              avatarUrl={profile?.avatar_url}
              seed={profile?.id}
              size="sm"
            />
          </Link>
        </div>
      </header>

      {notice && (
        <div className="shrink-0 px-3 sm:px-4 py-2 bg-gradient-to-r from-primary/20 to-accent/20 border-b border-primary/20 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center text-xs sm:text-sm text-white/85">
          <Gift size={15} className="text-accent shrink-0" />
          <span className="min-w-0 break-words">{notice}</span>
          <button onClick={clearNotice} className="text-white/50 hover:text-white shrink-0" aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      )}

      <main className="flex-1 min-h-0 w-full min-w-0 overflow-y-auto">{children}</main>

      <nav className="app-bottom-nav shrink-0 border-t border-white/10 bg-surface-dark/90 px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] backdrop-blur-xl" aria-label="Primary navigation">
        <div className="mx-auto flex w-full max-w-xl items-center justify-around gap-1">
          <Link to="/home" title="Discover" aria-label="Discover" aria-current={onHome ? 'page' : undefined} className="app-nav-item">
            <Compass size={19} />
            <span>Discover</span>
          </Link>
          <Link to="/chat" title="Chat" aria-label={`Chat${chatUnread ? `, ${chatUnread} unread` : ''}`} aria-current={onChat ? 'page' : undefined} className="app-nav-item">
            <span className="relative">
              <MessagesSquare size={19} />
              {chatUnread > 0 && (
                <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F044A6] px-1 text-[9px] font-bold leading-none text-[#FFFFFF]">
                  {chatUnread > 99 ? '99+' : chatUnread}
                </span>
              )}
            </span>
            <span>Chat</span>
          </Link>
          <Link to="/wallet" title="Wallet" aria-label="Wallet" aria-current={onWallet ? 'page' : undefined} className="app-nav-item">
            <Wallet size={19} />
            <span>Wallet</span>
          </Link>
          <Link
            to={profile?.id ? `/profile/${profile.id}` : '/onboarding'}
            title="Profile"
            aria-label="Profile"
            aria-current={onProfile ? 'page' : undefined}
            className="app-nav-item"
          >
            <UserRound size={19} />
            <span>Profile</span>
          </Link>
        </div>
      </nav>
    </div>
  );
}

function NotificationBell() {
  const navigate = useNavigate();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [items, setItems] = useState<SiteNotification[]>([]);
  const [open, setOpen] = useState(false);
  const [desktopPermission, setDesktopPermission] = useState<DesktopNotificationPermission>(() => getDesktopNotificationPermission());
  const [pushStatus, setPushStatus] = useState<'checking' | 'ready' | 'enabled' | 'unconfigured' | 'unsupported' | 'error'>(() => (
    typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && window.isSecureContext ? 'checking' : 'unsupported'
  ));
  const [pushError, setPushError] = useState('');
  const [testState, setTestState] = useState<'idle' | 'sent' | 'failed'>('idle');
  const pushStatusRef = useRef(pushStatus);
  const permissionRef = useRef(desktopPermission);

  useEffect(() => {
    pushStatusRef.current = pushStatus;
  }, [pushStatus]);

  useEffect(() => {
    permissionRef.current = desktopPermission;
  }, [desktopPermission]);

  const load = useCallback(async () => {
    try {
      const response = await ApiClient.listNotifications();
      setItems(response.notifications);
    } catch {
      // Notification history is optional and should never block the page shell.
    }
  }, []);

  const refreshPushSetup = useCallback(async () => {
    const permission = getDesktopNotificationPermission();
    setDesktopPermission(permission);
    if (
      permission === 'unsupported' ||
      permission === 'insecure' ||
      typeof navigator === 'undefined' ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    ) {
      setPushStatus('unsupported');
      return;
    }

    setPushError('');
    setPushStatus('checking');
    try {
      const config = await ApiClient.getWebPushConfig();
      if (!config.enabled || !config.publicKey) {
        setPushStatus('unconfigured');
        return;
      }
      const registration = await getPushServiceWorkerRegistration();
      if (!registration) {
        setPushStatus('unsupported');
        return;
      }
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        const json = subscription.toJSON();
        if (json.endpoint && json.keys?.p256dh && json.keys.auth) {
          await ApiClient.saveWebPushSubscription({
            endpoint: json.endpoint,
            expirationTime: json.expirationTime ?? null,
            keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
          });
          setPushStatus('enabled');
          return;
        }
      }
      setPushStatus('ready');
    } catch {
      setPushStatus('error');
    }
  }, []);

  useEffect(() => {
    void refreshPushSetup();
  }, [refreshPushSetup]);

  useEffect(() => {
    const syncPermission = () => setDesktopPermission(getDesktopNotificationPermission());
    window.addEventListener('focus', syncPermission);
    document.addEventListener('visibilitychange', syncPermission);
    return () => {
      window.removeEventListener('focus', syncPermission);
      document.removeEventListener('visibilitychange', syncPermission);
    };
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    const remove = addRealtimeListener((event) => {
      if (event.type === 'notification:new' && event.payload?.notification) {
        const notification = event.payload.notification as SiteNotification;
        setItems((previous) => [notification, ...previous.filter((item) => item.id !== notification.id)].slice(0, 100));

        if (
          notification.type === 'chat_message' &&
          permissionRef.current === 'granted' &&
          pushStatusRef.current !== 'enabled'
        ) {
          const chatPath = notification.reference_id ? `/chat/${notification.reference_id}` : '/chat';
          const readingChat = document.visibilityState === 'visible' &&
            Boolean(notification.reference_id) &&
            window.location.pathname === chatPath;
          if (!readingChat) {
            void showBrowserNotification({
              title: notification.title,
              body: notification.body,
              url: chatPath,
              tag: notification.reference_id ? `chat-${notification.reference_id}` : notification.id,
            });
          }
        }
      } else if (event.type === 'notification:chat_read' && event.payload?.referenceId) {
        const chatId = String(event.payload.referenceId);
        setItems((previous) => previous.map((item) => item.type === 'chat_message' && item.reference_id === chatId
          ? { ...item, read_at: new Date().toISOString() }
          : item));
      }
    });
    return () => {
      window.clearInterval(timer);
      remove();
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!panelRef.current?.contains(target) && !triggerRef.current?.contains(target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  async function enablePushNotifications() {
    const permissionState = getDesktopNotificationPermission();
    if (permissionState === 'unsupported' || permissionState === 'insecure') {
      setDesktopPermission(permissionState);
      setPushStatus('unsupported');
      return;
    }
    try {
      const permission = Notification.permission === 'default'
        ? await Notification.requestPermission()
        : Notification.permission;
      setDesktopPermission(permission);
      if (permission !== 'granted') return;
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        setPushStatus('unsupported');
        return;
      }

      setPushError('');
      setTestState('idle');
      setPushStatus('checking');
      const config = await ApiClient.getWebPushConfig();
      if (!config.enabled || !config.publicKey) {
        setPushStatus('unconfigured');
        return;
      }
      const registration = await getPushServiceWorkerRegistration();
      if (!registration) {
        setPushStatus('unsupported');
        return;
      }
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        const paddedKey = config.publicKey.replace(/-/g, '+').replace(/_/g, '/');
        const rawKey = atob(paddedKey + '='.repeat((4 - paddedKey.length % 4) % 4));
        const applicationServerKey = new Uint8Array(rawKey.length);
        for (let index = 0; index < rawKey.length; index += 1) applicationServerKey[index] = rawKey.charCodeAt(index);
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
        });
      }
      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new Error('Chrome did not return a complete push subscription.');
      await ApiClient.saveWebPushSubscription({
        endpoint: json.endpoint,
        expirationTime: json.expirationTime ?? null,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      });
      setPushStatus('enabled');
    } catch (error: any) {
      setPushStatus('error');
      setPushError(error?.message || 'Could not enable background alerts.');
    }
  }

  async function disablePushNotifications() {
    try {
      const registration = await getPushServiceWorkerRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await ApiClient.deleteWebPushSubscription(subscription.endpoint);
        await subscription.unsubscribe();
      }
      setPushStatus('ready');
      setPushError('');
    } catch (error: any) {
      setPushError(error?.message || 'Could not disable background alerts.');
    }
  }

  async function sendTestNotification() {
    const shown = await showBrowserNotification({
      title: 'Mingloo test alert',
      body: 'Chrome notifications are working. New messages will appear like this.',
      url: '/home',
      tag: 'mingloo-test',
    });
    setTestState(shown ? 'sent' : 'failed');
  }

  async function openNotification(item: SiteNotification) {
    if (!item.read_at) {
      setItems((previous) => previous.map((entry) => entry.id === item.id ? { ...entry, read_at: new Date().toISOString() } : entry));
      void ApiClient.markNotificationRead(item.id).catch(() => {});
    }
    setOpen(false);
    if (item.type === 'age_verification_required') navigate('/profile/edit');
    else if (item.type === 'chat_message' && item.reference_id) navigate(`/chat/${item.reference_id}`);
    else if (item.reference_id) navigate('/wallet');
  }

  const unread = items.filter((item) => !item.read_at).length;
  const permissionGranted = desktopPermission === 'granted';
  const alertTitle = pushStatus === 'enabled'
    ? 'Chrome alerts are on'
    : permissionGranted
      ? 'Browser alerts are on for open tabs'
      : 'Chrome notifications';
  const alertDescription = desktopPermission === 'denied'
    ? 'Chrome is blocking notifications for this site. Allow them in the site settings next to the address bar.'
    : desktopPermission === 'insecure'
      ? 'Desktop notifications need a secure HTTPS connection.'
      : desktopPermission === 'unsupported'
        ? 'This browser does not support desktop notifications.'
        : pushStatus === 'enabled'
          ? 'New message alerts will appear on this device, even when Mingloo is in the background.'
          : permissionGranted && pushStatus === 'unconfigured'
            ? 'Open-tab alerts are active. Background alerts need VAPID keys on the server.'
            : permissionGranted && pushStatus === 'unsupported'
              ? 'Open-tab alerts are active. Background alerts are not supported in this browser.'
              : permissionGranted && pushStatus === 'checking'
                ? 'Open-tab alerts are active. Checking background alert support...'
                : permissionGranted && pushStatus === 'error'
                  ? (pushError || 'Background alerts could not be enabled. Open-tab alerts are still active.')
                  : pushStatus === 'ready' || pushStatus === 'checking'
                    ? 'Get alerts for new messages, even when Mingloo is in the background.'
                    : 'Get alerts for new messages while Mingloo is open in a tab.';

  return (
    <div className="shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        className={`relative m-icon-btn h-9 w-9 ${open ? 'border-[#852BEA]' : ''}`}
        title="Notifications"
        aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls="notification-panel"
      >
        <Bell size={16} />
        {unread > 0 && <span className="on-brand absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-[#F044A6] text-[9px] leading-4 text-center font-bold text-[#FFFFFF]">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && createPortal(
        <div
          ref={panelRef}
          id="notification-panel"
          role="dialog"
          aria-label="Notifications"
          className="app-popover fixed inset-x-3 top-[calc(3.75rem+env(safe-area-inset-top))] z-[120] mx-auto flex max-h-[min(72dvh,34rem)] w-auto max-w-md flex-col overflow-hidden rounded-2xl border border-white/10 bg-surface-dark shadow-2xl sm:left-auto sm:right-4 sm:top-[4.25rem] sm:w-[min(24rem,calc(100vw-2rem))]"
        >
          <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3">
            <div>
              <p className="font-display text-sm font-bold">Notifications</p>
              <p className="mt-0.5 text-[11px] text-white/45">{unread ? `${unread} unread` : 'You\u2019re all caught up'}</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-2 text-white/45 transition hover:bg-white/10 hover:text-white" aria-label="Close notifications"><X size={15} /></button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <div className="border-b border-white/5 px-4 py-3">
              <div className="flex items-start gap-2.5">
                <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl border ${
                  pushStatus === 'enabled'
                    ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300'
                    : permissionGranted
                      ? 'border-primary/25 bg-primary/10 text-primary'
                      : 'border-white/10 bg-white/[0.04] text-white/55'
                }`}
                >
                  <Bell size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-white/90">{alertTitle}</p>
                  <p className="mt-0.5 break-words text-[11px] leading-relaxed text-white/50">{alertDescription}</p>
                  {desktopPermission === 'default' && (
                    <button
                      type="button"
                      onClick={() => void enablePushNotifications()}
                      className="mt-2.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white transition hover:brightness-110"
                    >
                      {pushStatus === 'ready' || pushStatus === 'checking' ? 'Enable notifications' : 'Enable browser alerts'}
                    </button>
                  )}
                  {desktopPermission === 'default' && pushStatus === 'unconfigured' && (
                    <p className="mt-1.5 text-[11px] text-amber-200/75">Background alerts need VAPID keys on the server.</p>
                  )}
                  {permissionGranted && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
                      {pushStatus === 'ready' && (
                        <button
                          type="button"
                          onClick={() => void enablePushNotifications()}
                          className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white transition hover:brightness-110"
                        >
                          Enable background alerts
                        </button>
                      )}
                      {pushStatus === 'error' && (
                        <button
                          type="button"
                          onClick={() => void enablePushNotifications()}
                          className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white transition hover:brightness-110"
                        >
                          Try again
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void sendTestNotification()}
                        className="rounded-lg border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-white/75 transition hover:border-white/25 hover:text-white"
                      >
                        Send test alert
                      </button>
                      {pushStatus === 'enabled' && (
                        <button
                          type="button"
                          onClick={() => void disablePushNotifications()}
                          className="text-[11px] text-white/45 underline underline-offset-2 transition hover:text-white"
                        >
                          Turn off background alerts
                        </button>
                      )}
                    </div>
                  )}
                  {permissionGranted && testState === 'sent' && (
                    <p className="mt-2 text-[11px] text-emerald-300">Test alert sent. Check Chrome notifications.</p>
                  )}
                  {permissionGranted && testState === 'failed' && (
                    <p className="mt-2 text-[11px] text-rose-300">Chrome could not show the test alert.</p>
                  )}
                </div>
              </div>
            </div>
            {items.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-9 text-center">
                <span className="grid h-11 w-11 place-items-center rounded-2xl border border-primary/15 bg-primary/10 text-primary"><Bell size={18} /></span>
                <p className="mt-3 text-xs font-semibold text-white/75">Nothing new right now</p>
                <p className="mt-1 text-[11px] text-white/40">New messages and updates will show here.</p>
              </div>
            ) : items.slice(0, 40).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => void openNotification(item)}
                className={`flex w-full items-start gap-3 border-b border-white/5 px-4 py-3 text-left transition hover:bg-white/[0.05] ${item.read_at ? 'opacity-65' : 'bg-primary/[0.06]'}`}
              >
                <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl ${item.read_at ? 'bg-white/5 text-white/45' : 'bg-primary/15 text-primary'}`}>
                  {item.type === 'chat_message' ? <MessagesSquare size={15} /> : <Bell size={15} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-white/90">{item.title}</span>
                    {!item.read_at && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}
                  </span>
                  <span className="mt-1 block break-words text-[11px] leading-relaxed text-white/55">{item.body}</span>
                  <span className="mt-1.5 block text-[10px] text-white/35">{new Date(item.created_at).toLocaleString()}</span>
                </span>
              </button>
            ))}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

function MyProfileRedirect() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (profile?.id) navigate(`/profile/${profile.id}`, { replace: true });
  }, [navigate, profile?.id]);
  return <LoadingScreen message="Opening your profile..." />;
}

function ProtectedPage({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth>
      <AppShell>{children}</AppShell>
    </RequireAuth>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AgeVerificationGate />
      <Routes>
        <Route path="/" element={<HomeRoute />} />
        <Route
          path="/login"
          element={
            <GuestRoute>
              <Page><Login /></Page>
            </GuestRoute>
          }
        />
        <Route
          path="/signup"
          element={
            <GuestRoute>
              <Page><Signup /></Page>
            </GuestRoute>
          }
        />
        <Route
          path="/onboarding"
          element={
            <RequireAuth requireProfile={false}>
              <Page><Onboarding /></Page>
            </RequireAuth>
          }
        />
        <Route path="/contact" element={<PublicRoute><Contact /></PublicRoute>} />
        <Route path="/terms" element={<PublicRoute><Terms /></PublicRoute>} />
        <Route path="/community-guidelines" element={<PublicRoute><CommunityGuidelines /></PublicRoute>} />
        <Route path="/privacy" element={<PublicRoute><Privacy /></PublicRoute>} />
        <Route path="/refund-policy" element={<PublicRoute><RefundPolicy /></PublicRoute>} />
        <Route path="/shipping-policy" element={<PublicRoute><ShippingPolicy /></PublicRoute>} />
        <Route path="/home" element={<ProtectedPage><Page><Home /></Page></ProtectedPage>} />
        <Route path="/profile" element={<ProtectedPage><Page><MyProfileRedirect /></Page></ProtectedPage>} />
        <Route path="/profile/edit" element={<ProtectedPage><Page><EditProfile /></Page></ProtectedPage>} />
        <Route path="/profile/:userId" element={<ProtectedPage><Page><Profile /></Page></ProtectedPage>} />
        <Route path="/gift-box" element={<ProtectedPage><Page><GiftBox /></Page></ProtectedPage>} />
        <Route path="/chat" element={<ProtectedPage><Page><Chat /></Page></ProtectedPage>} />
        <Route path="/chat/:conversationId" element={<ProtectedPage><Page><Chat /></Page></ProtectedPage>} />
        <Route path="/wallet" element={<ProtectedPage><Page><WalletPage /></Page></ProtectedPage>} />
        {/* Admin panel is standalone: gated by its own ADMIN_ID + ADMIN_PASSWORD
            sign-in, independent of the regular user account session. */}
        <Route path="/admin" element={<Page><AdminPage /></Page>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
