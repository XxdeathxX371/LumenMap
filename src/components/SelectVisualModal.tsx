import React, { useEffect, useRef, useState } from 'react';
import {
  Brush,
  Camera,
  Download,
  Film,
  Globe,
  Image as ImageIcon,
  Layers,
  Link2,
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
import {
  downloadRemoteMediaFile,
  ONLINE_PROJECTOR_TOPICS,
  OnlineProjectorMediaItem,
  PROJECTOR_LOOP_PACKS,
  PROJECTOR_PACK_CATEGORIES,
  ProjectorLoopPackItem,
  ProjectorPackCategory,
  renderPackItemToGifBlob,
  searchOnlineProjectorMedia,
} from '../utils/projectorPacks';

const PackLoopPreview: React.FC<{ item: ProjectorLoopPackItem }> = ({ item }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let lastDraw = 0;
    const start = performance.now();

    const loop = (now: number) => {
      if (now - lastDraw >= 45) {
        lastDraw = now;
        const t = ((now - start) % 2400) / 2400;
        item.drawFrame(ctx, canvas.width, canvas.height, t);
      }
      raf = requestAnimationFrame(loop);
    };
    item.drawFrame(ctx, canvas.width, canvas.height, 0);
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [item]);

  return (
    <canvas
      ref={canvasRef}
      width={200}
      height={112}
      className="aspect-[16/9] w-full bg-black block"
    />
  );
};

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
  const [activeTab, setActiveTab] = useState<'visuals' | 'packs' | 'online'>('visuals');
  const [category, setCategory] = useState<VisualCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [packCategory, setPackCategory] = useState<ProjectorPackCategory>('All Packs');
  const [busyPackId, setBusyPackId] = useState<string | null>(null);

  const [onlineTopic, setOnlineTopic] = useState<string>('vj');
  const [onlineQuery, setOnlineQuery] = useState('');
  const [onlineItems, setOnlineItems] = useState<OnlineProjectorMediaItem[]>([]);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [busyOnlineId, setBusyOnlineId] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [urlDownloading, setUrlDownloading] = useState(false);

  interface SourceItem {
    id: string;
    name: string;
    url: string;
    isCustom: boolean;
  }

  const DEFAULT_SOURCES: SourceItem[] = [
    { id: 'wallhaven', name: 'Wallhaven (HD Wallpapers)', url: 'https://wallhaven.cc', isCustom: false },
    { id: 'unsplash', name: 'Unsplash (Free Photos)', url: 'https://unsplash.com', isCustom: false },
    { id: 'archive', name: 'Internet Archive VJ Loops', url: 'https://archive.org', isCustom: false },
    { id: 'pexels', name: 'Pexels Stock Motion', url: 'https://pexels.com', isCustom: false },
    { id: 'wikimedia', name: 'Wikimedia Commons GIFs', url: 'https://commons.wikimedia.org', isCustom: false },
  ];

  const [sources, setSources] = useState<SourceItem[]>(() => {
    try {
      const saved = localStorage.getItem('lumenmap_custom_sources_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return DEFAULT_SOURCES;
  });

  const [activeSourceId, setActiveSourceId] = useState<string>('archive');
  const [showSourceManager, setShowSourceManager] = useState(false);
  const [newSourceName, setNewSourceName] = useState('');
  const [newSourceUrl, setNewSourceUrl] = useState('');
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [editNameInput, setEditNameInput] = useState('');
  const [editUrlInput, setEditUrlInput] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem('lumenmap_custom_sources_v1', JSON.stringify(sources));
    } catch {}
  }, [sources]);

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

  const runOnlineSearch = async (queryText: string, topicId: string, signal?: AbortSignal) => {
    setOnlineLoading(true);
    setOnlineError(null);
    try {
      const results = await searchOnlineProjectorMedia(queryText, topicId, signal);
      if (signal?.aborted) return;
      setOnlineItems(results);
      if (results.length === 0) {
        setOnlineError('No projection GIF loops matched that search. Try another keyword or topic.');
      }
    } catch (err) {
      if (signal?.aborted) return;
      setOnlineError(
        err instanceof Error
          ? err.message
          : 'Could not reach Internet Archive. Check your internet connection or use Offline Projector Packs.',
      );
    } finally {
      if (!signal?.aborted) setOnlineLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen || activeTab !== 'online') return;
    const ac = new AbortController();
    void runOnlineSearch(onlineQuery, onlineTopic, ac.signal);
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, activeTab, onlineTopic]);

  const triggerBlobDownload = (blob: Blob, fileName: string) => {
    const dlUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = dlUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(dlUrl), 3000);
  };

  const handleUsePackLoop = (item: ProjectorLoopPackItem, downloadOnly: boolean) => {
    if (busyPackId) return;
    setBusyPackId(item.id);
    window.setTimeout(() => {
      try {
        const blob = renderPackItemToGifBlob(item, 320, 180, 24, 5);
        const fileName = `${item.id.replace(/^pack_/, '')}_loop.gif`;
        if (downloadOnly) {
          triggerBlobDownload(blob, fileName);
          setMediaNotice({ status: 'idle', message: '' });
        } else {
          const file = new File([blob], fileName, { type: 'image/gif' });
          const objectUrl = URL.createObjectURL(blob);
          onImportImage(objectUrl, fileName, file);
          onClose();
        }
      } catch {
        setMediaNotice({
          status: 'error',
          message: `Could not generate GIF for ${item.name}.`,
        });
      } finally {
        setBusyPackId(null);
      }
    }, 10);
  };

  const handleDownloadOnlineItem = async (item: OnlineProjectorMediaItem, downloadOnly: boolean) => {
    if (busyOnlineId) return;
    setBusyOnlineId(item.id);
    setMediaNotice({
      status: 'loading',
      message: `${downloadOnly ? 'Downloading' : 'Loading'} "${item.title}"...`,
    });
    try {
      const { blob, kind, fileName } = await downloadRemoteMediaFile(item.downloadUrl);
      if (downloadOnly) {
        triggerBlobDownload(blob, item.fileName || fileName);
        setMediaNotice({
          status: 'idle',
          message: '',
        });
      } else {
        const mime =
          blob.type || (kind === 'video' ? 'video/mp4' : kind === 'gif' ? 'image/gif' : 'image/png');
        const finalName = item.fileName || fileName;
        const file = new File([blob], finalName, { type: mime });
        const objectUrl = URL.createObjectURL(blob);
        setMediaNotice({ status: 'idle', message: '' });
        if (kind === 'video') {
          onImportVideo(objectUrl, finalName, file);
        } else {
          onImportImage(objectUrl, finalName, file);
        }
        onClose();
      }
    } catch (err) {
      setMediaNotice({
        status: 'error',
        message: err instanceof Error ? err.message : 'Download failed. Check your connection.',
      });
    } finally {
      setBusyOnlineId(null);
    }
  };

  const handleDownloadCustomUrl = async () => {
    const trimmed = urlInput.trim();
    if (!trimmed || urlDownloading) return;
    setUrlDownloading(true);
    setMediaNotice({ status: 'loading', message: 'Downloading media from link...' });
    try {
      const { blob, kind, fileName } = await downloadRemoteMediaFile(trimmed);
      const mime =
        blob.type || (kind === 'video' ? 'video/mp4' : kind === 'gif' ? 'image/gif' : 'image/png');
      const file = new File([blob], fileName, { type: mime });
      const objectUrl = URL.createObjectURL(blob);
      setMediaNotice({ status: 'idle', message: '' });
      setUrlInput('');
      if (kind === 'video') {
        onImportVideo(objectUrl, fileName, file);
      } else {
        onImportImage(objectUrl, fileName, file);
      }
      onClose();
    } catch (err) {
      setMediaNotice({
        status: 'error',
        message: err instanceof Error ? err.message : 'Could not download from that link.',
      });
    } finally {
      setUrlDownloading(false);
    }
  };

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

        {/* Segmented Source Tabs */}
        <div className="shrink-0 border-b border-white/[0.06] px-4 py-2 sm:px-6">
          <div className="mx-auto grid max-w-2xl grid-cols-3 gap-1.5 rounded-xl bg-[#0f0d17] p-1">
            {(
              [
                { id: 'visuals', label: 'Visuals', icon: Palette },
                { id: 'packs', label: 'Loop Packs', icon: Layers },
                { id: 'online', label: 'Online GIFs', icon: Globe },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#6855D6] text-white shadow-sm'
                      : 'text-[#9E99B8] hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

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
          {activeTab === 'packs' && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">Offline Projector Loop Packs</h3>
                  <p className="text-xs text-[#9E99B8]">
                    True-black (#000000) projection GIFs that work offline and save straight to your device.
                  </p>
                </div>
              </div>

              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {PROJECTOR_PACK_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPackCategory(cat)}
                    className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                      packCategory === cat
                        ? 'bg-[#6855D6] text-white'
                        : 'border border-white/[0.08] bg-[#242136] text-[#F1EFFA] hover:border-white/25'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {PROJECTOR_LOOP_PACKS.filter(
                  (p) => packCategory === 'All Packs' || p.pack === packCategory,
                ).map((item) => {
                  const isBusy = busyPackId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#242136] flex flex-col"
                    >
                      <PackLoopPreview item={item} />
                      <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-white">{item.name}</div>
                          <div className="truncate text-[11px] text-[#9E99B8]">
                            {item.pack} · {item.subtitle}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={Boolean(busyPackId)}
                            onClick={() => handleUsePackLoop(item, false)}
                            className="flex min-h-[34px] flex-1 items-center justify-center rounded-lg bg-[#6855D6] px-2.5 text-[11px] font-semibold text-white hover:bg-[#5B48C4] disabled:opacity-50"
                          >
                            {isBusy ? 'Building…' : 'Use GIF'}
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(busyPackId)}
                            onClick={() => handleUsePackLoop(item, true)}
                            aria-label={`Download ${item.name} GIF`}
                            title="Save GIF to device"
                            className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#161424] text-[#d5d0eb] hover:border-[#8B7CF6]/70 hover:text-white disabled:opacity-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {activeTab === 'online' && (
            <section className="space-y-4">
                            <div>
                <h3 className="text-sm font-semibold text-white">Online Projector GIF Downloader</h3>
                <p className="text-xs text-[#9E99B8]">
                  Browse free public VJ & projection mapping GIF loops or paste a direct GIF/image link. Saved items stay cached offline.
                </p>
              </div>

              {/* Downloader Sources Manager */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#242136] p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-semibold text-white">Choose & Manage Downloader Sources</h4>
                    <p className="text-[10px] text-[#9E99B8]">
                      Active source: <span className="text-[#34D399] font-medium">{sources.find(s => s.id === activeSourceId)?.name || 'Default'}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSourceManager(v => !v)}
                    className="flex h-8 items-center gap-1.5 rounded-xl border border-white/10 bg-[#161424] px-3 text-xs font-medium text-white hover:border-[#8B7CF6]"
                  >
                    <Globe className="h-3.5 w-3.5 text-[#8B7CF6]" />
                    <span>{showSourceManager ? 'Hide Sources' : 'Manage Sources'}</span>
                  </button>
                </div>

                {showSourceManager && (
                  <div className="space-y-3 pt-2 border-t border-white/10">
                    {/* Add Custom Source Form */}
                    <div className="space-y-2 rounded-xl border border-white/10 bg-[#161424] p-3">
                      <span className="text-[11px] font-semibold text-white">Add Custom Source Website</span>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          value={newSourceName}
                          onChange={e => setNewSourceName(e.target.value)}
                          placeholder="Source Name (e.g. My Fav VJ Site)"
                          className="h-9 w-full rounded-lg border border-white/10 bg-[#242136] px-3 text-xs text-white placeholder-[#948FB0] focus:border-[#8B7CF6] focus:outline-none"
                        />
                        <input
                          type="url"
                          value={newSourceUrl}
                          onChange={e => setNewSourceUrl(e.target.value)}
                          placeholder="Website URL (https://...)"
                          className="h-9 w-full rounded-lg border border-white/10 bg-[#242136] px-3 text-xs text-white placeholder-[#948FB0] focus:border-[#8B7CF6] focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (!newSourceName.trim() || !newSourceUrl.trim()) return;
                          const newId = `custom_${Date.now()}`;
                          const newItem: SourceItem = {
                            id: newId,
                            name: newSourceName.trim(),
                            url: newSourceUrl.trim(),
                            isCustom: true,
                          };
                          setSources(prev => [...prev, newItem]);
                          setActiveSourceId(newId);
                          setNewSourceName('');
                          setNewSourceUrl('');
                          setMediaNotice({ status: 'idle', message: `Added source "${newItem.name}" and set as active.` });
                        }}
                        disabled={!newSourceName.trim() || !newSourceUrl.trim()}
                        className="flex h-9 w-full items-center justify-center rounded-lg bg-[#6855D6] text-xs font-semibold text-white hover:bg-[#5B48C4] disabled:opacity-50"
                      >
                        Add & Choose Source
                      </button>
                    </div>

                    {/* Sources List */}
                    <div className="space-y-2">
                      <span className="text-[11px] font-medium text-[#9E99B8]">Available Sources (Persisted across restarts):</span>
                      <div className="space-y-1.5 max-h-48 overflow-y-auto no-scrollbar">
                        {sources.map(src => {
                          const isSelected = activeSourceId === src.id;
                          const isEditing = editingSourceId === src.id;
                          return (
                            <div
                              key={src.id}
                              className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 text-xs transition-colors ${
                                isSelected ? 'border-[#34D399]/60 bg-[#34D399]/10' : 'border-white/10 bg-[#161424]'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                {isEditing ? (
                                  <div className="space-y-1.5">
                                    <input
                                      type="text"
                                      value={editNameInput}
                                      onChange={e => setEditNameInput(e.target.value)}
                                      className="h-8 w-full rounded-lg border border-[#8B7CF6] bg-[#242136] px-2.5 text-xs text-white focus:outline-none"
                                    />
                                    <input
                                      type="url"
                                      value={editUrlInput}
                                      onChange={e => setEditUrlInput(e.target.value)}
                                      className="h-8 w-full rounded-lg border border-[#8B7CF6] bg-[#242136] px-2.5 text-xs text-white focus:outline-none"
                                    />
                                    <div className="flex gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (!editNameInput.trim()) return;
                                          setSources(prev => prev.map(s => s.id === src.id ? { ...s, name: editNameInput.trim(), url: editUrlInput.trim() || s.url } : s));
                                          setEditingSourceId(null);
                                        }}
                                        className="rounded-md bg-[#6855D6] px-2 py-1 text-[11px] font-semibold text-white"
                                      >
                                        Save
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingSourceId(null)}
                                        className="rounded-md bg-white/10 px-2 py-1 text-[11px] text-[#9E99B8]"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <>
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-semibold text-white truncate">{src.name}</span>
                                      {isSelected && (
                                        <span className="rounded-full bg-[#34D399]/20 px-2 py-0.5 text-[9px] font-bold text-[#34D399]">Active</span>
                                      )}
                                    </div>
                                    <a
                                      href={src.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-[10px] text-[#8B7CF6] hover:underline truncate block"
                                    >
                                      {src.url}
                                    </a>
                                  </>
                                )}
                              </div>

                              {!isEditing && (
                                <div className="flex shrink-0 items-center gap-1">
                                  {!isSelected && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveSourceId(src.id);
                                        setMediaNotice({ status: 'idle', message: `Switched active source to "${src.name}".` });
                                      }}
                                      className="rounded-lg bg-[#6855D6]/20 px-2.5 py-1.5 text-[11px] font-semibold text-[#8B7CF6] hover:bg-[#6855D6]/40"
                                    >
                                      Use
                                    </button>
                                  )}
                                  {src.isCustom && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingSourceId(src.id);
                                          setEditNameInput(src.name);
                                          setEditUrlInput(src.url);
                                        }}
                                        className="rounded-lg p-1.5 text-[#9E99B8] hover:bg-white/10 hover:text-white"
                                        title="Rename source"
                                      >
                                        Rename
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSources(prev => prev.filter(s => s.id !== src.id));
                                          if (activeSourceId === src.id) {
                                            setActiveSourceId('archive');
                                          }
                                        }}
                                        className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/20"
                                        title="Delete custom source"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Direct URL Downloader */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleDownloadCustomUrl();
                }}
                className="flex gap-2"
              >
                <div className="relative flex-1">
                  <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#948FB0]" />
                  <input
                    type="url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="Paste direct .gif / .mp4 / image URL..."
                    aria-label="Paste direct GIF or image URL"
                    className="h-10 w-full rounded-xl border border-white/10 bg-[#242136] pl-9 pr-3 text-xs text-white placeholder-[#948FB0] focus:border-[#8B7CF6] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!urlInput.trim() || urlDownloading}
                  className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#6855D6] px-3.5 text-xs font-semibold text-white hover:bg-[#5B48C4] disabled:opacity-50"
                >
                  {urlDownloading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>Load</span>
                </button>
              </form>

              {/* Search Internet Archive VJ Loops */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runOnlineSearch(onlineQuery, onlineTopic);
                }}
                className="flex gap-2"
              >
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#948FB0]" />
                  <input
                    type="text"
                    value={onlineQuery}
                    onChange={(e) => setOnlineQuery(e.target.value)}
                    placeholder="Search projection GIFs (e.g. mandala, laser, tunnel)..."
                    aria-label="Search online projection GIFs"
                    className="h-10 w-full rounded-xl border border-white/10 bg-[#242136] pl-9 pr-3 text-xs text-white placeholder-[#948FB0] focus:border-[#8B7CF6] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={onlineLoading}
                  className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-[#242136] px-3.5 text-xs font-semibold text-white hover:border-[#8B7CF6]/70 disabled:opacity-50"
                >
                  Search
                </button>
              </form>

              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {ONLINE_PROJECTOR_TOPICS.map((topic) => (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => {
                      setOnlineTopic(topic.id);
                      setOnlineQuery('');
                    }}
                    className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                      onlineTopic === topic.id && !onlineQuery.trim()
                        ? 'bg-[#6855D6] text-white'
                        : 'border border-white/[0.08] bg-[#242136] text-[#F1EFFA] hover:border-white/25'
                    }`}
                  >
                    {topic.label}
                  </button>
                ))}
              </div>

              {onlineLoading ? (
                <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-white/[0.08] bg-[#242136] py-10 text-xs text-[#9E99B8]">
                  <Loader2 className="h-5 w-5 animate-spin text-[#8B7CF6]" />
                  <span>Searching free projection GIF loops...</span>
                </div>
              ) : onlineError ? (
                <div className="rounded-2xl border border-white/[0.08] bg-[#242136] p-5 text-center space-y-2.5">
                  <p className="text-xs text-[#d5d0eb]">{onlineError}</p>
                  <button
                    type="button"
                    onClick={() => void runOnlineSearch(onlineQuery, onlineTopic)}
                    className="inline-flex h-9 items-center justify-center rounded-xl bg-[#6855D6] px-4 text-xs font-semibold text-white hover:bg-[#5B48C4]"
                  >
                    Retry Search
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {onlineItems.map((item) => {
                    const isBusy = busyOnlineId === item.id;
                    const sizeKb = item.sizeBytes
                      ? item.sizeBytes > 1024 * 1024
                        ? `${(item.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
                        : `${Math.max(1, Math.round(item.sizeBytes / 1024))} KB`
                      : 'GIF';
                    return (
                      <div
                        key={item.id}
                        className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#242136] flex flex-col"
                      >
                        <div className="aspect-[16/10] w-full bg-black overflow-hidden">
                          <img
                            src={item.previewUrl}
                            alt={item.title}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-white">
                              {item.title}
                            </div>
                            <div className="truncate text-[11px] text-[#9E99B8]">
                              {item.sourceLabel} · {sizeKb}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={Boolean(busyOnlineId)}
                              onClick={() => void handleDownloadOnlineItem(item, false)}
                              className="flex min-h-[34px] flex-1 items-center justify-center rounded-lg bg-[#6855D6] px-2.5 text-[11px] font-semibold text-white hover:bg-[#5B48C4] disabled:opacity-50"
                            >
                              {isBusy ? 'Saving…' : 'Use GIF'}
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(busyOnlineId)}
                              onClick={() => void handleDownloadOnlineItem(item, true)}
                              aria-label={`Download ${item.title}`}
                              title="Save GIF to device"
                              className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#161424] text-[#d5d0eb] hover:border-[#8B7CF6]/70 hover:text-white disabled:opacity-50"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {activeTab === 'visuals' && (
          <>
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
          </>
          )}
          </div>
        </div>
      </div>
    </div>
    </>
  );
};
