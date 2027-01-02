import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Coins,
  Download,
  FileText,
  Gift as GiftIcon,
  Headphones,
  Mic,
  MessagesSquare,
  Paperclip,
  Pause,
  Phone,
  Play,
  Search,
  Send,
  Sparkles,
  Square,
  UserRound,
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
import ChatAttachmentSheet from '../components/chat/ChatAttachmentSheet';
import ChatEmojiPicker from '../components/chat/ChatEmojiPicker';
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

type AttachmentKind = 'image' | 'video' | 'document' | 'audio';

interface PendingAttachment {
  id: string;
  file: File;
  kind: AttachmentKind;
  url: string;
  durationMs?: number;
  conversationId: string;
}

interface PendingVoice {
  id: string;
  file: File;
  url: string;
  durationMs: number;
  conversationId: string;
}

const ALLOWED_CHAT_MIME: Record<AttachmentKind | 'voice', string[]> = {
  image: ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp', 'image/heic', 'image/heif', 'image/avif'],
  video: ['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg', 'video/x-matroska'],
  audio: ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/x-m4a', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/aac'],
  voice: ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/x-m4a'],
  document: [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain',
    'text/csv',
    'application/zip',
    'application/json',
  ],
};

const DOCUMENT_ACCEPT =
  '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.json,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain,text/csv,application/zip,application/json';

