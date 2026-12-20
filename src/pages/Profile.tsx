import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  Compass,
  Heart,
  MapPin,
  MessageCircle,
  Pencil,
  ShieldCheck,
  Sparkles,
  UserRound,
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

export default function Profile() {
  const { userId = '' } = useParams();
  const navigate = useNavigate();
  const { profile: me } = useAuth();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [startingChat, setStartingChat] = useState(false);

  const isSelf = Boolean(me?.id && me.id === userId);

  const loadUser = useCallback(async () => {
    if (!userId) {
      setError('This profile link is incomplete.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await ApiClient.getUser(userId);
      setUser(result.user);
    } catch (err: any) {
      setError(err?.message || 'This profile could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadUser();
  }, [loadUser]);

  async function handleMessage() {
    if (!user || isSelf) return;
    setStartingChat(true);
    setError(null);
    try {
      const result = await ApiClient.startConversation(user.id);
      navigate(`/chat/${result.conversation.id}`);
    } catch (err: any) {
      setError(err?.message || 'Could not start a chat with this member.');
    } finally {
      setStartingChat(false);
    }
  }

  function goBack() {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/home', { replace: true });
    }
  }

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 py-8">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
          <div className="h-[420px] animate-pulse rounded-[32px] border border-white/10 bg-white/[0.04]" />
          <div className="space-y-4">
            <div className="h-9 w-2/3 animate-pulse rounded-xl bg-white/[0.06]" />
            <div className="h-5 w-1/3 animate-pulse rounded-lg bg-white/[0.05]" />
            <div className="h-28 animate-pulse rounded-2xl bg-white/[0.04]" />
          </div>
        </div>
      </div>
    );
  }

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

  const distance = simulatedDistanceKm(user.id);
  const since = memberSince(user.created_at);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 py-6 sm:py-8">
      <button
        type="button"
        onClick={goBack}
        className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm text-white/65 transition hover:border-white/25 hover:text-white"
      >
        <ArrowLeft size={15} />
        Back
      </button>

      <div className="mt-5 grid gap-6 md:grid-cols-[minmax(0,340px)_minmax(0,1fr)] lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <div className="relative mx-auto w-full max-w-[380px] self-start overflow-hidden rounded-[32px] border border-white/12 bg-surface-dark shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)] md:mx-0 md:max-w-none">
          <div className="relative aspect-[4/5] w-full">
            {user.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={`${user.display_name}'s profile photo`}
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                className="flex h-full w-full items-center justify-center"
                style={{ background: profileGradient(user.id) }}
              >
                <span className="pointer-events-none absolute -left-10 top-10 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
                <span className="pointer-events-none absolute -right-8 bottom-24 h-48 w-48 rounded-full bg-black/15 blur-2xl" />
                <span className="font-display text-[6rem] font-black leading-none text-white/85 drop-shadow-2xl">
                  {initials(user.display_name)}
                </span>
              </div>
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/10" />
            <div className="absolute inset-x-0 bottom-0 p-5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/40 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md">
                <MapPin size={13} className="text-accent" />
                {formatDistance(distance)}
              </span>
            </div>
          </div>
        </div>

        <div className="min-w-0">
          <p className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-primary/90">
            {isSelf ? <ShieldCheck size={14} /> : <Compass size={14} />}
            {isSelf ? 'Your profile' : 'Nearby profile'}
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold sm:text-4xl">
            {user.display_name}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/60">
            <span className="inline-flex items-center gap-1.5">
              <UserRound size={14} className="text-white/40" />
              {genderLabel(user.gender)}
            </span>
            {since && (
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays size={14} className="text-white/40" />
                Member since {since}
              </span>
            )}
          </div>

          <div className="mt-5 rounded-2xl border border-primary/20 bg-primary/[0.07] px-4 py-3 text-sm text-white/70">
            <p className="flex items-center gap-2 font-medium text-white/85">
              <MapPin size={15} className="text-accent" />
              {formatDistance(distance)}
            </p>
            <p className="mt-1 text-xs text-white/45">
              Simulated distance for now — Mingloo does not use GPS yet, so every member appears
              within 10 km.
            </p>
          </div>

          <div className="mt-5 flex flex-wrap gap-2.5">
            {isSelf ? (
              <>
                <Link
                  to="/onboarding"
                  className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-primary to-accent px-5 py-2.5 text-sm font-semibold shadow-lg shadow-primary/20"
                >
                  <Pencil size={15} />
                  Edit my details
                </Link>
                <Link
                  to="/home"
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 px-5 py-2.5 text-sm font-medium text-white/75 transition hover:border-white/30"
                >
                  <Compass size={15} />
                  Discover people
                </Link>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void handleMessage()}
                  disabled={startingChat}
                  className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-primary to-accent px-5 py-2.5 text-sm font-semibold shadow-lg shadow-primary/20 transition hover:opacity-95 disabled:opacity-50"
                >
                  <MessageCircle size={15} />
                  {startingChat ? 'Opening chat…' : 'Send a message'}
                </button>
                <Link
                  to="/home"
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 px-5 py-2.5 text-sm font-medium text-white/75 transition hover:border-white/30"
                >
                  <Heart size={15} />
                  Keep swiping
                </Link>
              </>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200"
            >
              {error}
            </div>
          )}

          <div className="glass-panel mt-6 p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-white/85">
              <Sparkles size={15} className="text-primary" />
              About {isSelf ? 'you' : user.display_name}
            </p>
            <p className="mt-2 text-sm leading-relaxed text-white/55">
              {isSelf
                ? 'This is how other members see you on Mingloo. Add a profile photo in onboarding to make your card stand out.'
                : `${user.display_name} is open to meeting people nearby. Say hello, send a gift, or start a video call from your chat.`}
            </p>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl border border-white/8 bg-white/[0.03] px-3.5 py-3">
                <dt className="text-xs text-white/40">Gender</dt>
                <dd className="mt-1 font-medium text-white/85">{genderLabel(user.gender)}</dd>
              </div>
              <div className="rounded-xl border border-white/8 bg-white/[0.03] px-3.5 py-3">
                <dt className="text-xs text-white/40">Distance</dt>
                <dd className="mt-1 font-medium text-white/85">{formatDistance(distance)}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}
