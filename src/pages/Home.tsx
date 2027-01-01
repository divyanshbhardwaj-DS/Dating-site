import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Compass,
  Heart,
  MapPin,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Star,
  UserRound,
  X,
} from 'lucide-react';
import { ApiClient, type PublicUser } from '../api/client';
import { useAuth } from '../auth/useAuth';
import SiteFooter from '../components/SiteFooter';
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
type AutoReply = { conversationId: string; preview: string };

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
  const [autoReplies, setAutoReplies] = useState<Record<string, AutoReply>>({});
  const [exit, setExit] = useState<{ id: string; direction: SwipeDirection } | null>(null);
  const [pending, setPending] = useState(false);
  const [startingChatId, setStartingChatId] = useState<string | null>(null);
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false });
  const [likePulse, setLikePulse] = useState(false);

  const dragStart = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const swipeTimer = useRef<number | null>(null);
  const heartTimer = useRef<number | null>(null);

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
      if (heartTimer.current !== null) window.clearTimeout(heartTimer.current);
    };
  }, []);

  const queue = useMemo(
    () => users.filter((user) => !swipes[user.id]),
    [users, swipes]
  );
  const active = queue[0];

  const recordProfileLike = useCallback(async (user: PublicUser) => {
    try {
      const result = await ApiClient.likeProfile(user.id);
      const auto = result.auto_message;
      if (!auto) return;
      setAutoReplies((previous) => ({
        ...previous,
        [user.id]: {
          conversationId: auto.conversation_id,
          preview: auto.message.content || '',
        },
      }));
    } catch {
      // A failed like sync must not interrupt swiping through the deck.
    }
  }, []);

  const commitSwipe = useCallback(
    (direction: SwipeDirection) => {
      if (!active || pending) return;
      const swipedUser = active;
      if (direction === 'like') {
        void recordProfileLike(swipedUser);
        setLikePulse(true);
        if (heartTimer.current !== null) window.clearTimeout(heartTimer.current);
        heartTimer.current = window.setTimeout(() => {
          setLikePulse(false);
          heartTimer.current = null;
        }, 420);
      }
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
    [active, pending, profile?.id, recordProfileLike]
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
    <div className="flex min-h-full w-full flex-col">
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-4 sm:px-6 sm:py-6 lg:py-8">
        <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.16em] text-[#852BEA]">
            <Compass size={13} />
            Discover
          </p>
          <h1 className="m-title mt-1">People near you</h1>
          <p className="m-body-secondary mt-1 max-w-xl">
            Swipe through Mingloo profiles within 10 km.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E7D5F8] bg-[#F5EAFE] px-3 text-[11px] font-medium text-[#852BEA]">
            <MapPin size={13} />
            Within 10 km
          </span>
          <button
            type="button"
            onClick={() => void loadUsers()}
            className="m-icon-btn h-9 w-9"
            title="Refresh people nearby"
            aria-label="Refresh people nearby"
          >
            <RefreshCw size={15} />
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
            <div className="mx-auto h-[clamp(300px,calc(100dvh-420px),480px)] w-full max-w-[400px] animate-pulse rounded-[15px] border border-[color:var(--m-card-border)] bg-[var(--m-card-bg)] sm:h-[clamp(340px,calc(100dvh-380px),560px)]" />
          ) : users.length === 0 ? (
            <div className="m-card mx-auto flex min-h-[280px] max-w-[440px] flex-col items-center justify-center p-6 text-center sm:min-h-[420px] sm:p-8">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F5EAFE]">
                <UserRound size={24} className="text-[#852BEA]" />
              </div>
              <h2 className="m-section-title">No one else has joined yet</h2>
              <p className="m-body-secondary mt-2">
                When another member completes their profile they will appear here.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadUsers()}
                  className="m-btn-primary"
                >
                  Check again
                </button>
                {profile && (
                  <Link
                    to={`/profile/${profile.id}`}
                    className="m-btn-secondary"
                  >
                    View my profile
                  </Link>
                )}
              </div>
            </div>
          ) : queue.length === 0 ? (
            <div className="m-card mx-auto flex min-h-[280px] max-w-[440px] flex-col items-center justify-center p-6 text-center sm:min-h-[420px] sm:p-8">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F5EAFE]">
                <Sparkles size={24} className="text-[#E638B8]" />
              </div>
              <h2 className="m-section-title">You&apos;ve seen everyone nearby</h2>
              <p className="m-body-secondary mt-2">
                Start over to revisit profiles, or open your chats to keep a conversation going.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={resetDeck}
                  className="m-btn-primary"
                >
                  <RotateCcw size={15} />
                  Start over
                </button>
                <Link
                  to="/chat"
                  className="m-btn-secondary"
                >
                  <MessageCircle size={15} />
                  Open chats
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="relative mx-auto h-[clamp(300px,calc(100dvh-420px),480px)] w-full max-w-[400px] select-none sm:h-[clamp(340px,calc(100dvh-380px),560px)]">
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
                        className={`swipe-card on-brand absolute inset-0 overflow-hidden rounded-[15px] border border-white/40 bg-surface-dark shadow-[0_12px_34px_rgba(101,40,150,0.22)] ${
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
                            className="on-brand absolute inset-0 flex items-center justify-center"
                            style={{ background: profileGradient(user.id) }}
                          >
                            <span className="pointer-events-none absolute -left-10 top-10 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
                            <span className="pointer-events-none absolute -right-8 bottom-24 h-48 w-48 rounded-full bg-black/15 blur-2xl" />
                            <span className="font-display text-[7rem] font-black leading-none text-white/85 drop-shadow-2xl">
                              {initials(user.display_name)}
                            </span>
                          </div>
                        )}

                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-black/15" />

                        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/35 px-2.5 py-1.5 text-[11px] font-medium text-white backdrop-blur-md">
                            {user.is_online ? (
                              <>
                                <span className="m-online-dot m-online-dot-pulse !shadow-none" style={{ boxShadow: 'none' }} />
                                Online
                              </>
                            ) : (
                              <>
                                <span className="inline-block h-2 w-2 rounded-full bg-[#A9A2B1]" />
                                Offline
                              </>
                            )}
                          </span>
                          <Link
                            to={`/profile/${user.id}`}
                            onPointerDown={(event) => event.stopPropagation()}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/35 text-white backdrop-blur-md transition hover:border-white/60 hover:bg-black/50"
                            aria-label={`View ${user.display_name}'s profile`}
                            title="View profile"
                          >
                            <UserRound size={16} />
                          </Link>
                        </div>

                        {isTop && drag.x > 40 && (
                          <span className="absolute left-5 top-24 -rotate-12 rounded-xl border-2 border-[#19C878] px-4 py-1.5 text-lg font-black uppercase tracking-widest text-[#19C878]">
                            Like
                          </span>
                        )}
                        {isTop && drag.x < -40 && (
                          <span className="absolute right-5 top-24 rotate-12 rounded-xl border-2 border-[#FF6B86] px-4 py-1.5 text-lg font-black uppercase tracking-widest text-[#FF6B86]">
                            Pass
                          </span>
                        )}

                        <div className="on-brand absolute inset-x-0 bottom-0 p-4">
                          <div className="flex items-end justify-between gap-3">
                            <div className="min-w-0">
                              <h2 className="truncate text-[19px] font-bold leading-tight text-white">
                                {user.display_name}
                              </h2>
                              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-white/80">
                                <span className="inline-flex items-center gap-1">
                                  <Star size={12} className="fill-[#FFB900] text-[#FFB900]" />
                                  {typeof user.rating === 'number'
                                    ? `${user.rating.toFixed(1)}${user.rating_count ? ` (${user.rating_count})` : ''}`
                                    : 'No ratings yet'}
                                </span>
                                <span aria-hidden="true" className="text-white/40">·</span>
                                <span className="inline-flex items-center gap-1">
                                  <MapPin size={11} />
                                  {formatDistance(distance)}
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-white/65">
                                <span>{genderLabel(user.gender)}</span>
                                {user.created_at && (
                                  <>
                                    <span aria-hidden="true" className="text-white/40">·</span>
                                    <span>Member since {memberSince(user.created_at)}</span>
                                  </>
                                )}
                              </div>
                            </div>
                            {user.is_online && (
                              <span className="mb-0.5 shrink-0 rounded-full bg-[rgba(25,200,120,0.2)] px-2 py-1 text-[10px] font-semibold text-[#7DF0B8] backdrop-blur-md">
                                Active now
                              </span>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
              </div>

              <div className="mt-3 flex items-center justify-center gap-4 sm:gap-5">
                <button
                  type="button"
                  onClick={() => commitSwipe('pass')}
                  disabled={pending}
                  className="swipe-action-btn inline-flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#FFD1DC] bg-[#FFFFFF] text-[#E74764] shadow-[0_8px_20px_rgba(231,71,100,0.18)] transition hover:scale-105 hover:border-[#E74764] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label={active ? `Pass on ${active.display_name}` : 'Pass'}
                  title="Pass (←)"
                >
                  <X size={27} strokeWidth={2.6} />
                </button>
                <Link
                  to={active ? `/profile/${active.id}` : '/'}
                  className="swipe-action-btn m-card inline-flex !h-12 !w-12 items-center justify-center !rounded-full !p-0 !text-[#852BEA] transition hover:border-[#852BEA] active:scale-95"
                  aria-label={active ? `View ${active.display_name}'s profile` : 'View profile'}
                  title="View profile"
                >
                  <UserRound size={20} />
                </Link>
                <button
                  type="button"
                  onClick={() => commitSwipe('like')}
                  disabled={pending}
                  className="m-gradient-primary swipe-action-btn inline-flex h-16 w-16 items-center justify-center rounded-full shadow-[0_8px_22px_rgba(230,56,184,0.34)] transition hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label={active ? `Like ${active.display_name}` : 'Like'}
                  title="Like (→)"
                >
                  <Heart size={27} fill="currentColor" className={likePulse ? 'm-heart-pop' : ''} />
                </button>
              </div>
              <p className="m-body-secondary mt-2 text-center">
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
                  ? autoReplies[lastAction.user.id]
                    ? `${lastAction.user.display_name} sent you a message — reply to say hi!`
                    : `You liked ${lastAction.user.display_name}.`
                  : `Passed on ${lastAction.user.display_name}.`}
              </span>
              {lastAction.direction === 'like' && autoReplies[lastAction.user.id] && (
                <button
                  type="button"
                  onClick={() => {
                    const reply = autoReplies[lastAction.user.id];
                    if (reply) navigate(`/chat/${reply.conversationId}`);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-primary to-accent px-3.5 py-1.5 text-xs font-semibold"
                >
                  <MessageCircle size={13} />
                  Open chat
                </button>
              )}
              {lastAction.direction === 'like' && !autoReplies[lastAction.user.id] && (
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
          <div className="glass-panel p-5">
            <p className="text-xs uppercase tracking-[0.18em] text-white/40">How it works</p>
            <ul className="mt-3 space-y-3 text-sm text-white/60">
              <li className="flex gap-2.5">
                <Heart size={15} className="mt-0.5 shrink-0 text-accent" />
                Swipe right to like, left to pass. Arrow keys work too.
              </li>
              <li className="flex gap-2.5">
                <Sparkles size={15} className="mt-0.5 shrink-0 text-accent" />
                Like a woman&apos;s profile and she sends you an automatic hello to start chatting.
              </li>
              <li className="flex gap-2.5">
                <UserRound size={15} className="mt-0.5 shrink-0 text-primary" />
                Open any profile to see details and start a chat.
              </li>
            </ul>
          </div>
        </aside>
        </div>
      </div>

      <SiteFooter compact showPolicies />
    </div>
  );
}