function makeLocalId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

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
    return `${isOwn ? 'You sent' : 'Received'} ${last.gift_emoji || 'a gift'}`;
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
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<PendingAttachment | null>(null);
  const [pendingVoice, setPendingVoice] = useState<PendingVoice | null>(null);
  const [voicePreviewPlaying, setVoicePreviewPlaying] = useState(false);

  const activeConversationRef = useRef<string | undefined>(conversationId);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const messageSeq = useRef(0);
  const sendLockRef = useRef(false);

  const composerAreaRef = useRef<HTMLDivElement | null>(null);
  const textInputRef = useRef<HTMLTextAreaElement | null>(null);
  const draftSelectionRef = useRef({ start: 0, end: 0 });
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const voicePreviewAudioRef = useRef<HTMLAudioElement | null>(null);
  const pendingAttachmentRef = useRef<PendingAttachment | null>(null);
  const pendingVoiceRef = useRef<PendingVoice | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingStartedRef = useRef(0);
  const recordingMimeRef = useRef('');
  const recordingConversationRef = useRef<string | undefined>(undefined);
  const discardRecordingRef = useRef(false);
  const recordingTimerRef = useRef<number | null>(null);
  const recordingTimeoutRef = useRef<number | null>(null);
  const startingRecordingRef = useRef(false);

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

  // Close composer popups on outside click or Escape. Clicks inside the popup
  // or on its toggle stay open; clicking the message input dismisses it.
  useEffect(() => {
    if (!attachMenuOpen && !emojiPickerOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target || typeof target.closest !== 'function') return;
      if (target.closest('.wa-attach-sheet, .wa-emoji-picker, [data-composer-toggle]')) return;
      setAttachMenuOpen(false);
      setEmojiPickerOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAttachMenuOpen(false);
        setEmojiPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [attachMenuOpen, emojiPickerOpen]);

  useEffect(() => {
    setAttachMenuOpen(false);
    setEmojiPickerOpen(false);
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, conversationId]);

  // Keep the message textarea sized to its content on desktop and mobile.
  useEffect(() => {
    const el = textInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(40, Math.min(el.scrollHeight, 108))}px`;
  }, [draft, conversationId, pendingVoice]);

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

  function replacePendingAttachment(next: PendingAttachment | null) {
    const prev = pendingAttachmentRef.current;
    if (prev && prev.url !== next?.url) {
      URL.revokeObjectURL(prev.url);
    }
    pendingAttachmentRef.current = next;
    setPendingAttachment(next);
  }

  function replacePendingVoice(next: PendingVoice | null) {
    const prev = pendingVoiceRef.current;
    if (prev && prev.url !== next?.url) {
      const audio = voicePreviewAudioRef.current;
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
      }
      URL.revokeObjectURL(prev.url);
    }
    if (!next || prev?.url !== next.url) {
      setVoicePreviewPlaying(false);
    }
    pendingVoiceRef.current = next;
    setPendingVoice(next);
  }

  function attachmentKindLabel(kind: AttachmentKind | 'voice'): string {
    if (kind === 'image') return 'Images';
    if (kind === 'video') return 'Videos';
    if (kind === 'audio') return 'Audio files';
    if (kind === 'voice') return 'Voice messages';
    return 'Documents';
  }

  function stageAttachment(
    file: File,
    kind: AttachmentKind,
    durationMs?: number,
    targetConversationId?: string
  ) {
    const convId = targetConversationId || conversationId;
    if (!convId || uploading || sending) return;

    if (!file || file.size <= 0) {
      setError('That file is empty. Choose another file.');
      return;
    }

    const mime = mimeTypeForFile(file);
    if (!ALLOWED_CHAT_MIME[kind].includes(mime)) {
      if (kind === 'document') {
        setError('Unsupported document type. Choose a PDF, Office file, TXT, CSV, ZIP, or JSON file.');
      } else if (kind === 'audio') {
        setError('Unsupported audio type. Choose an MP3, M4A, WAV, OGG, AAC, or WebM audio file.');
      } else if (kind === 'video') {
        setError('Unsupported video type. Choose an MP4, WebM, MOV, OGG, or MKV video.');
      } else {
        setError('Unsupported image type. Choose a JPEG, PNG, GIF, WebP, HEIC, or AVIF image.');
      }
      return;
    }

    const limit = MEDIA_LIMITS[kind];
    if (file.size > limit) {
      const limitMb = Math.round(limit / (1024 * 1024));
      setError(`${attachmentKindLabel(kind)} must be ${limitMb} MB or smaller.`);
      return;
    }

    replacePendingAttachment({
      id: makeLocalId(),
      file,
      kind,
      url: URL.createObjectURL(file),
      durationMs: kind === 'video' ? durationMs : undefined,
      conversationId: convId,
    });
    setAttachMenuOpen(false);
    setEmojiPickerOpen(false);
    setError(null);
  }

  function handleFilePicked(
    event: React.ChangeEvent<HTMLInputElement>,
    kind: 'media' | 'document' | 'audio'
  ) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !conversationId || uploading || sending) return;

    const mime = mimeTypeForFile(file);
    if (kind === 'media') {
      if (mime.startsWith('image/')) stageAttachment(file, 'image');
      else if (mime.startsWith('video/')) stageAttachment(file, 'video');
      else setError('Please choose an image or video file.');
      return;
    }
    if (kind === 'document') {
      stageAttachment(file, 'document');
      return;
    }
    if (!mime.startsWith('audio/')) {
      setError('Please choose an audio file.');
      return;
    }
    stageAttachment(file, 'audio');
  }

  async function uploadStagedMedia(input: {
    file: File;
    kind: AttachmentKind | 'voice';
    durationMs?: number;
    conversationId: string;
    caption?: string;
  }): Promise<boolean> {
    const category: MediaCategory =
      input.kind === 'voice' ? 'voice' : categoryForFile(input.file, input.kind, undefined);
    const kindLabel =
      input.kind === 'voice'
        ? 'voice message'
        : input.kind === 'image'
          ? 'photo'
          : input.kind === 'video'
            ? 'video'
            : input.kind === 'audio'
              ? 'audio file'
              : 'document';

    setUploading(kindLabel);
    setUploadProgress(0);
    setError(null);
    let uploadedMediaId: string | null = null;

    try {
      const uploaded = await uploadFileDirect(
        {
          scope: 'chat',
          chatId: input.conversationId,
          category,
          fileName: input.file.name || `upload-${Date.now()}`,
          contentType: mimeTypeForFile(input.file),
          size: input.file.size,
        },
        input.file,
        input.durationMs,
        (percent) => setUploadProgress(percent)
      );
      uploadedMediaId = uploaded.media.id;
      const content = input.caption?.trim();
      const res = await ApiClient.sendUploadedMedia(
        input.conversationId,
        uploaded.media.id,
        content ? content : undefined
      );
      uploadedMediaId = null;
      if (input.conversationId === activeConversationRef.current) {
        appendMessage(res.message);
      }
      void refreshConversations();
      return true;
    } catch (err: any) {
      if (uploadedMediaId) {
        void ApiClient.deleteMedia(uploadedMediaId).catch(() => {});
      }
      setError(err?.message || `Could not send ${kindLabel}.`);
      return false;
    } finally {
      setUploading(null);
      setUploadProgress(null);
    }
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
    if (!recorder || recorder.state === 'inactive') return;
    discardRecordingRef.current = discard;
    try {
      recorder.stop();
    } catch {
      clearRecordingTimers();
      cleanupRecordingStream();
      mediaRecorderRef.current = null;
      setRecording(false);
      setRecordingMs(0);
      if (!discard) setError('Could not finish the voice recording. Please try again.');
    }
  }

  async function startRecording() {
    if (
      !conversationId ||
      uploading ||
      sending ||
      recording ||
      startingRecordingRef.current ||
      pendingVoiceRef.current
    ) {
      return;
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setError('Voice recording is not supported in this browser.');
      return;
    }

    startingRecordingRef.current = true;
    setError(null);
    setAttachMenuOpen(false);
    setEmojiPickerOpen(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (activeConversationRef.current !== conversationId) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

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
      recorder.onerror = () => {
        discardRecordingRef.current = true;
        clearRecordingTimers();
        cleanupRecordingStream();
        mediaRecorderRef.current = null;
        setRecording(false);
        setRecordingMs(0);
        setError('Voice recording failed. Please try again.');
      };
      recorder.onstop = () => {
        const chunks = recordedChunksRef.current;
        recordedChunksRef.current = [];
        const rawMime = recordingMimeRef.current || 'audio/webm';
        const mime = rawMime.split(';')[0].trim().toLowerCase();
        const duration = Math.max(0, Date.now() - recordingStartedRef.current);
        const targetConversation = recordingConversationRef.current;
        const discard = discardRecordingRef.current;

        clearRecordingTimers();
        cleanupRecordingStream();
        mediaRecorderRef.current = null;
        setRecording(false);
        setRecordingMs(0);

        if (discard) return;
        if (!targetConversation || activeConversationRef.current !== targetConversation) return;

        const blob = new Blob(chunks, { type: rawMime });
        if (blob.size === 0) {
          setError('Recording was too short. Please try again.');
          return;
        }
        if (blob.size > MEDIA_LIMITS.voice) {
          setError('Voice message must be 10 MB or smaller.');
          return;
        }
        if (!ALLOWED_CHAT_MIME.voice.includes(mime)) {
          setError('This browser produced an unsupported recording format. Try another browser.');
          return;
        }

        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
        const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: mime });
        replacePendingVoice({
          id: makeLocalId(),
          file,
          url: URL.createObjectURL(blob),
          durationMs: duration,
          conversationId: targetConversation,
        });
        setError(null);
      };

      recorder.start(250);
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
    } finally {
      startingRecordingRef.current = false;
    }
  }

  // Discard staged media and stop an in-progress recording when switching chats.
  useEffect(() => {
    if (
      pendingAttachmentRef.current &&
      pendingAttachmentRef.current.conversationId !== conversationId
    ) {
      replacePendingAttachment(null);
    }
    if (pendingVoiceRef.current && pendingVoiceRef.current.conversationId !== conversationId) {
      replacePendingVoice(null);
    }
    if (mediaRecorderRef.current && recordingConversationRef.current !== conversationId) {
      finishRecording(true);
    }
    setAttachMenuOpen(false);
    setEmojiPickerOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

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
      if (pendingAttachmentRef.current) {
        URL.revokeObjectURL(pendingAttachmentRef.current.url);
      }
      if (pendingVoiceRef.current) {
        URL.revokeObjectURL(pendingVoiceRef.current.url);
      }
    };
  }, []);

  function clearDraftAfterSend() {
    setDraft('');
    draftSelectionRef.current = { start: 0, end: 0 };
  }

  async function handleSendCurrent(event?: React.FormEvent) {
    event?.preventDefault();
    if (!conversationId || sending || uploading || sendLockRef.current) return;

    const activeConvId = conversationId;
    const voice =
      pendingVoiceRef.current && pendingVoiceRef.current.conversationId === activeConvId
        ? pendingVoiceRef.current
        : null;
    const attachment =
      pendingAttachmentRef.current && pendingAttachmentRef.current.conversationId === activeConvId
        ? pendingAttachmentRef.current
        : null;
    const content = draft.trim();

    if (!voice && !attachment && !content) return;

    sendLockRef.current = true;
    setSending(true);
    setError(null);

    try {
      if (voice) {
        const ok = await uploadStagedMedia({
          file: voice.file,
          kind: 'voice',
          durationMs: voice.durationMs,
          conversationId: activeConvId,
        });
        if (ok) {
          replacePendingVoice(null);
          if (activeConversationRef.current === activeConvId) clearDraftAfterSend();
        }
        return;
      }

      if (attachment) {
        const caption = content;
        const ok = await uploadStagedMedia({
          file: attachment.file,
          kind: attachment.kind,
          durationMs: attachment.durationMs,
          conversationId: activeConvId,
          caption: caption || undefined,
        });
        if (ok) {
          replacePendingAttachment(null);
          if (activeConversationRef.current === activeConvId) clearDraftAfterSend();
        }
        return;
      }

      const res = await ApiClient.sendMessage(activeConvId, content);
      if (activeConversationRef.current === activeConvId) {
        appendMessage(res.message);
        clearDraftAfterSend();
      }
      void refreshConversations();
    } catch (err: any) {
      setError(err?.message || 'Message could not be sent.');
    } finally {
      setSending(false);
      sendLockRef.current = false;
    }
  }

  function handleDraftChange(event: React.ChangeEvent<HTMLTextAreaElement>) {
    setDraft(event.target.value);
    draftSelectionRef.current = {
      start: event.target.selectionStart,
      end: event.target.selectionEnd,
    };
  }

  function syncDraftSelection(
    event:
      | React.SyntheticEvent<HTMLTextAreaElement>
      | React.MouseEvent<HTMLTextAreaElement>
      | React.KeyboardEvent<HTMLTextAreaElement>
  ) {
    const target = event.currentTarget;
    draftSelectionRef.current = {
      start: target.selectionStart,
      end: target.selectionEnd,
    };
  }

  function handleDraftKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      if (event.nativeEvent.isComposing) return;
      event.preventDefault();
      void handleSendCurrent();
    }
  }

  function insertEmoji(emoji: string) {
    const current = draft;
    const start = Math.max(0, Math.min(draftSelectionRef.current.start, current.length));
    const end = Math.max(start, Math.min(draftSelectionRef.current.end, current.length));
    const next = `${current.slice(0, start)}${emoji}${current.slice(end)}`;
    if (next.length > 2000) {
      setError('Messages can be up to 2000 characters.');
      return;
    }
    const caret = start + emoji.length;
    setDraft(next);
    draftSelectionRef.current = { start: caret, end: caret };
    setEmojiPickerOpen(false);
    setError(null);
    window.requestAnimationFrame(() => {
      const el = textInputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  }

  function handleSendAttachment(file: File, durationMs?: number, targetConversationId?: string) {
    const isVideo = mimeTypeForFile(file).startsWith('video/');
    stageAttachment(file, isVideo ? 'video' : 'image', durationMs, targetConversationId);
  }

  function toggleVoicePreview() {
    const audio = voicePreviewAudioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio.play().catch(() => setError('Could not play the voice preview.'));
    } else {
      audio.pause();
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
                <div ref={composerAreaRef} className="wa-chat-bottom relative shrink-0">
                  {emojiPickerOpen && !recording && !pendingVoice && (
                    <ChatEmojiPicker onSelect={insertEmoji} onClose={() => setEmojiPickerOpen(false)} />
                  )}

                  {attachMenuOpen && !recording && !pendingVoice && (
                    <ChatAttachmentSheet
                      onClose={() => setAttachMenuOpen(false)}
                      onCamera={() => setCameraOpen(true)}
                      onMedia={() => mediaInputRef.current?.click()}
                      onDocument={() => docInputRef.current?.click()}
                      onAudio={() => audioInputRef.current?.click()}
                      onEmoji={() => {
                        setEmojiPickerOpen(true);
                      }}
                      onGift={() => {
                        setAttachMenuOpen(false);
                        setGiftPickerOpen(true);
                      }}
                      disabled={!activeConversation || !!uploading || sending}
                    />
                  )}

                  <div className="px-2.5 sm:px-3 pt-2">
                    {error && (
                      <div className="wa-status-error mb-2 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200 flex items-center justify-between gap-3">
                        <span>{error}</span>
                        {error.toLowerCase().includes('enough coins') && (
                          <Link to="/wallet" className="underline shrink-0">
                            Top up
                          </Link>
                        )}
                      </div>
                    )}
                    {uploading && (
                      <div className="wa-status-upload mb-2 px-3 py-2 rounded-xl bg-primary/10 border border-primary/25 text-xs text-white/75 flex items-center gap-2">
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

                    {recording ? (
                      <div className="wa-recording-bar" aria-live="polite">
                        <button
                          type="button"
                          onClick={() => finishRecording(true)}
                          className="wa-recording-cancel"
                          title="Cancel recording"
                          aria-label="Cancel recording"
                        >
                          <X size={18} />
                          <span>Cancel</span>
                        </button>
                        <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
                          <span className="wa-recording-dot" aria-hidden="true" />
                          <span className="wa-recording-text truncate tabular-nums">
                            Recording {formatDuration(recordingMs)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => finishRecording(false)}
                          className="wa-recording-stop"
                          title="Stop recording"
                          aria-label="Stop recording"
                        >
                          <Square size={15} fill="currentColor" />
                          <span>Stop</span>
                        </button>
                      </div>
                    ) : pendingVoice ? (
                      <div className="wa-voice-preview" aria-label="Voice message preview">
                        <audio
                          ref={voicePreviewAudioRef}
                          src={pendingVoice.url}
                          preload="metadata"
                          onPlay={() => setVoicePreviewPlaying(true)}
                          onPause={() => setVoicePreviewPlaying(false)}
                          onEnded={() => setVoicePreviewPlaying(false)}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => replacePendingVoice(null)}
                          className="wa-preview-cancel"
                          title="Discard voice message"
                          aria-label="Discard voice message"
                          disabled={sending || !!uploading}
                        >
                          <X size={18} />
                        </button>
                        <button
                          type="button"
                          onClick={toggleVoicePreview}
                          className="wa-preview-play"
                          title={voicePreviewPlaying ? 'Pause voice message' : 'Play voice message'}
                          aria-label={voicePreviewPlaying ? 'Pause voice message' : 'Play voice message'}
                        >
                          {voicePreviewPlaying ? <Pause size={19} /> : <Play size={19} />}
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className="wa-preview-title truncate">Voice message</p>
                          <p className="wa-preview-meta tabular-nums">
                            {formatDuration(pendingVoice.durationMs)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleSendCurrent()}
                          disabled={sending || !!uploading || !activeConversation}
                          className="wa-preview-send"
                          title="Send voice message"
                          aria-label="Send voice message"
                        >
                          <Send size={18} />
                          <span>Send</span>
                        </button>
                      </div>
                    ) : (
                      <>
                        {pendingAttachment && (
                          <div className="wa-attachment-preview" aria-label="Attachment preview">
                            <div className="wa-attachment-thumb">
                              {pendingAttachment.kind === 'image' ? (
                                <img
                                  src={pendingAttachment.url}
                                  alt={pendingAttachment.file.name || 'Selected image'}
                                />
                              ) : pendingAttachment.kind === 'video' ? (
                                <video
                                  src={pendingAttachment.url}
                                  muted
                                  playsInline
                                  preload="metadata"
                                  aria-label={pendingAttachment.file.name || 'Selected video'}
                                />
                              ) : pendingAttachment.kind === 'audio' ? (
                                <Headphones size={22} />
                              ) : (
                                <FileText size={22} />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="wa-preview-title truncate">
                                {pendingAttachment.file.name || 'Attachment'}
                              </p>
                              <p className="wa-preview-meta truncate">
                                {[formatFileSize(pendingAttachment.file.size), mimeTypeForFile(pendingAttachment.file)]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                              {pendingAttachment.kind === 'audio' && (
                                <audio
                                  src={pendingAttachment.url}
                                  controls
                                  preload="metadata"
                                  className="mt-1 h-8 max-w-full"
                                />
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => replacePendingAttachment(null)}
                              className="wa-preview-cancel"
                              title="Remove attachment"
                              aria-label="Remove attachment"
                              disabled={sending || !!uploading}
                            >
                              <X size={18} />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSendCurrent()}
                              disabled={sending || !!uploading || !activeConversation}
                              className="wa-preview-send"
                              title="Send attachment"
                              aria-label="Send attachment"
                            >
                              <Send size={18} />
                              <span className="hidden sm:inline">Send</span>
                            </button>
                          </div>
                        )}

                        <form onSubmit={handleSendCurrent} className="flex items-end gap-2">
                          <div className="wa-composer">
                            <button
                              type="button"
                              data-composer-toggle="attach"
                              onClick={() => {
                                setAttachMenuOpen((v) => !v);
                                setEmojiPickerOpen(false);
                                setGiftPickerOpen(false);
                              }}
                              disabled={!activeConversation || !!uploading || sending}
                              className="wa-icon-btn"
                              title="Attach photo, video, document or audio"
                              aria-label="Attach photo, video, document or audio"
                              aria-haspopup="dialog"
                              aria-expanded={attachMenuOpen}
                            >
                              <Paperclip size={20} />
                            </button>
                            <textarea
                              ref={textInputRef}
                              value={draft}
                              onChange={handleDraftChange}
                              onKeyDown={handleDraftKeyDown}
                              onClick={syncDraftSelection}
                              onKeyUp={syncDraftSelection}
                              onSelect={syncDraftSelection}
                              onBlur={syncDraftSelection}
                              rows={1}
                              placeholder="Type a message..."
                              maxLength={2000}
                              aria-label="Message"
                              className="wa-message-input"
                            />
                            <button
                              type="button"
                              data-composer-toggle="gift"
                              onClick={() => {
                                setGiftPickerOpen((v) => !v);
                                setAttachMenuOpen(false);
                                setEmojiPickerOpen(false);
                              }}
                              disabled={!activeConversation || !!uploading || sending}
                              className="wa-icon-btn"
                              title="Send a gift"
                              aria-label="Send a gift"
                              aria-haspopup="dialog"
                              aria-expanded={giftPickerOpen}
                            >
                              <GiftIcon size={20} />
                            </button>
                          </div>

                          {draft.trim().length > 0 ? (
                            <button
                              type="submit"
                              disabled={sending || !!uploading || !activeConversation}
                              className="wa-round-btn wa-send-btn"
                              title="Send message"
                              aria-label="Send message"
                            >
                              <Send size={20} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void startRecording()}
                              disabled={
                                !activeConversation ||
                                !!uploading ||
                                sending ||
                                recording ||
                                !!pendingVoice
                              }
                              className="wa-round-btn wa-mic-btn"
                              title="Record voice message"
                              aria-label="Record voice message"
                            >
                              <Mic size={20} />
                            </button>
                          )}
                        </form>
                      </>
                    )}
                  </div>

                  <input
                    ref={mediaInputRef}
                    type="file"
                    accept="image/*,video/*"
                    className="hidden"
                    aria-hidden="true"
                    tabIndex={-1}
                    onChange={(e) => handleFilePicked(e, 'media')}
                  />
                  <input
                    ref={docInputRef}
                    type="file"
                    accept={DOCUMENT_ACCEPT}
                    className="hidden"
                    aria-hidden="true"
                    tabIndex={-1}
                    onChange={(e) => handleFilePicked(e, 'document')}
                  />
                  <input
                    ref={audioInputRef}
                    type="file"
                    accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac,.webm"
                    className="hidden"
                    aria-hidden="true"
                    tabIndex={-1}
                    onChange={(e) => handleFilePicked(e, 'audio')}
                  />
                </div>

                {cameraOpen && conversationId && (
                  <CameraCapture
                    onClose={() => setCameraOpen(false)}
                    onSend={(file, durationMs) => {
                      handleSendAttachment(file, durationMs, conversationId);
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
  const caption = typeof message.content === 'string' ? message.content.trim() : '';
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
          <div className="min-w-0">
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
            {caption && (
              <p className="mt-1.5 text-sm whitespace-pre-wrap break-words">{caption}</p>
            )}
          </div>
        ) : message.type === 'video' && message.media_url ? (
          <div className="min-w-0">
            <video
              src={resolveMediaUrl(message.media_url)}
              controls
              playsInline
              preload="metadata"
              className="rounded-xl max-h-72 max-w-full bg-[#000000]"
            />
            {caption && (
              <p className="mt-1.5 text-sm whitespace-pre-wrap break-words">{caption}</p>
            )}
          </div>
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
              {caption && (
                <p className="mt-0.5 text-sm whitespace-pre-wrap break-words">{caption}</p>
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
            <div className="min-w-0">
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
              {caption && (
                <p className="mt-1.5 text-sm whitespace-pre-wrap break-words">{caption}</p>
              )}
            </div>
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
