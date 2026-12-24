import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Film,
  Image as ImageIcon,
  Plus,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { ApiClient, uploadFileDirect, type Post } from '../api/client';

interface PostComposerProps {
  onClose: () => void;
  onCreated: (post: Post) => void;
}

interface DraftMedia {
  key: string;
  file: File;
  previewUrl: string;
  kind: 'image' | 'video';
}

const MAX_MEDIA = 10;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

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
};

function mimeForFile(file: File): string {
  if (file.type) return file.type.split(';')[0].trim().toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return MIME_BY_EXTENSION[ext] || '';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function makeKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function PostComposer({ onClose, onCreated }: PostComposerProps) {
  const [items, setItems] = useState<DraftMedia[]>([]);
  const [caption, setCaption] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [progress, setProgress] = useState<{
    index: number;
    total: number;
    percent: number;
    fileName: string;
  } | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !publishing) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, publishing]);

  function addFiles(fileList: FileList | File[]) {
    if (publishing) return;
    setError(null);
    const files = Array.from(fileList);
    if (files.length === 0) return;

    let remaining = MAX_MEDIA - items.length;
    const next = [...items];
    const localErrors: string[] = [];
    for (const file of files) {
      if (remaining <= 0) {
        localErrors.push(`You can attach up to ${MAX_MEDIA} media items to a post.`);
        break;
      }
      const mime = mimeForFile(file);
      const isImage = mime.startsWith('image/') && mime !== 'image/svg+xml';
      const isVideo = mime.startsWith('video/');
      if (!isImage && !isVideo) {
        localErrors.push(`${file.name}: only JPG, PNG, WebP, GIF, MP4, WebM or MOV files are supported.`);
        continue;
      }
      if (isImage && file.size > MAX_IMAGE_BYTES) {
        localErrors.push(`${file.name} is ${formatBytes(file.size)}. Images must be 10 MB or smaller.`);
        continue;
      }
      if (isVideo && file.size > MAX_VIDEO_BYTES) {
        localErrors.push(`${file.name} is ${formatBytes(file.size)}. Videos must be 50 MB or smaller.`);
        continue;
      }
      const previewUrl = URL.createObjectURL(file);
      previewUrlsRef.current.add(previewUrl);
      next.push({
        key: makeKey(),
        file,
        previewUrl,
        kind: isVideo ? 'video' : 'image',
      });
      remaining -= 1;
    }
    setItems(next);
    if (localErrors.length > 0) setError(localErrors[0]);
  }

  function removeItem(key: string) {
    if (publishing) return;
    const target = items.find((item) => item.key === key);
    if (target) {
      URL.revokeObjectURL(target.previewUrl);
      previewUrlsRef.current.delete(target.previewUrl);
    }
    setItems(items.filter((item) => item.key !== key));
  }

  async function handlePublish(event: React.FormEvent) {
    event.preventDefault();
    if (publishing) return;
    setError(null);
    if (items.length === 0) {
      setError('Add at least one photo or video to share.');
      return;
    }
    if (caption.trim().length > 2200) {
      setError('Caption must be 2200 characters or fewer.');
      return;
    }
    setPublishing(true);
    const uploadedMediaIds: string[] = [];
    try {
      for (let index = 0; index < items.length; index += 1) {
        const item = items[index];
        const mime = mimeForFile(item.file);
        setProgress({
          index,
          total: items.length,
          percent: 0,
          fileName: item.file.name,
        });
        const result = await uploadFileDirect(
          {
            scope: 'post',
            category: item.kind,
            fileName: item.file.name,
            contentType: mime,
            size: item.file.size,
          },
          item.file,
          undefined,
          (percent) =>
            setProgress({
              index,
              total: items.length,
              percent,
              fileName: item.file.name,
            })
        );
        uploadedMediaIds.push(result.media.id);
      }
      const result = await ApiClient.createPost({
        caption: caption.trim(),
        mediaIds: uploadedMediaIds,
      });
      onCreated(result.post);
      onClose();
    } catch (err: any) {
      // If attaching media to the post failed after uploads succeeded, remove
      // those uploads so they do not linger as orphaned storage objects.
      await Promise.allSettled(uploadedMediaIds.map((mediaId) => ApiClient.deleteMedia(mediaId)));
      setError(err?.message || 'Could not publish your post. Please try again.');
      setPublishing(false);
      setProgress(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-3 backdrop-blur-md sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="post-composer-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !publishing) onClose();
      }}
    >
      <form
        onSubmit={handlePublish}
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/10 bg-surface-dark shadow-2xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 sm:px-5 py-3.5 sm:py-4">
          <h2 id="post-composer-title" className="font-display text-lg font-bold">
            Create a post
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={publishing}
            className="rounded-xl p-2 text-white/50 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
            aria-label="Close post composer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          <div
            onDragOver={(event) => {
              event.preventDefault();
              if (!publishing) setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragActive(false);
              if (event.dataTransfer.files?.length) addFiles(event.dataTransfer.files);
            }}
            className="rounded-2xl border border-dashed p-4 transition"
            style={{
              borderColor: dragActive ? 'rgba(168,85,247,0.65)' : 'rgba(255,255,255,0.12)',
              background: dragActive ? 'rgba(168,85,247,0.08)' : 'rgba(255,255,255,0.02)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/25 bg-primary/10">
                  <UploadCloud size={18} className="text-primary" />
                </div>
                <div>
                  <p className="text-sm font-medium text-white/85">Add photos or videos</p>
                  <p className="text-xs text-white/40">
                    Up to {MAX_MEDIA} items • images 10 MB, videos 50 MB
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={publishing || items.length >= MAX_MEDIA}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-white/80 transition hover:border-primary/40 hover:text-white disabled:opacity-40"
              >
                <Plus size={14} /> Choose files
              </button>
            </div>
            <input
              ref={inputRef}
              type="file"
              accept="image/*,video/*"
              multiple
              disabled={publishing}
              onChange={(event) => {
                if (event.target.files) addFiles(event.target.files);
                event.target.value = '';
              }}
              className="sr-only"
              aria-label="Choose photos or videos to upload"
            />

            {items.length > 0 && (
              <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {items.map((item, index) => (
                  <div
                    key={item.key}
                    className="group relative aspect-square overflow-hidden rounded-xl border border-white/10 bg-black/40"
                  >
                    {item.kind === 'video' ? (
                      <video
                        src={item.previewUrl}
                        muted
                        playsInline
                        preload="metadata"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        className="h-full w-full object-cover"
                      />
                    )}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent" />
                    <span className="pointer-events-none absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white/85">
                      {item.kind === 'video' ? <Film size={10} /> : <ImageIcon size={10} />}
                      {index + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeItem(item.key)}
                      disabled={publishing}
                      className="absolute right-1.5 top-1.5 rounded-full bg-black/65 p-1.5 text-white/80 backdrop-blur transition hover:bg-red-500/80 hover:text-white disabled:opacity-40"
                      aria-label={`Remove ${item.file.name}`}
                      title="Remove"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <label className="mt-4 block">
            <span className="flex items-center justify-between text-xs uppercase tracking-wider text-white/45">
              <span>Caption</span>
              <span className="normal-case tracking-normal text-white/35">
                {caption.length}/2200
              </span>
            </span>
            <textarea
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
              maxLength={2200}
              rows={4}
              disabled={publishing}
              placeholder="Write a caption... share a moment, a mood, or a little about yourself."
              className="glass-input mt-1.5 w-full resize-none text-sm leading-relaxed disabled:opacity-60"
            />
          </label>

          {error && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
            >
              <AlertCircle size={15} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {publishing && progress && (
            <div className="mt-4 rounded-xl border border-primary/25 bg-primary/10 px-3.5 py-3">
              <div className="flex items-center justify-between gap-3 text-xs text-white/75">
                <span className="min-w-0 truncate">
                  Uploading {progress.index + 1} of {progress.total}: {progress.fileName}
                </span>
                <span className="shrink-0 font-semibold text-white">
                  {progress.index === progress.total - 1 && progress.percent === 100
                    ? 'Finishing...'
                    : `${progress.percent}%`}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-all"
                  style={{
                    width: `${Math.min(
                      100,
                      ((progress.index + progress.percent / 100) / progress.total) * 100
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-white/10 px-4 sm:px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            disabled={publishing}
            className="rounded-full border border-white/12 px-5 py-2.5 text-sm font-medium text-white/70 transition hover:border-white/30 hover:text-white disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={publishing || items.length === 0}
            className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-primary to-accent px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-primary/20 transition hover:opacity-95 disabled:opacity-45"
          >
            {publishing ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                Publishing...
              </>
            ) : (
              'Share post'
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
