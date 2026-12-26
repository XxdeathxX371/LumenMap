import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, GripVertical, X } from 'lucide-react';
import { StudioSettings } from '../types/studio';
import { computeSplitRegions } from './ProjectionStage';

interface SplitKeystonePackProps {
  stageSize: { w: number; h: number };
  splitPlacement: 'top' | 'bottom' | 'left' | 'right';
  splitEditorRatio: number;
  outputAspectPreset?: StudioSettings['outputAspectPreset'];
  splitLayout: 'vertical' | 'horizontal';
  editKeystonePins: boolean;
  showKeystoneControls: boolean;
  keystonePackPos?: { x: number; y: number };
  onSetSecondaryOrientation: (dir: 'landscape' | 'portrait') => void;
  onSetSecondaryPosition: (pos: 'left' | 'right' | 'top' | 'bottom') => void;
  onToggleKeystonePins: () => void;
  onHideKeystonePack: () => void;
  onShowKeystonePack: () => void;
  onExitSplit: () => void;
  onChangeKeystonePackPos: (pos?: { x: number; y: number }) => void;
  editorBottomClearance?: number;
}

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.5);

export const SplitKeystonePack: React.FC<SplitKeystonePackProps> = ({
  stageSize,
  splitPlacement,
  splitEditorRatio,
  outputAspectPreset,
  splitLayout,
  editKeystonePins,
  showKeystoneControls,
  keystonePackPos,
  onSetSecondaryOrientation,
  onSetSecondaryPosition,
  onToggleKeystonePins,
  onHideKeystonePack,
  onShowKeystonePack,
  onExitSplit,
  onChangeKeystonePackPos,
  editorBottomClearance = 156,
}) => {
  const pillRef = useRef<HTMLDivElement | null>(null);
  const [pillSize, setPillSize] = useState<{ w: number; h: number }>({ w: 230, h: 48 });
  const [dragNorm, setDragNorm] = useState<{ x: number; y: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const dragMetaRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startLeft: number;
    startTop: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    moved: boolean;
  } | null>(null);

  const geom = useMemo(
    () =>
      computeSplitRegions(
        Math.max(stageSize.w, 1),
        Math.max(stageSize.h, 1),
        splitPlacement,
        splitEditorRatio,
        outputAspectPreset,
      ),
    [stageSize.w, stageSize.h, splitPlacement, splitEditorRatio, outputAspectPreset],
  );

  const measurePill = () => {
    const el = pillRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setPillSize((prev) =>
        Math.abs(prev.w - rect.width) > 0.5 || Math.abs(prev.h - rect.height) > 0.5
          ? { w: Math.ceil(rect.width), h: Math.ceil(rect.height) }
          : prev,
      );
    }
  };

  useLayoutEffect(() => {
    measurePill();
  }, [showKeystoneControls, editKeystonePins, geom.projW, geom.projH]);

  useEffect(() => {
    const el = pillRef.current;
    if (!el) return;
    const ro = new ResizeObserver(measurePill);
    ro.observe(el);
    return () => ro.disconnect();
  }, [showKeystoneControls]);

  const pad = 8;
  const maxAllowedW = Math.max(112, geom.projW - pad * 2);
  const effPillW = Math.min(pillSize.w, maxAllowedW);
  const effPillH = pillSize.h;

  const minX = geom.projScreenX + pad;
  const maxX = Math.max(minX, geom.projScreenX + geom.projW - effPillW - pad);
  const minY = geom.projScreenYTop + pad;
  const maxY = Math.max(minY, geom.projScreenYTop + geom.projH - effPillH - pad);

  const spanX = maxX - minX;
  const spanY = maxY - minY;

  // Smart default location inside projector pane when user has not dragged yet
  const defaultNorm = useMemo(() => {
    const bottomDockClearance =
      geom.projScreenYTop + geom.projH > stageSize.h - Math.max(92, editorBottomClearance)
        ? editorBottomClearance
        : 12;
    const topHudClearance = geom.projScreenYTop < 56 && geom.projH > 130 ? 58 : geom.projH > 120 ? 28 : 0;
    const preferredTop = Math.max(
      minY + topHudClearance,
      Math.min(maxY, geom.projScreenYTop + geom.projH - effPillH - bottomDockClearance),
    );
    return {
      x: 0.5,
      y: spanY > 1 ? clamp01((preferredTop - minY) / spanY) : 0.8,
    };
  }, [geom.projScreenYTop, geom.projH, stageSize.h, minY, maxY, effPillH, spanY, editorBottomClearance]);

  const activeNorm = dragNorm ?? (keystonePackPos ? { x: clamp01(keystonePackPos.x), y: clamp01(keystonePackPos.y) } : defaultNorm);
  const leftPx = Math.round(minX + spanX * activeNorm.x);
  const topPx = Math.round(minY + spanY * activeNorm.y);

  const startDrag = (e: React.PointerEvent<HTMLElement>, forceDragSurface = false) => {
    if (!forceDragSurface && (e.target as HTMLElement).closest('button')) return;
    e.stopPropagation();
    e.preventDefault();
    const target = pillRef.current;
    if (!target) return;
    try {
      target.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if synthetic event lacks active pointer
    }
    dragMetaRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startLeft: leftPx,
      startTop: topPx,
      minX,
      maxX,
      minY,
      maxY,
      moved: false,
    };
    setDragNorm({ x: activeNorm.x, y: activeNorm.y });
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const meta = dragMetaRef.current;
    if (!meta || meta.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - meta.startClientX;
    const dy = e.clientY - meta.startClientY;
    if (Math.hypot(dx, dy) > 2) meta.moved = true;

    const nextLeft = Math.max(meta.minX, Math.min(meta.maxX, meta.startLeft + dx));
    const nextTop = Math.max(meta.minY, Math.min(meta.maxY, meta.startTop + dy));
    const sx = meta.maxX - meta.minX;
    const sy = meta.maxY - meta.minY;
    setDragNorm({
      x: sx > 1 ? clamp01((nextLeft - meta.minX) / sx) : 0.5,
      y: sy > 1 ? clamp01((nextTop - meta.minY) / sy) : 0.5,
    });
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const meta = dragMetaRef.current;
    if (!meta || meta.pointerId !== e.pointerId) return;
    e.stopPropagation();
    try {
      if (pillRef.current?.hasPointerCapture(e.pointerId)) {
        pillRef.current.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }
    const dx = e.clientX - meta.startClientX;
    const dy = e.clientY - meta.startClientY;
    const nextLeft = Math.max(meta.minX, Math.min(meta.maxX, meta.startLeft + dx));
    const nextTop = Math.max(meta.minY, Math.min(meta.maxY, meta.startTop + dy));
    const sx = meta.maxX - meta.minX;
    const sy = meta.maxY - meta.minY;
    const committed = {
      x: sx > 1 ? clamp01((nextLeft - meta.minX) / sx) : 0.5,
      y: sy > 1 ? clamp01((nextTop - meta.minY) / sy) : 0.5,
    };
    const wasMoved = meta.moved;
    dragMetaRef.current = null;
    setDragNorm(null);
    setIsDragging(false);
    if (wasMoved) {
      onChangeKeystonePackPos(committed);
    }
  };

  if (!showKeystoneControls) {
    return (
      <div
        ref={pillRef}
        onPointerDown={(e) => startDrag(e, true)}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => {
          const moved = dragMetaRef.current?.moved;
          finishDrag(e);
          if (!moved) {
            onShowKeystonePack();
          }
        }}
        onPointerCancel={finishDrag}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onChangeKeystonePackPos(undefined);
        }}
        style={{
          left: leftPx,
          top: topPx,
          maxWidth: maxAllowedW,
        }}
        title="Tap to show Keystone pack or drag anywhere inside projector screen"
        className={`pointer-events-auto absolute z-[24] flex select-none items-center gap-1 rounded-full border px-2 py-1 shadow-xl backdrop-blur-md touch-none transition-colors ${
          isDragging
            ? 'cursor-grabbing border-[#8B7CF6] bg-[#242136]/95 ring-2 ring-[#8B7CF6]/40'
            : 'cursor-grab border-white/15 bg-[#1a172a]/92 hover:border-[#8B7CF6]/70'
        }`}
      >
        <GripVertical className="h-3 w-3 shrink-0 text-[#948FB0]" aria-hidden="true" />
        <Eye className="h-3 w-3 shrink-0 text-[#34D399]" aria-hidden="true" />
        <span className="truncate text-[10px] font-semibold text-[#d5d0eb]">Keystone</span>
      </div>
    );
  }

  const compactWrap = maxAllowedW < 305;

  return (
    <div
      ref={pillRef}
      onPointerDown={(e) => startDrag(e, false)}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      style={{
        left: leftPx,
        top: topPx,
        maxWidth: maxAllowedW,
      }}
      className={`pointer-events-auto absolute z-[24] flex flex-wrap items-center justify-center gap-1 border p-1 shadow-xl backdrop-blur-md select-none touch-none ${
        compactWrap ? 'rounded-2xl' : 'rounded-full'
      } ${
        isDragging
          ? 'border-[#8B7CF6] bg-[#242136]/95 ring-2 ring-[#8B7CF6]/40'
          : 'border-white/15 bg-[#1a172a]/92'
      }`}
    >
      {/* Compact drag handle (double-tap/click to reset position) */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Drag Keystone pack anywhere in projector output"
        title="Drag anywhere inside projector screen (double-tap to reset position)"
        onPointerDown={(e) => startDrag(e, true)}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onChangeKeystonePackPos(undefined);
        }}
        className={`flex h-5 w-4 shrink-0 items-center justify-center rounded-full text-[#948FB0] hover:bg-white/10 hover:text-white ${
          isDragging ? 'cursor-grabbing text-[#c4b5fd]' : 'cursor-grab'
        }`}
      >
        <GripVertical className="h-3 w-3" />
      </div>

      {/* Landscape / Portrait Split Orientation */}
      <div className="flex items-center rounded-full bg-white/[0.06] p-0.5">
        {(
          [
            { id: 'landscape', label: 'Land' },
            { id: 'portrait', label: 'Port' },
          ] as const
        ).map((opt) => {
          const active =
            opt.id === 'landscape' ? splitLayout === 'horizontal' : splitLayout === 'vertical';
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onSetSecondaryOrientation(opt.id)}
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-tight touch-manipulation transition-colors ${
                active ? 'bg-[#8B7CF6] text-white' : 'text-[#9E99B8] hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Left / Right / Top / Bottom Split Placement */}
      <div className="flex items-center rounded-full bg-white/[0.06] p-0.5">
        {(
          [
            { id: 'left', label: 'L' },
            { id: 'right', label: 'R' },
            { id: 'top', label: 'T' },
            { id: 'bottom', label: 'B' },
          ] as const
        ).map((pos) => {
          const active = splitPlacement === pos.id;
          return (
            <button
              key={pos.id}
              type="button"
              title={`Projector on ${pos.id}`}
              onClick={() => onSetSecondaryPosition(pos.id)}
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-tight touch-manipulation transition-colors ${
                active ? 'bg-[#34D399] text-[#161424]' : 'text-[#9E99B8] hover:text-white'
              }`}
            >
              {pos.label}
            </button>
          );
        })}
      </div>

      {/* Keystone Pin Mode Toggle */}
      <button
        type="button"
        onClick={onToggleKeystonePins}
        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold leading-tight touch-manipulation transition-colors ${
          editKeystonePins
            ? 'bg-[#34D399] text-[#161424]'
            : 'text-[#d5d0eb] hover:bg-white/10 hover:text-white'
        }`}
      >
        {editKeystonePins ? 'Done' : 'Keystone'}
      </button>

      {/* Compact Hide Keystone Pack */}
      <button
        type="button"
        onClick={onHideKeystonePack}
        title="Hide Keystone pack"
        aria-label="Hide Keystone pack"
        className="flex h-5.5 items-center gap-0.5 rounded-full bg-white/[0.06] px-1.5 text-[10px] font-semibold text-[#c4b5fd] touch-manipulation hover:bg-white/15 hover:text-white"
      >
        <EyeOff className="h-3 w-3" />
        <span className="hidden sm:inline">Hide</span>
      </button>

      {/* Exit Split Preview */}
      <button
        type="button"
        onClick={onExitSplit}
        aria-label="Exit Secondary Display"
        className="flex h-5.5 items-center gap-0.5 rounded-full bg-white/10 px-2 text-[10px] font-semibold text-white touch-manipulation hover:bg-white/20"
      >
        <X className="h-3 w-3" />
        <span>Exit</span>
      </button>
    </div>
  );
};
