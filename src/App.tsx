import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, Coins, Compass, Gift, MessageCircle, ShieldCheck, Wallet, X } from 'lucide-react';
import { ApiClient, type SiteNotification } from './api/client';
import { useAuth } from './auth/useAuth';
import RequireAuth from './auth/RequireAuth';
import GuestRoute from './auth/GuestRoute';
import LoadingScreen from './components/LoadingScreen';
import LogoMark from './components/LogoMark';
import PublicLayout from './components/PublicLayout';
import SiteFooter from './components/SiteFooter';
import ThemeToggle from './components/ThemeToggle';
import UserAvatar from './components/UserAvatar';
import { formatCoins } from './lib/format';
import { addRealtimeListener } from './lib/realtime';

const Landing = lazy(() => import('./pages/Landing'));
const Login = lazy(() => import('./pages/Login'));
const Signup = lazy(() => import('./pages/Signup'));
const Onboarding = lazy(() => import('./pages/Onboarding'));
const Home = lazy(() => import('./pages/Home'));
const Profile = lazy(() => import('./pages/Profile'));
const EditProfile = lazy(() => import('./pages/EditProfile'));
const Chat = lazy(() => import('./pages/Chat'));
const WalletPage = lazy(() => import('./pages/Wallet'));
const AdminPage = lazy(() => import('./pages/Admin'));
const Contact = lazy(() => import('./pages/Contact'));
const Terms = lazy(() => import('./pages/Terms'));
const Privacy = lazy(() => import('./pages/Privacy'));
const RefundPolicy = lazy(() => import('./pages/RefundPolicy'));
const ShippingPolicy = lazy(() => import('./pages/ShippingPolicy'));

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
  const onAdmin = location.pathname.startsWith('/admin');
  const onProfile = location.pathname.startsWith('/profile');
  const navItemClass = (active: boolean) => `flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-[10px] font-medium transition ${
    active ? 'bg-primary/20 text-white' : 'text-white/50 hover:bg-white/5 hover:text-white'
  }`;

  return (
    <div className="h-[100dvh] w-full bg-bg-luxury text-white flex flex-col overflow-hidden font-sans">
      <header className="shrink-0 border-b border-white/10 bg-surface-dark/70 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-2 sm:px-4 py-2 sm:py-2.5 flex items-center gap-1 sm:gap-3">
          <Link to="/home" className="flex items-center gap-2 shrink-0" aria-label="Mingloo home">
            <LogoMark className="h-7 w-7 sm:h-8 sm:w-8" />
            <span className="font-display font-bold gradient-text hidden md:inline">Mingloo</span>
          </Link>

          <div className="flex-1 min-w-0" />

          <Link
            to="/wallet"
            className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-full border border-amber-400/25 bg-amber-400/10 text-amber-200 text-xs sm:text-sm font-semibold hover:border-amber-400/50 transition min-w-0 max-w-[96px] sm:max-w-none"
            title="Your coin balance"
          >
            <Coins size={15} className="shrink-0" />
            <span className="truncate tabular-nums">{formatCoins(wallet?.balance ?? 0)}</span>
          </Link>

          <ThemeToggle />

          <NotificationBell />

          <Link
            to={profile?.id ? `/profile/${profile.id}` : '/onboarding'}
            className={`shrink-0 rounded-full ring-2 transition ${onProfile ? 'ring-primary' : 'ring-transparent hover:ring-primary/50'}`}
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

      {onHome && <SiteFooter compact showPolicies />}

      <nav className="shrink-0 border-t border-white/10 bg-surface-dark/90 px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] backdrop-blur-xl" aria-label="Primary navigation">
        <div className="mx-auto flex w-full max-w-xl items-center justify-around gap-1">
          <Link to="/home" title="Discover" aria-label="Discover" aria-current={onHome ? 'page' : undefined} className={navItemClass(onHome)}>
            <Compass size={18} />
            <span>Discover</span>
          </Link>
          <Link to="/chat" title="Chat" aria-label="Chat" aria-current={onChat ? 'page' : undefined} className={navItemClass(onChat)}>
            <MessageCircle size={18} />
            <span>Chat</span>
          </Link>
          <Link to="/wallet" title="Wallet" aria-label="Wallet" aria-current={onWallet ? 'page' : undefined} className={navItemClass(onWallet)}>
            <Wallet size={18} />
            <span>Wallet</span>
          </Link>
          <Link to="/admin" title="Admin panel" aria-label="Admin panel" aria-current={onAdmin ? 'page' : undefined} className={navItemClass(onAdmin)}>
            <ShieldCheck size={18} />
            <span>Admin</span>
          </Link>
        </div>
      </nav>
    </div>
  );
}

