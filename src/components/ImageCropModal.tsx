import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Crop, Minus, Plus, RotateCcw, X } from 'lucide-react';

interface ImageCropModalProps {
  file: File;
  aspect: number;
  title: string;
  cropShape?: 'circle' | 'rect';
  outputWidth?: number;
  onCancel: () => void;
  onConfirm: (blob: Blob, previewUrl: string) => void;
}

const MAX_OUTPUT_WIDTH = 720;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export default function ImageCropModal({
  file,
  aspect,
  title,
  cropShape = 'rect',
  outputWidth = 720,
  onCancel,
  onConfirm,
}: ImageCropModalProps) {
  const canvasWidth = Math.min(outputWidth, MAX_OUTPUT_WIDTH);
  const canvasHeight = Math.max(1, Math.round(canvasWidth / aspect));

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      setImage(img);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setError(null);
    };
    img.onerror = () => {
      if (active) setError('This image could not be read. Try a different file.');
    };
    img.src = objectUrl;
    return () => {
      active = false;
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onCancel]);

  const clampOffset = useCallback(
    (img: HTMLImageElement, nextZoom: number, x: number, y: number) => {
      const baseScale = Math.max(canvasWidth / img.naturalWidth, canvasHeight / img.naturalHeight);
      const scale = baseScale * nextZoom;
      const maxShiftX = Math.max(0, (img.naturalWidth * scale - canvasWidth) / 2);
      const maxShiftY = Math.max(0, (img.naturalHeight * scale - canvasHeight) / 2);
      return {
        x: clamp(x, -maxShiftX, maxShiftX),
        y: clamp(y, -maxShiftY, maxShiftY),
      };
    },
    [canvasHeight, canvasWidth]
  );

  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, img: HTMLImageElement, targetZoom: number, targetOffset: { x: number; y: number }) => {
      ctx.clearRect(0, 0, canvasWidth, canvasHeight);
      ctx.fillStyle = '#07070c';
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);
      const baseScale = Math.max(canvasWidth / img.naturalWidth, canvasHeight / img.naturalHeight);
      const scale = baseScale * targetZoom;
      const drawWidth = img.naturalWidth * scale;
      const drawHeight = img.naturalHeight * scale;
      const dx = (canvasWidth - drawWidth) / 2 + targetOffset.x;
      const dy = (canvasHeight - drawHeight) / 2 + targetOffset.y;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, dx, dy, drawWidth, drawHeight);
    },
    [canvasHeight, canvasWidth]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    draw(ctx, image, zoom, offset);
  }, [draw, image, offset, zoom]);

  const applyTransform = (nextZoom: number, nextOffset: { x: number; y: number }) => {
    if (!image) return;
    setZoom(nextZoom);
    setOffset(clampOffset(image, nextZoom, nextOffset.x, nextOffset.y));
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!image) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: offset.x,
      offsetY: offset.y,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    const canvas = canvasRef.current;
    if (!drag || !image || !canvas || drag.pointerId !== event.pointerId) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = rect.width > 0 ? canvasWidth / rect.width : 1;
    const deltaX = (event.clientX - drag.startX) * ratio;
    const deltaY = (event.clientY - drag.startY) * ratio;
    applyTransform(zoom, { x: drag.offsetX + deltaX, y: drag.offsetY + deltaY });
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Pointer capture can already be released by the browser.
      }
    }
  };

  const handleConfirm = () => {
    const source = canvasRef.current;
    if (!source || !image || busy) return;
    setBusy(true);
    const output = document.createElement('canvas');
    output.width = canvasWidth;
    output.height = canvasHeight;
    const ctx = output.getContext('2d');
    if (!ctx) {
      setBusy(false);
      setError('Canvas is not available in this browser.');
      return;
    }
    draw(ctx, image, zoom, offset);
    output.toBlob(
      (blob) => {
        if (!blob) {
          setBusy(false);
          setError('Could not prepare this image. Please try again.');
          return;
        }
        const previewUrl = URL.createObjectURL(blob);
        onConfirm(blob, previewUrl);
      },
      'image/jpeg',
      0.92
    );
  };

  return (
    <div
      className="force-dark fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="crop-modal-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto overscroll-contain rounded-3xl border border-white/10 bg-surface-dark shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2">
            <Crop size={17} className="text-primary" />
            <h2 id="crop-modal-title" className="font-display text-lg font-bold">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-xl p-2 text-white/50 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
            aria-label="Cancel cropping"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5">
          {error ? (
            <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-5 text-sm text-red-200">
              {error}
            </div>
          ) : !image ? (
            <div className="flex aspect-square w-full items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03]">
              <span className="h-7 w-7 animate-spin rounded-full border-2 border-white/20 border-t-primary" />
            </div>
          ) : (
            <>
              <div
                className={`relative mx-auto w-full overflow-hidden border border-white/15 bg-black shadow-inner ${
                  cropShape === 'circle' ? 'max-w-sm rounded-full' : 'rounded-2xl'
                }`}
                style={{ aspectRatio: String(aspect) }}
              >
                <canvas
                  ref={canvasRef}
                  width={canvasWidth}
                  height={canvasHeight}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className="block h-full w-full cursor-grab touch-none select-none active:cursor-grabbing"
                  aria-label="Image crop preview. Drag to reposition."
                />
              </div>

              <div className="mt-5 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => applyTransform(clamp(zoom - 0.15, 1, 3), offset)}
                  className="rounded-xl border border-white/10 p-2 text-white/65 transition hover:border-white/25 hover:text-white"
                  aria-label="Zoom out"
                >
                  <Minus size={16} />
                </button>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.01}
                  value={zoom}
                  onChange={(event) => applyTransform(Number(event.target.value), offset)}
                  className="h-1.5 flex-1 cursor-pointer accent-[#A855F7]"
                  aria-label="Zoom"
                />
                <button
                  type="button"
                  onClick={() => applyTransform(clamp(zoom + 0.15, 1, 3), offset)}
                  className="rounded-xl border border-white/10 p-2 text-white/65 transition hover:border-white/25 hover:text-white"
                  aria-label="Zoom in"
                >
                  <Plus size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => applyTransform(1, { x: 0, y: 0 })}
                  className="rounded-xl border border-white/10 p-2 text-white/65 transition hover:border-white/25 hover:text-white"
                  title="Reset crop"
                  aria-label="Reset crop"
                >
                  <RotateCcw size={15} />
                </button>
              </div>
              <p className="mt-3 text-center text-xs text-white/40">
                Drag the image to position it, then zoom to frame the perfect shot.
              </p>
            </>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="rounded-full border border-white/12 px-5 py-2.5 text-sm font-medium text-white/70 transition hover:border-white/30 hover:text-white disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!image || busy || Boolean(error)}
              className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-primary to-accent px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-primary/20 transition hover:opacity-95 disabled:opacity-45"
            >
              {busy ? 'Preparing...' : 'Apply crop'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
