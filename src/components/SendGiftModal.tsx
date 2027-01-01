import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Coins, Gift as GiftIcon, Loader2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ApiClient, type Gift } from '../api/client';
import { useAuth } from '../auth/useAuth';
import UserAvatar from './UserAvatar';
import { formatCoins } from '../lib/format';

export interface GiftRecipient {
  id: string;
  display_name: string;
  avatar_url?: string | null;
  username?: string | null;
  gender?: string | null;
  is_online?: boolean;
}

interface SendGiftModalProps {
  recipient: GiftRecipient;
  conversationId?: string | null;
  gifts?: Gift[];
  onClose: () => void;
  onSent?: (result: { message: unknown; senderBalance: number; recipientCredited: boolean; gift: Gift }) => void;
}

export default function SendGiftModal({
  recipient,
  conversationId,
  gifts: providedGifts,
  onClose,
  onSent,
}: SendGiftModalProps) {
  const { wallet, setWalletBalance } = useAuth();
  const [gifts, setGifts] = useState<Gift[]>(providedGifts || []);
  const [loading, setLoading] = useState(!providedGifts?.length);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  const balance = wallet?.balance ?? 0;

  useEffect(() => {
    if (providedGifts?.length) {
      setGifts(providedGifts);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    ApiClient.getGifts()
      .then((result) => {
        if (cancelled) return;
        setGifts(result.gifts);
      })
      .catch((err: any) => {
        if (cancelled) return;
        setLoadError(err?.message || 'Could not load gifts.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [providedGifts]);

  const sortedGifts = useMemo(
    () => gifts.slice().sort((a, b) => {
      if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
      return a.coin_cost - b.coin_cost;
    }),
    [gifts]
  );

  const selected = sortedGifts.find((gift) => gift.id === selectedId) || null;
  const affordable = selected ? balance >= selected.coin_cost : false;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !sending) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose, sending]);

  async function handleSend() {
    if (!selected || sending || !affordable) return;
    setSending(true);
    setError(null);
    try {
      let chatId = conversationId || null;
      if (!chatId) {
        const started = await ApiClient.startConversation(recipient.id);
        chatId = started.conversation.id;
      }
      const result = await ApiClient.sendGift(chatId, selected.id);
      setWalletBalance(result.senderBalance);
      onSent?.({ ...result, gift: selected });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Gift could not be sent.');
    } finally {
      setSending(false);
    }
  }

  return createPortal(
    <div
      className="m-modal-backdrop fixed inset-0 z-[200] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !sending) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Send a Gift to ${recipient.display_name}`}
        className="m-modal-panel flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[28px] border border-[color:var(--m-card-border)] bg-[var(--m-card-bg)] shadow-2xl sm:rounded-[26px]"
      >
        <div className="flex shrink-0 items-start gap-3 border-b border-[color:var(--m-card-border)] px-4 pb-3 pt-4 sm:px-5">
          <div className="relative shrink-0">
            <UserAvatar
              name={recipient.display_name}
              avatarUrl={recipient.avatar_url}
              seed={recipient.id}
              size="md"
            />
            {recipient.is_online && (
              <span className="absolute -bottom-0.5 -right-0.5 block h-3 w-3 rounded-full border-2 border-[var(--m-card-bg)] bg-[#19C878]" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="m-card-title break-words">Send a Gift to {recipient.display_name}</h2>
            {recipient.username && (
              <p className="m-body-secondary mt-0.5 truncate">@{recipient.username}</p>
            )}
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={() => {
              if (!sending) onClose();
            }}
            className="m-icon-btn h-9 w-9"
            aria-label="Close send gift"
          >
            <X size={17} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
              <Loader2 size={22} className="animate-spin text-[#852BEA]" />
              <p className="m-body-secondary">Loading gift catalog...</p>
            </div>
          ) : loadError ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-4 text-center">
              <p className="text-sm text-red-600">{loadError}</p>
            </div>
          ) : sortedGifts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#E7D5F8] px-4 py-10 text-center">
              <GiftIcon size={24} className="mx-auto text-[#B65AEF]" />
              <p className="m-body-secondary mt-2">No gifts are available right now.</p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              {sortedGifts.map((gift) => {
                const isSelected = gift.id === selectedId;
                const canAfford = balance >= gift.coin_cost;
                return (
                  <button
                    key={gift.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(gift.id);
                      setError(null);
                    }}
                    aria-pressed={isSelected}
                    title={`${gift.name} · ${formatCoins(gift.coin_cost)} coins`}
                    aria-label={`${gift.name}, ${formatCoins(gift.coin_cost)} coins${canAfford ? '' : ', not enough coins'}`}
                    className={`m-gift-option relative flex h-[70px] items-center justify-center rounded-2xl border p-2 text-center ${
                      isSelected
                        ? 'm-gift-option-selected border-[#852BEA] bg-[#F5EAFE]'
                        : 'border-[color:var(--m-card-border)] bg-[var(--m-card-bg)] hover:border-[#DCC6F5]'
                    }`}
                  >
                    <span className="emoji text-[34px] leading-none" aria-hidden="true">{gift.emoji}</span>
                    {isSelected && (
                      <span
                        className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#852BEA] text-white"
                        aria-hidden="true"
                      >
                        <Check size={10} strokeWidth={3.2} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {error && (
            <div role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
              {error}
            </div>
          )}
        </div>

        <div className="shrink-0 border-t border-[color:var(--m-card-border)] bg-[var(--m-card-bg)] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <span className="m-body-secondary">Your balance</span>
            <span className="m-coin-text inline-flex items-center gap-1.5 text-[#F5A623]">
              <Coins size={15} />
              {formatCoins(balance)}
            </span>
          </div>
          {selected && !affordable ? (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#FFD9DF] bg-[#FFF5F7] px-3.5 py-2.5">
              <p className="m-body-secondary text-[#E74764]">
                You need {formatCoins(Math.max(0, selected.coin_cost - balance))} more coins.
              </p>
              <Link to="/wallet" onClick={onClose} className="m-link shrink-0 text-xs font-semibold">
                Top up
              </Link>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={!selected || sending || !affordable}
              className="m-btn-primary w-full"
            >
              {sending ? <Loader2 size={16} className="animate-spin" /> : <GiftIcon size={16} />}
              {sending
                ? 'Sending...'
                : selected
                  ? `Send Gift · ${formatCoins(selected.coin_cost)} coins`
                  : 'Select a gift'}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
