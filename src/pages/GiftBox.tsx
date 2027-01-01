import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Clock3,
  Coins,
  Crown,
  Gift as GiftIcon,
  Loader2,
  RefreshCw,
  Star,
  Trophy,
} from 'lucide-react';
import {
  ApiClient,
  type GiftBoxResponse,
  type GiftHistoryEntry,
  type GiftLeaderboardEntry,
  type GiftLeaderboardResponse,
  type LeaderboardPeriod,
  type PaginationMeta,
} from '../api/client';
import UserAvatar from '../components/UserAvatar';
import { formatCoins, formatDateTime } from '../lib/format';

type GiftBoxTab = 'gifts' | 'history' | 'ranking';

const PERIOD_OPTIONS: Array<{ value: LeaderboardPeriod; label: string }> = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'all_time', label: 'All-Time' },
];

function parseTab(value: string | null): GiftBoxTab {
  if (value === 'history' || value === 'ranking') return value;
  return 'gifts';
}

function rankLabel(rank: number): string {
  if (rank === 1) return '1st';
  if (rank === 2) return '2nd';
  if (rank === 3) return '3rd';
  return `#${rank}`;
}

function PodiumCard({
  entry,
  position,
}: {
  entry: GiftLeaderboardEntry;
  position: 1 | 2 | 3;
}) {
  const gradientClass =
    position === 1 ? 'm-gradient-rank-1' : position === 2 ? 'm-gradient-rank-2' : 'm-gradient-rank-3';
  const avatarSize = position === 1 ? 'xl' : 'lg';
  const orderClass = position === 1 ? 'order-2 -mt-4' : position === 2 ? 'order-1' : 'order-3';

  return (
    <div className={`m-podium-entry flex min-w-0 flex-col items-center ${orderClass}`}>
      <div
        className={`relative flex w-full min-w-0 flex-col items-center rounded-[20px] border border-[#EFE3FA] px-2 pb-3 pt-4 shadow-[0_6px_20px_rgba(101,40,150,0.1)] ${gradientClass}`}
        style={{ animationDelay: position === 1 ? '120ms' : position === 2 ? '40ms' : '200ms' }}
      >
        {position === 1 && (
          <Crown
            size={24}
            className="absolute -top-3 left-1/2 -translate-x-1/2 text-[#F5A623] drop-shadow"
            aria-hidden="true"
          />
        )}
        <div className="relative">
          <UserAvatar
            name={entry.display_name}
            avatarUrl={entry.avatar_url}
            seed={entry.user_id}
            size={avatarSize}
            className="ring-2 ring-[#FFFFFF]"
          />
          <span
            className={`absolute -bottom-1.5 left-1/2 flex h-6 min-w-6 -translate-x-1/2 items-center justify-center rounded-full px-1.5 text-[10px] font-bold text-[#FFFFFF] shadow ${
              position === 1
                ? 'bg-[#F5A623]'
                : position === 2
                  ? 'bg-[#9E93B8]'
                  : 'bg-[#D48A5F]'
            }`}
            aria-label={`Rank ${entry.rank}`}
          >
            {rankLabel(position)}
          </span>
        </div>
        <p className="mt-3 max-w-full truncate text-[13px] font-semibold text-[#27143B]">
          {entry.display_name}
        </p>
        <p className="max-w-full truncate text-[10px] text-[#887A96]">
          {entry.username ? `@${entry.username}` : 'Member'}
        </p>
        <p className="mt-1.5 inline-flex items-center gap-1 text-[12px] font-bold text-[#852BEA]">
          <span aria-hidden="true">🎁</span>
          {formatCoins(entry.gift_count)}
        </p>
      </div>
    </div>
  );
}