function NotificationBell() {
  const navigate = useNavigate();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [items, setItems] = useState<SiteNotification[]>([]);
  const [open, setOpen] = useState(false);
  const [desktopPermission, setDesktopPermission] = useState<NotificationPermission | 'unsupported' | 'insecure'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    if (!window.isSecureContext) return 'insecure';
    return Notification.permission;
  });
  const [pushStatus, setPushStatus] = useState<'checking' | 'ready' | 'enabled' | 'unconfigured' | 'unsupported' | 'error'>(() => (
    typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window ? 'checking' : 'unsupported'
  ));
  const [pushError, setPushError] = useState('');

  const load = useCallback(async () => {
    try {
      const response = await ApiClient.listNotifications();
      setItems(response.notifications);
    } catch {
      // Notification history is optional and should never block the page shell.
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function checkPushSubscription() {
      if (pushStatus === 'unsupported' || desktopPermission === 'unsupported' || desktopPermission === 'insecure') return;
      try {
        const config = await ApiClient.getWebPushConfig();
        if (!active) return;
        if (!config.enabled || !config.publicKey) {
          setPushStatus('unconfigured');
          return;
        }

        const registration = await navigator.serviceWorker.register('/push-sw.js', { scope: '/' });
        const subscription = await registration.pushManager.getSubscription();
        if (!active) return;
        if (subscription) {
          const json = subscription.toJSON();
          if (json.endpoint && json.keys?.p256dh && json.keys.auth) {
            await ApiClient.saveWebPushSubscription({
              endpoint: json.endpoint,
              expirationTime: json.expirationTime ?? null,
              keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
            });
            if (active) setPushStatus('enabled');
            return;
          }
        }
        setPushStatus('ready');
      } catch {
        if (active) setPushStatus('error');
      }
    }
    void checkPushSubscription();
    return () => { active = false; };
  // This check only runs on mount; the permission and push state are read once.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    const remove = addRealtimeListener((event) => {
      if (event.type === 'notification:new' && event.payload?.notification) {
        const notification = event.payload.notification as SiteNotification;
        setItems((previous) => [notification, ...previous.filter((item) => item.id !== notification.id)].slice(0, 100));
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
      if (!panelRef.current?.contains(event.target as Node)) setOpen(false);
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
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setDesktopPermission('unsupported');
      setPushStatus('unsupported');
      return;
    }
    if (!window.isSecureContext) {
      setDesktopPermission('insecure');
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
      const config = await ApiClient.getWebPushConfig();
      if (!config.enabled || !config.publicKey) {
        setPushStatus('unconfigured');
        return;
      }
      const registration = await navigator.serviceWorker.register('/push-sw.js', { scope: '/' });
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
      setPushError(error?.message || 'Could not enable push notifications.');
    }
  }

  async function disablePushNotifications() {
    try {
      const registration = await navigator.serviceWorker.getRegistration('/');
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await ApiClient.deleteWebPushSubscription(subscription.endpoint);
        await subscription.unsubscribe();
      }
      setPushStatus('ready');
      setPushError('');
    } catch (error: any) {
      setPushError(error?.message || 'Could not disable push notifications.');
    }
  }

  async function openNotification(item: SiteNotification) {
    if (!item.read_at) {
      setItems((previous) => previous.map((entry) => entry.id === item.id ? { ...entry, read_at: new Date().toISOString() } : entry));
      void ApiClient.markNotificationRead(item.id).catch(() => {});
    }
    setOpen(false);
    if (item.type === 'chat_message' && item.reference_id) navigate(`/chat/${item.reference_id}`);
    else if (item.reference_id) navigate('/wallet');
  }

  const unread = items.filter((item) => !item.read_at).length;
  return (
    <div ref={panelRef} className="shrink-0">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className={`relative rounded-xl p-2 transition ${open ? 'bg-primary/15 text-white' : 'text-white/55 hover:bg-white/10 hover:text-white'}`}
        title="Notifications"
        aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls="notification-panel"
      >
        <Bell size={16} />
        {unread > 0 && <span className="on-brand absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-primary text-[9px] leading-4 text-center font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div
          id="notification-panel"
          role="dialog"
          aria-label="Notifications"
          className="fixed inset-x-3 top-[calc(3.75rem+env(safe-area-inset-top))] z-[120] mx-auto flex max-h-[min(72dvh,34rem)] w-auto max-w-md flex-col overflow-hidden rounded-2xl border border-white/10 bg-surface-dark/95 shadow-2xl backdrop-blur-2xl sm:left-auto sm:right-4 sm:top-[4.25rem] sm:w-[min(24rem,calc(100vw-2rem))]"
        >
          <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3">
            <div>
              <p className="font-display text-sm font-bold">Notifications</p>
              <p className="mt-0.5 text-[11px] text-white/45">{unread ? `${unread} unread` : 'You’re all caught up'}</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-2 text-white/45 transition hover:bg-white/10 hover:text-white" aria-label="Close notifications"><X size={15} /></button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {(desktopPermission === 'default' || desktopPermission === 'granted') && pushStatus === 'ready' && (
              <div className="border-b border-white/5 bg-primary/[0.06] px-4 py-3">
              <p className="text-xs text-white/70">Get message alerts even when Mingloo is in the background.</p>
              <button type="button" onClick={() => void enablePushNotifications()} className="mt-2 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:brightness-110 transition">
                Enable push notifications
              </button>
            </div>
            )}
            {pushStatus === 'checking' && <p className="border-b border-white/5 px-4 py-3 text-xs text-white/45">Checking push notification setup…</p>}
            {pushStatus === 'enabled' && (
              <div className="border-b border-white/5 px-4 py-3">
                <p className="text-xs text-emerald-200">Push alerts are enabled on this device.</p>
                <button type="button" onClick={() => void disablePushNotifications()} className="mt-2 text-[11px] text-white/45 underline underline-offset-2 hover:text-white">Turn off push alerts</button>
              </div>
            )}
            {pushStatus === 'unconfigured' && <p className="border-b border-white/5 px-4 py-3 text-xs text-amber-200/80">Push alerts need VAPID keys on the server.</p>}
            {pushStatus === 'error' && (
              <div className="border-b border-white/5 px-4 py-3">
                <p className="text-xs text-rose-200/80">{pushError || 'Push setup failed. Check the connection and try again.'}</p>
                <button type="button" onClick={() => void enablePushNotifications()} className="mt-2 text-[11px] text-white/65 underline underline-offset-2 hover:text-white">Try again</button>
              </div>
            )}
            {pushStatus === 'unsupported' && <p className="border-b border-white/5 px-4 py-3 text-xs text-white/55">This browser does not support push notifications.</p>}
            {desktopPermission === 'denied' && <p className="border-b border-white/5 px-4 py-3 text-xs text-white/55">Chrome is blocking notifications for this site. Allow them in the site settings next to the address bar.</p>}
            {desktopPermission === 'insecure' && <p className="border-b border-white/5 px-4 py-3 text-xs text-white/55">Desktop notifications need a secure HTTPS connection.</p>}
            {desktopPermission === 'unsupported' && <p className="border-b border-white/5 px-4 py-3 text-xs text-white/55">This browser does not support desktop notifications.</p>}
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
                  {item.type === 'chat_message' ? <MessageCircle size={15} /> : <Bell size={15} />}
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
        </div>
      )}
    </div>
  );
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
        <Route path="/privacy" element={<PublicRoute><Privacy /></PublicRoute>} />
        <Route path="/refund-policy" element={<PublicRoute><RefundPolicy /></PublicRoute>} />
        <Route path="/shipping-policy" element={<PublicRoute><ShippingPolicy /></PublicRoute>} />
        <Route path="/home" element={<ProtectedPage><Page><Home /></Page></ProtectedPage>} />
        <Route path="/profile/edit" element={<ProtectedPage><Page><EditProfile /></Page></ProtectedPage>} />
        <Route path="/profile/:userId" element={<ProtectedPage><Page><Profile /></Page></ProtectedPage>} />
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
