import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Compass,
  Heart,
  MapPin,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { ApiClient, type PublicUser } from '../api/client';
import { useAuth } from '../auth/useAuth';
import {
  formatDistance,
  initials,
  memberSince,
  profileGradient,
  simulatedDistanceKm,
} from '../lib/discovery';
import { genderLabel } from '../lib/format';

type SwipeDirection = 'like' | 'pass';
type SwipeMap = Record<string, SwipeDirection>;

const SWIPE_STORAGE_PREFIX = 'mingloo_swipes_v1';
const SWIPE_THRESHOLD = 96;
const SWIPE_ANIMATION_MS = 240;

function storageKey(userId: string): string {
  return `${SWIPE_STORAGE_PREFIX}:${userId}`;
}

function loadSwipes(userId: string): SwipeMap {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const result: SwipeMap = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (value === 'like' || value === 'pass') result[id] = value;
    }
    return result;
  } catch {
    return {};
  }
}

function saveSwipes(userId: string, swipes: SwipeMap): void {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(swipes));
  } catch {
    // Storage can be unavailable in private mode; the deck still works for this session.
  }
}

export default function Home() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [swipes, setSwipes] = useState<SwipeMap>(() =>
    profile?.id ? loadSwipes(profile.id) : {}
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastAction, setLastAction] = useState<{ user: PublicUser; direction: SwipeDirection } | null>(
    null
  );
  const [exit, setExit] = useState<{ id: string; direction: SwipeDirection } | null>(null);
  const [pending, setPending] = useState(false);
  const [startingChatId, setStartingChatId] = useState<string | null>(null);
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false });

  const dragStart = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const swipeTimer = useRef<number | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await ApiClient.listUsers();
      setUsers(result.users);
    } catch (err: any) {
      setError(err?.message || 'Could not load people nearby.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    if (profile?.id) setSwipes(loadSwipes(profile.id));
  }, [profile?.id]);

  useEffect(() => {
    return () => {
      if (swipeTimer.current !== null) window.clearTimeout(swipeTimer.current);
    };
  }, []);

  const queue = useMemo(
    () => users.filter((user) => !swipes[user.id]),
    [users, swipes]
  );
  const active = queue[0];

  const commitSwipe = useCallback(
    (direction: SwipeDirection) => {
      if (!active || pending) return;
      const swipedUser = active;
      setPending(true);
      setExit({ id: swipedUser.id, direction });
      swipeTimer.current = window.setTimeout(() => {
        setSwipes((previous) => {
          const next: SwipeMap = { ...previous, [swipedUser.id]: direction };
          if (profile?.id) saveSwipes(profile.id, next);
          return next;
        });
        setLastAction({ user: swipedUser, direction });
        setExit(null);
        setPending(false);
        setDrag({ x: 0, y: 0, active: false });
        swipeTimer.current = null;
      }, SWIPE_ANIMATION_MS);
    },
    [active, pending, profile?.id]
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        commitSwipe('pass');
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        commitSwipe('like');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commitSwipe]);

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!active || pending) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
    setDrag({ x: 0, y: 0, active: true });
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const start = dragStart.current;
    if (!start || start.pointerId !== event.pointerId) return;
    setDrag({
      x: event.clientX - start.x,
      y: event.clientY - start.y,
      active: true,
    });
  }

  function handlePointerEnd(event: React.PointerEvent<HTMLDivElement>) {
    const start = dragStart.current;
    if (!start || start.pointerId !== event.pointerId) return;
    dragStart.current = null;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) >= SWIPE_THRESHOLD) {
      commitSwipe(dx > 0 ? 'like' : 'pass');
    } else {
      setDrag({ x: 0, y: 0, active: false });
    }
  }

  const startChat = useCallback(
    async (user: PublicUser) => {
      setStartingChatId(user.id);
      setError(null);
      try {
        const result = await ApiClient.startConversation(user.id);
        navigate(`/chat/${result.conversation.id}`);
      } catch (err: any) {
        setError(err?.message || 'Could not start a chat with this member.');
      } finally {
        setStartingChatId(null);
      }
    },
    [navigate]
  );

  function resetDeck() {
    if (!profile?.id) return;
    const empty: SwipeMap = {};
    setSwipes(empty);
    saveSwipes(profile.id, empty);
    setLastAction(null);
  }

  const visibleCards = queue.slice(0, 3);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-6 sm:py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-primary/90">
            <Compass size={14} />
            Discover
          </p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl font-extrabold">
            People <span className="gradient-text">near you</span>
          </h1>
          <p className="mt-2 max-w-xl text-sm text-white/55">
            Swipe through Mingloo profiles within 10 km. Distances are simulated for now, so
            everyone appears nearby.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary">
            <MapPin size={13} />
            Within 10 km
          </span>
          <button
            type="button"
            onClick={() => void loadUsers()}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-white/65 transition hover:border-white/25 hover:text-white"
          >
            <RefreshCw size={13} />
            Refresh
          </button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="mt-5 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200"
        >
          {error}
        </div>
      )}

      <div className="mt-6 grid gap-6 md:grid-cols-[minmax(0,1fr)_280px] lg:grid-cols-[minmax(0,1fr)_300px]">
        <section aria-label="Swipe deck" className="min-w-0">
          {loading ? (
            <div className="mx-auto h-[480px] w-full max-w-[400px] animate-pulse rounded-[32px] border border-white/10 bg-white/[0.04] sm:h-[560px]" />
          ) : users.length === 0 ? (
            <div className="glass-panel mx-auto flex min-h-[420px] max-w-[440px] flex-col items-center justify-center p-8 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/25 bg-primary/15">
                <UserRound size={24} className="text-primary" />
              </div>
              <h2 className="font-display text-xl font-bold">No one else has joined yet</h2>
              <p className="mt-2 text-sm text-white/55">
                When another member completes their profile they will appear here.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadUsers()}
                  className="rounded-full bg-gradient-to-r from-primary to-accent px-5 py-2.5 text-sm font-semibold"
                >
                  Check again
                </button>
                {profile && (
                  <Link
                    to={`/profile/${profile.id}`}
                    className="rounded-full border border-white/15 px-5 py-2.5 text-sm font-medium text-white/75 hover:border-white/30"
                  >
                    View my profile
                  </Link>
                )}
              </div>
            </div>
          ) : queue.length === 0 ? (
            <div className="glass-panel mx-auto flex min-h-[420px] max-w-[440px] flex-col items-center justify-center p-8 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-accent/25 bg-accent/15">
                <Sparkles size={24} className="text-accent" />
              </div>
              <h2 className="font-display text-xl font-bold">You&apos;ve seen everyone nearby</h2>
              <p className="mt-2 text-sm text-white/55">
                Start over to revisit profiles, or open your chats to keep a conversation going.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={resetDeck}
                  className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-primary to-accent px-5 py-2.5 text-sm font-semibold"
                >
                  <RotateCcw size={15} />
                  Start over
                </button>
                <Link
                  to="/chat"
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 px-5 py-2.5 text-sm font-medium text-white/75 hover:border-white/30"
                >
                  <MessageCircle size={15} />
                  Open chats
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="relative mx-auto h-[480px] w-full max-w-[400px] select-none sm:h-[560px]">
                {visibleCards
                  .slice()
                  .reverse()
                  .map((user) => {
                    const index = queue.indexOf(user);
                    const isTop = index === 0;
                    const isExiting = exit?.id === user.id;
                    const distance = simulatedDistanceKm(user.id);
                    const dragX = isTop ? drag.x : 0;
                    const dragY = isTop ? drag.y : 0;
                    const transform = isExiting
                      ? `translate3d(${exit.direction === 'like' ? 140 : -140}%, 0, 0) rotate(${
                          exit.direction === 'like' ? 18 : -18
                        }deg)`
                      : isTop
                        ? `translate3d(${dragX}px, ${dragY}px, 0) rotate(${dragX / 20}deg)`
                        : `translate3d(0, ${index * 14}px, 0) scale(${1 - index * 0.045})`;

                    return (
                      <article
                        key={user.id}
                        className={`absolute inset-0 overflow-hidden rounded-[32px] border border-white/12 bg-surface-dark shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)] ${
                          drag.active && isTop
                            ? ''
                            : 'transition-[transform,opacity] duration-300 ease-out'
                        }`}
                        style={{
                          zIndex: 30 - index,
                          transform,
                          opacity: isExiting ? 0 : index === 2 ? 0.55 : 1,
                          pointerEvents: isTop ? 'auto' : 'none',
                          touchAction: 'none',
                        }}
                        onPointerDown={isTop ? handlePointerDown : undefined}
                        onPointerMove={isTop ? handlePointerMove : undefined}
                        onPointerUp={isTop ? handlePointerEnd : undefined}
                        onPointerCancel={isTop ? handlePointerEnd : undefined}
                        aria-hidden={!isTop}
                      >
                        {user.avatar_url ? (
                          <img
                            src={user.avatar_url}
                            alt={`${user.display_name}'s profile photo`}
                            className="absolute inset-0 h-full w-full object-cover"
                            loading={isTop ? 'eager' : 'lazy'}
                            draggable={false}
                          />
                        ) : (
                          <div
                            className="absolute inset-0 flex items-center justify-center"
                            style={{ background: profileGradient(user.id) }}
                          >
                            <span className="pointer-events-none absolute -left-10 top-10 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
                            <span className="pointer-events-none absolute -right-8 bottom-24 h-48 w-48 rounded-full bg-black/15 blur-2xl" />
                            <span className="font-display text-[7rem] font-black leading-none text-white/85 drop-shadow-2xl">
                              {initials(user.display_name)}
                            </span>
                          </div>
                        )}

                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-black/10" />

                        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-4">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/35 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md">
                            <MapPin size={13} className="text-accent" />
                            {formatDistance(distance)}
                          </span>
                          <Link
                            to={`/profile/${user.id}`}
                            onPointerDown={(event) => event.stopPropagation()}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/35 text-white backdrop-blur-md transition hover:border-primary/60 hover:bg-primary/25"
                            aria-label={`View ${user.display_name}'s profile`}
                            title="View profile"
                          >
                            <UserRound size={16} />
                          </Link>
                        </div>

                        {isTop && drag.x > 40 && (
                          <span className="absolute left-5 top-24 -rotate-12 rounded-xl border-2 border-emerald-400/80 px-4 py-1.5 text-lg font-black uppercase tracking-widest text-emerald-300">
                            Like
                          </span>
                        )}
                        {isTop && drag.x < -40 && (
                          <span className="absolute right-5 top-24 rotate-12 rounded-xl border-2 border-rose-400/80 px-4 py-1.5 text-lg font-black uppercase tracking-widest text-rose-300">
                            Pass
                          </span>
                        )}

                        <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6">
                          <h2 className="font-display text-3xl font-extrabold leading-tight break-words">
                            {user.display_name}
                          </h2>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/75">
                            <span>{genderLabel(user.gender)}</span>
                            {user.created_at && (
                              <>
                                <span aria-hidden="true" className="text-white/30">
                                  ·
                                </span>
                                <span>Member since {memberSince(user.created_at)}</span>
                              </>
                            )}
                          </div>
                          <p className="mt-2 text-xs text-white/50">
                            Demo distance · not based on GPS yet
                          </p>
                        </div>
                      </article>
                    );
                  })}
              </div>

              <div className="mt-5 flex items-center justify-center gap-4">
                <button
                  type="button"
                  onClick={() => commitSwipe('pass')}
                  disabled={pending}
                  className="inline-flex h-14 w-14 items-center justify-center rounded-full border border-rose-400/30 bg-rose-500/10 text-rose-300 transition hover:scale-105 hover:border-rose-400/60 hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label={active ? `Pass on ${active.display_name}` : 'Pass'}
                  title="Pass (←)"
                >
                  <X size={24} />
                </button>
                <Link
                  to={active ? `/profile/${active.id}` : '/'}
                  className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-white/70 transition hover:border-primary/50 hover:text-white"
                  aria-label={active ? `View ${active.display_name}'s profile` : 'View profile'}
                  title="View profile"
                >
                  <UserRound size={20} />
                </Link>
                <button
                  type="button"
                  onClick={() => commitSwipe('like')}
                  disabled={pending}
                  className="inline-flex h-14 w-14 items-center justify-center rounded-full border border-emerald-400/30 bg-emerald-500/10 text-emerald-300 transition hover:scale-105 hover:border-emerald-400/60 hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label={active ? `Like ${active.display_name}` : 'Like'}
                  title="Like (→)"
                >
                  <Heart size={24} />
                </button>
              </div>
              <p className="mt-3 text-center text-xs text-white/40">
                Drag the card or use ← / → to pass or like.
              </p>
            </>
          )}

          {lastAction && (
            <div
              role="status"
              aria-live="polite"
              className="mx-auto mt-5 flex max-w-[440px] flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm"
            >
              {lastAction.direction === 'like' ? (
                <Heart size={16} className="text-accent" />
              ) : (
                <X size={16} className="text-white/50" />
              )}
              <span className="min-w-0 flex-1">
                {lastAction.direction === 'like'
                  ? `You liked ${lastAction.user.display_name}.`
                  : `Passed on ${lastAction.user.display_name}.`}
              </span>
              {lastAction.direction === 'like' && (
                <button
                  type="button"
                  onClick={() => void startChat(lastAction.user)}
                  disabled={startingChatId === lastAction.user.id}
                  className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-primary to-accent px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50"
                >
                  <MessageCircle size={13} />
                  {startingChatId === lastAction.user.id ? 'Opening…' : 'Say hi'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setLastAction(null)}
                className="text-white/35 transition hover:text-white"
                aria-label="Dismiss update"
              >
                <X size={14} />
              </button>
            </div>
          )}
        </section>

        <aside className="space-y-4">
          {profile && (
            <div className="glass-panel p-5">
              <p className="text-xs uppercase tracking-[0.18em] text-white/40">Your profile</p>
              <div className="mt-3 flex items-center gap-3">
                {profile.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt=""
                    className="h-12 w-12 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-primary/40 to-accent/40 text-sm font-bold">
                    {initials(profile.display_name)}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate font-semibold">{profile.display_name}</p>
                  <p className="text-xs text-white/45">{genderLabel(profile.gender)}</p>
                </div>
              </div>
              <div className="mt-4 flex flex-col gap-2">
                <Link
                  to={`/profile/${profile.id}`}
                  className="inline-flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-sm text-white/75 transition hover:border-primary/40 hover:text-white"
                >
                  View my profile
                  <ArrowRight size={15} />
                </Link>
                <Link
                  to="/profile/edit"
                  className="inline-flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-sm text-white/75 transition hover:border-primary/40 hover:text-white"
                >
                  Edit my details
                  <ArrowRight size={15} />
                </Link>
              </div>
            </div>
          )}

          <div className="glass-panel p-5">
            <p className="text-xs uppercase tracking-[0.18em] text-white/40">How it works</p>
            <ul className="mt-3 space-y-3 text-sm text-white/60">
              <li className="flex gap-2.5">
                <Heart size={15} className="mt-0.5 shrink-0 text-accent" />
                Swipe right to like, left to pass. Arrow keys work too.
              </li>
              <li className="flex gap-2.5">
                <UserRound size={15} className="mt-0.5 shrink-0 text-primary" />
                Open any profile to see details and start a chat.
              </li>
              <li className="flex gap-2.5">
                <MapPin size={15} className="mt-0.5 shrink-0 text-emerald-300" />
                Distances are simulated within 10 km until location support is added.
              </li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
