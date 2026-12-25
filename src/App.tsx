import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation } from 'react-router-dom';
import { Coins, Compass, Gift, LogOut, MessageCircle, ShieldCheck, Wallet, X } from 'lucide-react';
import { useAuth } from './auth/useAuth';
import RequireAuth from './auth/RequireAuth';
import GuestRoute from './auth/GuestRoute';
import LoadingScreen from './components/LoadingScreen';
import LogoMark from './components/LogoMark';
import PublicLayout from './components/PublicLayout';
import SiteFooter from './components/SiteFooter';
import ThemeToggle from './components/ThemeToggle';
import { formatCoins } from './lib/format';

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
  const { profile, wallet, logout, notice, clearNotice } = useAuth();
  const location = useLocation();
  const onHome = location.pathname === '/home';
  const onChat = location.pathname.startsWith('/chat');
  const onWallet = location.pathname.startsWith('/wallet');
  const onAdmin = location.pathname.startsWith('/admin');
  const onProfile = location.pathname.startsWith('/profile');

  return (
    <div className="h-[100dvh] w-full bg-bg-luxury text-white flex flex-col overflow-hidden font-sans">
      <header className="shrink-0 border-b border-white/10 bg-surface-dark/70 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-2 sm:px-4 py-2 sm:py-2.5 flex items-center gap-1 sm:gap-3">
          <Link to="/home" className="flex items-center gap-2 shrink-0" aria-label="Mingloo home">
            <LogoMark className="h-7 w-7 sm:h-8 sm:w-8" />
            <span className="font-display font-bold gradient-text hidden sm:inline">Mingloo</span>
          </Link>

          <nav className="flex items-center gap-0.5 sm:gap-1 ml-0.5 sm:ml-4 shrink-0">
            <Link
              to="/home"
              title="Discover"
              aria-label="Discover"
              className={`flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl text-sm transition ${
                onHome ? 'bg-primary/20 text-white' : 'text-white/55 hover:text-white hover:bg-white/5'
              }`}
            >
              <Compass size={15} className="shrink-0" />
              <span className="hidden sm:inline">Discover</span>
            </Link>
            <Link
              to="/chat"
              title="Chat"
              aria-label="Chat"
              className={`flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl text-sm transition ${
                onChat ? 'bg-primary/20 text-white' : 'text-white/55 hover:text-white hover:bg-white/5'
              }`}
            >
              <MessageCircle size={15} className="shrink-0" />
              <span className="hidden sm:inline">Chat</span>
            </Link>
            <Link
              to="/wallet"
              title="Wallet"
              aria-label="Wallet"
              className={`flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl text-sm transition ${
                onWallet ? 'bg-primary/20 text-white' : 'text-white/55 hover:text-white hover:bg-white/5'
              }`}
            >
              <Wallet size={15} className="shrink-0" />
              <span className="hidden sm:inline">Wallet</span>
            </Link>
            <Link
              to="/admin"
              className={`flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl text-sm transition ${
                onAdmin ? 'bg-primary/20 text-white' : 'text-white/55 hover:text-white hover:bg-white/5'
              }`}
              title="Admin panel"
              aria-label="Admin panel"
            >
              <ShieldCheck size={15} className="shrink-0" />
              <span className="hidden sm:inline">Admin</span>
            </Link>
          </nav>

          <div className="flex-1 min-w-0" />

          <Link
            to="/wallet"
            className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-full border border-amber-400/25 bg-amber-400/10 text-amber-200 text-xs sm:text-sm font-semibold hover:border-amber-400/50 transition min-w-0 max-w-[140px] sm:max-w-none"
            title="Your coin balance"
          >
            <Coins size={15} className="shrink-0" />
            <span className="truncate tabular-nums">{formatCoins(wallet?.balance ?? 0)}</span>
          </Link>

          <Link
            to={profile?.id ? `/profile/${profile.id}` : '/onboarding'}
            className={`hidden md:flex items-center gap-2 text-sm pl-2 border-l border-white/10 transition ${
              onProfile ? 'text-white' : 'text-white/70 hover:text-white'
            }`}
            title="View my profile"
          >
            <Gift size={14} className="text-accent" />
            <span className="max-w-[140px] truncate">{profile?.display_name || 'You'}</span>
          </Link>

          <ThemeToggle />

          <button
            onClick={() => void logout()}
            className="p-2 rounded-xl text-white/45 hover:text-white hover:bg-white/10 transition shrink-0"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut size={16} />
          </button>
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

      <SiteFooter compact />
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
