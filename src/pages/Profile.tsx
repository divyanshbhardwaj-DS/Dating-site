import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Compass,
  Copy,
  Gift,
  Heart,
  Layers,
  Link2,
  Loader2,
  LogOut,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
  UserCheck,
  UserPlus,
  UserRound,
  Users,
  X,
  Flag,
  ShieldOff,
} from 'lucide-react';
import {
  ApiClient,
  type GiftBoxResponse,
  type PaginationMeta,
  type Post,
  type PublicUser,
} from '../api/client';
import { useAuth } from '../auth/useAuth';
import ConnectionsModal from '../components/ConnectionsModal';
import PostComposer from '../components/PostComposer';
import PostViewer from '../components/PostViewer';
import SendGiftModal from '../components/SendGiftModal';
import UserAvatar from '../components/UserAvatar';
import { SafetyDialog } from '../components/SafetyMenu';
import {
  formatDistance,
  memberSince,
  simulatedDistanceKm,
} from '../lib/discovery';
import { formatCoins, genderLabel } from '../lib/format';

const POSTS_PAGE_SIZE = 12;

function prettyWebsite(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

function ProfileSkeleton() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-5 sm:px-6 sm:pt-7">
      <div className="h-9 w-24 animate-pulse rounded-full bg-white/[0.05]" />
      <div className="mt-4 overflow-hidden rounded-[28px] border border-white/10 bg-surface-dark/60">
        <div className="h-40 animate-pulse bg-white/[0.05] sm:h-56 lg:h-64" />
        <div className="px-4 pb-6 sm:px-7">
          <div className="-mt-14 flex flex-col gap-4 sm:-mt-20 sm:flex-row sm:items-end">
            <div className="h-28 w-28 shrink-0 animate-pulse rounded-full border-4 border-surface-dark bg-white/[0.08] sm:h-36 sm:w-36" />
            <div className="flex-1 space-y-3 sm:pb-2">
              <div className="h-7 w-1/2 max-w-xs animate-pulse rounded-lg bg-white/[0.07]" />
              <div className="h-4 w-1/3 max-w-[160px] animate-pulse rounded bg-white/[0.05]" />
            </div>
          </div>
          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            <div className="space-y-2.5">
              <div className="h-4 w-full animate-pulse rounded bg-white/[0.05]" />
              <div className="h-4 w-4/5 animate-pulse rounded bg-white/[0.05]" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-white/[0.04]" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              {Array.from({ length: 3 }).map((_, index) => (
                <div key={index} className="h-20 animate-pulse rounded-2xl bg-white/[0.04]" />
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="mt-7 flex items-center gap-2">
        <div className="h-6 w-20 animate-pulse rounded-lg bg-white/[0.06]" />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2.5">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="aspect-square animate-pulse rounded-xl border border-white/5 bg-white/[0.04] sm:rounded-2xl"
          />
        ))}
      </div>
    </div>
  );
}

