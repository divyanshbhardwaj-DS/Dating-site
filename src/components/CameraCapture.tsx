import { useEffect, useRef, useState } from 'react';
import { Camera, RotateCcw, Send, Square, SwitchCamera, Video, X } from 'lucide-react';

type CaptureMode = 'photo' | 'video';
type Facing = 'user' | 'environment';

interface PreviewState {
  url: string;
  file: File;
  kind: 'image' | 'video';
  durationMs?: number;
}

interface CameraCaptureProps {
  onClose: () => void;
  onSend: (file: File, durationMs?: number) => void;
}

const MAX_VIDEO_MS = 60 * 1000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

function describeCameraError(err: any): string {
  switch (err?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Camera permission was denied. Allow camera access in your browser to use this feature.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No camera was found on this device.';
    case 'NotReadableError':
      return 'Your camera is already in use by another app.';
    case 'UnsupportedError':
      return 'Camera capture is not supported in this browser.';
    default:
      return 'Could not access your camera.';
  }
}

function formatTimer(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export default function CameraCapture({ onClose, onSend }: CameraCaptureProps) {
  const [mode, setMode] = useState<CaptureMode>('photo');
  const [facing, setFacing] = useState<Facing>('user');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordingMs, setRecordingMs] = useState(0);
  const [preview, setPreview] = useState<PreviewState | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const timeoutRef = useRef<number | null>(null);
  const closedRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const previewRef = useRef<PreviewState | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    previewRef.current = preview;
  }, [preview]);

  function clearRecordingTimers() {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }

  function stopStream() {
    const stream = streamRef.current;
    streamRef.current = null;
    stream?.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // ignore
      }
    });
    const el = videoRef.current;
    if (el) el.srcObject = null;
  }

  // Acquire camera (and mic in video mode) whenever mode/facing changes or preview closes.
  useEffect(() => {
    if (preview) return;
    const videoEl = videoRef.current;
    let cancelled = false;
    let acquired: MediaStream | null = null;
    setReady(false);
    setError(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('Camera capture is not supported in this browser.');
      return;
    }

    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: mode === 'video',
      })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        acquired = stream;
        streamRef.current = stream;
        const el = videoRef.current;
        if (el) {
          el.srcObject = stream;
          el.play().catch(() => {});
        }
        setReady(true);
      })
      .catch((err) => {
        if (!cancelled) setError(describeCameraError(err));
      });

    return () => {
      cancelled = true;
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        closedRef.current = true;
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      clearRecordingTimers();
      if (acquired) {
        acquired.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // ignore
          }
        });
      }
      if (streamRef.current === acquired) streamRef.current = null;
      if (videoEl && videoEl.srcObject) videoEl.srcObject = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, facing, preview]);

  // Revoke preview object URLs.
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview.url);
    };
  }, [preview]);

  function handleClose() {
    closedRef.current = true;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    clearRecordingTimers();
    stopStream();
    onCloseRef.current();
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') handleClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Safety cleanup on unmount.
  useEffect(() => {
    return () => {
      closedRef.current = true;
      clearRecordingTimers();
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      stopStream();
      const currentPreview = previewRef.current;
      if (currentPreview) URL.revokeObjectURL(currentPreview.url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function capturePhoto() {
    const el = videoRef.current;
    if (!el || !el.videoWidth || !el.videoHeight) return;
    const scale = Math.min(1, 1920 / Math.max(el.videoWidth, el.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(el.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(el.videoHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setError('Could not capture photo.');
      return;
    }
    if (facing === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError('Could not capture photo.');
          return;
        }
        if (blob.size > MAX_IMAGE_BYTES) {
          setError('That photo is larger than 10 MB. Try again.');
          return;
        }
        const file = new File([blob], `camera-${Date.now()}.jpg`, { type: 'image/jpeg' });
        setPreview({ url: URL.createObjectURL(blob), file, kind: 'image' });
      },
      'image/jpeg',
      0.92
    );
  }

  function startVideoRecording() {
    const stream = streamRef.current;
    if (!stream || recording) return;
    if (typeof MediaRecorder === 'undefined') {
      setError('Video recording is not supported in this browser.');
      return;
    }
    const candidates = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    const mimeType = candidates.find((m) => {
      try {
        return MediaRecorder.isTypeSupported(m);
      } catch {
        return false;
      }
    });
    let recorder: MediaRecorder;
    try {
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch {
      setError('Could not start video recording.');
      return;
    }

    chunksRef.current = [];
    startedRef.current = Date.now();
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
    };
    recorder.onstop = () => {
      clearRecordingTimers();
      setRecording(false);
      setRecordingMs(0);
      const chunks = chunksRef.current;
      chunksRef.current = [];
      const type = recorder.mimeType || mimeType || 'video/webm';
      recorderRef.current = null;
      if (closedRef.current) return;

      const blob = new Blob(chunks, { type });
      if (!blob.size) {
        setError('Nothing was recorded. Please try again.');
        return;
      }
      if (blob.size > MAX_VIDEO_BYTES) {
        setError('That clip is larger than 50 MB. Try recording a shorter video.');
        return;
      }
      const duration = Date.now() - startedRef.current;
      const ext = type.includes('mp4') ? 'mp4' : 'webm';
      const file = new File([blob], `camera-${Date.now()}.${ext}`, {
        type: type.split(';')[0],
      });
      setPreview({ url: URL.createObjectURL(blob), file, kind: 'video', durationMs: duration });
    };

    recorderRef.current = recorder;
    try {
      recorder.start(250);
    } catch {
      recorderRef.current = null;
      setError('Could not start video recording.');
      return;
    }
    setError(null);
    setRecording(true);
    setRecordingMs(0);
    startedRef.current = Date.now();
    timerRef.current = window.setInterval(
      () => setRecordingMs(Date.now() - startedRef.current),
      200
    );
    timeoutRef.current = window.setTimeout(() => {
      const current = recorderRef.current;
      if (current && current.state !== 'inactive') {
        try {
          current.stop();
        } catch {
          // ignore
        }
      }
    }, MAX_VIDEO_MS);
  }

  function stopVideoRecording() {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
  }

  function retake() {
    closedRef.current = false;
    setPreview(null);
    setError(null);
  }

  function sendPreview() {
    if (!preview) return;
    onSend(preview.file, preview.durationMs);
    handleClose();
  }

  return (
    <div
      className="force-dark fixed inset-0 z-[90] bg-black/90 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Camera"
    >
      <div className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto overscroll-contain rounded-3xl border border-white/10 bg-surface-dark shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
          <div className="flex items-center gap-2">
            <Camera size={18} className="text-primary" />
            <p className="font-semibold">Camera</p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg text-white/50 hover:text-white hover:bg-white/10 transition"
            aria-label="Close camera"
          >
            <X size={18} />
          </button>
        </div>

        {preview ? (
          <div className="p-4 space-y-4">
            <div className="rounded-2xl overflow-hidden bg-black aspect-video flex items-center justify-center">
              {preview.kind === 'image' ? (
                <img src={preview.url} alt="Captured" className="w-full h-full object-contain" />
              ) : (
                <video
                  src={preview.url}
                  controls
                  autoPlay
                  playsInline
                  className="w-full h-full object-contain"
                />
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={retake}
                className="flex items-center gap-2 px-4 py-2.5 rounded-2xl border border-white/15 bg-white/[0.04] text-sm text-white/80 hover:bg-white/10 transition"
              >
                <RotateCcw size={16} />
                Retake
              </button>
              <button
                type="button"
                onClick={sendPreview}
                className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-primary to-accent text-sm font-semibold text-white shadow-lg shadow-primary/25 transition"
              >
                <Send size={16} />
                Send {preview.kind === 'video' ? 'video' : 'photo'}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="relative bg-black aspect-video flex items-center justify-center overflow-hidden">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover ${
                  facing === 'user' ? 'scale-x-[-1]' : ''
                } ${ready ? '' : 'opacity-30'}`}
              />

              {!ready && !error && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-sm text-white/60">
                  <span className="w-6 h-6 rounded-full border-2 border-white/20 border-t-primary animate-spin" />
                  Starting camera...
                </div>
              )}

              {error && (
                <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
                  <p className="text-sm text-red-200 max-w-sm">{error}</p>
                </div>
              )}

              {recording && (
                <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-red-500/85 text-xs font-medium flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                  REC {formatTimer(recordingMs)} / 1:00
                </div>
              )}
            </div>

            <div className="p-4 sm:p-5 flex items-center justify-between gap-3">
              <div className="flex items-center rounded-xl border border-white/10 overflow-hidden text-xs">
                <button
                  type="button"
                  onClick={() => setMode('photo')}
                  disabled={recording}
                  className={`px-3 py-2 transition disabled:opacity-40 ${
                    mode === 'photo'
                      ? 'bg-primary/25 text-white'
                      : 'text-white/55 hover:text-white hover:bg-white/5'
                  }`}
                >
                  Photo
                </button>
                <button
                  type="button"
                  onClick={() => setMode('video')}
                  disabled={recording}
                  className={`px-3 py-2 transition disabled:opacity-40 ${
                    mode === 'video'
                      ? 'bg-primary/25 text-white'
                      : 'text-white/55 hover:text-white hover:bg-white/5'
                  }`}
                >
                  Video
                </button>
              </div>

              <div className="flex items-center gap-3">
                {mode === 'photo' ? (
                  <button
                    type="button"
                    onClick={capturePhoto}
                    disabled={!ready || recording}
                    className="w-14 h-14 rounded-full bg-white text-surface-dark flex items-center justify-center shadow-lg hover:bg-white/90 disabled:opacity-40 transition"
                    title="Take photo"
                    aria-label="Take photo"
                  >
                    <Camera size={22} />
                  </button>
                ) : recording ? (
                  <button
                    type="button"
                    onClick={stopVideoRecording}
                    className="w-14 h-14 rounded-full bg-red-500 text-white flex items-center justify-center shadow-lg shadow-red-500/30 hover:bg-red-400 transition"
                    title="Stop recording"
                    aria-label="Stop recording"
                  >
                    <Square size={18} fill="currentColor" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startVideoRecording}
                    disabled={!ready}
                    className="w-14 h-14 rounded-full bg-red-500 text-white flex items-center justify-center shadow-lg shadow-red-500/30 hover:bg-red-400 disabled:opacity-40 transition"
                    title="Start recording video (up to 1 minute)"
                    aria-label="Start recording video"
                  >
                    <Video size={22} />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setFacing((f) => (f === 'user' ? 'environment' : 'user'));
                  }}
                  disabled={recording || !ready}
                  className="p-3 rounded-2xl border border-white/10 bg-white/[0.03] text-white/65 hover:text-white hover:border-white/25 disabled:opacity-40 transition"
                  title="Switch camera"
                  aria-label="Switch camera"
                >
                  <SwitchCamera size={18} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
