import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Brush,
  Copy,
  Pause,
  PenTool,
  Play,
  Plus,
  Redo2,
  Shapes,
  SlidersHorizontal,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  MappedShape,
  SketchAnimationData,
  SketchAnimationSettings,
  SketchShapeScope,
} from '../types/studio';
import {
  DEFAULT_SKETCH_SETTINGS,
  SKETCH_COLOR_SWATCHES,
  createBlankFrameDataUrl,
  formatRelativeTime,
  loadSavedSketches,
  removeSketch,
  upsertSketch,
} from '../utils/sketchStorage';

type DrawTool = 'brush' | 'pen' | 'pulse';

interface SketchAnimationModalProps {
  isOpen: boolean;
  onClose: () => void;
  shapes: MappedShape[];
  activeShapeId: string | null;
  activeSceneName?: string;
  onSaveSketch: (sketch: SketchAnimationData) => void;
}

const CANVAS_W = 512;
const CANVAS_H = 288;

const MiniSwitch: React.FC<{
  checked: boolean;
  onToggle: () => void;
  label: string;
}> = ({ checked, onToggle, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={onToggle}
    className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
      checked ? 'bg-[#22C55E]' : 'bg-[#3c3852]'
    }`}
  >
    <span
      className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${
        checked ? 'left-6' : 'left-1'
      }`}
    />
  </button>
);