export default function Profile() {
  const { userId = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { profile: me, logout, deleteAccount } = useAuth();

  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [posts, setPosts] = useState<Post[]>([]);
  const [postPagination, setPostPagination] = useState<PaginationMeta | null>(null);
  const [postsLoading, setPostsLoading] = useState(true);
  const [postsError, setPostsError] = useState<string | null>(null);
  const [loadingMorePosts, setLoadingMorePosts] = useState(false);

  const [startingChat, setStartingChat] = useState(false);
  const [followPending, setFollowPending] = useState(false);
  const [followError, setFollowError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [safetyStep, setSafetyStep] = useState<'report' | 'block' | null>(null);
  const [connectionsType, setConnectionsType] = useState<'followers' | 'following' | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [sendGiftOpen, setSendGiftOpen] = useState(false);
  const [giftBox, setGiftBox] = useState<GiftBoxResponse | null>(null);
  const [giftBoxLoading, setGiftBoxLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(
    typeof (location.state as any)?.toast === 'string' ? (location.state as any).toast : null
  );

  const menuRef = useRef<HTMLDivElement | null>(null);
  const gridSentinelRef = useRef<HTMLDivElement | null>(null);
  const gridTopRef = useRef<HTMLDivElement | null>(null);

  const isSelf = Boolean(user?.is_self || (me?.id && me.id === userId));
  const selectedPost = useMemo(
    () => posts.find((post) => post.id === selectedPostId) || null,
    [posts, selectedPostId]
  );

  // Real Gift Box preview for the signed-in member's own profile.
  useEffect(() => {
    if (!user || !isSelf) {
      setGiftBox(null);
      setGiftBoxLoading(false);
      return;
    }
    let active = true;
    setGiftBoxLoading(true);
    ApiClient.getGiftBox()
      .then((result) => {
        if (active) setGiftBox(result);
      })
      .catch(() => {
        if (active) setGiftBox(null);
      })
      .finally(() => {
        if (active) setGiftBoxLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, isSelf]);

  // Load the public profile, then its first page of real posts.
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setUser(null);
    setPosts([]);
    setPostPagination(null);
    setPostsError(null);
    setPostsLoading(true);
    setFollowError(null);
    setSelectedPostId(null);
    setConnectionsType(null);
    setComposerOpen(false);
    setMenuOpen(false);
    setSendGiftOpen(false);

    if (!userId) {
      setError('This profile link is incomplete.');
      setLoading(false);
      setPostsLoading(false);
      return;
    }

    (async () => {
      try {
        const result = await ApiClient.getUser(userId);
        if (!active) return;
        setUser(result.user);
        setLoading(false);
        try {
          const postsResult = await ApiClient.getUserPosts(userId, 1, POSTS_PAGE_SIZE);
          if (!active) return;
          setPosts(postsResult.posts);
          setPostPagination(postsResult.pagination);
        } catch (err: any) {
          if (!active) return;
          setPostsError(err?.message || 'Could not load posts.');
        } finally {
          if (active) setPostsLoading(false);
        }
      } catch (err: any) {
        if (!active) return;
        setError(err?.message || 'This profile could not be loaded.');
        setLoading(false);
        setPostsLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [userId]);

  // Toast from the edit page or in-page actions.
  useEffect(() => {
    const incoming = (location.state as any)?.toast;
    if (typeof incoming === 'string' && incoming) setToast(incoming);
  }, [location.state]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Close three-dot menu on outside click / Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const loadPosts = useCallback(async () => {
    if (!userId) return;
    setPostsLoading(true);
    setPostsError(null);
    try {
      const result = await ApiClient.getUserPosts(userId, 1, POSTS_PAGE_SIZE);
      setPosts(result.posts);
      setPostPagination(result.pagination);
    } catch (err: any) {
      setPostsError(err?.message || 'Could not load posts.');
    } finally {
      setPostsLoading(false);
    }
  }, [userId]);

  const loadMorePosts = useCallback(async () => {
    if (!postPagination?.hasMore || loadingMorePosts) return;
    setLoadingMorePosts(true);
    setPostsError(null);
    try {
      const result = await ApiClient.getUserPosts(
        userId,
        postPagination.page + 1,
        postPagination.limit
      );
      setPosts((previous) => {
        const known = new Set(previous.map((post) => post.id));
        return [...previous, ...result.posts.filter((post) => !known.has(post.id))];
      });
      setPostPagination(result.pagination);
    } catch (err: any) {
      setPostsError(err?.message || 'Could not load more posts.');
    } finally {
      setLoadingMorePosts(false);
    }
  }, [loadingMorePosts, postPagination, userId]);

  // Infinite scroll when the sentinel below the grid becomes visible.
  useEffect(() => {
    const node = gridSentinelRef.current;
    if (!node || !postPagination?.hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void loadMorePosts();
      },
      { rootMargin: '240px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [loadMorePosts, postPagination?.hasMore, posts.length]);

  async function handleMessage() {
    if (!user || isSelf) return;
    setStartingChat(true);
    setFollowError(null);
    try {
      const result = await ApiClient.startConversation(user.id);
      navigate(`/chat/${result.conversation.id}`);
    } catch (err: any) {
      setFollowError(err?.message || 'Could not start a chat with this member.');
      setStartingChat(false);
    }
  }

  async function handleToggleFollow() {
    if (!user || isSelf || followPending) return;
    setFollowError(null);
    setMenuOpen(false);
    setFollowPending(true);
    const previous = user;
    const baseStats = {
      posts: previous.stats?.posts || 0,
      followers: previous.stats?.followers || 0,
      following: previous.stats?.following || 0,
    };
    const optimistic: PublicUser = {
      ...previous,
      is_following: !previous.is_following,
      stats: {
        ...baseStats,
        followers: Math.max(0, baseStats.followers + (previous.is_following ? -1 : 1)),
      },
    };
    setUser(optimistic);
    try {
      const result = previous.is_following
        ? await ApiClient.unfollowUser(previous.id)
        : await ApiClient.followUser(previous.id);
      setUser((current) =>
        current && current.id === previous.id
          ? {
              ...current,
              is_following: result.following,
              stats: {
                posts: current.stats?.posts || 0,
                followers: result.followers_count,
                following: current.stats?.following || 0,
              },
            }
          : current
      );
    } catch (err: any) {
      setUser(previous);
      setFollowError(err?.message || 'Could not update follow status.');
    } finally {
      setFollowPending(false);
    }
  }

  async function handleCopyLink() {
    if (!user) return;
    setMenuOpen(false);
    const link = `${window.location.origin}/profile/${user.id}`;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      const input = document.createElement('textarea');
      input.value = link;
      input.setAttribute('readonly', '');
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
      document.body.removeChild(input);
    }
    setToast(
      copied ? 'Profile link copied.' : 'Could not copy the profile link in this browser.'
    );
  }

  const handlePostCreated = useCallback((post: Post) => {
    setPosts((previous) => {
      const known = new Set(previous.map((item) => item.id));
      return known.has(post.id) ? previous : [post, ...previous];
    });
    setPostPagination((previous) =>
      previous
        ? { ...previous, total: previous.total + 1 }
        : { page: 1, limit: POSTS_PAGE_SIZE, total: 1, hasMore: false, totalPages: 1 }
    );
    setPostsError(null);
    setComposerOpen(false);
    setUser((previous) =>
      previous
        ? {
            ...previous,
            stats: {
              posts: (previous.stats?.posts || 0) + 1,
              followers: previous.stats?.followers || 0,
              following: previous.stats?.following || 0,
            },
          }
        : previous
    );
    setToast('Post shared.');
  }, []);

  const handlePostUpdated = useCallback((updated: Post) => {
    setPosts((previous) =>
      previous.map((post) => (post.id === updated.id ? updated : post))
    );
  }, []);

  const handlePostDeleted = useCallback((postId: string) => {
    setPosts((previous) => previous.filter((post) => post.id !== postId));
    setPostPagination((previous) =>
      previous ? { ...previous, total: Math.max(0, previous.total - 1) } : previous
    );
    setUser((previous) =>
      previous
        ? {
            ...previous,
            stats: {
              posts: Math.max(0, (previous.stats?.posts || 0) - 1),
              followers: previous.stats?.followers || 0,
              following: previous.stats?.following || 0,
            },
          }
        : previous
    );
    setSelectedPostId(null);
    setToast('Post deleted.');
  }, []);

  async function handleLogout() {
    if (signingOut) return;
    setMenuOpen(false);
    setAccountError(null);
    setSigningOut(true);
    await logout();
    navigate('/login', { replace: true });
  }

  async function handleDeleteAccount() {
    if (deletingAccount) return;
    setMenuOpen(false);
    setAccountError(null);
    const confirmed = window.confirm(
      'Permanently delete your Mingloo account? This removes your profile, photos, posts, chats, coins, purchases and subscriptions and cannot be undone.'
    );
    if (!confirmed) return;
    setDeletingAccount(true);
    try {
      await deleteAccount();
      navigate('/login', { replace: true });
    } catch (err: any) {
      setAccountError(err?.message || 'Could not delete your account. Please try again.');
      setDeletingAccount(false);
    }
  }

  function goBack() {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/home', { replace: true });
    }
  }

  if (loading) return <ProfileSkeleton />;

  if (error || !user) {
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-lg flex-col items-center justify-center px-4 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04]">
          <UserRound size={24} className="text-white/50" />
        </div>
        <h1 className="font-display text-2xl font-bold">Profile unavailable</h1>
        <p className="mt-2 text-sm text-white/55">
          {error || 'This member may have deleted their account.'}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={goBack}
            className="rounded-full border border-white/15 px-5 py-2.5 text-sm font-medium text-white/75 hover:border-white/30"
          >
            Go back
          </button>
          <Link
            to="/home"
            className="rounded-full bg-gradient-to-r from-primary to-accent px-5 py-2.5 text-sm font-semibold"
          >
            Back to discover
          </Link>
        </div>
      </div>
    );
  }

  const stats = user.stats || { posts: 0, followers: 0, following: 0 };
  const distance = simulatedDistanceKm(user.id);
  const since = memberSince(user.created_at);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-4 sm:px-6 sm:pt-6">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={goBack}
          className="m-btn-secondary !min-h-[38px] !px-4 text-xs"
        >
          <ArrowLeft size={15} />
          Back
        </button>
        {isSelf && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary">
            <ShieldCheck size={13} /> Your profile
          </span>
        )}
      </div>

      {/* Profile header */}
      <section className="profile-hero-card m-card mt-4 !p-0 overflow-hidden !rounded-[20px]">
        <div className="profile-cover relative h-40 w-full overflow-hidden bg-gradient-to-br from-primary/40 via-fuchsia-500/20 to-accent/35 sm:h-56 lg:h-64">
          {user.cover_url ? (
            <img
              src={user.cover_url}
              alt={`${user.display_name}'s cover`}
              className="h-full w-full object-cover"
            />
          ) : (
            <>
              <span className="pointer-events-none absolute -left-10 top-0 h-56 w-56 rounded-full bg-primary/35 blur-3xl" />
              <span className="pointer-events-none absolute right-0 top-4 h-48 w-48 rounded-full bg-accent/30 blur-3xl" />
              <span className="pointer-events-none absolute bottom-0 left-1/3 h-40 w-64 rounded-full bg-sky-500/20 blur-3xl" />
            </>
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[rgba(39,20,59,0.35)] via-transparent to-transparent" />
        </div>

        <div className="relative px-4 pb-5 sm:px-7 sm:pb-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="-mt-14 flex min-w-0 flex-col gap-3 sm:-mt-20 sm:flex-row sm:items-end sm:gap-5">
              <div className="relative shrink-0">
                <UserAvatar
                  name={user.display_name}
                  avatarUrl={user.avatar_url}
                  seed={user.id}
                  size="2xl"
                  className="shadow-xl ring-4 ring-[var(--m-card-bg)]"
                />
                {user.verified && (
                  <span
                    className="absolute bottom-1 right-1 rounded-full bg-[var(--m-card-bg)] p-1.5"
                    title="Verified member"
                  >
                    <BadgeCheck size={22} className="text-sky-400" />
                  </span>
                )}
              </div>
              <div className="min-w-0 sm:pb-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="m-profile-name break-words">
                    {user.display_name}
                  </h1>
                  {user.verified && (
                    <BadgeCheck
                      size={19}
                      className="shrink-0 text-sky-400"
                      aria-label="Verified account"
                    />
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px]">
                  <span className="inline-flex items-center gap-1 font-medium text-[#FFB900]">
                    <Star size={13} className="fill-[#FFB900] text-[#FFB900]" />
                    {typeof user.rating === 'number'
                      ? `${user.rating.toFixed(1)}${user.rating_count ? ` (${user.rating_count})` : ''}`
                      : 'No ratings yet'}
                  </span>
                  {user.is_online ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#19C878]">
                      <span className="m-online-dot m-online-dot-pulse" />
                      Online
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-[var(--m-text-secondary)]">
                      <span className="inline-block h-2 w-2 rounded-full bg-[#A9A2B1]" />
                      Offline
                    </span>
                  )}
                </div>
                <p className="m-body-secondary mt-1 text-[12px]">
                  @{user.username || 'member'}
                </p>
              </div>
            </div>

            <div ref={menuRef} className={`relative ${isSelf ? 'grid w-full grid-cols-2 sm:flex sm:w-auto' : 'flex w-full sm:w-auto'} flex-wrap items-center gap-2 sm:justify-end`}>
              {isSelf ? (
                <>
                  <Link
                    to="/profile/edit"
                    className="m-btn-secondary min-w-0 whitespace-nowrap !px-4"
                  >
                    <Pencil size={15} />
                    Edit profile
                  </Link>
                  <button
                    type="button"
                    onClick={() => setComposerOpen(true)}
                    className="m-btn-primary min-w-0 whitespace-nowrap !px-4"
                  >
                    <Plus size={16} />
                    New post
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    disabled={signingOut || deletingAccount}
                    className="m-btn-secondary min-w-0 whitespace-nowrap !px-4"
                  >
                    {signingOut ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <LogOut size={15} />
                    )}
                    {signingOut ? 'Logging out...' : 'Logout'}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void handleToggleFollow()}
                    disabled={followPending}
                    aria-pressed={Boolean(user.is_following)}
                    className={`min-w-0 flex-1 whitespace-nowrap !px-4 sm:min-w-[104px] sm:flex-none ${
                      user.is_following ? 'm-btn-secondary' : 'm-btn-primary'
                    }`}
                  >
                    {followPending ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : user.is_following ? (
                      <UserCheck size={15} />
                    ) : (
                      <UserPlus size={15} />
                    )}
                    {user.is_following ? 'Following' : 'Follow'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleMessage()}
                    disabled={startingChat}
                    className="m-btn-secondary min-w-0 flex-1 whitespace-nowrap !px-4 sm:flex-none"
                  >
                    {startingChat ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <MessageCircle size={15} />
                    )}
                    {startingChat ? 'Opening...' : 'Message'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSendGiftOpen(true)}
                    className="m-btn-secondary min-w-0 flex-1 whitespace-nowrap !px-4 sm:flex-none"
                    title={`Send a gift to ${user.display_name}`}
                  >
                    <Gift size={15} />
                    Send Gift
                  </button>
                </>
              )}

              <div className="relative flex shrink-0 items-center justify-center sm:justify-start">
                <button
                  type="button"
                  onClick={() => setMenuOpen((open) => !open)}
                  aria-label="More profile actions"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  className="m-icon-btn h-10 w-10"
                >
                  <MoreHorizontal size={18} />
                </button>
                {menuOpen && (
                  <div
                    role="menu"
                    className="app-popover absolute right-0 top-full z-40 mt-2 max-h-[min(62dvh,24rem)] w-56 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl border border-white/10 bg-surface-dark p-1.5 shadow-2xl"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleCopyLink()}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm text-white/75 transition hover:bg-white/[0.06] hover:text-white"
                    >
                      <Copy size={15} /> Copy profile link
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        setConnectionsType('followers');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm text-white/75 transition hover:bg-white/[0.06] hover:text-white"
                    >
                      <Users size={15} /> View followers
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        setConnectionsType('following');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm text-white/75 transition hover:bg-white/[0.06] hover:text-white"
                    >
                      <UserRound size={15} /> View following
                    </button>
                    {isSelf && (
                      <>
                        <div className="my-1.5 border-t border-white/10" />
                        <Link
                          to="/profile/edit"
                          role="menuitem"
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm text-white/75 transition hover:bg-white/[0.06] hover:text-white"
                        >
                          <Pencil size={15} /> Edit profile
                        </Link>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenuOpen(false);
                            setComposerOpen(true);
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm text-white/75 transition hover:bg-white/[0.06] hover:text-white"
                        >
                          <Plus size={15} /> Create a post
                        </button>
                        <div className="my-1.5 border-t border-white/10" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => void handleLogout()}
                          disabled={signingOut || deletingAccount}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm text-white/75 transition hover:bg-white/[0.06] hover:text-white disabled:opacity-55"
                        >
                          <LogOut size={15} /> Logout
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => void handleDeleteAccount()}
                          disabled={deletingAccount || signingOut}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm text-red-300 transition hover:bg-red-500/10 disabled:opacity-55"
                        >
                          {deletingAccount ? (
                            <Loader2 size={15} className="animate-spin" />
                          ) : (
                            <Trash2 size={15} />
                          )}
                          {deletingAccount ? 'Deleting account...' : 'Delete account permanently'}
                        </button>
                      </>
                    )}
                    {!isSelf && (
                      <>
                        <div className="my-1.5 border-t border-white/10" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenuOpen(false);
                            void handleMessage();
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm text-white/75 transition hover:bg-white/[0.06] hover:text-white"
                        >
                          <MessageCircle size={15} /> Send a message
                        </button>
                        <div className="my-1.5 border-t border-white/10" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenuOpen(false);
                            setSafetyStep('report');
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm text-white/75 transition hover:bg-white/[0.06] hover:text-white"
                        >
                          <Flag size={15} className="text-amber-300" /> Report profile
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenuOpen(false);
                            setSafetyStep('block');
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm text-red-300 transition hover:bg-red-500/10"
                        >
                          <ShieldOff size={15} /> Block member
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {followError && (
            <div
              role="alert"
              className="mt-4 flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-200"
            >
              <AlertCircle size={15} className="shrink-0" />
              {followError}
            </div>
          )}
          {accountError && (
            <div
              role="alert"
              className="mt-4 flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-200"
            >
              <AlertCircle size={15} className="shrink-0" />
              {accountError}
            </div>
          )}

          {/* Bio, info, and real stats */}
          <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-start">
            <div className="min-w-0 space-y-3.5">
              {user.bio ? (
                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-white/80">
                  {user.bio}
                </p>
              ) : (
                <p className="text-sm italic text-white/35">
                  {isSelf
                    ? 'No bio yet. Add a few words about yourself in Edit profile.'
                    : 'No bio yet.'}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-white/55">
                {user.location && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin size={15} className="text-accent/80" />
                    {user.location}
                  </span>
                )}
                {typeof user.age === 'number' && (
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays size={15} className="text-white/40" />
                    {user.age} years old
                  </span>
                )}
                {user.gender && (
                  <span className="inline-flex items-center gap-1.5">
                    <UserRound size={15} className="text-white/40" />
                    {genderLabel(user.gender)}
                  </span>
                )}
                {since && (
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays size={15} className="text-white/40" />
                    Member since {since}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 text-white/50">
                  <Compass size={15} className="text-primary/80" />
                  {formatDistance(distance)}
                </span>
              </div>

              {user.website && (
                <a
                  href={user.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex max-w-full items-center gap-1.5 text-sm font-medium text-primary transition hover:underline"
                >
                  <Link2 size={15} className="shrink-0" />
                  <span className="truncate">{prettyWebsite(user.website)}</span>
                </a>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[color:var(--m-card-border)] bg-[var(--m-lavender)] p-2.5 sm:gap-3 sm:p-3.5">
              <button
                type="button"
                onClick={() =>
                  gridTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
                className="rounded-xl px-1 py-2 text-center transition hover:bg-white/[0.05]"
                aria-label={`${stats.posts} posts`}
              >
                <span className="block text-[19px] font-bold leading-tight text-[var(--m-text-heading)]">
                  {stats.posts}
                </span>
                <span className="mt-0.5 block text-[11px] text-[var(--m-text-secondary)]">
                  Posts
                </span>
              </button>
              <button
                type="button"
                onClick={() => setConnectionsType('followers')}
                className="rounded-xl px-1 py-2 text-center transition hover:bg-white/[0.05]"
                aria-label={`${stats.followers} followers. Open followers list.`}
              >
                <span className="block text-[19px] font-bold leading-tight text-[var(--m-text-heading)]">
                  {stats.followers}
                </span>
                <span className="mt-0.5 block text-[11px] text-[var(--m-text-secondary)]">
                  Followers
                </span>
              </button>
              <button
                type="button"
                onClick={() => setConnectionsType('following')}
                className="rounded-xl px-1 py-2 text-center transition hover:bg-white/[0.05]"
                aria-label={`${stats.following} following. Open following list.`}
              >
                <span className="block text-[19px] font-bold leading-tight text-[var(--m-text-heading)]">
                  {stats.following}
                </span>
                <span className="mt-0.5 block text-[11px] text-[var(--m-text-secondary)]">
                  Following
                </span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* My Gift Box preview (own profile only, backed by real received gifts) */}
      {isSelf && (
        <section className="m-card mt-4" aria-label="My Gift Box">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F5EAFE] text-[#852BEA]" aria-hidden="true">
                <Gift size={16} />
              </span>
              <div className="min-w-0">
                <h2 className="m-section-title text-[15px]">My Gift Box</h2>
                <p className="m-body-secondary">
                  {giftBox
                    ? `${formatCoins(giftBox.summary.total_received)} gifts received`
                    : 'Gifts you receive in chat appear here'}
                </p>
              </div>
            </div>
            <Link
              to="/gift-box"
              className="m-link inline-flex shrink-0 items-center gap-1 text-[12px] font-semibold"
            >
              View All
              <ChevronRight size={14} />
            </Link>
          </div>

          {giftBoxLoading ? (
            <div className="mt-3 grid grid-cols-4 gap-2">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="h-[78px] animate-pulse rounded-2xl bg-[var(--m-lavender)]" />
              ))}
            </div>
          ) : giftBox && giftBox.gifts.length > 0 ? (
            <>
              <div className="mt-3 grid grid-cols-4 gap-2">
                {giftBox.gifts.slice(0, 4).map((gift) => (
                  <div
                    key={`${gift.gift_id}-${gift.name}`}
                    className="flex min-w-0 flex-col items-center rounded-2xl border border-[color:var(--m-card-border)] bg-[#FFFCFF] px-1.5 py-2.5 text-center"
                  >
                    <span className="emoji text-[26px] leading-none" aria-hidden="true">{gift.emoji}</span>
                    <span className="m-body-secondary mt-1.5 w-full truncate text-[10px] text-[var(--m-text-primary)]">
                      {gift.name}
                    </span>
                    <span className="mt-0.5 text-[11px] font-semibold text-[#852BEA]">×{gift.count}</span>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#F5EAFE] px-3 py-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#382449]">
                  <Star size={12} className="fill-[#FFB900] text-[#FFB900]" />
                  {typeof giftBox.summary.rating === 'number'
                    ? `${giftBox.summary.rating.toFixed(1)} rating`
                    : 'No ratings yet'}
                </span>
                <Link
                  to="/gift-box?tab=ranking"
                  className="m-link inline-flex items-center gap-1 text-[11px] font-semibold"
                >
                  🏆 Gift Leaderboard
                  <ChevronRight size={13} />
                </Link>
              </div>
            </>
          ) : (
            <div className="mt-3 flex flex-col items-center rounded-2xl border border-dashed border-[color:var(--m-card-border)] px-4 py-5 text-center">
              <span className="text-2xl" aria-hidden="true">🎁</span>
              <p className="m-body-secondary mt-1.5">
                No gifts received yet. Open a chat and send a gift to get started.
              </p>
              <Link to="/chat" className="m-btn-secondary mt-3 !min-h-[36px] !px-4 text-xs">
                Open chats
              </Link>
            </div>
          )}
        </section>
      )}

      {/* Posts gallery */}
      <section className="mt-7" aria-label="Posts">
        <div ref={gridTopRef} className="mb-4 flex scroll-mt-6 items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-primary/25 bg-primary/10">
              <Layers size={15} className="text-primary" />
            </span>
            <h2 className="font-display text-lg font-bold">Posts</h2>
            <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] text-white/45">
              {stats.posts}
            </span>
          </div>
          {isSelf && (
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-white/75 transition hover:border-primary/45 hover:text-white"
            >
              <Plus size={14} /> Create post
            </button>
          )}
        </div>

        {postsError && posts.length > 0 && (
          <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-red-500/25 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
            <span>{postsError}</span>
            <button
              type="button"
              onClick={() => void loadMorePosts()}
              className="shrink-0 underline"
            >
              Retry
            </button>
          </div>
        )}

        {postsLoading ? (
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2.5">
            {Array.from({ length: 6 }).map((_, index) => (
              <div
                key={index}
                className="aspect-square animate-pulse rounded-xl border border-white/5 bg-white/[0.045] sm:rounded-2xl"
              />
            ))}
          </div>
        ) : postsError && posts.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-red-500/20 bg-red-500/[0.06] px-6 py-14 text-center">
            <AlertCircle size={24} className="mb-3 text-red-300" />
            <p className="text-sm font-medium text-white/80">Could not load posts</p>
            <p className="mt-1 max-w-sm text-xs text-white/45">{postsError}</p>
            <button
              type="button"
              onClick={() => void loadPosts()}
              className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-white/80 transition hover:border-white/30"
            >
              <RefreshCw size={13} /> Try again
            </button>
          </div>
        ) : posts.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/12 bg-white/[0.025] px-6 py-16 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
              <Layers size={24} className="text-primary" />
            </div>
            <h3 className="font-display text-lg font-bold">
              {isSelf ? 'Share your first moment' : 'No posts yet'}
            </h3>
            <p className="mt-1.5 max-w-sm text-sm text-white/45">
              {isSelf
                ? 'Photos and videos you post will live here on your profile. Start with a favorite memory or a quick hello.'
                : `${user.display_name} hasn't shared any posts yet. Check back soon or say hello.`}
            </p>
            {isSelf ? (
              <button
                type="button"
                onClick={() => setComposerOpen(true)}
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-primary to-accent px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-primary/20 transition hover:opacity-95"
              >
                <Plus size={16} /> Create your first post
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleMessage()}
                disabled={startingChat}
                className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-5 py-2.5 text-sm font-semibold text-white/85 transition hover:border-primary/45 disabled:opacity-50"
              >
                <MessageCircle size={15} /> Send a message
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2.5">
              {posts.map((post) => {
                const firstMedia = post.media[0] || null;
                return (
                  <button
                    key={post.id}
                    type="button"
                    onClick={() => setSelectedPostId(post.id)}
                    aria-label={`Open post with ${post.likes_count} likes and ${post.comments_count} comments`}
                    className="group relative aspect-square overflow-hidden rounded-xl border border-white/10 bg-black/40 focus-visible:ring-2 focus-visible:ring-primary sm:rounded-2xl"
                  >
                    {firstMedia?.url ? (
                      firstMedia.media_type === 'video' ? (
                        <>
                          <video
                            src={firstMedia.url}
                            muted
                            playsInline
                            preload="metadata"
                            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
                          />
                          <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                            <span className="rounded-full border border-white/25 bg-black/55 p-2.5 backdrop-blur">
                              <Play size={16} className="fill-white text-white" />
                            </span>
                          </span>
                        </>
                      ) : (
                        <img
                          src={firstMedia.url}
                          alt={post.caption || firstMedia.file_name || 'Post media'}
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
                        />
                      )
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-primary/15 to-accent/10 text-[11px] text-white/40">
                        <Layers size={20} />
                        {postsError ? 'Media unavailable' : 'Media available on refresh'}
                      </div>
                    )}

                    {post.media.length > 1 && (
                      <span className="pointer-events-none absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-1 text-[10px] font-semibold text-white backdrop-blur">
                        <Layers size={11} /> {post.media.length}
                      </span>
                    )}

                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center gap-5 bg-black/60 opacity-0 transition duration-300 group-hover:opacity-100 group-focus-visible:opacity-100">
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-white">
                        <Heart size={17} className="fill-white" />
                        {post.likes_count}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-white">
                        <MessageCircle size={17} />
                        {post.comments_count}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div ref={gridSentinelRef} className="flex justify-center py-5">
              {postPagination?.hasMore ? (
                <button
                  type="button"
                  onClick={() => void loadMorePosts()}
                  disabled={loadingMorePosts}
                  className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-5 py-2.5 text-xs font-semibold text-white/75 transition hover:border-primary/45 hover:text-white disabled:opacity-50"
                >
                  {loadingMorePosts && <Loader2 size={14} className="animate-spin" />}
                  {loadingMorePosts ? 'Loading more...' : 'Load more posts'}
                </button>
              ) : posts.length > POSTS_PAGE_SIZE ? (
                <p className="text-[11px] uppercase tracking-wider text-white/25">You&apos;re all caught up</p>
              ) : null}
            </div>
          </>
        )}
      </section>

      {/* Modals */}
      {connectionsType && (
        <ConnectionsModal
          userId={user.id}
          type={connectionsType}
          name={connectionsType === 'followers' ? `People following ${user.display_name}` : `People ${user.display_name} follows`}
          onClose={() => setConnectionsType(null)}
        />
      )}

      {composerOpen && isSelf && (
        <PostComposer onClose={() => setComposerOpen(false)} onCreated={handlePostCreated} />
      )}

      {selectedPostId && (
        <PostViewer
          postId={selectedPostId}
          initialPost={selectedPost}
          onClose={() => setSelectedPostId(null)}
          onPostUpdated={handlePostUpdated}
          onPostDeleted={handlePostDeleted}
        />
      )}

      {!isSelf && (
        <SafetyDialog
          open={safetyStep !== null}
          target={{ userId: user.id, targetType: 'user', targetId: user.id, displayName: user.display_name }}
          initialStep={safetyStep || 'report'}
          onClose={() => setSafetyStep(null)}
          onBlocked={() => navigate('/home', { replace: true })}
        />
      )}

      {!isSelf && sendGiftOpen && (
        <SendGiftModal
          recipient={user}
          onClose={() => setSendGiftOpen(false)}
          onSent={() => setToast(`Gift sent to ${user.display_name}.`)}
        />
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-[95] flex max-w-[92vw] -translate-x-1/2 items-center gap-2.5 rounded-full border border-emerald-500/30 bg-surface-dark/95 px-4 py-2.5 text-sm text-emerald-200 shadow-2xl backdrop-blur"
        >
          <CheckCircle2 size={16} className="shrink-0 text-emerald-400" />
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-1 rounded-full p-1 text-emerald-200/60 transition hover:bg-white/10 hover:text-white"
            aria-label="Dismiss notification"
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
