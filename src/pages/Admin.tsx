import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  ClipboardList,
  Image as ImageIcon,
  Loader2,
  LogOut,
  Mail,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  Wallet as WalletIcon,
  X,
  XCircle,
} from 'lucide-react';
import {
  ApiClient,
  ApiError,
  clearAdminToken,
  getAdminToken,
  setAdminToken,
  type AdminUserSummary,
  type AgeNoticeResult,
  type DeleteUserResult,
  type ModerationActionEntry,
  type PaymentOrder,
  type PaymentOrderStatus,
  type SafetyReport,
  type SiteNotification,
  type UpiAdminConfig,
} from '../api/client';
import { ADMIN_EXPIRED_EVENT } from '../lib/auth-storage';
import LogoMark from '../components/LogoMark';
import SiteFooter from '../components/SiteFooter';
import ThemeToggle from '../components/ThemeToggle';
import { formatCoins, formatDateTime, formatPrice } from '../lib/format';

const STATUS_FILTERS: Array<{ value: '' | PaymentOrderStatus; label: string }> = [
  { value: '', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'provisional', label: 'Needs review' },
  { value: 'verified', label: 'Verified' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'expired', label: 'Expired' },
];

const STATUS_STYLES: Record<string, string> = {
  pending: 'bg-amber-400/10 border-amber-400/30 text-amber-200',
  provisional: 'bg-violet-400/10 border-violet-400/30 text-violet-200',
  verified: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200',
  rejected: 'bg-red-500/10 border-red-500/30 text-red-200',
  expired: 'bg-white/5 border-white/15 text-white/50',
};

const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  provisional: 'Needs review',
  verified: 'Verified',
  rejected: 'Rejected',
  expired: 'Expired',
};

const MAX_REFERENCE_QR_BYTES = 600 * 1024;

/**
 * Admin entry point: the panel is gated by its own admin ID + password
 * (ADMIN_ID / ADMIN_PASSWORD on the server) and a short-lived admin token,
 * stored separately from the normal user login.
 */