export const SketchAnimationModal: React.FC<SketchAnimationModalProps> = ({
  isOpen,
  onClose,
  shapes,
  activeShapeId,
  activeSceneName = 'Scene 1',
  onSaveSketch,
}) => {
  const [screen, setScreen] = useState<'list' | 'editor'>('list');
  const [savedSketches, setSavedSketches] = useState<SketchAnimationData[]>([]);
  const [, setClockTick] = useState(0);

  // Active sketch draft state
  const [sketchId, setSketchId] = useState<string>('');
  const [sketchName, setSketchName] = useState<string>('Sketch 1');
  const [createdAt, setCreatedAt] = useState<string>('');
  const [frames, setFrames] = useState<string[]>([]);
  const [activeFrameIdx, setActiveFrameIdx] = useState<number>(0);
  const [undoStack, setUndoStack] = useState<Array<{ frames: string[]; activeIdx: number }>>([]);
  const [redoStack, setRedoStack] = useState<Array<{ frames: string[]; activeIdx: number }>>([]);

  // Tools & expandable bars
  const [tool, setTool] = useState<DrawTool>('brush');
  const [brushSize, setBrushSize] = useState<number>(10);
  const [brushColor, setBrushColor] = useState<string>('#22C55E');
  const [sizeBarOpen, setSizeBarOpen] = useState(false);
  const [colorBarOpen, setColorBarOpen] = useState(false);

  // Modals
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shapesModalOpen, setShapesModalOpen] = useState(false);
  const [sketchSettings, setSketchSettings] = useState<SketchAnimationSettings>({
    ...DEFAULT_SKETCH_SETTINGS,
  });
  const [shapeScope, setShapeScope] = useState<SketchShapeScope>('inside');
  const [targetShapeId, setTargetShapeId] = useState<string | null>(activeShapeId);

  // Playback preview
  const [isPlaying, setIsPlaying] = useState(false);
  const [playFrameIdx, setPlayFrameIdx] = useState(0);

  // Canvas drawing refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const strokeDistRef = useRef(0);
  const snapshotBeforeStrokeRef = useRef<{ frames: string[]; activeIdx: number } | null>(null);
  const activeFrameImgRef = useRef<number>(-1);

  // Refresh saved sketches list whenever opened
  useEffect(() => {
    if (!isOpen) return;
    setSavedSketches(loadSavedSketches());
    setScreen('list');
    setIsPlaying(false);
    setSettingsOpen(false);
    setShapesModalOpen(false);
    setSizeBarOpen(false);
    setColorBarOpen(false);
    setTargetShapeId(activeShapeId ?? shapes[0]?.id ?? null);
  }, [isOpen, activeShapeId, shapes]);

  // Periodically update relative timestamps on the Previous Sketches list
  useEffect(() => {
    if (!isOpen || screen !== 'list') return;
    const id = window.setInterval(() => setClockTick((t) => t + 1), 30000);
    return () => window.clearInterval(id);
  }, [isOpen, screen]);

  // Load current frame image onto the drawing canvas when switching frames
  useEffect(() => {
    if (!isOpen || screen !== 'editor' || isPlaying) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dataUrl = frames[activeFrameIdx];
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    activeFrameImgRef.current = activeFrameIdx;
    if (!dataUrl) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      ctx.drawImage(img, 0, 0, CANVAS_W, CANVAS_H);
    };
    img.src = dataUrl;
    return () => {
      cancelled = true;
    };
  }, [isOpen, screen, isPlaying, activeFrameIdx, frames]);

  // Preview playback loop (supports Loop / Ping-Pong & Play Once)
  useEffect(() => {
    if (!isOpen || screen !== 'editor' || !isPlaying || frames.length === 0) return;
    const fps = Math.max(1, Math.min(30, sketchSettings.fps || 12));
    const frameMs = Math.round(1000 / fps);
    let step = 0;
    const total = frames.length;
    setPlayFrameIdx(0);

    if (total === 1) return;

    const interval = window.setInterval(() => {
      step += 1;
      if (sketchSettings.style === 'ping_pong') {
        const cycle = (total - 1) * 2;
        if (sketchSettings.playOnce && step >= cycle) {
          setPlayFrameIdx(0);
          setIsPlaying(false);
          return;
        }
        const m = step % cycle;
        setPlayFrameIdx(m < total ? m : cycle - m);
      } else {
        if (sketchSettings.playOnce && step >= total) {
          setPlayFrameIdx(total - 1);
          setIsPlaying(false);
          return;
        }
        setPlayFrameIdx(step % total);
      }
    }, frameMs);
    return () => window.clearInterval(interval);
  }, [isOpen, screen, isPlaying, frames.length, sketchSettings.fps, sketchSettings.style, sketchSettings.playOnce]);

  const startNewSketch = useCallback(() => {
    const now = new Date().toISOString();
    const blank = createBlankFrameDataUrl(CANVAS_W, CANVAS_H);
    setSketchId(`sketch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);
    setSketchName(`Sketch ${savedSketches.length + 1}`);
    setCreatedAt(now);
    setFrames([blank]);
    setActiveFrameIdx(0);
    setUndoStack([]);
    setRedoStack([]);
    setSketchSettings({ ...DEFAULT_SKETCH_SETTINGS });
    setShapeScope('inside');
    setTargetShapeId(activeShapeId ?? shapes[0]?.id ?? null);
    setIsPlaying(false);
    setSizeBarOpen(false);
    setColorBarOpen(false);
    setScreen('editor');
  }, [activeShapeId, savedSketches.length, shapes]);

  const openExistingSketch = useCallback(
    (sketch: SketchAnimationData) => {
      setSketchId(sketch.id);
      setSketchName(sketch.name);
      setCreatedAt(sketch.createdAt);
      setFrames([...sketch.frames]);
      setActiveFrameIdx(0);
      setUndoStack([]);
      setRedoStack([]);
      setSketchSettings({ ...DEFAULT_SKETCH_SETTINGS, ...sketch.settings });
      setShapeScope(sketch.shapeScope ?? 'inside');
      setTargetShapeId(sketch.targetShapeId ?? activeShapeId ?? shapes[0]?.id ?? null);
      setIsPlaying(false);
      setSizeBarOpen(false);
      setColorBarOpen(false);
      setScreen('editor');
    },
    [activeShapeId, shapes],
  );

  const handleDeleteSaved = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSavedSketches(removeSketch(id));
  };

  const pushHistory = useCallback((snapshot: { frames: string[]; activeIdx: number }) => {
    setUndoStack((prev) => [...prev.slice(-29), snapshot]);
    setRedoStack([]);
  }, []);

  const commitCurrentCanvas = useCallback((): string[] => {
    const canvas = canvasRef.current;
    if (!canvas) return frames;
    const url = canvas.toDataURL('image/png');
    const next = [...frames];
    next[activeFrameIdx] = url;
    setFrames(next);
    return next;
  }, [activeFrameIdx, frames]);

  const getCanvasPt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(rect.width, 1)) * CANVAS_W,
      y: ((e.clientY - rect.top) / Math.max(rect.height, 1)) * CANVAS_H,
    };
  };

  const applyStrokeStyle = (ctx: CanvasRenderingContext2D, width: number) => {
    ctx.strokeStyle = brushColor;
    ctx.fillStyle = brushColor;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (tool === 'pen') {
      ctx.lineWidth = Math.max(1.5, width * 0.55);
      ctx.shadowColor = brushColor;
      ctx.shadowBlur = 2;
    } else if (tool === 'pulse') {
      const wave = 0.55 + 0.75 * Math.abs(Math.sin(strokeDistRef.current * 0.06));
      ctx.lineWidth = Math.max(2, width * wave);
      ctx.shadowColor = brushColor;
      ctx.shadowBlur = 18;
    } else {
      ctx.lineWidth = width;
      ctx.shadowColor = brushColor;
      ctx.shadowBlur = 12;
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture?.(e.pointerId);
    setSizeBarOpen(false);
    setColorBarOpen(false);

    snapshotBeforeStrokeRef.current = { frames: [...frames], activeIdx: activeFrameIdx };
    drawingRef.current = true;
    strokeDistRef.current = 0;
    const pt = getCanvasPt(e);
    lastPtRef.current = pt;

    applyStrokeStyle(ctx, brushSize);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, Math.max(1, ctx.lineWidth * 0.5), 0, Math.PI * 2);
    ctx.fill();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || isPlaying) return;
    const ctx = canvasRef.current?.getContext('2d');
    const last = lastPtRef.current;
    if (!ctx || !last) return;
    const pt = getCanvasPt(e);
    const dist = Math.hypot(pt.x - last.x, pt.y - last.y);
    strokeDistRef.current += dist;

    applyStrokeStyle(ctx, brushSize);
    ctx.beginPath();
    if (tool === 'pulse') {
      const midX = (last.x + pt.x) * 0.5;
      const midY = (last.y + pt.y) * 0.5;
      const perpAngle = Math.atan2(pt.y - last.y, pt.x - last.x) + Math.PI * 0.5;
      const amp = Math.sin(strokeDistRef.current * 0.14) * Math.max(2, brushSize * 0.45);
      ctx.moveTo(last.x, last.y);
      ctx.quadraticCurveTo(
        midX + Math.cos(perpAngle) * amp,
        midY + Math.sin(perpAngle) * amp,
        pt.x,
        pt.y,
      );
    } else {
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(pt.x, pt.y);
    }
    ctx.stroke();
    lastPtRef.current = pt;
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPtRef.current = null;
    if (snapshotBeforeStrokeRef.current) {
      pushHistory(snapshotBeforeStrokeRef.current);
      snapshotBeforeStrokeRef.current = null;
    }
    commitCurrentCanvas();
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, { frames: [...frames], activeIdx: activeFrameIdx }]);
    setUndoStack((u) => u.slice(0, -1));
    setFrames(prev.frames);
    setActiveFrameIdx(Math.min(prev.activeIdx, prev.frames.length - 1));
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u, { frames: [...frames], activeIdx: activeFrameIdx }]);
    setRedoStack((r) => r.slice(0, -1));
    setFrames(next.frames);
    setActiveFrameIdx(Math.min(next.activeIdx, next.frames.length - 1));
  };

  const handleClearFrame = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    pushHistory({ frames: [...frames], activeIdx: activeFrameIdx });
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    const blank = createBlankFrameDataUrl(CANVAS_W, CANVAS_H);
    const next = [...frames];
    next[activeFrameIdx] = blank;
    setFrames(next);
  };

  const handleAddFrame = () => {
    setIsPlaying(false);
    pushHistory({ frames: [...frames], activeIdx: activeFrameIdx });
    const blank = createBlankFrameDataUrl(CANVAS_W, CANVAS_H);
    const next = [...frames, blank];
    setFrames(next);
    setActiveFrameIdx(next.length - 1);
  };

  const handleDuplicateFrame = () => {
    setIsPlaying(false);
    const currentUrl = canvasRef.current?.toDataURL('image/png') ?? frames[activeFrameIdx];
    pushHistory({ frames: [...frames], activeIdx: activeFrameIdx });
    const next = [...frames];
    next.splice(activeFrameIdx + 1, 0, currentUrl);
    setFrames(next);
    setActiveFrameIdx(activeFrameIdx + 1);
  };

  const handleDeleteFrame = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (frames.length <= 1) return;
    pushHistory({ frames: [...frames], activeIdx: activeFrameIdx });
    const next = frames.filter((_, i) => i !== idx);
    setFrames(next);
    setActiveFrameIdx(Math.min(activeFrameIdx, next.length - 1));
  };

  const handleDoneEditor = () => {
    const latestFrames = isPlaying ? frames : commitCurrentCanvas();
    const now = new Date().toISOString();
    const data: SketchAnimationData = {
      id: sketchId || `sketch_${Date.now().toString(36)}`,
      name: sketchName || 'Sketch Animation',
      createdAt: createdAt || now,
      updatedAt: now,
      frames: latestFrames.length > 0 ? latestFrames : [createBlankFrameDataUrl(CANVAS_W, CANVAS_H)],
      settings: { ...sketchSettings },
      shapeScope,
      targetShapeId,
    };
    const updatedList = upsertSketch(data);
    setSavedSketches(updatedList);
    onSaveSketch(data);
    setIsPlaying(false);
    onClose();
  };

  const onionSkinLayers = useMemo(() => {
    if (!sketchSettings.onionSkin || isPlaying) return [];
    const count = Math.max(1, Math.min(4, sketchSettings.onionSkinFrames || 1));
    const baseOpacity = Math.max(0.04, Math.min(0.85, (sketchSettings.onionSkinOpacity ?? 22) / 100));
    const layers: Array<{ url: string; opacity: number; key: string }> = [];
    for (let offset = 1; offset <= count; offset++) {
      const idx = activeFrameIdx - offset;
      if (idx >= 0 && frames[idx]) {
        layers.push({
          url: frames[idx],
          opacity: baseOpacity * (1 - (offset - 1) * 0.2),
          key: `onion_${idx}_${offset}`,
        });
      }
    }
    return layers;
  }, [activeFrameIdx, frames, isPlaying, sketchSettings.onionSkin, sketchSettings.onionSkinFrames, sketchSettings.onionSkinOpacity]);

  const shapeOptions = useMemo(() => {
    if (shapes.length > 0) {
      return shapes.map((s, idx) => ({ id: s.id, num: idx + 1, name: s.name }));
    }
    return [{ id: '__new__', num: 1, name: 'Shape 1' }];
  }, [shapes]);

  const selectedShapeBadge = useMemo(() => {
    const found = shapeOptions.find((s) => s.id === targetShapeId);
    return found ? `${found.num}` : '1';
  }, [shapeOptions, targetShapeId]);

  const thicknessPct = Math.round(((brushSize - 2) / (36 - 2)) * 100);
  const strokeSmoothLabel = brushSize <= 8 ? 'Fine' : brushSize <= 18 ? 'Smooth' : 'Bold';

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[90] flex flex-col bg-[#0f0d17] text-[#F1EFFA]"
      role="dialog"
      aria-modal="true"
      aria-label="Sketch Animation"
    >
      {screen === 'list' ? (
        /* ---------- ENTRY & PREVIOUS SKETCHES SCREEN ---------- */
        <>
          <header
            style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
            className="shrink-0 border-b border-white/[0.08] bg-[#161424] pb-1.5"
          >
            <div className="flex h-14 items-center justify-between px-4">
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Sketch Animation"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#F1EFFA] touch-manipulation hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
              <h2 className="text-base font-semibold text-white">Sketch Animation</h2>
              <div className="w-10" />
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5">
            <div className="mx-auto max-w-2xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9E99B8]">
                  Previous Sketches
                </h3>
                <span className="text-[11px] text-[#9E99B8] tabular-nums">
                  {savedSketches.length} saved
                </span>
              </div>

              {savedSketches.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 bg-[#161424] p-8 text-center">
                  <Brush className="mx-auto h-7 w-7 text-[#8B7CF6]/80" />
                  <p className="mt-3 text-sm font-medium text-white">No sketches yet</p>
                  <p className="mt-1 text-xs text-[#9E99B8]">
                    Tap New Sketch below to draw frame-by-frame neon animations for {activeSceneName}.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {savedSketches.map((sk) => (
                    <div
                      key={sk.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => openExistingSketch(sk)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') openExistingSketch(sk);
                      }}
                      className="group relative overflow-hidden rounded-2xl border border-white/10 bg-[#1a1728] text-left transition-colors hover:border-[#8B7CF6]"
                    >
                      <div className="relative aspect-video w-full bg-black">
                        {sk.frames[0] && (
                          <img
                            src={sk.frames[0]}
                            alt={sk.name}
                            className="h-full w-full object-contain"
                          />
                        )}
                        <span className="absolute left-2 top-2 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-[#d5d0eb] tabular-nums">
                          {sk.frames.length}f · {sk.settings.fps}fps
                        </span>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteSaved(sk.id, e)}
                          aria-label={`Delete ${sk.name}`}
                          className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-lg bg-black/75 text-rose-400 hover:bg-rose-600 hover:text-white"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="px-3 py-2.5">
                        <div className="truncate text-xs font-semibold text-white">{sk.name}</div>
                        <div className="mt-0.5 text-[11px] text-[#9E99B8]">
                          {formatRelativeTime(sk.updatedAt || sk.createdAt)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div
            style={{ paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}
            className="shrink-0 border-t border-white/[0.08] bg-[#161424] px-4 pt-3"
          >
            <button
              type="button"
              onClick={startNewSketch}
              className="mx-auto flex h-12 w-full max-w-2xl items-center justify-center gap-2 rounded-2xl bg-[#8B7CF6] text-sm font-semibold text-white shadow-lg shadow-[#8B7CF6]/25 transition-colors hover:bg-[#7b6bf0]"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              New Sketch
            </button>
          </div>
        </>
      ) : (
        /* ---------- SKETCH ANIMATION EDITOR ---------- */
        <>
          {/* Top Bar: X, Settings, Undo, Redo, green Done */}
          <header
            style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
            className="shrink-0 border-b border-white/[0.08] bg-[#161424] pb-1.5"
          >
            <div className="flex h-14 items-center justify-between gap-2 px-3">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setScreen('list');
                  }}
                  aria-label="Back to sketches"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-[#F1EFFA] touch-manipulation hover:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  aria-label="Animation settings"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-[#d5d0eb] touch-manipulation hover:bg-white/10 hover:text-white"
                >
                  <SlidersHorizontal className="h-5 w-5" />
                </button>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={undoStack.length === 0}
                  onClick={handleUndo}
                  aria-label="Undo stroke"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-white touch-manipulation hover:bg-white/10 disabled:opacity-30"
                >
                  <Undo2 className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  disabled={redoStack.length === 0}
                  onClick={handleRedo}
                  aria-label="Redo stroke"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-white touch-manipulation hover:bg-white/10 disabled:opacity-30"
                >
                  <Redo2 className="h-5 w-5" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleDoneEditor}
                className="h-9 rounded-xl bg-[#22C55E] px-4 text-xs font-bold text-[#052e16] shadow-md touch-manipulation transition-colors hover:bg-[#16a34a]"
              >
                Done
              </button>
            </div>
          </header>

          {/* Tool Row */}
          <div className="shrink-0 border-b border-white/[0.06] bg-[#161424]/95 px-3 py-2">
            <div className="mx-auto flex max-w-3xl items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {/* Stroke Size Dot Button */}
                <button
                  type="button"
                  onClick={() => {
                    setSizeBarOpen((v) => !v);
                    setColorBarOpen(false);
                  }}
                  aria-label="Stroke size"
                  aria-pressed={sizeBarOpen}
                  className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                    sizeBarOpen
                      ? 'border-[#22C55E] bg-[#22C55E]/15'
                      : 'border-white/10 bg-[#242136] hover:border-white/25'
                  }`}
                >
                  <span
                    className="rounded-full bg-[#22C55E]"
                    style={{
                      width: `${Math.max(6, Math.min(22, brushSize))}px`,
                      height: `${Math.max(6, Math.min(22, brushSize))}px`,
                    }}
                  />
                </button>

                {/* Brush */}
                <button
                  type="button"
                  onClick={() => setTool('brush')}
                  aria-label="Brush tool"
                  aria-pressed={tool === 'brush'}
                  className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                    tool === 'brush'
                      ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                      : 'border-white/10 bg-[#242136] text-[#9E99B8] hover:text-white'
                  }`}
                >
                  <Brush className="h-4 w-4" />
                </button>

                {/* Pen */}
                <button
                  type="button"
                  onClick={() => setTool('pen')}
                  aria-label="Pen tool"
                  aria-pressed={tool === 'pen'}
                  className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                    tool === 'pen'
                      ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                      : 'border-white/10 bg-[#242136] text-[#9E99B8] hover:text-white'
                  }`}
                >
                  <PenTool className="h-4 w-4" />
                </button>

                {/* Pulse / Wave */}
                <button
                  type="button"
                  onClick={() => setTool('pulse')}
                  aria-label="Pulse wave draw mode"
                  aria-pressed={tool === 'pulse'}
                  className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                    tool === 'pulse'
                      ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                      : 'border-white/10 bg-[#242136] text-[#9E99B8] hover:text-white'
                  }`}
                >
                  <Activity className="h-4 w-4" />
                </button>

                {/* Clear Frame */}
                <button
                  type="button"
                  onClick={handleClearFrame}
                  aria-label="Clear current frame"
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#242136] text-rose-400 hover:border-rose-400/50 hover:bg-rose-500/10"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {/* Active Color Circle */}
              <button
                type="button"
                onClick={() => {
                  setColorBarOpen((v) => !v);
                  setSizeBarOpen(false);
                }}
                aria-label="Choose brush color"
                aria-pressed={colorBarOpen}
                className={`flex h-10 w-10 items-center justify-center rounded-full border-2 transition-transform ${
                  colorBarOpen ? 'scale-105 border-white' : 'border-white/30'
                }`}
              >
                <span
                  className="h-7 w-7 rounded-full shadow-inner"
                  style={{ backgroundColor: brushColor }}
                />
              </button>
            </div>

            {/* Expandable Thickness Bar (green fill + slider + "Smooth") */}
            {sizeBarOpen && (
              <div className="mx-auto mt-2 flex max-w-3xl items-center gap-3 rounded-2xl border border-[#22C55E]/35 bg-[#1e1b2e] px-3.5 py-2.5">
                <span className="w-14 shrink-0 text-xs font-semibold text-[#22C55E]">
                  {strokeSmoothLabel}
                </span>
                <div className="relative flex flex-1 items-center">
                  <div className="pointer-events-none absolute inset-x-0 h-2 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-[#22C55E]"
                      style={{ width: `${thicknessPct}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={36}
                    value={brushSize}
                    aria-label="Brush thickness"
                    onChange={(e) => setBrushSize(Number(e.target.value))}
                    className="relative z-10 h-5 w-full cursor-pointer appearance-none bg-transparent accent-[#22C55E]"
                  />
                </div>
                <span className="w-10 text-right font-mono text-xs tabular-nums text-white">
                  {brushSize}px
                </span>
              </div>
            )}

            {/* Expandable Color Swatch Row + Thickness Slider */}
            {colorBarOpen && (
              <div className="mx-auto mt-2 max-w-3xl space-y-2.5 rounded-2xl border border-white/10 bg-[#1e1b2e] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {SKETCH_COLOR_SWATCHES.map((sw) => (
                    <button
                      key={sw.hex}
                      type="button"
                      onClick={() => setBrushColor(sw.hex)}
                      aria-label={sw.label}
                      title={sw.label}
                      className={`h-7 w-7 rounded-full border-2 transition-transform ${
                        brushColor.toLowerCase() === sw.hex.toLowerCase()
                          ? 'scale-110 border-white ring-2 ring-white/30'
                          : 'border-white/15'
                      }`}
                      style={{ backgroundColor: sw.hex }}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-3 pt-1">
                  <span className="w-14 shrink-0 text-[11px] font-medium text-[#9E99B8]">
                    Size
                  </span>
                  <div className="relative flex flex-1 items-center">
                    <div className="pointer-events-none absolute inset-x-0 h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-[#22C55E]"
                        style={{ width: `${thicknessPct}%` }}
                      />
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={36}
                      value={brushSize}
                      aria-label="Color panel brush thickness"
                      onChange={(e) => setBrushSize(Number(e.target.value))}
                      className="relative z-10 h-5 w-full cursor-pointer appearance-none bg-transparent accent-[#22C55E]"
                    />
                  </div>
                  <span className="w-10 text-right font-mono text-[11px] tabular-nums text-white">
                    {brushSize}px
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Centered Dark #000000 Drawing Canvas */}
          <div className="flex min-h-0 flex-1 items-center justify-center bg-[#0a0810] p-3 sm:p-5">
            <div className="relative aspect-video w-full max-w-3xl overflow-hidden rounded-2xl border border-white/15 bg-black shadow-2xl">
              {/* First Frame Reference Overlay */}
              {!isPlaying && sketchSettings.firstFrameReference && activeFrameIdx > 0 && frames[0] && (
                <img
                  src={frames[0]}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full object-contain opacity-20"
                />
              )}

              {/* Onion Skin Previous Frames */}
              {onionSkinLayers.map((layer) => (
                <img
                  key={layer.key}
                  src={layer.url}
                  alt=""
                  aria-hidden="true"
                  style={{ opacity: layer.opacity }}
                  className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                />
              ))}

              {/* Subtle Scope Guide */}
              {!isPlaying && shapeScope !== 'everywhere' && (
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-[12%] rounded-xl border border-dashed ${
                    shapeScope === 'inside' ? 'border-[#22C55E]/30' : 'border-amber-400/35'
                  }`}
                />
              )}

              {isPlaying ? (
                <img
                  src={frames[playFrameIdx] ?? frames[0]}
                  alt={`Preview frame ${playFrameIdx + 1}`}
                  className="h-full w-full bg-black object-contain"
                />
              ) : (
                <canvas
                  ref={canvasRef}
                  width={CANVAS_W}
                  height={CANVAS_H}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  onPointerLeave={handlePointerUp}
                  className="relative z-10 h-full w-full cursor-crosshair touch-none"
                />
              )}

              <div className="pointer-events-none absolute bottom-2 right-2.5 z-20 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-medium text-[#9E99B8] tabular-nums">
                {isPlaying ? `Playing ${playFrameIdx + 1}/${frames.length}` : `Frame ${activeFrameIdx + 1}/${frames.length}`}
              </div>
            </div>
          </div>

          {/* Numbered Filmstrip */}
          <div className="shrink-0 border-t border-white/[0.08] bg-[#161424] px-3 py-2">
            <div className="mx-auto flex max-w-3xl items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {frames.map((url, idx) => {
                const isActive = isPlaying ? idx === playFrameIdx : idx === activeFrameIdx;
                return (
                  <div key={`frame_${idx}`} className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setIsPlaying(false);
                        setActiveFrameIdx(idx);
                      }}
                      className={`relative block h-12 w-20 overflow-hidden rounded-xl border-2 bg-black transition-colors ${
                        isActive
                          ? 'border-[#22C55E] ring-2 ring-[#22C55E]/30'
                          : 'border-white/10 hover:border-white/30'
                      }`}
                    >
                      <img src={url} alt={`Frame ${idx + 1}`} className="h-full w-full object-contain" />
                      <span
                        className={`absolute left-1 top-1 rounded px-1 text-[9px] font-bold tabular-nums ${
                          isActive ? 'bg-[#22C55E] text-[#052e16]' : 'bg-black/80 text-white'
                        }`}
                      >
                        {idx + 1}
                      </span>
                    </button>
                    {frames.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => handleDeleteFrame(idx, e)}
                        aria-label={`Delete frame ${idx + 1}`}
                        className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#242136] text-rose-400 ring-1 ring-white/15 hover:bg-rose-600 hover:text-white"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom Controls: Play/Pause, Shapes Scope, Duplicate Frame, + Add Frame */}
          <div
            style={{ paddingBottom: 'calc(12px + env(safe-area-inset-bottom, 0px))' }}
            className="shrink-0 border-t border-white/[0.06] bg-[#161424] px-3 pt-2.5"
          >
            <div className="mx-auto flex max-w-3xl items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setIsPlaying((v) => !v)}
                className={`flex h-11 min-w-[84px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  isPlaying
                    ? 'border-[#22C55E] bg-[#22C55E]/20 text-[#22C55E]'
                    : 'border-white/10 bg-[#242136] text-white hover:border-white/25'
                }`}
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
                {isPlaying ? 'Pause' : 'Play'}
              </button>

              <button
                type="button"
                onClick={() => setShapesModalOpen(true)}
                className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#242136] px-3 text-xs font-semibold text-white hover:border-[#22C55E]/60"
              >
                <Shapes className="h-4 w-4 text-[#22C55E]" />
                <span>Shapes</span>
                <span className="rounded bg-[#22C55E]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#22C55E]">
                  {selectedShapeBadge}
                </span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDuplicateFrame}
                  aria-label="Duplicate frame"
                  title="Duplicate frame"
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-[#242136] text-white hover:border-white/25"
                >
                  <Copy className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleAddFrame}
                  aria-label="Add frame"
                  title="Add frame"
                  className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#8B7CF6] text-white shadow-lg shadow-[#8B7CF6]/25 hover:bg-[#7b6bf0]"
                >
                  <Plus className="h-5 w-5 stroke-[2.5]" />
                </button>
              </div>
            </div>
          </div>

          {/* ---------- SHAPES SCOPE MODAL ---------- */}
          {shapesModalOpen && (
            <div
              className="fixed inset-0 z-[100] flex items-end justify-center bg-black/65 p-3 sm:items-center"
              onClick={() => setShapesModalOpen(false)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-sm space-y-5 rounded-3xl border border-white/12 bg-[#1a1728] p-5 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold text-white">Shapes Scope</h3>
                  <button
                    type="button"
                    onClick={() => setShapesModalOpen(false)}
                    aria-label="Close shapes scope"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Shape Selector */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-[#9E99B8]">Target Shape</div>
                  <div className="flex flex-wrap gap-2">
                    {shapeOptions.map((opt) => {
                      const active =
                        (targetShapeId && opt.id === targetShapeId) ||
                        (!targetShapeId && opt.num === 1);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setTargetShapeId(opt.id === '__new__' ? null : opt.id)}
                          className={`flex h-10 min-w-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                            active
                              ? 'border-[#22C55E] bg-[#22C55E]/20 text-white'
                              : 'border-white/10 bg-[#242136] text-[#9E99B8] hover:text-white'
                          }`}
                        >
                          <span className="font-mono">{opt.num}</span>
                          {shapes.length > 1 && (
                            <span className="max-w-[90px] truncate font-normal">{opt.name}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Mode Pills: Everywhere / Inside Shapes / Outside Shapes */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-[#9E99B8]">Draw Mask Mode</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'everywhere', label: 'Everywhere' },
                        { id: 'inside', label: 'Inside Shapes' },
                        { id: 'outside', label: 'Outside Shapes' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setShapeScope(m.id)}
                        className={`rounded-xl py-2.5 px-1.5 text-[11px] font-semibold transition-colors ${
                          shapeScope === m.id
                            ? 'bg-[#22C55E] text-[#052e16]'
                            : 'bg-[#242136] text-[#d5d0eb] hover:bg-[#2f2b44]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShapesModalOpen(false)}
                  className="h-11 w-full rounded-xl bg-[#22C55E] text-sm font-bold text-[#052e16] hover:bg-[#16a34a]"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {/* ---------- SKETCH SETTINGS MODAL ---------- */}
          {settingsOpen && (
            <div
              className="fixed inset-0 z-[100] flex items-end justify-center bg-black/65 p-3 sm:items-center"
              onClick={() => setSettingsOpen(false)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="max-h-[88dvh] w-full max-w-sm space-y-4 overflow-y-auto rounded-3xl border border-white/12 bg-[#1a1728] p-5 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold text-white">Sketch Settings</h3>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(false)}
                    aria-label="Close sketch settings"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Animation Style */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-[#9E99B8]">Animation Style</div>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#12101d] p-1">
                    {(
                      [
                        { id: 'loop', label: 'Loop' },
                        { id: 'ping_pong', label: 'Ping-Pong' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setSketchSettings((prev) => ({ ...prev, style: opt.id }))
                        }
                        className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                          sketchSettings.style === opt.id
                            ? 'bg-[#8B7CF6] text-white'
                            : 'text-[#9E99B8] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Play Once */}
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-white">Play Once</span>
                  <MiniSwitch
                    checked={sketchSettings.playOnce}
                    onToggle={() =>
                      setSketchSettings((prev) => ({ ...prev, playOnce: !prev.playOnce }))
                    }
                    label="Play Once"
                  />
                </div>

                {/* Frames Per Second */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-white">Frames Per Second</span>
                    <span className="font-mono text-xs text-[#22C55E] tabular-nums">
                      {sketchSettings.fps} fps
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={30}
                    step={1}
                    value={sketchSettings.fps}
                    onChange={(e) =>
                      setSketchSettings((prev) => ({ ...prev, fps: Number(e.target.value) }))
                    }
                    className="studio-slider w-full"
                  />
                </div>

                <div className="border-t border-white/[0.08] pt-3 space-y-4">
                  {/* Onion Skin */}
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-white">Onion Skin</span>
                    <MiniSwitch
                      checked={sketchSettings.onionSkin}
                      onToggle={() =>
                        setSketchSettings((prev) => ({ ...prev, onionSkin: !prev.onionSkin }))
                      }
                      label="Onion Skin"
                    />
                  </div>

                  {/* Onion Skin Opacity */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-white">Onion Skin Opacity</span>
                      <span className="font-mono text-xs text-white tabular-nums">
                        {sketchSettings.onionSkinOpacity}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={80}
                      step={1}
                      value={sketchSettings.onionSkinOpacity}
                      onChange={(e) =>
                        setSketchSettings((prev) => ({
                          ...prev,
                          onionSkinOpacity: Number(e.target.value),
                        }))
                      }
                      className="studio-slider w-full"
                    />
                  </div>

                  {/* Onion Skin Frames (1–4) */}
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-[#9E99B8]">Onion Skin Frames</div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {([1, 2, 3, 4] as const).map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() =>
                            setSketchSettings((prev) => ({ ...prev, onionSkinFrames: n }))
                          }
                          className={`rounded-lg py-2 font-mono text-xs font-semibold ${
                            sketchSettings.onionSkinFrames === n
                              ? 'bg-[#22C55E] text-[#052e16]'
                              : 'bg-[#242136] text-[#9E99B8] hover:text-white'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* First Frame Reference */}
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-white">First Frame Reference</span>
                    <MiniSwitch
                      checked={sketchSettings.firstFrameReference}
                      onToggle={() =>
                        setSketchSettings((prev) => ({
                          ...prev,
                          firstFrameReference: !prev.firstFrameReference,
                        }))
                      }
                      label="First Frame Reference"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="h-11 w-full rounded-xl bg-[#22C55E] text-sm font-bold text-[#052e16] hover:bg-[#16a34a]"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
