import { createContext } from 'react';

export interface CallPeer {
  id: string;
  display_name: string;
}

export type CallPhase = 'outgoing' | 'incoming' | 'connecting' | 'active' | 'ended';

export interface CallInfo {
  conversationId: string;
  peer: CallPeer;
  role: 'caller' | 'callee';
  phase: CallPhase;
  reason?: string;
}

export interface CallContextType {
  call: CallInfo | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  micEnabled: boolean;
  cameraEnabled: boolean;
  callError: string | null;
  startCall: (peer: CallPeer, conversationId: string) => Promise<void>;
  acceptCall: () => Promise<void>;
  declineCall: () => void;
  endCall: () => void;
  toggleMic: () => void;
  toggleCamera: () => void;
  clearCallError: () => void;
}

export const CallContext = createContext<CallContextType | null>(null);
