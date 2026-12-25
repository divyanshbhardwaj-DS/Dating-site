import { useEffect, useRef } from 'react';
import {
  Mic,
  MicOff,
  PhoneOff,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import type { CallInfo } from './CallContext';

interface VideoCallOverlayProps {
  call: CallInfo;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  micEnabled: boolean;
  cameraEnabled: boolean;
  onAccept: () => void;
  onDecline: () => void;
  onEnd: () => void;
  onToggleMic: () => void;
  onToggleCamera: () => void;
}

function StreamVideo({
  stream,
  muted,
  mirrored,
  className,
}: {
  stream: MediaStream;
  muted?: boolean;
  mirrored?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    el.play().catch(() => {});
    return () => {
      el.srcObject = null;
    };
  }, [stream]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={`${className || ''} ${mirrored ? 'scale-x-[-1]' : ''}`}
    />
  );
}

function initialsOf(name: string): string {
  return (
    name
      .split(' ')
      .map((part) => part[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase() || '?'
  );
}

function RoundButton({
  onClick,
  label,
  tone,
  children,
}: {
  onClick: () => void;
  label: string;
  tone: 'neutral' | 'danger' | 'success' | 'active';
  children: React.ReactNode;
}) {
  const toneClass =
    tone === 'danger'
      ? 'bg-red-500 hover:bg-red-400 text-white shadow-lg shadow-red-500/30'
      : tone === 'success'
        ? 'bg-emerald-500 hover:bg-emerald-400 text-white shadow-lg shadow-emerald-500/30'
        : tone === 'active'
          ? 'bg-white text-surface-dark hover:bg-white/90'
          : 'bg-white/10 hover:bg-white/20 text-white border border-white/15';
  return (
    <div className="flex flex-col items-center gap-1.5">
      <button
        type="button"
        onClick={onClick}
        className={`w-13 h-13 min-w-12 min-h-12 rounded-full flex items-center justify-center transition ${toneClass}`}
        title={label}
        aria-label={label}
      >
        {children}
      </button>
      <span className="text-[11px] text-white/60">{label}</span>
    </div>
  );
}

export default function VideoCallOverlay({
  call,
  localStream,
  remoteStream,
  micEnabled,
  cameraEnabled,
  onAccept,
  onDecline,
  onEnd,
  onToggleMic,
  onToggleCamera,
}: VideoCallOverlayProps) {
  const ended = call.phase === 'ended';
  const incoming = call.phase === 'incoming';
  const showRemote = Boolean(remoteStream) && !ended && !incoming;
  const showLocal = Boolean(localStream) && !incoming && !ended;

  const statusText =
    call.phase === 'outgoing'
      ? `Calling ${call.peer.display_name}...`
      : call.phase === 'incoming'
        ? `${call.peer.display_name} is calling you`
        : call.phase === 'connecting'
          ? 'Connecting...'
          : call.phase === 'active'
            ? 'Connected'
            : call.reason || 'Call ended';

  return (
    <div className="force-dark fixed inset-0 z-[100] bg-black/90 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
      <div className="relative w-full max-w-4xl max-h-[92dvh] overflow-y-auto overscroll-contain rounded-3xl border border-white/10 bg-surface-dark shadow-2xl">
        <div className="relative w-full aspect-video bg-black flex items-center justify-center overflow-hidden">
          {showRemote && remoteStream ? (
            <StreamVideo stream={remoteStream} className="w-full h-full object-cover" />
          ) : (
            <div className="flex flex-col items-center gap-4 px-6 text-center">
              <div className="w-24 h-24 rounded-full bg-gradient-to-br from-primary/50 to-accent/50 border border-white/15 flex items-center justify-center text-3xl font-display font-bold">
                {initialsOf(call.peer.display_name)}
              </div>
              <div>
                <p className="font-display text-xl font-bold">{call.peer.display_name}</p>
                <p className={`mt-1 text-sm ${ended ? 'text-white/70' : 'text-white/50'}`}>{statusText}</p>
              </div>
              {incoming && (
                <div className="flex items-center gap-2 text-xs text-primary">
                  <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                  Incoming video call
                </div>
              )}
            </div>
          )}

          {call.phase === 'active' && (
            <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/50 border border-white/10 text-[11px] text-white/80 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              {call.peer.display_name}
            </div>
          )}

          {showLocal && localStream && (
            <div className="absolute bottom-3 right-3 w-28 sm:w-44 aspect-[3/4] sm:aspect-video rounded-xl overflow-hidden border border-white/25 bg-black shadow-xl">
              <StreamVideo stream={localStream} muted mirrored className="w-full h-full object-cover" />
              {!cameraEnabled && (
                <div className="absolute inset-0 bg-black/70 flex items-center justify-center">
                  <VideoOff size={18} className="text-white/70" />
                </div>
              )}
            </div>
          )}
        </div>

        <div className="p-3 sm:p-5 flex flex-wrap items-center justify-center gap-3 sm:gap-5 bg-surface-dark">
          {incoming ? (
            <>
              <RoundButton onClick={onDecline} label="Decline" tone="danger">
                <PhoneOff size={20} />
              </RoundButton>
              <RoundButton onClick={onAccept} label="Accept" tone="success">
                <Video size={20} />
              </RoundButton>
            </>
          ) : ended ? (
            <RoundButton onClick={onEnd} label="Close" tone="neutral">
              <X size={20} />
            </RoundButton>
          ) : call.phase === 'outgoing' ? (
            <RoundButton onClick={onEnd} label="Cancel" tone="danger">
              <PhoneOff size={20} />
            </RoundButton>
          ) : (
            <>
              <RoundButton
                onClick={onToggleMic}
                label={micEnabled ? 'Mute' : 'Unmute'}
                tone={micEnabled ? 'neutral' : 'active'}
              >
                {micEnabled ? <Mic size={20} /> : <MicOff size={20} />}
              </RoundButton>
              <RoundButton
                onClick={onToggleCamera}
                label={cameraEnabled ? 'Camera off' : 'Camera on'}
                tone={cameraEnabled ? 'neutral' : 'active'}
              >
                {cameraEnabled ? <Video size={20} /> : <VideoOff size={20} />}
              </RoundButton>
              <RoundButton onClick={onEnd} label="End call" tone="danger">
                <PhoneOff size={20} />
              </RoundButton>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
