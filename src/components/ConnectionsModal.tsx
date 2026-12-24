import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Loader2, UserPlus, UserRound, X } from 'lucide-react';
import { ApiClient, type PaginationMeta, type UserCard } from '../api/client';
import UserAvatar from './UserAvatar';

interface ConnectionsModalProps {
  userId: string;
  type: 'followers' | 'following';
  name?: string;
  onClose: () => void;
}

export default function ConnectionsModal({
  userId,
  type,
  name,
  onClose,
}: ConnectionsModalProps) {
  const [users, setUsers] = useState<UserCard[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const loadPage = useCallback(
    async (page: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        const result =
          type === 'followers'
            ? await ApiClient.getFollowers(userId, page, 20)
            : await ApiClient.getFollowing(userId, page, 20);
        setUsers((previous) => (append ? [...previous, ...result.users] : result.users));
        setPagination(result.pagination);
      } catch (err: any) {
        setError(err?.message || `Could not load ${type}.`);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [type, userId]
  );

  useEffect(() => {
    setUsers([]);
    setPagination(null);
    void loadPage(1, false);
  }, [loadPage]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  async function toggleFollow(card: UserCard) {
    if (pendingId) return;
    setPendingId(card.id);
    setError(null);
    const wasFollowing = card.is_following;
    try {
      const result = wasFollowing
        ? await ApiClient.unfollowUser(card.id)
        : await ApiClient.followUser(card.id);
      setUsers((previous) =>
        previous.map((item) =>
          item.id === card.id ? { ...item, is_following: result.following } : item
        )
      );
    } catch (err: any) {
      setError(err?.message || 'Could not update follow status.');
    } finally {
      setPendingId(null);
    }
  }

  const title = type === 'followers' ? 'Followers' : 'Following';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="connections-modal-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-white/10 bg-surface-dark shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 sm:px-5 py-3.5 sm:py-4">
          <div className="min-w-0">
            <h2 id="connections-modal-title" className="font-display text-lg font-bold">
              {title}
            </h2>
            {name && <p className="truncate text-xs text-white/45">{name}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-white/50 transition hover:bg-white/10 hover:text-white"
            aria-label={`Close ${title.toLowerCase()} list`}
          >
            <X size={18} />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mx-4 mt-3 flex shrink-0 items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
          >
            <span>{error}</span>
            {users.length === 0 && (
              <button
                type="button"
                onClick={() => void loadPage(1, false)}
                className="shrink-0 underline"
              >
                Retry
              </button>
            )}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading ? (
            <div className="space-y-1 p-3">
              {Array.from({ length: 5 }).map((_, index) => (
                <div key={index} className="flex items-center gap-3 p-2.5">
                  <div className="h-11 w-11 shrink-0 animate-pulse rounded-full bg-white/[0.07]" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-1/2 animate-pulse rounded bg-white/[0.07]" />
                    <div className="h-3 w-1/3 animate-pulse rounded bg-white/[0.05]" />
                  </div>
                </div>
              ))}
            </div>
          ) : users.length === 0 && !error ? (
            <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04]">
                <UserRound size={20} className="text-white/40" />
              </div>
              <p className="text-sm font-medium text-white/75">No {type} yet</p>
              <p className="mt-1 text-xs text-white/40">
                {type === 'followers'
                  ? 'When people follow this member, they will show up here.'
                  : 'Accounts this member follows will show up here.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-white/5">
              {users.map((card) => (
                <li key={card.id} className="flex items-center gap-2 px-3 sm:px-4 py-3">
                  <Link
                    to={`/profile/${card.id}`}
                    onClick={onClose}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-xl transition hover:opacity-85"
                  >
                    <UserAvatar
                      name={card.display_name}
                      avatarUrl={card.avatar_url}
                      seed={card.id}
                      size="md"
                    />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-white/90">
                          {card.display_name}
                        </span>
                        {card.verified && <BadgeCheck size={14} className="shrink-0 text-sky-400" />}
                      </span>
                      <span className="block truncate text-xs text-white/40">
                        @{card.username || 'member'}
                      </span>
                    </span>
                  </Link>
                  {!card.is_self && (
                    <button
                      type="button"
                      disabled={pendingId === card.id}
                      onClick={() => void toggleFollow(card)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                        card.is_following
                          ? 'border border-white/15 bg-white/[0.04] text-white/75 hover:border-red-400/40 hover:text-red-200'
                          : 'bg-gradient-to-r from-primary to-accent text-white shadow-lg shadow-primary/15 hover:opacity-95'
                      }`}
                    >
                      {pendingId === card.id ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : card.is_following ? (
                        'Following'
                      ) : (
                        <>
                          <UserPlus size={13} />
                          Follow
                        </>
                      )}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {pagination?.hasMore && (
          <div className="shrink-0 border-t border-white/10 p-3">
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadPage(pagination.page + 1, true)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] py-2.5 text-sm font-medium text-white/75 transition hover:border-white/25 hover:text-white disabled:opacity-50"
            >
              {loadingMore && <Loader2 size={15} className="animate-spin" />}
              {loadingMore ? 'Loading...' : 'Load more'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
