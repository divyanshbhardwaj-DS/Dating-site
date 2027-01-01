import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Camera,
  Coins,
  Download,
  FileText,
  Gift as GiftIcon,
  Image as ImageIcon,
  Mic,
  MessagesSquare,
  Paperclip,
  Phone,
  Search,
  Send,
  Sparkles,
  Square,
  UserRound,
  Video,
  X,
} from 'lucide-react';
import {
  ApiClient,
  resolveMediaUrl,
  uploadFileDirect,
  type ChatMessage,
  type ConversationSummary,
  type Gift,
  type MediaCategory,
  type PublicUser,
} from '../api/client';
import {
  addRealtimeListener,
  addRealtimeStatusListener,
  sendRealtimeMessage,
} from '../lib/realtime';
import { useAuth } from '../auth/useAuth';
import { useCall } from '../call/useCall';
import { formatCoins, formatTime, genderLabel } from '../lib/format';
import CameraCapture from '../components/CameraCapture';
import SafetyMenu, { ReportOnlyButton } from '../components/SafetyMenu';
import SendGiftModal from '../components/SendGiftModal';
import UserAvatar from '../components/UserAvatar';

const MEDIA_LIMITS = {
  image: 10 * 1024 * 1024,
  video: 50 * 1024 * 1024,
  audio: 10 * 1024 * 1024,
  voice: 10 * 1024 * 1024,
  document: 10 * 1024 * 1024,
};
const MAX_RECORDING_MS = 5 * 60 * 1000;

const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  avif: 'image/avif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  ogv: 'video/ogg',
  mkv: 'video/x-matroska',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  aac: 'audio/aac',
  pdf: 'application/pdf',
  txt: 'text/plain',
  csv: 'text/csv',
  zip: 'application/zip',
  json: 'application/json',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

function mimeTypeForFile(file: File): string {
  if (file.type) return file.type.split(';')[0].trim().toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return MIME_BY_EXTENSION[ext] || 'application/octet-stream';
}