function LeaderboardRow({
  entry,
  highlightCurrent = false,
}: {
  entry: GiftLeaderboardEntry;
  highlightCurrent?: boolean;
}) {
  const highlight = entry.is_current_user || highlightCurrent;
  return (
    <li
      className={`flex items-center gap-3 rounded-2xl border px-3 py-2.5 transition ${
        highlight
          ? 'border-[#DCC6F5] bg-[#F5EAFE]'
          : 'border-transparent bg-transparent hover:bg-[var(--m-lavender)]'
      }`}
    >
      <span className="m-rank-text w-8 shrink-0 text-center text-[#887A96]">{entry.rank}</span>
      <UserAvatar
        name={entry.display_name}
        avatarUrl={entry.avatar_url}
        seed={entry.user_id}
        size="sm"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold text-[var(--m-text-heading)]">
          {entry.display_name}
          {entry.is_current_user && (
            <span className="ml-1.5 rounded-full bg-[#852BEA] px-1.5 py-0.5 align-middle text-[9px] font-semibold text-[#FFFFFF]">
              You
            </span>
          )}
        </p>
        <p className="truncate text-[11px] text-[var(--m-text-secondary)]">
          {entry.username ? `@${entry.username}` : 'Member'}
        </p>
      </div>
      <span className="m-rank-text inline-flex shrink-0 items-center gap-1 text-[#852BEA]">
        <span aria-hidden="true">🎁</span>
        {formatCoins(entry.gift_count)}
      </span>
    </li>
  );
}

