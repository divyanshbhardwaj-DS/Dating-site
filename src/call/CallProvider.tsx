import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CallContext, type CallInfo, type CallPeer } from './CallContext';
import { addRealtimeListener, sendRealtimeMessage } from '../lib/realtime';
import { useAuth } from '../auth/useAuth';
import VideoCallOverlay from './VideoCallOverlay';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const RING_TIMEOUT_MS = 45000;

function describeMediaError(err: any): string {
  switch (err?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Camera and microphone permission was denied.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No camera or microphone was found on this device.';
    case 'NotReadableError':
      return 'Your camera or microphone is already in use by another app.';
    case 'UnsupportedError':
      return 'Video calls are not supported in this browser.';
    default:
      return 'Could not access your camera and microphone.';
  }
}

export function CallProvider({ children }: { children: React.ReactNode }) {
  const { profile } = useAuth();
  const [call, setCallState] = useState<CallInfo | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [micEnabled, setMicEnabled] = useState(true);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [callError, setCallError] = useState<string | null>(null);

  const callRef = useRef<CallInfo | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);
  const remoteDescriptionSetRef = useRef(false);
  const ringTimeoutRef = useRef<number | null>(null);
  const profileRef = useRef(profile);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  function setCall(next: CallInfo | null) {
    callRef.current = next;
    setCallState(next);
  }

  function signal(to: string, type: string, data: unknown) {
    return sendRealtimeMessage({ type, to, data });
  }

  function clearRingTimeout() {
    if (ringTimeoutRef.current !== null) {
      window.clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
  }

  function clearPeerAndMedia() {
    clearRingTimeout();
    const pc = pcRef.current;
    pcRef.current = null;
    if (pc) {
      try {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.close();
      } catch {
        // ignore
      }
    }
    const stream = localStreamRef.current;
    localStreamRef.current = null;
    if (stream) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
    }
    pendingCandidatesRef.current = [];
    pendingOfferRef.current = null;
    remoteDescriptionSetRef.current = false;
    setLocalStream(null);
    setRemoteStream(null);
    setMicEnabled(true);
    setCameraEnabled(true);
  }

  function cleanupCall() {
    clearPeerAndMedia();
    setCall(null);
  }

  function finishWithMessage(message: string) {
    const current = callRef.current;
    clearPeerAndMedia();
    if (!current) {
      setCallError(message);
      return;
    }
    const ended: CallInfo = { ...current, phase: 'ended', reason: message };
    setCall(ended);
    window.setTimeout(() => {
      if (callRef.current === ended) setCall(null);
    }, 3500);
  }

  function updatePhase(phase: CallInfo['phase']) {
    const current = callRef.current;
    if (current) setCall({ ...current, phase });
  }

  async function getMedia(): Promise<MediaStream> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      const error = new Error('unsupported');
      error.name = 'UnsupportedError';
      throw error;
    }
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    localStreamRef.current = stream;
    setLocalStream(stream);
    return stream;
  }

  function flushCandidates() {
    const pc = pcRef.current;
    if (!pc) return;
    const queued = pendingCandidatesRef.current;
    pendingCandidatesRef.current = [];
    for (const candidate of queued) {
      pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
    }
  }

  function createPeerConnection(peerId: string, stream: MediaStream): RTCPeerConnection {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    pcRef.current = pc;

    stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        signal(peerId, 'call:ice', { candidate: event.candidate.toJSON() });
      }
    };

    pc.ontrack = (event) => {
      let remote = event.streams[0];
      if (!remote) {
        remote = new MediaStream();
        remote.addTrack(event.track);
      }
      setRemoteStream(remote);
      updatePhase('active');
    };

    pc.onconnectionstatechange = () => {
      if (pcRef.current !== pc) return;
      if (pc.connectionState === 'connected') {
        updatePhase('active');
      } else if (pc.connectionState === 'failed') {
        const current = callRef.current;
        if (current) signal(current.peer.id, 'call:end', {});
        finishWithMessage('Connection failed. Please try again.');
      }
    };

    return pc;
  }

  async function handleOffer(offer: RTCSessionDescriptionInit) {
    const current = callRef.current;
    if (!current) return;
    const pc = pcRef.current;
    if (!pc) {
      pendingOfferRef.current = offer;
      return;
    }
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      remoteDescriptionSetRef.current = true;
      flushCandidates();
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      signal(current.peer.id, 'call:answer', { answer: pc.localDescription ?? answer });
    } catch (err) {
      console.error('[CALL] Failed to handle offer:', err);
      signal(current.peer.id, 'call:end', {});
      finishWithMessage('Could not establish the call.');
    }
  }

  async function handleCallAccepted(from: string) {
    const current = callRef.current;
    if (!current || current.role !== 'caller' || current.peer.id !== from) return;
    if (current.phase !== 'outgoing') return;
    clearRingTimeout();
    const stream = localStreamRef.current;
    if (!stream) {
      finishWithMessage('Call media is unavailable.');
      return;
    }
    try {
      const pc = createPeerConnection(current.peer.id, stream);
      updatePhase('connecting');
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      signal(current.peer.id, 'call:offer', { offer: pc.localDescription ?? offer });
    } catch (err) {
      console.error('[CALL] Failed to create offer:', err);
      signal(current.peer.id, 'call:end', {});
      finishWithMessage('Could not establish the call.');
    }
  }

  async function handleCallAnswered(from: string, data: any) {
    const current = callRef.current;
    if (!current || current.role !== 'caller' || current.peer.id !== from) return;
    const pc = pcRef.current;
    if (!pc || !data?.answer) return;
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
      remoteDescriptionSetRef.current = true;
      flushCandidates();
    } catch (err) {
      console.error('[CALL] Failed to apply answer:', err);
    }
  }

  function handleIce(from: string, data: any) {
    const current = callRef.current;
    if (!current || current.peer.id !== from) return;
    const candidate = data?.candidate;
    if (!candidate) return;
    const pc = pcRef.current;
    if (!pc || !remoteDescriptionSetRef.current) {
      pendingCandidatesRef.current.push(candidate);
      return;
    }
    pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
  }

  function handleSignal(payload: any) {
    if (!payload) return;
    const { from, kind, data } = payload;
    if (!from || !kind) return;
    const current = callRef.current;

    if (kind === 'call:invite') {
      if (current && current.phase !== 'ended') {
        signal(from, 'call:reject', { reason: 'busy' });
        return;
      }
      const caller = data?.caller;
      const conversationId = data?.conversationId;
      if (!caller?.id || !conversationId) return;
      clearPeerAndMedia();
      setCallError(null);
      setCall({
        conversationId,
        peer: { id: from, display_name: caller.display_name || 'Someone' },
        role: 'callee',
        phase: 'incoming',
      });
      return;
    }

    if (!current || current.peer.id !== from) return;

    switch (kind) {
      case 'call:accept':
        if (current.role === 'caller') void handleCallAccepted(from);
        break;
      case 'call:reject':
        if (current.role === 'caller') {
          const reason =
            data?.reason === 'busy'
              ? 'That user is busy on another call.'
              : data?.reason === 'media'
                ? 'They could not access their camera or microphone.'
                : 'Call declined.';
          finishWithMessage(reason);
        }
        break;
      case 'call:offer':
        if (current.role === 'callee' && data?.offer) void handleOffer(data.offer);
        break;
      case 'call:answer':
        if (current.role === 'caller') void handleCallAnswered(from, data);
        break;
      case 'call:ice':
        handleIce(from, data);
        break;
      case 'call:end':
        if (current.phase !== 'ended') {
          if (current.role === 'callee' && current.phase === 'incoming') cleanupCall();
          else finishWithMessage('Call ended.');
        }
        break;
    }
  }

  // Signaling listener (registered once; helpers use refs for current state).
  useEffect(() => {
    const remove = addRealtimeListener((event) => {
      if (event.type === 'call:signal') {
        handleSignal(event.payload);
      } else if (event.type === 'call:unavailable') {
        const current = callRef.current;
        if (
          current &&
          current.role === 'caller' &&
          current.phase === 'outgoing' &&
          event.payload?.to === current.peer.id
        ) {
          finishWithMessage('That user is not online right now.');
        }
      }
    });
    return remove;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tear down on logout / unmount.
  useEffect(() => {
    if (!profile) {
      const current = callRef.current;
      if (current) {
        if (current.phase !== 'ended') signal(current.peer.id, 'call:end', {});
        cleanupCall();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  useEffect(() => {
    return () => {
      const current = callRef.current;
      if (current && current.phase !== 'ended') signal(current.peer.id, 'call:end', {});
      clearPeerAndMedia();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startCall = useCallback(async (peer: CallPeer, conversationId: string) => {
    if (callRef.current && callRef.current.phase !== 'ended') return;
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof RTCPeerConnection === 'undefined'
    ) {
      setCallError('Video calls are not supported in this browser.');
      return;
    }
    const me = profileRef.current;
    if (!me) return;

    setCallError(null);
    try {
      clearPeerAndMedia();
      await getMedia();
    } catch (err: any) {
      clearPeerAndMedia();
      setCallError(describeMediaError(err));
      return;
    }

    setCall({ conversationId, peer, role: 'caller', phase: 'outgoing' });
    const sent = signal(peer.id, 'call:invite', {
      conversationId,
      caller: { id: me.id, display_name: me.display_name },
    });
    if (!sent) {
      finishWithMessage('You are not connected to realtime. Please try again.');
      return;
    }

    clearRingTimeout();
    ringTimeoutRef.current = window.setTimeout(() => {
      const current = callRef.current;
      if (current && current.role === 'caller' && current.phase === 'outgoing') {
        signal(current.peer.id, 'call:end', {});
        finishWithMessage('No answer.');
      }
    }, RING_TIMEOUT_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const acceptCall = useCallback(async () => {
    const current = callRef.current;
    if (!current || current.role !== 'callee' || current.phase !== 'incoming') return;
    setCallError(null);
    try {
      const stream = await getMedia();
      createPeerConnection(current.peer.id, stream);
      updatePhase('connecting');
      signal(current.peer.id, 'call:accept', { conversationId: current.conversationId });
      const queuedOffer = pendingOfferRef.current;
      if (queuedOffer) {
        pendingOfferRef.current = null;
        void handleOffer(queuedOffer);
      }
    } catch (err: any) {
      console.error('[CALL] Failed to accept call:', err);
      signal(current.peer.id, 'call:reject', { reason: 'media' });
      finishWithMessage(describeMediaError(err));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const declineCall = useCallback(() => {
    const current = callRef.current;
    if (!current) return;
    if (current.phase === 'incoming') {
      signal(current.peer.id, 'call:reject', { reason: 'declined' });
    }
    cleanupCall();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const endCall = useCallback(() => {
    const current = callRef.current;
    if (!current) return;
    if (current.phase !== 'ended') {
      signal(current.peer.id, 'call:end', {});
    }
    cleanupCall();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleMic = useCallback(() => {
    const tracks = localStreamRef.current?.getAudioTracks() ?? [];
    if (!tracks.length) return;
    const next = !tracks[0].enabled;
    tracks.forEach((track) => {
      track.enabled = next;
    });
    setMicEnabled(next);
  }, []);

  const toggleCamera = useCallback(() => {
    const tracks = localStreamRef.current?.getVideoTracks() ?? [];
    if (!tracks.length) return;
    const next = !tracks[0].enabled;
    tracks.forEach((track) => {
      track.enabled = next;
    });
    setCameraEnabled(next);
  }, []);

  const clearCallError = useCallback(() => setCallError(null), []);

  useEffect(() => {
    if (!callError) return;
    const timer = window.setTimeout(() => setCallError(null), 6000);
    return () => window.clearTimeout(timer);
  }, [callError]);

  const value = useMemo(
    () => ({
      call,
      localStream,
      remoteStream,
      micEnabled,
      cameraEnabled,
      callError,
      startCall,
      acceptCall,
      declineCall,
      endCall,
      toggleMic,
      toggleCamera,
      clearCallError,
    }),
    [
      call,
      localStream,
      remoteStream,
      micEnabled,
      cameraEnabled,
      callError,
      startCall,
      acceptCall,
      declineCall,
      endCall,
      toggleMic,
      toggleCamera,
      clearCallError,
    ]
  );

  return (
    <CallContext.Provider value={value}>
      {children}
      {call && (
        <VideoCallOverlay
          call={call}
          localStream={localStream}
          remoteStream={remoteStream}
          micEnabled={micEnabled}
          cameraEnabled={cameraEnabled}
          onAccept={() => void acceptCall()}
          onDecline={declineCall}
          onEnd={endCall}
          onToggleMic={toggleMic}
          onToggleCamera={toggleCamera}
        />
      )}
      {!call && callError && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[120] px-4 py-2.5 rounded-2xl bg-red-500/15 border border-red-500/40 text-sm text-red-100 shadow-2xl max-w-[90vw] text-center">
          {callError}
        </div>
      )}
    </CallContext.Provider>
  );
}