function categoryForFile(file: File, kindLabel: string, durationMs?: number): MediaCategory {
  if (kindLabel === 'voice message') return 'voice';
  const mime = mimeTypeForFile(file);
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return durationMs && durationMs > 0 ? 'voice' : 'audio';
  return 'document';
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function lastMessagePreview(last: ChatMessage | null, ownId?: string): string {
  if (!last) return 'No messages yet';
  const isOwn = last.sender_id === ownId;
  if (last.type === 'gift') {
    return `${isOwn ? 'You sent' : 'Received'} ${last.gift_name} ${last.gift_emoji}`;
  }
  const prefix = isOwn ? 'You: ' : '';
  if (last.type === 'image') return `${prefix}📷 Photo`;
  if (last.type === 'video') return `${prefix}🎥 Video`;
  if (last.type === 'voice' || last.type === 'audio') return `${prefix}🎤 Voice message`;
  if (last.type === 'file') return `${prefix}📎 ${last.file_name || 'File'}`;
  return `${prefix}${last.content}`;
}

export default function Chat() {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { startCall } = useCall();

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [gifts, setGifts] = useState<Gift[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [giftPickerOpen, setGiftPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'chats' | 'people'>('chats');
  const [search, setSearch] = useState('');
  const [connected, setConnected] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingMs, setRecordingMs] = useState(0);

  const activeConversationRef = useRef<string | undefined>(conversationId);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const messageSeq = useRef(0);

  const attachMenuRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingStartedRef = useRef(0);
  const recordingMimeRef = useRef('');
  const recordingConversationRef = useRef<string | undefined>(undefined);
  const discardRecordingRef = useRef(false);
  const recordingTimerRef = useRef<number | null>(null);
  const recordingTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    activeConversationRef.current = conversationId;
  }, [conversationId]);

  const refreshConversations = useCallback(async () => {
    try {
      const res = await ApiClient.getConversations();
      setConversations(res.conversations);
    } catch (err: any) {
      setError(err?.message || 'Could not load conversations.');
    } finally {
      setLoadingConversations(false);
    }
  }, []);

  // Initial data load
  useEffect(() => {
    let active = true;
    setLoadingConversations(true);
    Promise.all([ApiClient.getConversations(), ApiClient.listUsers(), ApiClient.getGifts()])
      .then(([convRes, userRes, giftRes]) => {
        if (!active) return;
        setConversations(convRes.conversations);
        setUsers(userRes.users);
        setGifts(giftRes.gifts);
      })
      .catch((err: any) => {
        if (active) setError(err?.message || 'Could not load chat data.');
      })
      .finally(() => {
        if (active) setLoadingConversations(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Load messages when the active conversation changes
  useEffect(() => {
    if (!conversationId) {
      setMessages([]);
      return;
    }
    const seq = ++messageSeq.current;
    setLoadingMessages(true);
    setError(null);
    setGiftPickerOpen(false);
    setAttachMenuOpen(false);
    ApiClient.getMessages(conversationId)
      .then((res) => {
        if (seq !== messageSeq.current) return;
        setMessages(res.messages);
        sendRealtimeMessage({ type: 'message:read', chatId: conversationId });
      })
      .catch((err: any) => {
        if (seq !== messageSeq.current) return;
        setMessages([]);
        setError(err?.message || 'Could not load messages.');
      })
      .finally(() => {
        if (seq === messageSeq.current) setLoadingMessages(false);
      });
  }, [conversationId]);

  const appendMessage = useCallback((message: ChatMessage) => {
    setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
  }, []);

  // Realtime updates
  useEffect(() => {
    const removeMessages = addRealtimeListener((event) => {
      if (event.type !== 'message:new') return;
      const payload = event.payload || {};
      const convId: string | undefined = payload.conversationId;
      const message: ChatMessage | undefined = payload.message;
      if (!convId || !message) return;

      if (convId === activeConversationRef.current) {
        appendMessage(message);
        sendRealtimeMessage({ type: 'message:read', chatId: convId });
      }
      void refreshConversations();
    });
    const removeStatus = addRealtimeStatusListener(setConnected);
    return () => {
      removeMessages();
      removeStatus();
    };
  }, [appendMessage, refreshConversations]);

  // Close attachment menu on outside click / Escape.
  useEffect(() => {
    if (!attachMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (attachMenuRef.current && !attachMenuRef.current.contains(event.target as Node)) {
        setAttachMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAttachMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [attachMenuOpen]);

  useEffect(() => {
    setAttachMenuOpen(false);
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, conversationId]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === conversationId) || null,
    [conversations, conversationId]
  );

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => u.display_name.toLowerCase().includes(q));
  }, [users, search]);

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => c.other.display_name.toLowerCase().includes(q));
  }, [conversations, search]);

  const onlineUsers = useMemo(() => users.filter((user) => user.is_online), [users]);

  async function handleStartConversation(user: PublicUser) {
    setError(null);
    try {
      const res = await ApiClient.startConversation(user.id);
      await refreshConversations();
      setTab('chats');
      navigate(`/chat/${res.conversation.id}`);
    } catch (err: any) {
      setError(err?.message || 'Could not start conversation.');
    }
  }

  const uploadMediaFile = useCallback(
    async (file: File, kindLabel: string, durationMs?: number, targetConversationId?: string) => {
      const convId = targetConversationId || conversationId;
      if (!convId) return;
      const category = categoryForFile(file, kindLabel, durationMs);
      const limit = MEDIA_LIMITS[category];
      if (file.size > limit) {
        setError(
          `${kindLabel === 'voice message' ? 'Voice messages' : category === 'image' ? 'Images' : category === 'video' ? 'Videos' : 'Files'} must be ${
            Math.round(limit / (1024 * 1024))
          } MB or smaller.`
        );
        return;
      }

      setUploading(kindLabel);
      setUploadProgress(0);
      setError(null);
      let uploadedMediaId: string | null = null;
      try {
        const fileName = file.name || `upload-${Date.now()}`;
        // Direct-to-Supabase signed upload, then attach the completed media to
        // a chat message by mediaId. The file never passes through Express.
        const uploaded = await uploadFileDirect(
          {
            scope: 'chat',
            chatId: convId,
            category,
            fileName,
            contentType: mimeTypeForFile(file),
            size: file.size,
          },
          file,
          durationMs,
          (percent) => setUploadProgress(percent)
        );
        uploadedMediaId = uploaded.media.id;
        const res = await ApiClient.sendUploadedMedia(convId, uploaded.media.id);
        uploadedMediaId = null;
        if (convId === activeConversationRef.current) appendMessage(res.message);
        void refreshConversations();
      } catch (err: any) {
        // If the object uploaded successfully but the message could not be
        // created, remove the orphaned media record/object.
        if (uploadedMediaId) {
          void ApiClient.deleteMedia(uploadedMediaId).catch(() => {});
        }
        setError(err?.message || `Could not send ${kindLabel}.`);
      } finally {
        setUploading(null);
        setUploadProgress(null);
      }
    },
    [conversationId, appendMessage, refreshConversations]
  );

  function handleFilePicked(
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'image' | 'video' | 'document'
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !conversationId || uploading) return;

    if (kind === 'image' && !file.type.startsWith('image/')) {
      setError('Please choose an image file.');
      return;
    }
    if (kind === 'video' && !file.type.startsWith('video/')) {
      setError('Please choose a video file.');
      return;
    }
    if (file.size > MEDIA_LIMITS[kind]) {
      const limitMb = Math.round(MEDIA_LIMITS[kind] / (1024 * 1024));
      const label = kind === 'image' ? 'Images' : kind === 'video' ? 'Videos' : 'Documents';
      setError(`${label} must be ${limitMb} MB or smaller.`);
      return;
    }
    void uploadMediaFile(file, kind === 'image' ? 'image' : kind === 'video' ? 'video' : 'file');
  }

  function clearRecordingTimers() {
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (recordingTimeoutRef.current !== null) {
      window.clearTimeout(recordingTimeoutRef.current);
      recordingTimeoutRef.current = null;
    }
  }

  function cleanupRecordingStream() {
    recordingStreamRef.current?.getTracks().forEach((track) => track.stop());
    recordingStreamRef.current = null;
  }

  function finishRecording(discard: boolean) {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    discardRecordingRef.current = discard;
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        clearRecordingTimers();
        cleanupRecordingStream();
        mediaRecorderRef.current = null;
        setRecording(false);
        setRecordingMs(0);
      }
    }
  }

  async function startRecording() {
    if (!conversationId || uploading || recording) return;
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setError('Voice recording is not supported in this browser.');
      return;
    }
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferred = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
      const mimeType = preferred.find((m) => {
        try {
          return MediaRecorder.isTypeSupported(m);
        } catch {
          return false;
        }
      });
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      recordingStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      recordedChunksRef.current = [];
      recordingMimeRef.current = recorder.mimeType || mimeType || 'audio/webm';
      recordingConversationRef.current = conversationId;
      recordingStartedRef.current = Date.now();
      discardRecordingRef.current = false;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) recordedChunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const chunks = recordedChunksRef.current;
        recordedChunksRef.current = [];
        const mime = recordingMimeRef.current || 'audio/webm';
        const duration = Date.now() - recordingStartedRef.current;
        const targetConversation = recordingConversationRef.current;
        const discard = discardRecordingRef.current;

        clearRecordingTimers();
        cleanupRecordingStream();
        mediaRecorderRef.current = null;
        setRecording(false);
        setRecordingMs(0);

        if (discard) return;
        const blob = new Blob(chunks, { type: mime });
        if (blob.size === 0) {
          setError('Recording was too short. Please try again.');
          return;
        }
        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
        const file = new File([blob], `voice-${Date.now()}.${ext}`, {
          type: mime.split(';')[0],
        });
        void uploadMediaFile(file, 'voice message', duration, targetConversation);
      };

      recorder.start();
      setRecording(true);
      setRecordingMs(0);
      recordingTimerRef.current = window.setInterval(
        () => setRecordingMs(Date.now() - recordingStartedRef.current),
        200
      );
      recordingTimeoutRef.current = window.setTimeout(() => finishRecording(false), MAX_RECORDING_MS);
    } catch (err: any) {
      cleanupRecordingStream();
      setError(
        err?.name === 'NotAllowedError' || err?.name === 'SecurityError'
          ? 'Microphone permission was denied. Allow microphone access to record voice messages.'
          : 'Could not start recording.'
      );
    }
  }

  useEffect(() => {
    return () => {
      clearRecordingTimers();
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        discardRecordingRef.current = true;
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      recordingStreamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function handleSendText(e: React.FormEvent) {
    e.preventDefault();
    if (!conversationId || sending) return;
    const content = draft.trim();
    if (!content) return;

    setSending(true);
    setError(null);
    setDraft('');
    try {
      const res = await ApiClient.sendMessage(conversationId, content);
      appendMessage(res.message);
      void refreshConversations();
    } catch (err: any) {
      setDraft(content);
      setError(err?.message || 'Message could not be sent.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="h-full w-full bg-bg-luxury text-white flex flex-col overflow-hidden">
      <div className="flex-1 min-h-0 max-w-7xl w-full mx-auto md:p-4">
        <div className="h-full glass-panel !rounded-none md:!rounded-3xl overflow-hidden flex">
          {/* Sidebar */}
          <aside
            className={`w-full md:w-80 lg:w-96 shrink-0 border-r border-white/10 flex flex-col min-h-0 ${
              conversationId ? 'hidden md:flex' : 'flex'
            }`}
          >
            <div className="p-4 border-b border-[color:var(--m-card-border)]">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="m-title flex items-center gap-2">
                  <MessagesSquare size={20} className="text-[#852BEA]" />
                  Chat
                </h2>
              </div>

              <div className="relative m-search-wrap">
                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#852BEA]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={tab === 'chats' ? 'Search chats' : 'Search people'}
                  className="m-input w-full !pl-10"
                />
              </div>

              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => setTab('chats')}
                  className={`m-tab flex-1 ${tab === 'chats' ? 'm-tab-active' : ''}`}
                  aria-pressed={tab === 'chats'}
                >
                  Chats
                </button>
                <button
                  type="button"
                  onClick={() => setTab('people')}
                  className={`m-tab flex-1 ${tab === 'people' ? 'm-tab-active' : ''}`}
                  aria-pressed={tab === 'people'}
                >
                  People ({users.length})
                </button>
              </div>

              <div className="mt-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="m-body-secondary flex items-center gap-1.5">
                    <span className="m-online-dot" />
                    Online now
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('people')}
                    className="m-link text-[11px] font-semibold"
                  >
                    See All
                  </button>
                </div>
                {onlineUsers.length > 0 ? (
                  <div className="scrollbar-none mt-2 flex gap-3 overflow-x-auto pb-1">
                    {onlineUsers.slice(0, 12).map((onlineUser) => (
                      <button
                        key={onlineUser.id}
                        type="button"
                        onClick={() => void handleStartConversation(onlineUser)}
                        className="flex w-14 shrink-0 flex-col items-center gap-1 text-center"
                        title={`Chat with ${onlineUser.display_name}`}
                      >
                        <span className="relative inline-flex">
                          <UserAvatar
                            name={onlineUser.display_name}
                            avatarUrl={onlineUser.avatar_url}
                            seed={onlineUser.id}
                            size="md"
                            className="ring-2 ring-[#E9D5FF]"
                          />
                          <span className="m-online-dot m-online-dot-pulse absolute -bottom-0.5 -right-0.5" />
                        </span>
                        <span className="m-body-secondary w-full truncate text-[10px] text-[var(--m-text-primary)]">
                          {onlineUser.display_name.split(' ')[0]}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="m-body-secondary mt-2 text-[11px]">No one is online right now.</p>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto min-h-0">
              {loadingConversations ? (
                <div className="p-6 text-sm text-white/40">Loading...</div>
              ) : tab === 'chats' ? (
                filteredConversations.length === 0 ? (
                  <div className="p-6 text-sm text-white/45">
                    {conversations.length === 0
                      ? 'No chats yet. Open the People tab to start a conversation.'
                      : 'No chats match your search.'}
                  </div>
                ) : (
                  <ul>
                    {filteredConversations.map((conversation) => {
                      const active = conversation.id === conversationId;
                      const last = conversation.last_message;
                      const unread = conversation.unread_count || 0;
                      return (
                        <li key={conversation.id}>
                          <div
                            className={`chat-row w-full px-4 py-3 flex items-center gap-3 border-b border-[color:var(--m-card-border)] transition ${
                              active ? 'chat-row-active' : 'hover:bg-[var(--m-lavender)]'
                            }`}
                          >
                            <Link
                              to={`/profile/${conversation.other.id}`}
                              className="relative shrink-0 rounded-full transition hover:opacity-85"
                              title={`View ${conversation.other.display_name}'s profile`}
                            >
                              <Avatar user={conversation.other} />
                              <span
                                className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--m-card-bg)] ${
                                  conversation.other.is_online ? 'bg-[#19C878]' : 'bg-[#A9A2B1]'
                                }`}
                                aria-hidden="true"
                              />
                            </Link>
                            <button
                              type="button"
                              onClick={() => navigate(`/chat/${conversation.id}`)}
                              className="min-w-0 flex-1 text-left"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-[13px] font-semibold text-[var(--m-text-heading)]">
                                  {conversation.other.display_name}
                                </span>
                                <span className="shrink-0 text-[10px] text-[var(--m-text-muted)]">
                                  {formatTime(conversation.last_message_at)}
                                </span>
                              </div>
                              <div className="mt-0.5 flex items-center justify-between gap-2">
                                <p className="m-body-secondary truncate">
                                  {lastMessagePreview(last, profile?.id)}
                                </p>
                                {unread > 0 && (
                                  <span className="flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-[#852BEA] px-1 text-[9px] font-bold leading-none text-[#FFFFFF]">
                                    {unread > 99 ? '99+' : unread}
                                  </span>
                                )}
                              </div>
                              <p className={`mt-0.5 text-[10px] ${conversation.other.is_online ? 'text-[#19C878]' : 'text-[var(--m-text-muted)]'}`}>
                                {conversation.other.is_online ? 'Online' : 'Offline'}
                              </p>
                            </button>
                            <Link
                              to={`/profile/${conversation.other.id}`}
                              className="shrink-0 rounded-lg p-1.5 text-[var(--m-text-muted)] transition hover:bg-[var(--m-lavender)] hover:text-[#852BEA]"
                              aria-label={`View ${conversation.other.display_name}'s profile`}
                            >
                              <UserRound size={15} />
                            </Link>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )
              ) : filteredUsers.length === 0 ? (
                <div className="p-6 text-sm text-white/45">
                  No other users yet. Invite a friend to sign up!
                </div>
              ) : (
                <ul>
                  {filteredUsers.map((user) => (
                    <li key={user.id}>
                      <div className="chat-row w-full px-4 py-3 flex items-center gap-3 border-b border-[color:var(--m-card-border)] transition hover:bg-[var(--m-lavender)]">
                        <Link
                          to={`/profile/${user.id}`}
                          className="relative shrink-0 rounded-full transition hover:opacity-85"
                          title={`View ${user.display_name}'s profile`}
                        >
                          <Avatar user={user} />
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--m-card-bg)] ${
                              user.is_online ? 'bg-[#19C878]' : 'bg-[#A9A2B1]'
                            }`}
                            aria-hidden="true"
                          />
                        </Link>
                        <button
                          type="button"
                          onClick={() => void handleStartConversation(user)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center gap-2">
                            <span className="truncate text-[13px] font-semibold text-[var(--m-text-heading)]">
                              {user.display_name}
                            </span>
                          </div>
                          <p className={`mt-0.5 text-[11px] ${user.is_online ? 'text-[#19C878]' : 'text-[var(--m-text-secondary)]'}`}>
                            {user.is_online ? 'Online' : genderLabel(user.gender)}
                          </p>
                        </button>
                        <Link
                          to={`/profile/${user.id}`}
                          className="shrink-0 rounded-lg p-1.5 text-[var(--m-text-muted)] transition hover:bg-[var(--m-lavender)] hover:text-[#852BEA]"
                          aria-label={`View ${user.display_name}'s profile`}
                        >
                          <UserRound size={15} />
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>

          {/* Thread */}
          <section
            className={`flex-1 min-w-0 flex flex-col min-h-0 ${
              conversationId ? 'flex' : 'hidden md:flex'
            }`}
          >
            {!conversationId ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
                <div className="w-16 h-16 rounded-2xl bg-[#F5EAFE] border border-[#E7D5F8] flex items-center justify-center mb-4">
                  <MessagesSquare size={28} className="text-[#852BEA]" />
                </div>
                <h2 className="m-section-title">Pick a conversation</h2>
                <p className="m-body-secondary mt-2 max-w-xs">
                  Choose an existing chat or find someone new in the People tab to start talking.
                </p>
              </div>
            ) : (
              <>
                {/* Thread header */}
                <header className="px-4 py-3 border-b border-[color:var(--m-card-border)] bg-[var(--m-card-bg)] flex items-center gap-3 shrink-0">
                  <button
                    onClick={() => navigate('/chat')}
                    className="m-icon-btn h-9 w-9 md:hidden"
                    aria-label="Back to conversations"
                  >
                    <ArrowLeft size={18} />
                  </button>
                  {activeConversation ? (
                    <>
                      <Link
                        to={`/profile/${activeConversation.other.id}`}
                        className="flex min-w-0 items-center gap-3 rounded-xl transition hover:opacity-85"
                        title={`View ${activeConversation.other.display_name}'s profile`}
                      >
                        <Avatar user={activeConversation.other} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-semibold text-[var(--m-text-heading)]">
                            {activeConversation.other.display_name}
                          </p>
                          <p className={`flex items-center gap-1.5 text-[11px] ${activeConversation.other.is_online ? 'text-[#19C878]' : 'text-[var(--m-text-secondary)]'}`}>
                            <span className={`inline-block h-2 w-2 rounded-full ${activeConversation.other.is_online ? 'bg-[#19C878]' : 'bg-[#A9A2B1]'}`} />
                            {activeConversation.other.is_online
                              ? 'Online'
                              : `Offline · ${genderLabel(activeConversation.other.gender)}`}
                          </p>
                        </div>
                      </Link>
                      <div className="flex-1" />
                      <button
                        type="button"
                        onClick={() =>
                          void startCall(
                            {
                              id: activeConversation.other.id,
                              display_name: activeConversation.other.display_name,
                            },
                            activeConversation.id
                          )
                        }
                        disabled={!connected}
                        className="m-icon-btn h-10 w-10 !border-emerald-300 !bg-emerald-50 !text-emerald-600 disabled:opacity-40"
                        title={connected ? 'Start video call' : 'Connecting to realtime...'}
                        aria-label="Start video call"
                      >
                        <Phone size={17} />
                      </button>
                      <SafetyMenu
                        target={{
                          userId: activeConversation.other.id,
                          targetType: 'user',
                          targetId: activeConversation.other.id,
                          displayName: activeConversation.other.display_name,
                        }}
                        buttonClassName="m-icon-btn h-10 w-10 shrink-0"
                        onBlocked={() => navigate('/chat', { replace: true })}
                      />
                    </>
                  ) : (
                    <div className="h-8 w-40 rounded bg-white/5 animate-pulse" />
                  )}
                </header>

                {/* Messages */}
                <div className="chat-wallpaper flex-1 overflow-y-auto p-4 space-y-3 min-h-0">
                  {loadingMessages ? (
                    <div className="flex h-full flex-col items-center justify-center gap-3 py-10">
                      <div className="w-8 h-8 rounded-full border-2 border-white/10 border-t-primary animate-spin" />
                      <p className="text-xs text-white/50">Loading messages...</p>
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center py-10">
                      <Sparkles size={20} className="text-primary mb-2" />
                      <p className="text-sm text-white/45">
                        Say hello, or break the ice with an emoji gift.
                      </p>
                    </div>
                  ) : (
                    messages.map((message) => (
                      <MessageBubble
                        key={message.id}
                        message={message}
                        isOwn={message.sender_id === profile?.id}
                        recipientIsFemale={activeConversation?.other.gender === 'female'}
                        viewerIsFemale={profile?.gender === 'female'}
                        recipientName={activeConversation?.other.display_name}
                        sender={message.sender_id === profile?.id ? undefined : activeConversation?.other}
                      />
                    ))
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Error / upload status / composer */}
                {error && (
                  <div className="mx-4 mb-2 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200 flex items-center justify-between gap-3">
                    <span>{error}</span>
                    {error.toLowerCase().includes('enough coins') && (
                      <Link to="/wallet" className="underline shrink-0">
                        Top up
                      </Link>
                    )}
                  </div>
                )}
                {uploading && (
                  <div className="mx-4 mb-2 px-3 py-2 rounded-xl bg-primary/10 border border-primary/25 text-xs text-white/75 flex items-center gap-2">
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-white/20 border-t-primary animate-spin shrink-0" />
                    <span className="flex-1">
                      Sending {uploading}
                      {uploadProgress !== null ? ` · ${uploadProgress}%` : '...'}
                    </span>
                    {uploadProgress !== null && (
                      <span className="w-20 h-1.5 rounded-full bg-white/10 overflow-hidden shrink-0">
                        <span
                          className="block h-full bg-gradient-to-r from-primary to-accent transition-all"
                          style={{ width: `${uploadProgress}%` }}
                        />
                      </span>
                    )}
                  </div>
                )}

                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleFilePicked(e, 'image')}
                />
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => handleFilePicked(e, 'video')}
                />
                <input
                  ref={docInputRef}
                  type="file"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.json,application/pdf,text/plain,text/csv,application/zip,application/json"
                  className="hidden"
                  onChange={(e) => handleFilePicked(e, 'document')}
                />

                <form onSubmit={handleSendText} className="p-2.5 sm:p-3 border-t border-[color:var(--m-card-border)] bg-[var(--m-card-bg)] flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-2 shrink-0">
                  {recording ? (
                    <>
                      <div className="flex-1 min-w-0 flex items-center gap-3 px-4 py-2.5 rounded-2xl border border-red-500/30 bg-red-500/10">
                        <span className="w-2.5 h-2.5 rounded-full bg-red-400 animate-pulse shrink-0" />
                        <span className="text-sm truncate tabular-nums">
                          Recording {formatDuration(recordingMs)}
                        </span>
                        <span className="text-xs text-white/40 hidden sm:inline">
                          {recordingMs >= MAX_RECORDING_MS - 1000 ? 'finishing...' : 'max 5:00'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => finishRecording(false)}
                        className="p-3 rounded-2xl bg-gradient-to-r from-primary to-accent text-white shadow-lg shadow-primary/25 transition shrink-0"
                        title="Stop and send voice message"
                      >
                        <Square size={16} fill="currentColor" />
                      </button>
                      <button
                        type="button"
                        onClick={() => finishRecording(true)}
                        className="p-3 rounded-2xl border border-white/10 bg-white/[0.03] text-white/60 hover:text-white hover:border-white/25 transition shrink-0"
                        title="Cancel recording"
                      >
                        <X size={18} />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setGiftPickerOpen((v) => !v);
                          setAttachMenuOpen(false);
                        }}
                        disabled={!activeConversation}
                        className={`m-icon-btn !h-10 !w-10 disabled:opacity-40 ${
                          giftPickerOpen ? '!border-[#852BEA] !bg-[#EAD8FB]' : ''
                        }`}
                        title="Send emoji gift"
                        aria-label="Send emoji gift"
                      >
                        <GiftIcon size={18} />
                      </button>
                      <div className="relative shrink-0" ref={attachMenuRef}>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachMenuOpen((v) => !v);
                            setGiftPickerOpen(false);
                          }}
                          disabled={!activeConversation || !!uploading}
                          className={`m-icon-btn !h-10 !w-10 disabled:opacity-40 ${
                            attachMenuOpen ? '!border-[#852BEA] !bg-[#EAD8FB]' : ''
                          }`}
                          title="Attach camera, image, video or file"
                          aria-label="Attach media"
                          aria-haspopup="menu"
                          aria-expanded={attachMenuOpen}
                        >
                          <Paperclip size={18} />
                        </button>
                        {attachMenuOpen && (
                          <div
                            role="menu"
                            aria-label="Attach media"
                            className="app-popover absolute bottom-full left-0 z-30 mb-2 w-56 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-white/10 bg-surface-dark p-1.5 shadow-2xl"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setAttachMenuOpen(false);
                                setCameraOpen(true);
                              }}
                              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-white/75 transition hover:bg-white/[0.06] hover:text-white"
                            >
                              <Camera size={16} className="text-primary shrink-0" />
                              <span className="min-w-0">
                                <span className="block">Camera</span>
                                <span className="block text-[11px] text-white/40">
                                  Take photo or video
                                </span>
                              </span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setAttachMenuOpen(false);
                                imageInputRef.current?.click();
                              }}
                              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-white/75 transition hover:bg-white/[0.06] hover:text-white"
                            >
                              <ImageIcon size={16} className="text-primary shrink-0" />
                              <span className="min-w-0">
                                <span className="block">Image</span>
                                <span className="block text-[11px] text-white/40">Up to 10 MB</span>
                              </span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setAttachMenuOpen(false);
                                videoInputRef.current?.click();
                              }}
                              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-white/75 transition hover:bg-white/[0.06] hover:text-white"
                            >
                              <Video size={16} className="text-primary shrink-0" />
                              <span className="min-w-0">
                                <span className="block">Video</span>
                                <span className="block text-[11px] text-white/40">Up to 50 MB</span>
                              </span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setAttachMenuOpen(false);
                                docInputRef.current?.click();
                              }}
                              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-white/75 transition hover:bg-white/[0.06] hover:text-white"
                            >
                              <FileText size={16} className="text-primary shrink-0" />
                              <span className="min-w-0">
                                <span className="block">File</span>
                                <span className="block text-[11px] text-white/40">Up to 10 MB</span>
                              </span>
                            </button>
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void startRecording()}
                        disabled={!activeConversation || !!uploading}
                        className="p-2.5 sm:p-3 rounded-2xl border border-white/10 bg-white/[0.03] text-white/60 hover:text-white hover:border-white/25 transition shrink-0 disabled:opacity-40"
                        title="Record voice message"
                      >
                        <Mic size={18} />
                      </button>
                      <input
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        placeholder="Type a message..."
                        maxLength={2000}
                        className="m-input order-2 sm:order-none basis-[160px] min-w-0 flex-1"
                      />
                      <button
                        type="submit"
                        disabled={!draft.trim() || sending || !activeConversation}
                        className="p-3 order-3 sm:order-none rounded-2xl bg-gradient-to-r from-primary to-accent text-white shadow-lg shadow-primary/25 disabled:opacity-40 transition shrink-0"
                        title="Send message"
                      >
                        <Send size={18} />
                      </button>
                    </>
                  )}
                </form>

                {cameraOpen && conversationId && (
                  <CameraCapture
                    onClose={() => setCameraOpen(false)}
                    onSend={(file, durationMs) => {
                      const isVideo = file.type.startsWith('video/');
                      void uploadMediaFile(file, isVideo ? 'video' : 'image', durationMs, conversationId);
                    }}
                  />
                )}

                {giftPickerOpen && activeConversation && (
                  <SendGiftModal
                    recipient={activeConversation.other}
                    conversationId={activeConversation.id}
                    gifts={gifts}
                    onClose={() => setGiftPickerOpen(false)}
                    onSent={(result) => {
                      appendMessage(result.message as ChatMessage);
                      void refreshConversations();
                    }}
                  />
                )}
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function Avatar({ user, className = 'w-10 h-10 text-xs' }: { user: PublicUser; className?: string }) {
  const initials = (user.display_name || '?')
    .split(' ')
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
  if (user.avatar_url) {
    return <img src={user.avatar_url} alt={user.display_name} className={`rounded-full object-cover shrink-0 ${className}`} />;
  }
  return (
    <div className={`rounded-full bg-gradient-to-br from-primary/40 to-accent/40 border border-white/10 flex items-center justify-center font-bold shrink-0 ${className}`}>
      {initials || '?'}
    </div>
  );
}

function MessageBubble({
  message,
  isOwn,
  recipientIsFemale,
  viewerIsFemale,
  recipientName,
  sender,
}: {
  message: ChatMessage;
  isOwn: boolean;
  recipientIsFemale: boolean;
  viewerIsFemale: boolean;
  recipientName?: string;
  sender?: PublicUser;
}) {
  const isGift = message.type === 'gift';
  return (
    <div className={`flex items-end gap-2 ${isOwn ? 'justify-end' : 'justify-start'}`}>
      {!isOwn && sender && (
        <Link
          to={`/profile/${sender.id}`}
          className="mb-1 rounded-full transition hover:opacity-80 shrink-0"
          title={`View ${sender.display_name}'s profile`}
          aria-label={`View ${sender.display_name}'s profile`}
        >
          <Avatar user={sender} className="w-7 h-7 text-[10px]" />
        </Link>
      )}
      <div
        className={`max-w-[82%] sm:max-w-[65%] rounded-2xl px-3.5 py-2.5 ${
          isOwn
            ? 'chat-bubble chat-bubble-own bg-gradient-to-br from-primary/45 to-accent/35 border border-primary/30 rounded-br-md'
            : 'chat-bubble chat-bubble-other bg-white/[0.06] border border-white/10 rounded-bl-md'
        }`}
      >
        {isGift ? (
          <div className="flex items-center gap-3">
            <span className="text-4xl leading-none">{message.gift_emoji || message.content}</span>
            <div>
              <p className="text-sm font-semibold">{message.gift_name}</p>
              <p className="text-[11px] text-amber-200/90 flex items-center gap-1">
                <Coins size={10} />
                {formatCoins(message.coin_cost)} coins
              </p>
              <p className="text-[11px] text-white/55 mt-0.5">
                {isOwn
                  ? recipientIsFemale
                    ? `${recipientName || 'Recipient'} received +${formatCoins(message.coin_cost)} coins`
                    : 'Recipient did not receive coins'
                  : viewerIsFemale
                    ? `+${formatCoins(message.coin_cost)} coins added to your wallet`
                    : 'No coins credited'}
              </p>
            </div>
          </div>
        ) : message.type === 'image' && message.media_url ? (
          <a
            href={resolveMediaUrl(message.media_url)}
            target="_blank"
            rel="noreferrer"
            title="Open image"
            className="block"
          >
            <img
              src={resolveMediaUrl(message.media_url)}
              alt={message.file_name || 'Shared image'}
              loading="lazy"
              className="rounded-xl max-h-72 max-w-full object-contain bg-black/20"
            />
          </a>
        ) : message.type === 'video' && message.media_url ? (
          <video
            src={resolveMediaUrl(message.media_url)}
            controls
            playsInline
            preload="metadata"
            className="rounded-xl max-h-72 max-w-full bg-[#000000]"
          />
        ) : message.type === 'voice' || message.type === 'audio' ? (
          message.media_url ? (
            <div className="flex flex-col gap-1 min-w-0 max-w-full">
              <div className="flex items-center gap-2 min-w-0">
                <Mic size={15} className="text-primary shrink-0" />
                <audio
                  src={resolveMediaUrl(message.media_url)}
                  controls
                  preload="metadata"
                  className="h-9 w-[170px] min-w-0 max-w-full sm:w-[220px]"
                />
              </div>
              {message.duration_ms ? (
                <span className="text-[10px] text-white/45 pl-6">
                  {message.type === 'voice' ? 'Voice message' : 'Audio'} ·{' '}
                  {formatDuration(message.duration_ms)}
                </span>
              ) : (
                <span className="text-[10px] text-white/45 pl-6">
                  {message.type === 'voice' ? 'Voice message' : 'Audio'}
                </span>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-white/50">
              <Mic size={15} />
              {message.type === 'voice' ? 'Voice message' : 'Audio'} is no longer available.
            </div>
          )
        ) : message.type === 'file' ? (
          message.media_url ? (
            <a
              href={resolveMediaUrl(message.media_url)}
              target="_blank"
              rel="noreferrer"
              download={message.file_name || undefined}
              className="flex items-center gap-2.5 sm:gap-3 min-w-0 max-w-full sm:min-w-[200px] rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 hover:border-primary/40 hover:bg-black/30 transition"
              title="Download file"
            >
              <FileText size={22} className="text-primary shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">{message.file_name || 'File'}</p>
                <p className="text-[11px] text-white/45 truncate">
                  {[formatFileSize(message.media_size), message.mime_type]
                    .filter(Boolean)
                    .join(' · ') || 'Attachment'}
                </p>
              </div>
              <Download size={16} className="text-white/50 shrink-0" />
            </a>
          ) : (
            <div className="flex items-center gap-2 text-xs text-white/50">
              <FileText size={16} />
              {message.file_name || 'File'} is no longer available.
            </div>
          )
        ) : (
          <p className="text-sm whitespace-pre-wrap break-words">{message.content}</p>
        )}
        <p className={`mt-1 text-[10px] ${isOwn ? 'text-white/55 text-right' : 'text-white/35'}`}>
          {formatTime(message.created_at)}
        </p>
      </div>
      {!isOwn && (
        <ReportOnlyButton
          target={{
            userId: message.sender_id,
            targetType: 'message',
            targetId: message.id,
            displayName: sender?.display_name,
          }}
          title="Report message"
          className="mb-1 shrink-0 rounded-lg p-1 text-white/20 transition hover:bg-white/10 hover:text-amber-200"
        />
      )}
    </div>
  );
}