export default function Admin() {
  const [token, setToken] = useState<string>(() => getAdminToken());

  useEffect(() => {
    const onExpired = () => setToken('');
    window.addEventListener(ADMIN_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(ADMIN_EXPIRED_EVENT, onExpired);
  }, []);

  if (!token) {
    return <AdminLogin onSuccess={(value) => setToken(value)} />;
  }

  function handleSignOut() {
    clearAdminToken();
    setToken('');
  }

  return (
    <div className="h-[100dvh] w-full bg-bg-luxury text-white flex flex-col overflow-hidden relative">
      <div className="pointer-events-none absolute -top-40 -left-32 w-[520px] h-[520px] rounded-full bg-primary/20 blur-[140px]" />
      <div className="pointer-events-none absolute top-1/3 -right-40 w-[520px] h-[520px] rounded-full bg-accent/15 blur-[140px]" />

      <header className="app-header relative z-10 shrink-0 border-b border-white/10 bg-surface-dark/70 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 py-3 flex items-center justify-between gap-2 sm:gap-3">
          <Link to="/" className="flex items-center gap-1.5 sm:gap-2 shrink-0" aria-label="Mingloo home">
            <LogoMark className="h-6 w-6 sm:h-7 sm:w-7" />
            <span className="font-display font-bold gradient-text">Mingloo</span>
            <span className="ml-0.5 sm:ml-1 text-[10px] uppercase tracking-[0.18em] px-1.5 sm:px-2 py-0.5 rounded-full border border-primary/40 bg-primary/15 text-white/80">
              Admin
            </span>
          </Link>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <ThemeToggle />
            <Link
              to="/home"
              title="Open app"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs text-white/65 hover:text-white border border-white/10 hover:border-white/25 transition"
            >
              <ArrowLeft size={13} className="shrink-0" />
              <span className="hidden sm:inline">Open app</span>
              <span className="sr-only sm:hidden">Open app</span>
            </Link>
            <button
              onClick={handleSignOut}
              title="Sign out"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs text-white/65 hover:text-red-200 border border-white/10 hover:border-red-400/40 transition"
            >
              <LogOut size={13} className="shrink-0" />
              <span className="hidden sm:inline">Sign out</span>
              <span className="sr-only sm:hidden">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 min-h-0 min-w-0 overflow-y-auto">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 py-5 sm:py-6 space-y-4 sm:space-y-6">
          <header>
            <h1 className="font-display text-2xl font-extrabold gradient-text">Admin panel</h1>
            <p className="mt-1 text-sm text-white/50">
              Manage member accounts, moderation reports, UPI collection, reconciliation and payment screenshot review.
            </p>
          </header>

          <UsersPanel />
          <ModerationPanel />
          <UpiConfigPanel />
          <ReconcilePanel />
          <AdminNotifications />
          <OrdersPanel />
        </div>
      </main>

      <SiteFooter compact />
    </div>
  );
}

function AdminNotifications() {
  const [items, setItems] = useState<SiteNotification[]>([]);
  const load = useCallback(async () => {
    try {
      const response = await ApiClient.adminListNotifications();
      setItems(response.notifications);
    } catch {
      // The payment queue remains available when notification history is unavailable.
    }
  }, []);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function markRead(item: SiteNotification) {
    if (item.read_at) return;
    setItems((previous) => previous.map((entry) => entry.id === item.id ? { ...entry, read_at: new Date().toISOString() } : entry));
    await ApiClient.adminMarkNotificationRead(item.id).catch(() => {});
  }

  const unread = items.filter((item) => !item.read_at).length;
  return (
    <section className="glass-panel p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-bold">Site notifications</h2>
        <span className="text-xs text-white/45">{unread} unread</span>
      </div>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-white/45">No admin notifications yet.</p>
      ) : (
        <ul className="mt-2 divide-y divide-white/5">
          {items.slice(0, 8).map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => {
                void markRead(item);
                document.getElementById('payment-orders')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }} className={`w-full text-left py-3 transition hover:bg-white/[0.03] ${item.read_at ? 'opacity-60' : ''}`}>
                <span className="flex items-start gap-2">
                  {!item.read_at && <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-primary shrink-0" />}
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{item.title}</span>
                    <span className="mt-1 block text-xs text-white/55 break-words">{item.body}</span>
                    <span className="mt-1 block text-[10px] text-white/35">{formatDateTime(item.created_at)}</span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Admin sign-in (separate admin ID + password, never a normal user account)
// ---------------------------------------------------------------------------

function AdminLogin({ onSuccess }: { onSuccess: (token: string) => void }) {
  const [adminId, setAdminId] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await ApiClient.adminLogin(adminId.trim(), password);
      setAdminToken(res.token);
      onSuccess(res.token);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not sign in to the admin panel.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-[100dvh] w-full bg-bg-luxury text-white flex flex-col relative overflow-hidden">
      <div className="pointer-events-none absolute -top-40 -left-32 w-[520px] h-[520px] rounded-full bg-primary/25 blur-[140px]" />
      <div className="pointer-events-none absolute top-1/3 -right-40 w-[520px] h-[520px] rounded-full bg-accent/20 blur-[140px]" />

      <header className="relative z-10 max-w-6xl mx-auto w-full px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
        <Link to="/" className="flex items-center gap-2" aria-label="Mingloo home">
          <LogoMark className="h-9 w-9" />
          <span className="font-display font-bold gradient-text">Mingloo</span>
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link
            to="/home"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs text-white/80 hover:text-white border border-white/10 hover:border-white/25 transition"
          >
            <ArrowLeft size={13} />
            Back to app
          </Link>
        </div>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-3 sm:px-4 py-8 sm:py-10">
        <form onSubmit={handleSubmit} className="glass-panel w-full max-w-sm p-5 sm:p-6">
          <div className="w-11 h-11 rounded-2xl bg-primary/15 border border-primary/30 flex items-center justify-center">
            <ShieldCheck size={20} className="text-primary" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-extrabold">Admin sign in</h1>
          <p className="mt-1 text-xs text-white/50">
            Use the admin ID and password configured on the server (
            <span className="font-mono text-white/70">ADMIN_ID</span> /{' '}
            <span className="font-mono text-white/70">ADMIN_PASSWORD</span>). Your normal app account
            cannot open this panel.
          </p>

          <div className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="admin-id"
                className="text-xs uppercase tracking-[0.18em] text-white/45"
              >
                Admin ID
              </label>
              <input
                id="admin-id"
                value={adminId}
                onChange={(event) => setAdminId(event.target.value)}
                placeholder="Admin ID"
                autoComplete="username"
                autoFocus
                className="mt-2 w-full px-3.5 py-3 rounded-xl bg-black/30 border border-white/12 text-sm text-white placeholder:text-white/30 focus:border-primary/60 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="text-xs uppercase tracking-[0.18em] text-white/45"
              >
                Password
              </label>
              <input
                id="admin-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Password"
                autoComplete="current-password"
                className="mt-2 w-full px-3.5 py-3 rounded-xl bg-black/30 border border-white/12 text-sm text-white placeholder:text-white/30 focus:border-primary/60 focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <div className="mt-4 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200 flex items-start gap-2">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy || !adminId.trim() || !password}
            className="mt-5 w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-gradient-to-r from-primary to-accent text-sm font-semibold shadow-lg shadow-primary/20 hover:opacity-95 disabled:opacity-50 transition"
          >
            {busy && <Loader2 size={15} className="animate-spin" />}
            Sign in to admin
          </button>
        </form>
      </main>

      <SiteFooter />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Member accounts (search + full cascade delete)
// ---------------------------------------------------------------------------

function UsersPanel() {
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [notifying, setNotifying] = useState(false);
  const [target, setTarget] = useState<AdminUserSummary | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await ApiClient.adminListUsers({ search, page, limit: 20 });
      setUsers(res.users);
      setTotalPages(res.pagination.totalPages);
      setTotalUsers(res.pagination.total);
    } catch (err) {
      setMessage({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Could not load member accounts.',
      });
    } finally {
      setLoading(false);
    }
  }, [search, page]);

  useEffect(() => {
    void load();
  }, [load]);

  function applySearch(raw: string) {
    const next = raw.trim();
    setMessage(null);
    if (next === search && page === 1) {
      void load();
      return;
    }
    setSearch(next);
    setPage(1);
  }

  function handleSearch(event: React.FormEvent) {
    event.preventDefault();
    applySearch(searchInput);
  }

  async function handleNotifyMissingAge() {
    setNotifying(true);
    setMessage(null);
    try {
      const res: AgeNoticeResult = await ApiClient.adminNotifyAgeDetails({
        sendEmails: true,
        skipExisting: true,
      });
      const emailSummary = res.emailConfigured
        ? `${res.emailsSent} email${res.emailsSent === 1 ? '' : 's'} sent${
            res.emailsFailed ? `, ${res.emailsFailed} failed` : ''
          }`
        : `email provider not configured (${res.emailsSkipped} email${
            res.emailsSkipped === 1 ? '' : 's'
          } skipped)`;
      setMessage({
        kind: res.emailsFailed ? 'err' : 'ok',
        text: `Age reminder: ${res.totalMissingAge} account${
          res.totalMissingAge === 1 ? '' : 's'
        } without a date of birth · ${res.notified} notification${
          res.notified === 1 ? '' : 's'
        } created · ${res.notificationsSkipped} already notified · ${emailSummary}.`,
      });
    } catch (err) {
      setMessage({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Could not send the age reminder.',
      });
    } finally {
      setNotifying(false);
    }
  }

  function handleDeleted(result: DeleteUserResult) {
    const removed = result.deleted;
    const label =
      result.deleted_user.display_name || result.deleted_user.email || result.deleted_user.id;
    setTarget(null);
    setMessage({
      kind: 'ok',
      text: `Permanently deleted ${label} — removed ${removed.media_objects} media objects, ${removed.posts} posts, ${removed.chats} chats and ${removed.messages} messages, plus wallet, subscription and payment records.`,
    });
    if (users.length <= 1 && page > 1) {
      setPage((value) => Math.max(1, value - 1));
    } else {
      void load();
    }
  }

  return (
    <section className="glass-panel p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-xl font-bold flex items-center gap-2">
            <Users size={17} className="text-primary shrink-0" />
            Member accounts
          </h2>
          <p className="mt-1 text-xs text-white/45">
            Search any account and permanently delete it with everything related to it.
          </p>
        </div>
        <button
          onClick={() => void load()}
          className="shrink-0 p-2 rounded-xl text-white/45 hover:text-white hover:bg-white/10 transition"
          title="Refresh members"
          aria-label="Refresh members"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2.5">
        <Mail size={14} className="shrink-0 text-amber-300" />
        <p className="min-w-0 flex-1 text-[11px] leading-snug text-white/55">
          Ask every account without a date of birth to confirm their age (in-app notification + email when
          a provider is configured). Accounts already notified are skipped, so it is safe to run again.
        </p>
        <button
          type="button"
          onClick={() => void handleNotifyMissingAge()}
          disabled={notifying}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-400/20 disabled:opacity-50"
        >
          {notifying ? <Loader2 size={12} className="animate-spin" /> : <Mail size={12} />}
          {notifying ? 'Sending…' : 'Notify missing age'}
        </button>
      </div>

      <form onSubmit={handleSearch} className="mt-4 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-white/35 pointer-events-none"
          />
          <input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search name, username, email or user ID"
            aria-label="Search member accounts"
            autoComplete="off"
            className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-black/30 border border-white/12 text-sm text-white placeholder:text-white/30 focus:border-primary/60 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-primary to-accent text-xs font-semibold shadow-lg shadow-primary/20 hover:opacity-95 transition"
        >
          <Search size={14} />
          Search
        </button>
        {(search || searchInput) && (
          <button
            type="button"
            onClick={() => {
              setSearchInput('');
              applySearch('');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-white/15 text-xs text-white/65 hover:text-white hover:border-white/30 transition"
          >
            <X size={13} />
            Clear
          </button>
        )}
        <span className="text-[11px] text-white/40">
          {totalUsers} member{totalUsers === 1 ? '' : 's'}
        </span>
      </form>

      {message && (
        <div
          className={`mt-4 px-4 py-3 rounded-xl text-sm flex items-start gap-2 ${
            message.kind === 'ok'
              ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-200'
              : 'bg-red-500/10 border border-red-500/30 text-red-200'
          }`}
        >
          {message.kind === 'ok' ? (
            <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
          ) : (
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      <div className="mt-4 hidden lg:block overflow-x-auto">
        <table className="w-full text-sm min-w-[760px]">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-[0.16em] text-white/40 border-b border-white/10">
              <th className="py-2 pr-3 font-normal">Member</th>
              <th className="py-2 pr-3 font-normal">Email</th>
              <th className="py-2 pr-3 font-normal">Coins</th>
              <th className="py-2 pr-3 font-normal">Content</th>
              <th className="py-2 pr-3 font-normal">Joined</th>
              <th className="py-2 pr-3 font-normal text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {loading ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-white/40">
                  Loading…
                </td>
              </tr>
            ) : users.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-white/40">
                  {search ? 'No members match this search.' : 'No members found.'}
                </td>
              </tr>
            ) : (
              users.map((user) => (
                <tr key={user.id} className="align-top">
                  <td className="py-3 pr-3">
                    <p className="font-medium text-white/85 max-w-[190px] truncate">
                      {user.display_name || 'Unnamed member'}
                    </p>
                    <p className="mt-0.5 text-[11px] text-white/40 max-w-[190px] truncate">
                      {user.username ? `@${user.username}` : 'No username'}
                      {user.verified ? ' · Verified' : ''}
                      {!user.onboarded ? ' · Onboarding' : ''}
                    </p>
                  </td>
                  <td className="py-3 pr-3 text-xs text-white/65 max-w-[220px] truncate" title={user.email}>
                    {user.email || '—'}
                  </td>
                  <td className="py-3 pr-3 text-xs font-semibold tabular-nums whitespace-nowrap">
                    {formatCoins(user.wallet_balance)}
                  </td>
                  <td className="py-3 pr-3 text-[11px] text-white/50 whitespace-nowrap">
                    {user.posts_count} post{user.posts_count === 1 ? '' : 's'} · {user.media_count} media
                  </td>
                  <td className="py-3 pr-3 text-[11px] text-white/45 whitespace-nowrap">
                    {user.created_at ? formatDateTime(user.created_at) : '—'}
                  </td>
                  <td className="py-3 pr-3 text-right">
                    <button
                      type="button"
                      onClick={() => setTarget(user)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] bg-red-500/10 border border-red-500/30 text-red-200 font-semibold hover:bg-red-500/20 transition"
                    >
                      <Trash2 size={12} />
                      Delete
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile / tablet cards */}
      <div className="mt-4 lg:hidden">
        {loading ? (
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] py-8 text-center text-sm text-white/40">
            Loading…
          </div>
        ) : users.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] py-8 text-center text-sm text-white/40">
            {search ? 'No members match this search.' : 'No members found.'}
          </div>
        ) : (
          <ul className="space-y-3">
            {users.map((user) => (
              <li key={user.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-sm text-white/85 break-words">
                      {user.display_name || 'Unnamed member'}
                    </p>
                    <p className="mt-0.5 text-[11px] text-white/40 break-all">
                      {user.username ? `@${user.username}` : 'No username'}
                      {user.verified ? ' · Verified' : ''}
                      {!user.onboarded ? ' · Onboarding' : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTarget(user)}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs bg-red-500/10 border border-red-500/30 text-red-200 font-semibold hover:bg-red-500/20 transition"
                  >
                    <Trash2 size={12} />
                    Delete
                  </button>
                </div>

                <div className="rounded-xl border border-white/5 bg-black/20 px-3 py-2">
                  <p className="text-[10px] uppercase tracking-[0.16em] text-white/35">Email</p>
                  <p className="mt-0.5 text-xs text-white/70 break-all">{user.email || '—'}</p>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-white/50">
                  <span className="font-semibold text-white/75 tabular-nums">
                    {formatCoins(user.wallet_balance)} coins
                  </span>
                  <span>{user.posts_count} posts</span>
                  <span>{user.media_count} media</span>
                  <span>{user.created_at ? formatDateTime(user.created_at) : '—'}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3 text-xs">
          <button
            onClick={() => setPage((value) => Math.max(1, value - 1))}
            disabled={page <= 1}
            className="px-3 py-1.5 rounded-xl border border-white/15 text-white/70 disabled:opacity-40 hover:border-primary/50 transition"
          >
            Previous
          </button>
          <span className="text-white/45">
            Page {page} of {totalPages}
          </span>
          <button
            onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
            disabled={page >= totalPages}
            className="px-3 py-1.5 rounded-xl border border-white/15 text-white/70 disabled:opacity-40 hover:border-primary/50 transition"
          >
            Next
          </button>
        </div>
      )}

      {target && (
        <DeleteUserDialog
          user={target}
          onClose={() => setTarget(null)}
          onDeleted={handleDeleted}
        />
      )}
    </section>
  );
}

function DeleteUserDialog({
  user,
  onClose,
  onDeleted,
}: {
  user: AdminUserSummary;
  onClose: () => void;
  onDeleted: (result: DeleteUserResult) => void;
}) {
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  async function handleDelete(event: React.FormEvent) {
    event.preventDefault();
    if (busy || confirmText !== 'DELETE') return;
    setBusy(true);
    setError(null);
    try {
      const result = await ApiClient.adminDeleteUser(user.id);
      onDeleted(result);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete the account.');
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4 py-5 sm:py-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-user-title"
    >
      <form onSubmit={handleDelete} className="glass-panel w-full max-w-lg p-5 sm:p-6 my-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center shrink-0">
              <AlertTriangle size={18} className="text-red-300" />
            </div>
            <div className="min-w-0">
              <h3 id="delete-user-title" className="font-display text-lg font-bold text-white">
                Delete member account?
              </h3>
              <p className="mt-1 text-xs text-white/50 break-words">
                {user.display_name || 'Unnamed member'}
                {user.username ? ` (@${user.username})` : ''} · {user.email || user.id}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close delete dialog"
            className="p-1.5 rounded-lg text-white/45 hover:text-white hover:bg-white/10 disabled:opacity-40 transition"
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-red-500/25 bg-red-500/[0.07] px-3.5 py-3 text-xs text-red-100/85 leading-relaxed">
          This permanently deletes the account and everything related to it: profile, uploaded media, posts,
          comments, likes, follows, chats and messages, wallet balance, transactions, subscriptions, purchases
          and payment orders. This cannot be undone.
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
          <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2">
            <p className="text-white/40">Posts</p>
            <p className="mt-0.5 text-sm font-semibold text-white/80 tabular-nums">{user.posts_count}</p>
          </div>
          <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2">
            <p className="text-white/40">Media</p>
            <p className="mt-0.5 text-sm font-semibold text-white/80 tabular-nums">{user.media_count}</p>
          </div>
          <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2">
            <p className="text-white/40">Coins</p>
            <p className="mt-0.5 text-sm font-semibold text-white/80 tabular-nums">
              {formatCoins(user.wallet_balance)}
            </p>
          </div>
        </div>

        <label htmlFor="delete-user-confirm" className="mt-4 block text-xs text-white/55">
          Type <span className="font-mono font-semibold text-red-200">DELETE</span> to confirm
        </label>
        <input
          id="delete-user-confirm"
          value={confirmText}
          onChange={(event) => setConfirmText(event.target.value)}
          placeholder="DELETE"
          autoComplete="off"
          autoFocus
          disabled={busy}
          className="mt-2 w-full px-3.5 py-3 rounded-xl bg-black/30 border border-white/12 text-sm font-mono text-white placeholder:text-white/25 focus:border-red-400/60 focus:outline-none disabled:opacity-60"
        />

        {error && (
          <div className="mt-3 px-3.5 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200 flex items-start gap-2">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2.5 rounded-xl border border-white/15 text-xs text-white/70 hover:text-white hover:border-white/30 disabled:opacity-40 transition"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || confirmText !== 'DELETE'}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-semibold text-white disabled:opacity-40 transition"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            Delete permanently
          </button>
        </div>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
// UPI configuration
// ---------------------------------------------------------------------------

function UpiConfigPanel() {
  const [config, setConfig] = useState<UpiAdminConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [vpa, setVpa] = useState('');
  const [name, setName] = useState('');
  const [qrImage, setQrImage] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await ApiClient.getUpiConfig();
      setConfig(res.config);
      setVpa(res.config.vpa || '');
      setName(res.config.account_holder_name || '');
      setQrImage(res.config.qr_image_data_url || null);
    } catch (err) {
      setMessage({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Could not load the UPI configuration.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleFile(file: File) {
    setMessage(null);
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      setMessage({ kind: 'err', text: 'Use a PNG, JPEG or WebP image.' });
      return;
    }
    if (file.size > MAX_REFERENCE_QR_BYTES) {
      setMessage({ kind: 'err', text: 'Image must be under 600 KB. Export a smaller QR image.' });
      return;
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Could not read the file.'));
      reader.readAsDataURL(file);
    });
    setQrImage(dataUrl);
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setMessage(null);
    setSaving(true);
    try {
      const res = await ApiClient.setUpiConfig({
        vpa: vpa.trim(),
        accountHolderName: name.trim(),
        qrImageDataUrl: qrImage,
      });
      setConfig(res.config);
      setMessage({ kind: 'ok', text: 'UPI configuration saved. New payment orders will use it immediately.' });
    } catch (err) {
      setMessage({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Could not save the configuration.',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="glass-panel p-4 sm:p-5">
      <h2 className="font-display text-xl font-bold flex items-center gap-2">
        <WalletIcon size={17} className="text-primary shrink-0" />
        UPI setup
      </h2>
      <p className="mt-1 text-xs text-white/45">
        One-time setup. This VPA is embedded in every generated QR code. No admin credentials are stored here or
        exposed through the API.
      </p>

      {loading ? (
        <div className="mt-4 h-32 rounded-xl bg-white/5 animate-pulse" />
      ) : (
        <form onSubmit={handleSave} className="mt-4 grid md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs uppercase tracking-[0.18em] text-white/45" htmlFor="upi-vpa">
              UPI ID (VPA)
            </label>
            <input
              id="upi-vpa"
              value={vpa}
              onChange={(event) => setVpa(event.target.value)}
              placeholder="yourname@bank"
              autoComplete="off"
              className="mt-2 w-full px-3.5 py-3 rounded-xl bg-black/30 border border-white/12 text-sm font-mono text-white placeholder:text-white/30 focus:border-primary/60 focus:outline-none"
            />
          </div>
          <div>
            <label className="text-xs uppercase tracking-[0.18em] text-white/45" htmlFor="upi-name">
              Account holder / merchant name
            </label>
            <input
              id="upi-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="As shown in the UPI app"
              autoComplete="off"
              className="mt-2 w-full px-3.5 py-3 rounded-xl bg-black/30 border border-white/12 text-sm text-white placeholder:text-white/30 focus:border-primary/60 focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <p className="text-xs uppercase tracking-[0.18em] text-white/45">
              Existing account QR (optional, reference only)
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void handleFile(file);
                  event.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-white/15 text-xs text-white/75 hover:border-primary/50 hover:text-white transition"
              >
                <Upload size={14} />
                Upload QR image
              </button>
              {qrImage && (
                <>
                  <img src={qrImage} alt="UPI account QR" className="w-16 h-16 rounded-lg bg-[#ffffff] p-1" />
                  <button
                    type="button"
                    onClick={() => setQrImage(null)}
                    className="text-xs text-red-300 hover:text-red-200"
                  >
                    Remove
                  </button>
                </>
              )}
              {!qrImage && (
                <span className="text-xs text-white/40 flex items-center gap-1.5">
                  <ImageIcon size={13} /> No reference image — QR codes are generated from your VPA.
                </span>
              )}
            </div>
          </div>

          {message && (
            <div
              className={`md:col-span-2 px-4 py-3 rounded-xl text-sm flex items-start gap-2 ${
                message.kind === 'ok'
                  ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-200'
                  : 'bg-red-500/10 border border-red-500/30 text-red-200'
              }`}
            >
              {message.kind === 'ok' ? (
                <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
              ) : (
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              )}
              <span>{message.text}</span>
            </div>
          )}

          <div className="md:col-span-2 flex flex-wrap items-center gap-x-3 gap-y-2">
            <button
              type="submit"
              disabled={saving || !vpa.trim() || !name.trim()}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-gradient-to-r from-primary to-accent text-sm font-semibold shadow-lg shadow-primary/20 hover:opacity-95 disabled:opacity-50 transition"
            >
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              Save configuration
            </button>
            {config?.configured && config.updated_at && (
              <span className="text-xs text-white/40">Last updated {formatDateTime(config.updated_at)}</span>
            )}
          </div>
        </form>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Bank-statement CSV reconciliation
// ---------------------------------------------------------------------------

function ReconcilePanel() {
  const [csv, setCsv] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<Awaited<ReturnType<typeof ApiClient.reconcilePayments>> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleFile(file: File) {
    setError(null);
    try {
      const text = await file.text();
      setCsv(text);
    } catch {
      setError('Could not read the CSV file.');
    }
  }

  async function handleRun() {
    if (running || !csv.trim()) return;
    setRunning(true);
    setError(null);
    try {
      const res = await ApiClient.reconcilePayments(csv);
      setReport(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Reconciliation failed.');
      setReport(null);
    } finally {
      setRunning(false);
    }
  }

  return (
    <section className="glass-panel p-4 sm:p-5">
      <h2 className="font-display text-xl font-bold flex items-center gap-2">
        <ClipboardList size={17} className="text-primary shrink-0" />
        Bank statement reconciliation
      </h2>
      <p className="mt-1 text-xs text-white/45">
        Upload or paste a CSV export of your bank statement. Each row's UTR is matched against open payment orders:
        matching amounts are verified and credited, mismatched amounts are rejected. Rows with unknown or duplicate
        UTRs are skipped.
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void handleFile(file);
            event.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-white/15 text-xs text-white/75 hover:border-primary/50 hover:text-white transition"
        >
          <Upload size={14} />
          Choose CSV file
        </button>
        <button
          type="button"
          onClick={() => void handleRun()}
          disabled={running || !csv.trim()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-primary to-accent text-xs font-semibold shadow-lg shadow-primary/20 hover:opacity-95 disabled:opacity-50 transition"
        >
          {running ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          Run reconciliation
        </button>
        <span className="text-[11px] text-white/40">Needs UTR + amount (₹) columns.</span>
      </div>

      <textarea
        value={csv}
        onChange={(event) => setCsv(event.target.value)}
        placeholder={'UTR,Amount\n415823679012,"₹499.00"\n415823679013,"₹199.00"'}
        rows={5}
        className="mt-3 w-full px-3.5 py-3 rounded-xl bg-black/30 border border-white/12 text-xs font-mono text-white placeholder:text-white/30 focus:border-primary/60 focus:outline-none resize-y"
      />

      {error && (
        <div className="mt-3 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
          {error}
        </div>
      )}

      {report && (
        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Stat label="Rows" value={report.summary.rows} />
            <Stat label="Credited" value={report.summary.credited} tone="ok" />
            <Stat label="Amount mismatch" value={report.summary.rejected_mismatch} tone="bad" />
            <Stat label="Unmatched / skipped" value={report.summary.unmatched + report.summary.skipped} />
          </div>
          <div className="max-h-72 overflow-y-auto rounded-xl border border-white/10 divide-y divide-white/5">
            {report.results.map((row) => (
              <div key={`${row.row}-${row.utr}`} className="px-3 py-2 flex flex-wrap items-start gap-x-3 gap-y-1 text-xs">
                <span className="w-10 shrink-0 text-white/40 tabular-nums">#{row.row}</span>
                <span className="w-24 sm:w-32 shrink-0 font-mono text-white/75 truncate">{row.utr || '—'}</span>
                <span className="min-w-[140px] flex-1 text-white/60 break-words">{row.message}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'ok' | 'bad' }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
      <p className="text-[11px] uppercase tracking-[0.16em] text-white/40">{label}</p>
      <p
        className={`mt-0.5 text-lg font-display font-bold ${
          tone === 'ok' ? 'text-emerald-300' : tone === 'bad' ? 'text-red-300' : 'text-white'
        }`}
      >
        {value}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Order review queue
// ---------------------------------------------------------------------------

function OrdersPanel() {
  const [status, setStatus] = useState<'' | PaymentOrderStatus>('');
  const [orders, setOrders] = useState<PaymentOrder[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await ApiClient.adminListPaymentOrders({ status: status || undefined, page, limit: 25 });
      setOrders(res.orders);
      setTotalPages(res.pagination.totalPages);
    } catch (err) {
      setMessage({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Could not load payment orders.',
      });
    } finally {
      setLoading(false);
    }
  }, [status, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const timer = window.setInterval(() => void load(), 30_000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function act(order: PaymentOrder, action: 'verify' | 'reject' | 'retry') {
    setBusyId(order.id);
    setMessage(null);
    try {
      if (action === 'verify') {
        const res = await ApiClient.verifyPaymentOrder(order.id);
        setOrders((prev) => prev.map((item) => (item.id === order.id ? res.order : item)));
        setMessage({
          kind: 'ok',
          text: order.status === 'provisional'
            ? `${order.order_ref} was verified; its provisional coin credit is confirmed.`
            : res.credit.alreadyCredited
            ? `${order.order_ref} was already credited — no coins were added twice.`
            : res.credit.creditInFlight
              ? `${order.order_ref} verified; the credit is still in progress. Use "Retry credit" if it does not appear.`
              : `${order.order_ref} verified and ${formatCoins(order.coins)} coins credited.`,
        });
      } else if (action === 'retry') {
        const res = await ApiClient.retryPaymentCredit(order.id);
        setOrders((prev) => prev.map((item) => (item.id === order.id ? res.order : item)));
        setMessage({
          kind: 'ok',
          text: res.credit.alreadyCredited
            ? 'Coins were already credited for this order.'
            : 'Coins credited successfully.',
        });
      } else {
        const provisional = order.status === 'provisional';
        const reason = window.prompt(
          provisional
            ? 'Cancel this payment, remove the provisional coins and cancel its subscription? Enter the reason shown to the user:'
            : 'Reason for rejecting this payment (shown to the user):',
          order.reject_reason || 'Amount not received / mismatch'
        );
        if (reason === null) return;
        const res = await ApiClient.rejectPaymentOrder(order.id, reason);
        setOrders((prev) => prev.map((item) => (item.id === order.id ? res.order : item)));
        setMessage({
          kind: 'ok',
          text: order.status === 'provisional' || (order.status === 'rejected' && Boolean(order.proof_media_id) && !order.reversed_at)
            ? `${order.order_ref} cancelled; its provisional coins were reversed${order.interval !== 'one_time' ? ' and its subscription was cancelled' : ''}.`
            : `${order.order_ref} rejected.`,
        });
      }
      await load();
    } catch (err) {
      setMessage({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Action failed.',
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section id="payment-orders" className="glass-panel p-4 sm:p-5 scroll-mt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-bold flex items-center gap-2">
          <BadgeCheck size={17} className="text-primary shrink-0" />
          Payment orders
        </h2>
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_FILTERS.map((filter) => (
            <button
              key={filter.value || 'all'}
              onClick={() => {
                setStatus(filter.value);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs transition ${
                status === filter.value
                  ? 'bg-primary/25 text-white border border-primary/40'
                  : 'border border-white/10 text-white/55 hover:text-white hover:bg-white/5'
              }`}
            >
              {filter.label}
            </button>
          ))}
          <button
            onClick={() => void load()}
            className="p-2 rounded-xl text-white/45 hover:text-white hover:bg-white/10 transition"
            title="Refresh"
            aria-label="Refresh orders"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {message && (
        <div
          className={`mt-4 px-4 py-3 rounded-xl text-sm flex items-start gap-2 ${
            message.kind === 'ok'
              ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-200'
              : 'bg-red-500/10 border border-red-500/30 text-red-200'
          }`}
        >
          {message.kind === 'ok' ? (
            <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
          ) : (
            <XCircle size={15} className="mt-0.5 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      <div className="mt-4 hidden lg:block overflow-x-auto">
        <table className="w-full text-sm min-w-[900px]">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-[0.16em] text-white/40 border-b border-white/10">
              <th className="py-2 pr-3 font-normal">Order</th>
              <th className="py-2 pr-3 font-normal">Customer</th>
              <th className="py-2 pr-3 font-normal">Package</th>
              <th className="py-2 pr-3 font-normal">Amount</th>
              <th className="py-2 pr-3 font-normal">Screenshot</th>
              <th className="py-2 pr-3 font-normal">UTR</th>
              <th className="py-2 pr-3 font-normal">Status</th>
              <th className="py-2 pr-3 font-normal">Created</th>
              <th className="py-2 pr-3 font-normal text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {loading ? (
              <tr>
                <td colSpan={9} className="py-8 text-center text-white/40">
                  Loading…
                </td>
              </tr>
            ) : orders.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-white/40">
                  No payment orders found.
                </td>
              </tr>
            ) : (
              orders.map((order) => (
                <tr key={order.id} className="align-top">
                  <td className="py-3 pr-3">
                    <p className="font-mono text-xs text-white/80">{order.order_ref}</p>
                    <p className="text-[11px] text-white/40">{formatCoins(order.coins)} coins</p>
                  </td>
                  <td className="py-3 pr-3 text-xs text-white/65 max-w-[170px] truncate">
                    {order.user_email || order.user_id}
                  </td>
                  <td className="py-3 pr-3 text-xs text-white/65">{order.plan_name}</td>
                  <td className="py-3 pr-3 font-semibold tabular-nums whitespace-nowrap">
                    {formatPrice(order.amount_cents, order.currency)}
                  </td>
                  <td className="py-3 pr-3">
                    {order.proof_url ? (
                      <a href={order.proof_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-xs text-primary hover:text-white transition">
                        <img src={order.proof_url} alt={`Payment proof for ${order.order_ref}`} className="w-12 h-12 object-cover rounded-lg border border-white/15" />
                        View
                      </a>
                    ) : <span className="text-xs text-white/35">Not uploaded</span>}
                  </td>
                  <td className="py-3 pr-3 font-mono text-xs text-white/70">
                    {order.utr || order.reject_reason ? (
                      <>
                        {order.utr || <span className="text-white/35">—</span>}
                        {order.reject_reason && (
                          <span className="block text-[11px] text-red-300/80 max-w-[160px] truncate">
                            {order.reject_reason}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-white/35">not submitted</span>
                    )}
                  </td>
                  <td className="py-3 pr-3">
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full border ${STATUS_STYLES[order.status] || ''}`}
                    >
                      {STATUS_LABELS[order.status] || order.status}
                    </span>
                    {order.credited_at && (
                      <span className="block text-[10px] text-emerald-300/80 mt-1">credited</span>
                    )}
                  </td>
                  <td className="py-3 pr-3 text-[11px] text-white/45 whitespace-nowrap">
                    {formatDateTime(order.created_at)}
                  </td>
                  <td className="py-3 pr-3 text-right">
                    <OrderActions order={order} busy={busyId === order.id} onAct={act} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile / tablet cards */}
      <div className="mt-4 lg:hidden">
        {loading ? (
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] py-8 text-center text-sm text-white/40">
            Loading…
          </div>
        ) : orders.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] py-8 text-center text-sm text-white/40">
            No payment orders found.
          </div>
        ) : (
          <ul className="space-y-3">
            {orders.map((order) => (
              <li key={order.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-xs text-white/80 break-all">{order.order_ref}</p>
                    <p className="mt-0.5 text-[11px] text-white/40">
                      {formatCoins(order.coins)} coins · {order.plan_name}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 text-[11px] px-2 py-0.5 rounded-full border ${STATUS_STYLES[order.status] || ''}`}
                  >
                    {STATUS_LABELS[order.status] || order.status}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className="font-semibold tabular-nums">
                    {formatPrice(order.amount_cents, order.currency)}
                  </span>
                  <span className="text-white/45">{formatDateTime(order.created_at)}</span>
                  {order.credited_at && (
                    <span className="text-[10px] text-emerald-300/80">credited</span>
                  )}
                </div>

                <div className="rounded-xl border border-white/5 bg-black/20 px-3 py-2">
                  <p className="text-[10px] uppercase tracking-[0.16em] text-white/35">Customer</p>
                  <p className="mt-0.5 text-xs text-white/70 break-all">
                    {order.user_email || order.user_id}
                  </p>
                </div>

                {order.proof_url && (
                  <a href={order.proof_url} target="_blank" rel="noreferrer" className="block rounded-xl border border-white/10 bg-black/20 p-2 hover:border-primary/40 transition">
                    <span className="block text-[10px] uppercase tracking-[0.16em] text-white/35 mb-2">Payment screenshot</span>
                    <img src={order.proof_url} alt={`Payment proof for ${order.order_ref}`} className="max-h-64 w-full object-contain rounded-lg bg-black/30" />
                  </a>
                )}

                <div className="rounded-xl border border-white/5 bg-black/20 px-3 py-2">
                  <p className="text-[10px] uppercase tracking-[0.16em] text-white/35">UTR</p>
                  {order.utr ? (
                    <p className="mt-0.5 font-mono text-xs text-white/75 break-all">{order.utr}</p>
                  ) : (
                    <p className="mt-0.5 text-xs text-white/35">not submitted</p>
                  )}
                  {order.reject_reason && (
                    <p className="mt-1 text-[11px] text-red-300/80 break-words">{order.reject_reason}</p>
                  )}
                </div>

                {(order.status === 'pending' ||
                  order.status === 'provisional' ||
                  order.status === 'expired' ||
                  (order.status === 'verified' && !order.credited_at) ||
                  (order.status === 'rejected' && Boolean(order.proof_media_id) && Boolean(order.credited_at) && !order.reversed_at)) && (
                  <div className="flex flex-wrap items-center gap-2">
                    <OrderActions order={order} busy={busyId === order.id} onAct={act} size="mobile" />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3 text-xs">
          <button
            onClick={() => setPage((value) => Math.max(1, value - 1))}
            disabled={page <= 1}
            className="px-3 py-1.5 rounded-xl border border-white/15 text-white/70 disabled:opacity-40 hover:border-primary/50 transition"
          >
            Previous
          </button>
          <span className="text-white/45">
            Page {page} of {totalPages}
          </span>
          <button
            onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
            disabled={page >= totalPages}
            className="px-3 py-1.5 rounded-xl border border-white/15 text-white/70 disabled:opacity-40 hover:border-primary/50 transition"
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}

function OrderActions({
  order,
  busy,
  onAct,
  size = 'table',
}: {
  order: PaymentOrder;
  busy: boolean;
  onAct: (order: PaymentOrder, action: 'verify' | 'reject' | 'retry') => void | Promise<void>;
  size?: 'table' | 'mobile';
}) {
  const base =
    size === 'mobile'
      ? 'px-3 py-2 rounded-lg text-xs'
      : 'px-2.5 py-1.5 rounded-lg text-[11px]';
  const showVerify = order.status === 'pending' || order.status === 'expired' || order.status === 'provisional';
  const showReject = order.status === 'pending' || order.status === 'provisional';
  const provisional = order.status === 'provisional';
  const showRetryReversal = order.status === 'rejected' && Boolean(order.proof_media_id) && Boolean(order.credited_at) && !order.reversed_at;
  const showRetry = order.status === 'provisional' || (order.status === 'verified' && !order.credited_at);
  return (
    <div className={`inline-flex flex-wrap items-center gap-1.5 ${size === 'table' ? 'justify-end' : ''}`}>
      {showVerify && (
        <>
          <button
            onClick={() => void onAct(order, 'verify')}
            disabled={busy}
            className={`${base} bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 font-semibold hover:bg-emerald-500/25 disabled:opacity-50 transition`}
          >
            {provisional ? 'Confirm payment' : 'Verify'}
          </button>
          {showReject && (
            <button
              onClick={() => void onAct(order, 'reject')}
              disabled={busy}
              className={`${base} bg-red-500/15 border border-red-500/30 text-red-200 font-semibold hover:bg-red-500/25 disabled:opacity-50 transition`}
            >
              {provisional ? 'Cancel & reverse' : 'Reject'}
            </button>
          )}
        </>
      )}
      {showRetry && (
        <button
          onClick={() => void onAct(order, 'retry')}
          disabled={busy}
          className={`${base} bg-amber-500/15 border border-amber-500/30 text-amber-200 font-semibold hover:bg-amber-500/25 disabled:opacity-50 transition`}
        >
          Retry credit
        </button>
      )}
      {showRetryReversal && (
        <button
          onClick={() => void onAct(order, 'reject')}
          disabled={busy}
          className={`${base} bg-red-500/15 border border-red-500/30 text-red-200 font-semibold hover:bg-red-500/25 disabled:opacity-50 transition`}
        >
          Retry reversal
        </button>
      )}
      {busy && <Loader2 size={13} className="animate-spin text-white/50" />}
    </div>
  );
}

const REPORT_REASON_LABELS: Record<string, string> = {
  harassment: 'Harassment',
  sexual_content: 'Sexual content',
  minor_safety: 'Minor safety',
  compensated_dating: 'Compensated dating',
  spam: 'Spam',
  scam: 'Scam / fraud',
  impersonation: 'Impersonation',
  violence: 'Violence / threats',
  other: 'Other',
};

const REPORT_STATUS_FILTERS = [
  { value: '', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
];

function ModerationPanel() {
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [reports, setReports] = useState<SafetyReport[]>([]);
  const [stats, setStats] = useState<{
    open_reports: number;
    banned_users: number;
    suspended_users: number;
    repeat_offender_threshold: number;
  } | null>(null);
  const [pagination, setPagination] = useState<{
    page: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  } | null>(null);
  const [actions, setActions] = useState<ModerationActionEntry[]>([]);
  const [actionsTotal, setActionsTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [choices, setChoices] = useState<Record<string, { action: string; note: string; suspendDays: string }>>({});

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const res = await ApiClient.adminListModerationReports({ status: statusFilter || undefined, page, limit: 10 });
      setReports(res.reports);
      setStats(res.stats);
      setPagination(res.pagination);
    } catch (err: any) {
      setMessage({ kind: 'err', text: err?.message || 'Could not load moderation reports.' });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, page]);

  const loadActions = useCallback(async () => {
    try {
      const res = await ApiClient.adminListModerationActions({ page: 1, limit: 25 });
      setActions(res.actions);
      setActionsTotal(res.pagination.total);
    } catch {
      // Audit log is secondary; the report queue still works.
    }
  }, []);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  useEffect(() => {
    void loadActions();
  }, [loadActions]);

  function choiceFor(report: SafetyReport) {
    return choices[report.id] || { action: 'dismiss', note: '', suspendDays: '7' };
  }

  function updateChoice(reportId: string, patch: Partial<{ action: string; note: string; suspendDays: string }>) {
    setChoices((prev) => ({
      ...prev,
      [reportId]: { ...(prev[reportId] || { action: 'dismiss', note: '', suspendDays: '7' }), ...patch },
    }));
  }

  async function resolveReport(report: SafetyReport) {
    const choice = choiceFor(report);
    setBusyId(report.id);
    setMessage(null);
    try {
      const res = await ApiClient.adminResolveReport(report.id, {
        action: choice.action as 'dismiss' | 'remove_content' | 'warn' | 'suspend' | 'ban',
        note: choice.note.trim() || null,
        suspendDays: choice.action === 'suspend' ? Math.max(1, Number(choice.suspendDays) || 7) : null,
      });
      setMessage({
        kind: 'ok',
        text: `Report ${res.report.status}.${res.removal ? ` ${res.removal}` : ''} Moderation action recorded in the audit log.`,
      });
      await Promise.all([loadReports(), loadActions()]);
    } catch (err: any) {
      setMessage({ kind: 'err', text: err?.message || 'Could not resolve this report.' });
    } finally {
      setBusyId(null);
    }
  }

  async function reactivateUser(report: SafetyReport) {
    const userId = report.target_user?.id || report.target_user_id;
    if (!userId) return;
    setBusyId(`reactivate-${report.id}`);
    setMessage(null);
    try {
      await ApiClient.adminSetUserStatus(userId, {
        status: 'active',
        reason: 'Account restored after moderation review',
      });
      setMessage({ kind: 'ok', text: 'Account restored to active. Moderation action recorded in the audit log.' });
      await Promise.all([loadReports(), loadActions()]);
    } catch (err: any) {
      setMessage({ kind: 'err', text: err?.message || 'Could not restore this account.' });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="glass-panel p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-xl font-bold flex items-center gap-2">
            <ShieldCheck size={18} className="text-primary shrink-0" />
            Trust &amp; Safety moderation
          </h2>
          <p className="mt-1 text-xs text-white/45">
            Review user reports, remove violating content, warn, suspend or ban repeat offenders. Every action is
            written to the audit log.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void loadReports();
            void loadActions();
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-1.5 text-xs text-white/70 transition hover:border-white/30 hover:text-white"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {stats && (
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-2xl border border-amber-400/20 bg-amber-400/10 px-3 py-2.5">
            <p className="text-[10px] uppercase tracking-wider text-white/45">Open reports</p>
            <p className="mt-0.5 font-display text-lg font-bold text-amber-200 tabular-nums">{stats.open_reports}</p>
          </div>
          <div className="rounded-2xl border border-red-400/20 bg-red-500/10 px-3 py-2.5">
            <p className="text-[10px] uppercase tracking-wider text-white/45">Banned accounts</p>
            <p className="mt-0.5 font-display text-lg font-bold text-red-200 tabular-nums">{stats.banned_users}</p>
          </div>
          <div className="rounded-2xl border border-orange-400/20 bg-orange-400/10 px-3 py-2.5">
            <p className="text-[10px] uppercase tracking-wider text-white/45">Suspended</p>
            <p className="mt-0.5 font-display text-lg font-bold text-orange-200 tabular-nums">{stats.suspended_users}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
            <p className="text-[10px] uppercase tracking-wider text-white/45">Repeat offender flag</p>
            <p className="mt-0.5 font-display text-lg font-bold text-white/85 tabular-nums">
              ≥ {stats.repeat_offender_threshold} strikes
            </p>
          </div>
        </div>
      )}

      {message && (
        <div
          role="status"
          className={`mt-4 rounded-xl border px-3.5 py-2.5 text-sm ${
            message.kind === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
              : 'border-red-500/30 bg-red-500/10 text-red-200'
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-1.5">
        {REPORT_STATUS_FILTERS.map((filter) => (
          <button
            key={filter.value}
            type="button"
            onClick={() => {
              setStatusFilter(filter.value);
              setPage(1);
            }}
            className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
              statusFilter === filter.value
                ? 'border-primary/50 bg-primary/20 text-white'
                : 'border-white/10 bg-white/[0.03] text-white/60 hover:border-white/25 hover:text-white'
            }`}
          >
            {filter.label}
          </button>
        ))}
      </div>

      {loading && reports.length === 0 ? (
        <div className="mt-4 flex items-center justify-center gap-2 py-8 text-sm text-white/50">
          <Loader2 size={16} className="animate-spin" /> Loading reports...
        </div>
      ) : reports.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-white/10 bg-white/[0.02] px-4 py-6 text-center text-sm text-white/45">
          No reports in this queue.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {reports.map((report) => {
            const choice = choiceFor(report);
            const busy = busyId === report.id;
            const status = report.target_user?.account_status;
            return (
              <li key={report.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 sm:p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                        {REPORT_REASON_LABELS[report.reason] || report.reason}
                      </span>
                      <span className="rounded-full border border-white/15 bg-white/[0.04] px-2 py-0.5 text-[11px] text-white/65 capitalize">
                        {report.target_type}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] capitalize ${
                          report.status === 'open'
                            ? 'border-amber-400/30 bg-amber-400/10 text-amber-200'
                            : report.status === 'resolved'
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                              : 'border-white/15 bg-white/[0.04] text-white/55'
                        }`}
                      >
                        {report.status}
                      </span>
                      {report.repeat_offender && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-red-500/40 bg-red-500/15 px-2 py-0.5 text-[11px] font-semibold text-red-200">
                          <AlertTriangle size={11} /> Repeat offender
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-sm font-semibold text-white/90 break-words">
                      Target: {report.target_user?.display_name || report.target_user_id}
                      {report.target_user?.username ? ` (@${report.target_user.username})` : ''}
                      {status ? ` · account ${status}` : ''}
                    </p>
                    <p className="mt-0.5 text-[11px] text-white/45 break-words">
                      Reported by {report.reporter?.display_name || report.reporter_id}
                      {report.reporter?.email ? ` (${report.reporter.email})` : ''} · {formatDateTime(report.created_at)}
                      {report.target_user?.email ? ` · Target email: ${report.target_user.email}` : ''}
                    </p>
                    {typeof report.open_reports === 'number' && (
                      <p className="mt-0.5 text-[11px] text-white/45">
                        Open reports against target: {report.open_reports} · Upheld/actions: {report.upheld_reports ?? 0}
                      </p>
                    )}
                    {report.details && (
                      <p className="mt-2 whitespace-pre-wrap break-words rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-xs leading-relaxed text-white/75">
                        {report.details}
                      </p>
                    )}
                    {report.content_snapshot && (
                      <p className="mt-2 break-words rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-[11px] text-white/50">
                        Content snapshot: {report.content_snapshot}
                      </p>
                    )}
                    <p className="mt-1.5 break-all font-mono text-[10px] text-white/30">
                      {report.target_type} id: {report.target_id}
                    </p>
                  </div>
                  {report.status !== 'open' && (
                    <div className="shrink-0 text-right text-[11px] text-white/45">
                      <p className="capitalize">Action: {report.resolution_action || report.status}</p>
                      {report.resolution_note && <p className="mt-0.5">Note: {report.resolution_note}</p>}
                      {report.reviewed_at && <p className="mt-0.5">{formatDateTime(report.reviewed_at)}</p>}
                    </div>
                  )}
                </div>

                {report.status === 'open' ? (
                  <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-white/10 pt-3">
                    <label className="min-w-[150px] flex-1">
                      <span className="text-[10px] uppercase tracking-wider text-white/45">Action</span>
                      <select
                        value={choice.action}
                        onChange={(event) => updateChoice(report.id, { action: event.target.value })}
                        className="glass-input mt-1 w-full !py-2 text-xs"
                      >
                        <option value="dismiss">Dismiss report</option>
                        <option value="remove_content">Remove content</option>
                        <option value="warn">Warn member</option>
                        <option value="suspend">Suspend member</option>
                        <option value="ban">Ban member</option>
                      </select>
                    </label>
                    {choice.action === 'suspend' && (
                      <label className="w-24">
                        <span className="text-[10px] uppercase tracking-wider text-white/45">Days</span>
                        <input
                          type="number"
                          min={1}
                          max={365}
                          value={choice.suspendDays}
                          onChange={(event) => updateChoice(report.id, { suspendDays: event.target.value })}
                          className="glass-input mt-1 w-full !py-2 text-xs"
                        />
                      </label>
                    )}
                    <label className="min-w-[180px] flex-[2]">
                      <span className="text-[10px] uppercase tracking-wider text-white/45">Moderator note</span>
                      <input
                        type="text"
                        maxLength={500}
                        value={choice.note}
                        onChange={(event) => updateChoice(report.id, { note: event.target.value })}
                        placeholder="Optional note for the audit log"
                        className="glass-input mt-1 w-full !py-2 text-xs"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => void resolveReport(report)}
                      disabled={busy}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-50 ${
                        choice.action === 'ban' || choice.action === 'suspend'
                          ? 'bg-red-500/80 hover:bg-red-500'
                          : 'bg-gradient-to-r from-primary to-accent hover:opacity-95'
                      }`}
                    >
                      {busy && <Loader2 size={12} className="animate-spin" />}
                      {busy ? 'Applying...' : 'Apply action'}
                    </button>
                  </div>
                ) : (
                  status && status !== 'active' && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                      <p className="text-[11px] text-white/45">
                        Target account is currently {status}
                        {report.target_user?.suspended_until
                          ? ` until ${formatDateTime(report.target_user.suspended_until)}`
                          : ''}
                        .
                      </p>
                      <button
                        type="button"
                        onClick={() => void reactivateUser(report)}
                        disabled={busyId === `reactivate-${report.id}`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/20 disabled:opacity-50"
                      >
                        {busyId === `reactivate-${report.id}` ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <CheckCircle2 size={12} />
                        )}
                        Restore account
                      </button>
                    </div>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}

      {pagination && pagination.totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between gap-3 text-xs text-white/55">
          <button
            type="button"
            onClick={() => setPage((value) => Math.max(1, value - 1))}
            disabled={page <= 1 || loading}
            className="rounded-xl border border-white/15 px-3 py-1.5 transition hover:border-white/30 hover:text-white disabled:opacity-40"
          >
            Previous
          </button>
          <span>
            Page {pagination.page} of {pagination.totalPages} · {pagination.total} reports
          </span>
          <button
            type="button"
            onClick={() => setPage((value) => Math.min(pagination.totalPages, value + 1))}
            disabled={!pagination.hasMore || loading}
            className="rounded-xl border border-white/15 px-3 py-1.5 transition hover:border-white/30 hover:text-white disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}

      <div className="mt-6 border-t border-white/10 pt-4">
        <h3 className="font-display text-base font-bold flex items-center gap-2">
          <ClipboardList size={15} className="text-primary" />
          Moderation audit log
          <span className="rounded-full border border-white/15 bg-white/[0.04] px-2 py-0.5 text-[10px] font-normal text-white/50">
            {actionsTotal}
          </span>
        </h3>
        {actions.length === 0 ? (
          <p className="mt-2 text-xs text-white/45">No moderation actions recorded yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-white/5">
            {actions.map((action) => (
              <li key={action.id} className="py-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white/80 capitalize">
                    {action.action.replace(/_/g, ' ')}
                    <span className="ml-1.5 font-normal text-white/45">
                      {action.target_type} {action.target_id}
                    </span>
                  </span>
                  <span className="text-[11px] text-white/40">{formatDateTime(action.created_at)}</span>
                </div>
                <p className="mt-0.5 text-[11px] text-white/45 break-words">
                  Admin: {action.admin_id}
                  {action.reason ? ` · Reason: ${action.reason}` : ''}
                  {action.metadata && typeof action.metadata === 'object' && 'removal' in action.metadata
                    ? ` · ${String((action.metadata as any).removal)}`
                    : ''}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