export default function GiftBox() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = parseTab(searchParams.get('tab'));
  const [period, setPeriod] = useState<LeaderboardPeriod>('weekly');

  const [box, setBox] = useState<GiftBoxResponse | null>(null);
  const [boxLoading, setBoxLoading] = useState(true);
  const [boxError, setBoxError] = useState<string | null>(null);

  const [history, setHistory] = useState<GiftHistoryEntry[]>([]);
  const [historyPagination, setHistoryPagination] = useState<PaginationMeta | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyLoadingMore, setHistoryLoadingMore] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const [leaderboard, setLeaderboard] = useState<GiftLeaderboardResponse | null>(null);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardLoadingMore, setLeaderboardLoadingMore] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);

  const loadBox = useCallback(async () => {
    setBoxLoading(true);
    setBoxError(null);
    try {
      const result = await ApiClient.getGiftBox();
      setBox(result);
    } catch (err: any) {
      setBoxError(err?.message || 'Could not load your Gift Box.');
    } finally {
      setBoxLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBox();
  }, [loadBox]);

  const loadHistory = useCallback(async (page = 1, append = false) => {
    if (append) setHistoryLoadingMore(true);
    else setHistoryLoading(true);
    setHistoryError(null);
    try {
      const result = await ApiClient.getGiftHistory(page, 20);
      setHistory((previous) => (append ? [...previous, ...result.history] : result.history));
      setHistoryPagination(result.pagination);
    } catch (err: any) {
      setHistoryError(err?.message || 'Could not load gift history.');
    } finally {
      if (append) setHistoryLoadingMore(false);
      else setHistoryLoading(false);
    }
  }, []);

  const loadLeaderboard = useCallback(
    async (selectedPeriod: LeaderboardPeriod, page = 1, append = false) => {
      if (append) setLeaderboardLoadingMore(true);
      else setLeaderboardLoading(true);
      setLeaderboardError(null);
      try {
        const result = await ApiClient.getGiftLeaderboard(selectedPeriod, page, 20);
        setLeaderboard((previous) => {
          if (!append || !previous) return result;
          const existingIds = new Set(previous.entries.map((entry) => entry.user_id));
          return {
            ...result,
            entries: [...previous.entries, ...result.entries.filter((entry) => !existingIds.has(entry.user_id))],
          };
        });
      } catch (err: any) {
        setLeaderboardError(err?.message || 'Could not load the gift leaderboard.');
      } finally {
        if (append) setLeaderboardLoadingMore(false);
        else setLeaderboardLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (tab === 'history' && history.length === 0 && !historyLoading && !historyError) {
      void loadHistory(1, false);
    }
  }, [tab, history.length, historyLoading, historyError, loadHistory]);

  useEffect(() => {
    if (tab === 'ranking') {
      setLeaderboard(null);
      void loadLeaderboard(period, 1, false);
    }
  }, [tab, period, loadLeaderboard]);

  function selectTab(next: GiftBoxTab) {
    setSearchParams(next === 'gifts' ? {} : { tab: next }, { replace: true });
  }

  const summary = box?.summary;
  const topThree = useMemo(
    () => (leaderboard?.entries || []).filter((entry) => entry.rank <= 3).slice(0, 3),
    [leaderboard]
  );
  const restEntries = useMemo(
    () => (leaderboard?.entries || []).filter((entry) => entry.rank > 3),
    [leaderboard]
  );
  const currentUserOutsideList = Boolean(
    leaderboard?.current_user &&
      !(leaderboard.entries || []).some((entry) => entry.user_id === leaderboard.current_user?.user_id)
  );

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-16 pt-4 sm:px-6 sm:pt-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/profile"
          className="m-icon-btn h-9 w-9"
          aria-label="Back"
        >
          <ArrowLeft size={17} />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="m-title">My Gift Box</h1>
          <p className="m-body-secondary mt-0.5">Gifts you have received from Mingloo members</p>
        </div>
      </div>

      {boxLoading ? (
        <div className="mt-5 space-y-4">
          <div className="h-36 animate-pulse rounded-[22px] bg-[#F3E8FF]" />
          <div className="grid grid-cols-3 gap-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="h-28 animate-pulse rounded-2xl bg-[#F3E8FF]" />
            ))}
          </div>
        </div>
      ) : boxError ? (
        <div className="m-card mt-5 flex flex-col items-center px-5 py-8 text-center">
          <p className="m-body text-[#E74764]">{boxError}</p>
          <button type="button" onClick={() => void loadBox()} className="m-btn-secondary mt-4">
            <RefreshCw size={14} /> Try again
          </button>
        </div>
      ) : box ? (
        <>
          {/* Summary card */}
          <section className="m-gradient-premium relative mt-5 overflow-hidden rounded-[22px] p-5 shadow-[0_12px_28px_rgba(133,43,234,0.28)]">
            <span className="pointer-events-none absolute -right-8 -top-10 h-36 w-36 rounded-full bg-[rgba(255,255,255,0.15)] blur-2xl" aria-hidden="true" />
            <span className="pointer-events-none absolute -bottom-12 -left-8 h-36 w-36 rounded-full bg-[rgba(255,179,236,0.2)] blur-2xl" aria-hidden="true" />
            <div className="relative flex items-center gap-4">
              <span
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[rgba(255,255,255,0.2)] text-3xl"
                aria-hidden="true"
              >
                🎁
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[rgba(255,255,255,0.8)]">
                  Total gifts received
                </p>
                <p className="mt-0.5 text-[30px] font-bold leading-none text-[#FFFFFF]">
                  {formatCoins(summary?.total_received ?? 0)}
                </p>
                <p className="mt-1.5 text-[11px] text-[rgba(255,255,255,0.82)]">
                  {summary?.unique_gifts ?? 0} gift types · {formatCoins(summary?.total_coins ?? 0)} coins value
                </p>
              </div>
              <div className="shrink-0 rounded-2xl bg-[rgba(255,255,255,0.15)] px-3 py-2.5 text-right">
                <p className="flex items-center justify-end gap-1 text-[11px] font-medium text-[rgba(255,255,255,0.85)]">
                  <Star size={12} className="fill-[#FFB900] text-[#FFB900]" />
                  Rating
                </p>
                {typeof summary?.rating === 'number' ? (
                  <p className="mt-0.5 text-[18px] font-bold leading-none text-[#FFFFFF]">
                    {summary.rating.toFixed(1)}
                  </p>
                ) : (
                  <p className="mt-0.5 text-[11px] font-medium leading-tight text-[#FFFFFF]">No ratings yet</p>
                )}
              </div>
            </div>
          </section>

          {/* Tabs */}
          <div
            className="mt-5 flex flex-wrap gap-2 rounded-full border border-[color:var(--m-card-border)] bg-[var(--m-card-bg)] p-1.5 shadow-[0_4px_18px_rgba(101,40,150,0.06)] sm:inline-flex"
            role="tablist"
            aria-label="Gift Box sections"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'gifts'}
              onClick={() => selectTab('gifts')}
              className={`m-tab flex-1 sm:flex-none ${tab === 'gifts' ? 'm-tab-active' : ''}`}
            >
              <GiftIcon size={14} /> All Gifts
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'history'}
              onClick={() => selectTab('history')}
              className={`m-tab flex-1 sm:flex-none ${tab === 'history' ? 'm-tab-active' : ''}`}
            >
              <Clock3 size={14} /> History
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'ranking'}
              onClick={() => selectTab('ranking')}
              className={`m-tab flex-1 sm:flex-none ${tab === 'ranking' ? 'm-tab-active' : ''}`}
            >
              <Trophy size={14} /> Ranking
            </button>
          </div>

          {tab === 'gifts' && (
            <section className="mt-5" aria-label="All received gifts">
              {box.gifts.length === 0 ? (
                <div className="m-card flex flex-col items-center px-5 py-10 text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F5EAFE] text-2xl" aria-hidden="true">
                    🎁
                  </span>
                  <h2 className="m-section-title mt-3">No gifts yet</h2>
                  <p className="m-body-secondary mt-1 max-w-xs">
                    When someone sends you a gift in chat, it will appear here with its count.
                  </p>
                  <Link to="/chat" className="m-btn-primary mt-4">
                    Open chats
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {box.gifts.map((gift) => (
                    <div
                      key={`${gift.gift_id}-${gift.name}`}
                      className="m-card m-card-interactive flex flex-col items-center px-3 py-4 text-center"
                    >
                      <span className="emoji text-[34px] leading-none" aria-hidden="true">{gift.emoji}</span>
                      <p className="m-card-title mt-2 max-w-full truncate text-[13px]">{gift.name}</p>
                      <p className="m-rank-text mt-1 text-[#852BEA]">
                        ×{formatCoins(gift.count)}
                      </p>
                      <p className="m-body-secondary mt-1 inline-flex items-center gap-1">
                        <Coins size={11} className="text-[#F5A623]" />
                        {formatCoins(gift.total_coins)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {tab === 'history' && (
            <section className="mt-5" aria-label="Gift history">
              <div className="m-card p-0">
                {historyLoading ? (
                  <div className="flex flex-col items-center gap-2 py-12">
                    <Loader2 size={22} className="animate-spin text-[#852BEA]" />
                    <p className="m-body-secondary">Loading history...</p>
                  </div>
                ) : historyError && history.length === 0 ? (
                  <div className="flex flex-col items-center px-5 py-10 text-center">
                    <p className="m-body text-[#E74764]">{historyError}</p>
                    <button type="button" onClick={() => void loadHistory(1, false)} className="m-btn-secondary mt-4">
                      <RefreshCw size={14} /> Try again
                    </button>
                  </div>
                ) : history.length === 0 ? (
                  <div className="flex flex-col items-center px-5 py-10 text-center">
                    <Clock3 size={24} className="text-[#B65AEF]" />
                    <h2 className="m-section-title mt-2">No gift history yet</h2>
                    <p className="m-body-secondary mt-1 max-w-xs">
                      Received gifts will be listed here with the sender and time.
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-[#F1E7FA]">
                    {history.map((entry) => (
                      <li key={entry.id} className="flex items-center gap-3 px-4 py-3">
                        <UserAvatar
                          name={entry.sender.display_name}
                          avatarUrl={entry.sender.avatar_url}
                          seed={entry.sender.id}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] text-[var(--m-text-heading)]">
                            <Link
                              to={`/profile/${entry.sender.id}`}
                              className="font-semibold hover:text-[#852BEA]"
                            >
                              {entry.sender.display_name}
                            </Link>{' '}
                            <span className="text-[var(--m-text-secondary)]">sent you</span>{' '}
                            <span className="font-medium text-[#852BEA]">
                              {entry.gift_name}
                            </span>
                          </p>
                          <p className="m-body-secondary mt-0.5">{formatDateTime(entry.created_at)}</p>
                        </div>
                        <span className="emoji shrink-0 text-[26px] leading-none" aria-hidden="true">
                          {entry.gift_emoji}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {historyError && history.length > 0 && (
                <p className="mt-2 text-center text-xs text-[#E74764]">{historyError}</p>
              )}
              {historyPagination?.hasMore && (
                <div className="mt-4 flex justify-center">
                  <button
                    type="button"
                    onClick={() => void loadHistory((historyPagination.page || 1) + 1, true)}
                    disabled={historyLoadingMore}
                    className="m-btn-secondary"
                  >
                    {historyLoadingMore ? <Loader2 size={14} className="animate-spin" /> : null}
                    {historyLoadingMore ? 'Loading...' : 'Load more'}
                  </button>
                </div>
              )}
            </section>
          )}

          {tab === 'ranking' && (
            <section className="mt-5" aria-label="Gift leaderboard">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h2 className="m-section-title flex items-center gap-2">
                    <Trophy size={18} className="text-[#F5A623]" />
                    Gift Leaderboard
                  </h2>
                  <p className="m-body-secondary mt-1">
                    Ranked by eligible gifts received, then gift value, then whoever reached the total first.
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {PERIOD_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setPeriod(option.value)}
                    aria-pressed={period === option.value}
                    className={`m-tab ${period === option.value ? 'm-tab-active' : ''}`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              {leaderboardLoading && !leaderboard ? (
                <div className="mt-5 flex flex-col items-center gap-2 py-12">
                  <Loader2 size={22} className="animate-spin text-[#852BEA]" />
                  <p className="m-body-secondary">Loading leaderboard...</p>
                </div>
              ) : leaderboardError && !leaderboard ? (
                <div className="m-card mt-5 flex flex-col items-center px-5 py-10 text-center">
                  <p className="m-body text-[#E74764]">{leaderboardError}</p>
                  <button
                    type="button"
                    onClick={() => void loadLeaderboard(period, 1, false)}
                    className="m-btn-secondary mt-4"
                  >
                    <RefreshCw size={14} /> Try again
                  </button>
                </div>
              ) : leaderboard ? (
                <>
                  {leaderboard.entries.length === 0 ? (
                    <div className="m-card mt-5 flex flex-col items-center px-5 py-10 text-center">
                      <Trophy size={24} className="text-[#B65AEF]" />
                      <h3 className="m-section-title mt-2">No gifts received yet this period</h3>
                      <p className="m-body-secondary mt-1 max-w-xs">
                        Once members receive gifts, the ranking will appear here.
                      </p>
                    </div>
                  ) : (
                    <>
                      {topThree.length > 0 && (
                        <div className="mt-6 grid grid-cols-3 items-end gap-2 sm:gap-4">
                          {topThree.map((entry) => (
                            <PodiumCard
                              key={entry.user_id}
                              entry={entry}
                              position={entry.rank as 1 | 2 | 3}
                            />
                          ))}
                        </div>
                      )}

                      {restEntries.length > 0 && (
                        <ul className="m-card mt-4 space-y-1 p-2">
                          {restEntries.map((entry) => (
                            <LeaderboardRow key={entry.user_id} entry={entry} />
                          ))}
                        </ul>
                      )}

                      {currentUserOutsideList && leaderboard.current_user && (
                        <div className="mt-4">
                          <p className="m-body-secondary mb-1.5 px-1">Your position</p>
                          <ul className="m-card p-2">
                            <LeaderboardRow entry={leaderboard.current_user} highlightCurrent />
                          </ul>
                        </div>
                      )}

                      {leaderboard.pagination.hasMore && (
                        <div className="mt-4 flex justify-center">
                          <button
                            type="button"
                            onClick={() =>
                              void loadLeaderboard(period, (leaderboard.pagination.page || 1) + 1, true)
                            }
                            disabled={leaderboardLoadingMore}
                            className="m-btn-secondary"
                          >
                            {leaderboardLoadingMore ? <Loader2 size={14} className="animate-spin" /> : null}
                            {leaderboardLoadingMore ? 'Loading...' : 'Load more'}
                          </button>
                        </div>
                      )}
                    </>
                  )}

                  {leaderboardError && (
                    <p className="mt-2 text-center text-xs text-[#E74764]">{leaderboardError}</p>
                  )}

                  <p className="m-body-secondary mt-4 text-center">
                    Period boundaries use {leaderboard.timezone} server time. Only successful, non-reversed gifts count.
                  </p>
                </>
              ) : null}
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
