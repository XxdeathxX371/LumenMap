import React, { useEffect, useRef, useState } from 'react';
import {
  Brush,
  Camera,
  Film,
  Image as ImageIcon,
  Loader2,
  Palette,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  EffectPreset,
  VISUAL_CATALOG,
  VISUAL_CATEGORIES,
  VisualCategory,
} from '../types/studio';

interface SelectVisualModalProps {
  isOpen: boolean;
  onClose: () => void;
  activePreset?: EffectPreset;
  recentVisuals: EffectPreset[];
  targetShapeName?: string | null;
  onApplyPreset: (preset: EffectPreset, color?: string, secondaryColor?: string) => void;
  onApplySolidColor: (color: string) => void;
  onImportImage: (dataUrl: string, fileName: string, file?: File) => void;
  onImportVideo: (objectUrl: string, fileName: string, file?: File) => void;
  onApplySketch: (dataUrl: string) => void;
  onOpenSketchAnimation?: () => void;
  onToggleLiveVideoInput: () => void;
  liveVideoActive: boolean;
}

export const SelectVisualModal: React.FC<SelectVisualModalProps> = ({
  isOpen,
  onClose,
  activePreset,
  recentVisuals,
  targetShapeName,
  onApplyPreset,
  onApplySolidColor,
  onImportImage,
  onImportVideo,
  onApplySketch,
  onOpenSketchAnimation,
  onToggleLiveVideoInput,
  liveVideoActive,
}) => {
  const [category, setCategory] = useState<VisualCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [solidPickerOpen, setSolidPickerOpen] = useState(false);
  const [solidColor, setSolidColor] = useState('#8B7CF6');
  const [sketchOpen, setSketchOpen] = useState(false);
  const [sketchHasStrokes, setSketchHasStrokes] = useState(false);
  const [confirmDiscardSketch, setConfirmDiscardSketch] = useState(false);
  const [brushColor, setBrushColor] = useState('#34D399');
  const [brushSize, setBrushSize] = useState(10);
  const [sheetHeightVh, setSheetHeightVh] = useState(78);
  const [isDraggingSheet, setIsDraggingSheet] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<{
    status: 'idle' | 'loading' | 'warning' | 'error';
    message: string;
  }>({ status: 'idle', message: '' });

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const sketchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);
  const previewObjectUrlsRef = useRef<Set<string>>(new Set());

  const [lastImportedMedia, setLastImportedMedia] = useState<{
    kind: 'image' | 'video';
    url: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    const owned = previewObjectUrlsRef.current;
    return () => {
      owned.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      });
      owned.clear();
    };
  }, []);

  const isSupportedImageFile = (file: File) => {
    if (file.type && file.type.startsWith('image/')) return true;
    if (/\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(file.name)) return true;
    // Some Android Photos content URIs provide blank MIME type and extensionless names
    return !file.type && !file.name.includes('.');
  };

  const isSupportedVideoFile = (file: File) => {
    if (file.type && file.type.startsWith('video/')) return true;
    if (/\.(mp4|webm|mov|m4v|mkv|ogv|3gp)$/i.test(file.name)) return true;
    return !file.type && !file.name.includes('.');
  };

  const attemptClose = () => {
    if (sketchOpen && sketchHasStrokes) {
      setConfirmDiscardSketch(true);
      return;
    }
    setConfirmDiscardSketch(false);
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (sketchOpen && sketchHasStrokes) {
          setConfirmDiscardSketch(true);
        } else {
          setConfirmDiscardSketch(false);
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, sketchOpen, sketchHasStrokes, onClose]);

  const fileInputs = (
    <>
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          if (!isSupportedImageFile(file)) {
            setMediaNotice({
              status: 'error',
              message: `"${file.name}" is not a supported image. Choose a PNG, JPEG, WebP, or GIF file.`,
            });
            return;
          }
          const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
          if (file.size > MAX_IMAGE_BYTES) {
            setMediaNotice({
              status: 'error',
              message: `"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB (limit: 25 MB). Choose a smaller image.`,
            });
            return;
          }
          try {
            const objectUrl = URL.createObjectURL(file);
            setLastImportedMedia({ kind: 'image', url: objectUrl, name: file.name });
            setMediaNotice({ status: 'idle', message: '' });
            onImportImage(objectUrl, file.name, file);
            onClose();
          } catch {
            setMediaNotice({
              status: 'error',
              message: `Could not load "${file.name}". Try a PNG, JPEG, or WebP image.`,
            });
          }
        }}
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          if (!isSupportedVideoFile(file)) {
            setMediaNotice({
              status: 'error',
              message: `"${file.name}" is not a supported video. Choose an MP4, WebM, or MOV file.`,
            });
            return;
          }
          const MAX_VIDEO_BYTES = 150 * 1024 * 1024;
          if (file.size > MAX_VIDEO_BYTES) {
            setMediaNotice({
              status: 'error',
              message: `"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB (limit: 150 MB). Trim or compress the video first.`,
            });
            return;
          }
          try {
            const objectUrl = URL.createObjectURL(file);
            setLastImportedMedia({ kind: 'video', url: objectUrl, name: file.name });
            setMediaNotice({ status: 'idle', message: '' });
            onImportVideo(objectUrl, file.name, file);
            onClose();
          } catch {
            setMediaNotice({
              status: 'error',
              message: `Could not load "${file.name}". Use H.264 MP4 or WebM for best compatibility.`,
            });
          }
        }}
      />
    </>
  );

  if (!isOpen) return fileInputs;

  const snapHeight = (val: number) => {
    const stops = [46, 78, 96];
    let best = Math.round(Math.max(32, Math.min(96, val)));
    for (const s of stops) {
      if (Math.abs(val - s) <= 5) {
        best = s;
        break;
      }
    }
    return best;
  };

  const startSheetResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const startY = e.clientY;
    const startVh = sheetHeightVh;
    let latestVh = startVh;
    setIsDraggingSheet(true);

    const onMove = (ev: PointerEvent) => {
      const deltaVh = ((startY - ev.clientY) / Math.max(window.innerHeight, 400)) * 100;
      const rawVh = startVh + deltaVh;
      latestVh = rawVh;
      setSheetHeightVh(Math.round(Math.max(20, Math.min(96, rawVh))));
    };
    const onUp = () => {
      setIsDraggingSheet(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (latestVh < 26) {
        if (sketchOpen && sketchHasStrokes) {
          setSheetHeightVh(78);
          setConfirmDiscardSketch(true);
        } else {
          setSheetHeightVh(78);
          onClose();
        }
      } else {
        setSheetHeightVh(snapHeight(latestVh));
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleResizeKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSheetHeightVh((v) => Math.min(96, v + 8));
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSheetHeightVh((v) => Math.max(32, v - 8));
    }
  };

  const categoryFiltered =
    category === 'All'
      ? VISUAL_CATALOG
      : category === 'Draw'
        ? VISUAL_CATALOG.filter((v) => v.categories.includes('Shape Aware') || v.categories.includes('Neon'))
        : VISUAL_CATALOG.filter((v) => v.categories.includes(category));

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const filteredVisuals = trimmedQuery
    ? categoryFiltered.filter(
        (v) =>
          v.name.toLowerCase().includes(trimmedQuery) ||
          v.categories.some((c) => c.toLowerCase().includes(trimmedQuery)),
      )
    : categoryFiltered;

  const recentItems = recentVisuals
    .map((key) => VISUAL_CATALOG.find((item) => item.preset === key))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sketchCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handleSketchDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    drawingRef.current = true;
    setSketchHasStrokes(true);
    const pt = getCanvasPoint(e);
    lastPosRef.current = pt;
    const ctx = sketchCanvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.fillStyle = brushColor;
      ctx.shadowColor = brushColor;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, brushSize * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  const handleSketchMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = sketchCanvasRef.current?.getContext('2d');
    const last = lastPosRef.current;
    if (!ctx || !last) return;
    const pt = getCanvasPoint(e);
    ctx.strokeStyle = brushColor;
    ctx.lineWidth = brushSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = brushColor;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPosRef.current = pt;
  };

  const handleSketchUp = () => {
    drawingRef.current = false;
    lastPosRef.current = null;
  };

  const clearSketch = () => {
    const canvas = sketchCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setSketchHasStrokes(false);
    setConfirmDiscardSketch(false);
  };

  const saveSketch = () => {
    const canvas = sketchCanvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    onApplySketch(url);
    setSketchHasStrokes(false);
    setConfirmDiscardSketch(false);
    setSketchOpen(false);
    onClose();
  };

  const SWATCH_LABELS: Record<string, string> = {
    '#34D399': 'Emerald',
    '#8B7CF6': 'Violet',
    '#22D3EE': 'Cyan',
    '#EC4899': 'Pink',
    '#F59E0B': 'Amber',
    '#FFFFFF': 'White',
  };

  return (
    <>
      {fileInputs}
      <div
        className="fixed inset-0 z-[70] flex flex-col justify-end bg-black/45 touch-manipulation"
        role="dialog"
        aria-modal="true"
        onPointerDown={(e) => {
          (e.currentTarget as HTMLDivElement).dataset.bd = e.target === e.currentTarget ? '1' : '0';
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget && (e.currentTarget as HTMLDivElement).dataset.bd === '1') {
            attemptClose();
          }
          (e.currentTarget as HTMLDivElement).dataset.bd = '0';
        }}
      >

      <div
        style={{
          height: `${sheetHeightVh}vh`,
          maxHeight: 'calc(100dvh - env(safe-area-inset-top, 0px) - 12px)',
        }}
        onClick={(e) => e.stopPropagation()}
        className={`flex w-full flex-col rounded-t-3xl border-t border-white/15 bg-[#161424] text-[#F1EFFA] shadow-2xl ${
          isDraggingSheet ? '' : 'transition-[height] duration-150 ease-out'
        }`}
      >
        {/* Top swipe-up / swipe-down drag handle (pointer + keyboard accessible) */}
        <div
          tabIndex={0}
          onPointerDown={startSheetResize}
          onKeyDown={handleResizeKeyDown}
          role="separator"
          aria-orientation="horizontal"
          aria-valuemin={32}
          aria-valuemax={96}
          aria-valuenow={sheetHeightVh}
          aria-label="Drag up or down to resize Select visual panel"
          className="flex shrink-0 cursor-ns-resize touch-none justify-center pt-2.5 pb-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B7CF6]"
        >
          <div className="h-1.5 w-11 rounded-full bg-white/30 transition-colors hover:bg-[#8B7CF6]" />
        </div>

        {/* Header */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] px-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-white">Select visual</h2>
            {targetShapeName && (
              <p className="truncate text-xs text-[#9E99B8]">Applying to: {targetShapeName}</p>
            )}
          </div>
          <button
            type="button"
            onClick={attemptClose}
            aria-label="Close Select visual"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#F1EFFA] hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        {/* Unsaved Sketch Discard Guard */}
        {confirmDiscardSketch && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-400/35 bg-amber-500/15 px-4 py-2.5 text-xs text-amber-100">
            <span>Discard your unsaved neon sketch?</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDiscardSketch(false)}
                className="rounded-lg border border-white/20 bg-[#242136] px-3 py-1.5 font-semibold text-white hover:bg-white/10"
              >
                Keep editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDiscardSketch(false);
                  setSketchHasStrokes(false);
                  setSketchOpen(false);
                  onClose();
                }}
                className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-500"
              >
                Discard
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
          <div className="mx-auto max-w-2xl space-y-5 pb-8">
          {mediaNotice.status !== 'idle' && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
                mediaNotice.status === 'error'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                  : mediaNotice.status === 'warning'
                    ? 'border-amber-400/35 bg-amber-500/10 text-amber-200'
                    : 'border-[#8B7CF6]/40 bg-[#242136] text-[#F1EFFA]'
              }`}
            >
              {mediaNotice.status === 'loading' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span className="flex-1">{mediaNotice.message}</span>
              {mediaNotice.status !== 'loading' && (
                <button
                  type="button"
                  onClick={() => setMediaNotice({ status: 'idle', message: '' })}
                  aria-label="Dismiss message"
                  className="rounded-md p-1 hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
          {lastImportedMedia && (
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#242136] p-3">
              <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-medium text-white">Loaded: {lastImportedMedia.name}</span>
                <button
                  type="button"
                  onClick={() => setLastImportedMedia(null)}
                  aria-label="Hide media preview"
                  className="rounded-md p-1 text-[#9E99B8] hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {lastImportedMedia.kind === 'video' ? (
                <video
                  src={lastImportedMedia.url}
                  controls
                  playsInline
                  muted
                  preload="metadata"
                  className="max-h-40 w-full rounded-xl bg-black object-contain"
                />
              ) : (
                <img
                  src={lastImportedMedia.url}
                  alt={lastImportedMedia.name}
                  className="max-h-40 w-full rounded-xl bg-black object-contain"
                />
              )}
            </div>
          )}
          {/* Top Source Cards (all FREE — zero Pro crowns!) */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => {
                setSolidPickerOpen((v) => !v);
                setSketchOpen(false);
              }}
              className={`flex min-h-[100px] flex-col items-center justify-center gap-2.5 rounded-2xl border p-4 text-center transition-colors ${
                solidPickerOpen
                  ? 'border-[#8B7CF6] bg-[#242136]'
                  : 'border-white/[0.08] bg-[#242136] hover:border-[#8B7CF6]/60'
              }`}
            >
              <Palette className="h-5 w-5 text-[#8B7CF6]" />
              <span className="text-sm font-medium text-white">Solid Color</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (onOpenSketchAnimation) {
                  setSolidPickerOpen(false);
                  onClose();
                  onOpenSketchAnimation();
                } else {
                  setSketchOpen(true);
                  setSolidPickerOpen(false);
                }
              }}
              className="flex min-h-[100px] flex-col items-center justify-center gap-2.5 rounded-2xl border border-white/[0.08] bg-[#242136] p-4 text-center transition-colors hover:border-[#8B7CF6]/60"
            >
              <Brush className="h-5 w-5 text-[#8B7CF6]" />
              <span className="text-sm font-medium text-white">Sketch animation</span>
            </button>

            <button
              type="button"
              onClick={() => videoInputRef.current?.click()}
              className="flex min-h-[100px] flex-col items-center justify-center gap-2.5 rounded-2xl border border-white/[0.08] bg-[#242136] p-4 text-center transition-colors hover:border-[#8B7CF6]/60"
            >
              <Film className="h-5 w-5 text-[#8B7CF6]" />
              <span className="text-sm font-medium text-white">Import video</span>
            </button>

            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              className="flex min-h-[100px] flex-col items-center justify-center gap-2.5 rounded-2xl border border-white/[0.08] bg-[#242136] p-4 text-center transition-colors hover:border-[#8B7CF6]/60"
            >
              <ImageIcon className="h-5 w-5 text-[#8B7CF6]" />
              <span className="text-sm font-medium text-white">Import image</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onToggleLiveVideoInput();
                onClose();
              }}
              className={`flex min-h-[100px] flex-col items-center justify-center gap-2.5 rounded-2xl border p-4 text-center transition-colors ${
                liveVideoActive
                  ? 'border-[#34D399] bg-[#34D399]/10'
                  : 'border-[#34D399]/35 bg-[#242136] hover:border-[#34D399]/80'
              }`}
            >
              <Camera className="h-5 w-5 text-[#34D399]" />
              <span className="text-sm font-medium text-white">
                {liveVideoActive ? 'Stop Live Input' : 'Live Video Input'}
              </span>
            </button>
          </div>

          {/* Inline Solid Color Picker */}
          {solidPickerOpen && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#8B7CF6]/50 bg-[#242136] p-4">
              <input
                type="color"
                value={solidColor}
                onChange={(e) => setSolidColor(e.target.value)}
                className="h-10 w-14 cursor-pointer rounded-lg border border-white/10 bg-transparent"
              />
              <div className="flex flex-wrap gap-2">
                {['#8B7CF6', '#34D399', '#22D3EE', '#EC4899', '#F59E0B', '#FFFFFF'].map((sw) => (
                  <button
                    key={sw}
                    type="button"
                    onClick={() => setSolidColor(sw)}
                    className={`h-7 w-7 rounded-full border-2 ${
                      solidColor === sw ? 'border-white' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: sw }}
                    aria-label={`Select color ${sw}`}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  onApplySolidColor(solidColor);
                  onClose();
                }}
                className="ml-auto rounded-xl bg-[#6855D6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B48C4]"
              >
                Apply Color
              </button>
            </div>
          )}

          {/* Built-in Sketch Animation Drawing Pad */}
          {sketchOpen && (
            <div className="space-y-3 rounded-2xl border border-[#34D399]/40 bg-[#242136] p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-white">Draw neon sketch</span>
                <button
                  type="button"
                  onClick={() => {
                    if (sketchHasStrokes) {
                      setConfirmDiscardSketch(true);
                    } else {
                      setSketchOpen(false);
                    }
                  }}
                  className="rounded-lg px-2.5 py-1.5 text-xs text-[#9E99B8] hover:bg-white/5 hover:text-white"
                >
                  Cancel
                </button>
              </div>
              <canvas
                ref={sketchCanvasRef}
                width={640}
                height={360}
                onPointerDown={handleSketchDown}
                onPointerMove={handleSketchMove}
                onPointerUp={handleSketchUp}
                onPointerLeave={handleSketchUp}
                className="aspect-video w-full touch-none rounded-xl border border-white/10 bg-black cursor-crosshair"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {['#34D399', '#8B7CF6', '#22D3EE', '#EC4899', '#F59E0B', '#FFFFFF'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setBrushColor(c)}
                      aria-label={`Brush color ${SWATCH_LABELS[c] || c}`}
                      aria-pressed={brushColor === c}
                      className={`h-8 w-8 rounded-full border-2 ${
                        brushColor === c ? 'border-white ring-2 ring-[#8B7CF6]/60' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <label className="flex items-center gap-2 text-[11px] text-[#d5d0eb]">
                    <span>Size</span>
                    <input
                      type="range"
                      min={4}
                      max={28}
                      value={brushSize}
                      aria-label="Sketch brush size"
                      onChange={(e) => setBrushSize(parseInt(e.target.value, 10))}
                      className="studio-slider w-20"
                    />
                    <span className="w-9 font-mono tabular-nums text-white">{brushSize}px</span>
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={clearSketch}
                    className="flex min-h-[38px] items-center gap-1 rounded-lg border border-white/10 bg-[#161424] px-3 py-1.5 text-xs text-[#F1EFFA] hover:border-white/25"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={saveSketch}
                    className="flex min-h-[38px] items-center gap-1 rounded-lg bg-[#6855D6] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#5B48C4]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Apply Sketch
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Recent Strip */}
          {recentItems.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-white">Recent</h3>
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                {recentItems.slice(0, 4).map((item) => (
                  <button
                    key={item.preset}
                    type="button"
                    onClick={() => {
                      onApplyPreset(item.preset, item.defaultColor, item.defaultSecondary);
                      onClose();
                    }}
                    className="group relative aspect-[16/10] overflow-hidden rounded-xl border border-white/10 text-left transition-colors hover:border-[#34D399]"
                  >
                    <div
                      className="h-full w-full"
                      style={{ background: item.gradient }}
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-2 py-1.5 text-[11px] font-medium text-white truncate">
                      {item.name}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Search + Single-Row Category Chips + All Free Visuals */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Visuals</h3>
              <span className="text-[11px] text-[#948FB0] tabular-nums">
                {filteredVisuals.length} item{filteredVisuals.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#948FB0]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search visuals (e.g. tunnel, neon, grid)..."
                aria-label="Search visuals"
                className="h-10 w-full rounded-xl border border-white/10 bg-[#242136] pl-9 pr-9 text-xs text-white placeholder-[#948FB0] focus:border-[#8B7CF6] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[#948FB0] hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
              {VISUAL_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-medium transition-colors ${
                    category === cat
                      ? 'bg-[#6855D6] text-white'
                      : 'border border-white/[0.08] bg-[#242136] text-[#F1EFFA] hover:border-white/25'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {filteredVisuals.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#242136] p-6 text-center space-y-2.5">
                <p className="text-xs text-[#9E99B8]">
                  No visuals match <span className="font-semibold text-white">"{searchQuery.trim()}"</span>
                  {category !== 'All' ? ` in ${category}` : ''}.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCategory('All');
                  }}
                  className="inline-flex h-9 items-center justify-center rounded-xl bg-[#6855D6] px-4 text-xs font-semibold text-white hover:bg-[#5B48C4]"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 pt-1 sm:grid-cols-3">
                {filteredVisuals.map((item) => {
                  const isSelected = activePreset === item.preset;
                  return (
                    <button
                      key={item.preset}
                      type="button"
                      onClick={() => {
                        onApplyPreset(item.preset, item.defaultColor, item.defaultSecondary);
                        onClose();
                      }}
                      className={`group overflow-hidden rounded-2xl border text-left transition-colors ${
                        isSelected
                          ? 'border-[#34D399] bg-[#242136]'
                          : 'border-white/[0.08] bg-[#242136] hover:border-[#8B7CF6]/70'
                      }`}
                    >
                      <div
                        className="aspect-[16/10] w-full"
                        style={{ background: item.gradient }}
                      />
                      <div className="flex items-center justify-between gap-2 px-3 py-2">
                        <span className="truncate text-xs font-semibold text-white">
                          {item.name}
                        </span>
                        {isSelected && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-[#34D399]" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
          </div>
        </div>
      </div>
    </div>
    </>
  );
};
