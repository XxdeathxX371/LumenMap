import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Grid3X3, Maximize2, Move, RotateCw, Trash2, X } from 'lucide-react';
import { MappedShape, MappingStyle, ProjectorSettings, Vec2 } from '../types/studio';
import {
  EditorViewZoom,
  buildProjectorCamera,
  createOutlineFromScreenPoints,
  createQuadShapeFromScreenPoints,
  simplifyStrokePoints,
} from '../utils/stageProjection';

export const MAPPING_FONTS: Array<{ id: string; label: string; cssFamily: string; italic?: boolean }> = [
  { id: 'Plus Jakarta Sans', label: 'Jakarta', cssFamily: '"Plus Jakarta Sans", sans-serif' },
  { id: 'Space Grotesk', label: 'Space', cssFamily: '"Space Grotesk", sans-serif' },
  { id: 'Bebas Neue', label: 'BEBAS', cssFamily: '"Bebas Neue", sans-serif' },
  { id: 'Syne', label: 'Syne', cssFamily: '"Syne", sans-serif' },
  { id: 'Oswald', label: 'Oswald', cssFamily: '"Oswald", sans-serif' },
  { id: 'Playfair Display', label: 'Playfair', cssFamily: '"Playfair Display", serif', italic: true },
  { id: 'JetBrains Mono', label: 'Mono', cssFamily: '"JetBrains Mono", monospace' },
  { id: 'Pacifico', label: 'Pacifico', cssFamily: '"Pacifico", cursive' },
];

const STYLE_LABEL: Record<MappingStyle, string> = {
  corner_pin: 'Corner Pin',
  grid: 'Grid Snap',
  freeform: 'Freeform',
};

function renderBuilderGridPattern(id: string, stepPx: number) {
  return (
    <pattern id={id} width={stepPx} height={stepPx} patternUnits="userSpaceOnUse">
      <path
        d={`M ${stepPx} 0 L 0 0 0 ${stepPx}`}
        fill="none"
        stroke="rgba(255, 255, 255, 0.16)"
        strokeWidth="1"
      />
    </pattern>
  );
}

function renderCheckerPattern(id: string, light: string, dark: string) {
  return (
    <pattern id={id} width="28" height="28" patternUnits="userSpaceOnUse">
      <rect width="28" height="28" fill={dark} />
      <rect x="0" y="0" width="14" height="14" fill={light} />
      <rect x="14" y="14" width="14" height="14" fill={light} />
    </pattern>
  );
}

interface TextMappingModalProps {
  isOpen: boolean;
  initialText?: string;
  initialFont?: string;
  onCancel: () => void;
  onConfirm: (text: string, fontFamily: string) => void;
}

export const TextMappingModal: React.FC<TextMappingModalProps> = ({
  isOpen,
  initialText = 'LumenMap',
  initialFont = 'Plus Jakarta Sans',
  onCancel,
  onConfirm,
}) => {
  const [text, setText] = useState(initialText);
  const [font, setFont] = useState(initialFont);

  useEffect(() => {
    if (isOpen) {
      setText(initialText);
      setFont(initialFont);
    }
  }, [isOpen, initialText, initialFont]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-[#161424]/95 px-4 pt-6 pb-8 backdrop-blur-sm sm:items-center sm:pt-4"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-white/10 bg-[#1e1b2e] p-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="mb-4 flex items-center justify-between">
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel text mapping"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.06] text-white hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
          <h2 className="text-base font-semibold text-white">Text Mapping</h2>
          <button
            type="button"
            onClick={() => onConfirm(text.trim() || 'LUMENMAP', font)}
            aria-label="Confirm text shape"
            className="flex h-10 w-12 items-center justify-center rounded-xl bg-[#8B7CF6] text-white shadow-lg hover:bg-[#7A68F0]"
          >
            <Check className="h-5 w-5" />
          </button>
        </div>

        {/* Text Input */}
        <div className="relative mb-5">
          <input
            type="text"
            value={text}
            maxLength={24}
            autoFocus
            onChange={(e) => setText(e.target.value)}
            placeholder="Type mapped text..."
            style={{ fontFamily: `"${font}", sans-serif` }}
            className="w-full rounded-2xl border border-[#8B7CF6]/70 bg-[#161424] px-4 py-3.5 pr-16 text-lg font-semibold text-white outline-none focus:border-[#34D399]"
          />
          <span className="pointer-events-none absolute right-3.5 bottom-3 text-[11px] font-medium text-[#9E99B8]">
            {text.length}/24
          </span>
        </div>

        {/* Font Grid */}
        <div className="mb-2 text-xs font-medium text-[#9E99B8]">Choose a font</div>
        <div className="grid grid-cols-2 gap-2.5">
          {MAPPING_FONTS.map((f) => {
            const active = font === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFont(f.id)}
                className={`flex h-14 items-center justify-center rounded-2xl border px-3 text-lg transition-colors ${
                  active
                    ? 'border-white bg-[#302c46] text-white shadow-md'
                    : 'border-white/[0.06] bg-[#242136] text-[#d5d0eb] hover:border-white/25'
                }`}
                style={{
                  fontFamily: f.cssFamily,
                  fontStyle: f.italic ? 'italic' : 'normal',
                  fontWeight: 700,
                }}
              >
                <span className="truncate">{f.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface OutlineDrawOverlayProps {
  projector: ProjectorSettings;
  shapeCount: number;
  viewZoom?: EditorViewZoom;
  mappingStyle?: MappingStyle;
  snapGridEnabled?: boolean;
  snapGridSize?: number;
  onCycleMappingStyle?: () => void;
  onCancel: () => void;
  onComplete: (newShape: MappedShape) => void;
}

export const OutlineDrawOverlay: React.FC<OutlineDrawOverlayProps> = ({
  projector,
  shapeCount,
  viewZoom,
  mappingStyle = 'corner_pin',
  snapGridEnabled = false,
  snapGridSize = 16,
  onCycleMappingStyle,
  onCancel,
  onComplete,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [stroke, setStroke] = useState<Vec2[]>([]);
  const drawingRef = useRef(false);
  const gridActive = mappingStyle === 'grid' || snapGridEnabled;
  const gridStepPx = Math.max(16, snapGridSize * 2);

  const getLocalPt = (e: React.PointerEvent<HTMLDivElement>): Vec2 => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    let x = e.clientX - rect.left;
    let y = e.clientY - rect.top;
    if (gridActive) {
      x = Math.round(x / gridStepPx) * gridStepPx;
      y = Math.round(y / gridStepPx) * gridStepPx;
    }
    return { x, y };
  };

  const handleDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getLocalPt(e);
    setStroke([pt]);
  };

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawingRef.current) return;
    const pt = getLocalPt(e);
    setStroke((prev) => {
      const last = prev[prev.length - 1];
      if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 6) return prev;
      return [...prev, pt];
    });
  };

  const handleUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || stroke.length < 4) {
      setStroke([]);
      return;
    }
    const simplified = simplifyStrokePoints(stroke, 14);
    const cleaned = simplified.length >= 3 ? simplified : stroke.slice(0, 6);
    const cam = buildProjectorCamera(projector, rect.width, rect.height, viewZoom);
    const shape = createOutlineFromScreenPoints(cleaned, cam, rect.width, rect.height, shapeCount);
    setStroke([]);
    onComplete(shape);
  };

  const polylineStr = stroke.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <div
      ref={containerRef}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      className="fixed inset-0 z-40 cursor-crosshair touch-none select-none bg-[#161424]"
    >
      {/* Top guidance banner */}
      <div
        className="pointer-events-auto mx-auto mt-16 flex w-[calc(100%-24px)] max-w-md items-center justify-between gap-2.5 rounded-2xl border border-white/15 bg-[#1e1b2e]/95 px-4 py-3 shadow-2xl"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-white">Draw an outline</div>
          <p className="text-xs text-[#9E99B8]">
            {gridActive ? 'Snaps points to stage grid. Lift to finish.' : 'Use one continuous stroke. Lift to finish.'}
          </p>
        </div>
        {onCycleMappingStyle && (
          <button
            type="button"
            onClick={onCycleMappingStyle}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
              gridActive
                ? 'border-[#34D399]/70 bg-[#34D399]/20 text-[#34D399]'
                : 'border-white/15 bg-[#242136] text-[#d5d0eb] hover:border-white/30'
            }`}
          >
            <Grid3X3 className="h-3.5 w-3.5" />
            <span>{STYLE_LABEL[mappingStyle]}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel outline drawing"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.08] text-white hover:bg-white/15"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Live continuous stroke SVG */}
      <svg className="pointer-events-none absolute inset-0 h-full w-full">
        <defs>
          {renderBuilderGridPattern('outlineBuilderGrid', gridStepPx)}
          {renderCheckerPattern('outlineBuilderChecker', '#8B7CF6', '#5647B8')}
        </defs>
        {gridActive && (
          <g>
            <rect width="100%" height="100%" fill="url(#outlineBuilderGrid)" />
            <line x1="50%" y1="0" x2="50%" y2="100%" stroke="rgba(52,211,153,0.28)" strokeWidth="1" />
            <line x1="0" y1="50%" x2="100%" y2="50%" stroke="rgba(52,211,153,0.28)" strokeWidth="1" />
          </g>
        )}
        {stroke.length >= 2 && (
          <>
            <polygon
              points={polylineStr}
              fill="url(#outlineBuilderChecker)"
              fillOpacity="1"
              stroke="none"
            />
            <polyline
              points={polylineStr}
              fill="none"
              stroke="#34D399"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <line
              x1={stroke[stroke.length - 1].x}
              y1={stroke[stroke.length - 1].y}
              x2={stroke[0].x}
              y2={stroke[0].y}
              stroke="rgba(255,255,255,0.65)"
              strokeWidth="1.5"
              strokeDasharray="6 6"
            />
          </>
        )}
      </svg>
    </div>
  );
};

interface CubeBuilderOverlayProps {
  projector: ProjectorSettings;
  shapeCount: number;
  viewZoom?: EditorViewZoom;
  mappingStyle?: MappingStyle;
  snapGridEnabled?: boolean;
  snapGridSize?: number;
  onCycleMappingStyle?: () => void;
  onCancel: () => void;
  onConfirm: (shapes: MappedShape[]) => void;
}

// 7 visible corners of an isometric 3D cube (fractions of stage w/h)
// 0: top-back, 1: top-right, 2: top-left, 3: center-front-top, 4: bottom-left, 5: center-front-bottom, 6: bottom-right
const INITIAL_CUBE_PTS: Vec2[] = [
  { x: 0.50, y: 0.25 },
  { x: 0.68, y: 0.34 },
  { x: 0.32, y: 0.34 },
  { x: 0.50, y: 0.43 },
  { x: 0.32, y: 0.56 },
  { x: 0.50, y: 0.67 },
  { x: 0.68, y: 0.56 },
];

export const CubeBuilderOverlay: React.FC<CubeBuilderOverlayProps> = ({
  projector,
  shapeCount,
  viewZoom,
  mappingStyle = 'corner_pin',
  snapGridEnabled = false,
  snapGridSize = 16,
  onCycleMappingStyle,
  onCancel,
  onConfirm,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [pts, setPts] = useState<Vec2[]>(INITIAL_CUBE_PTS);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const dragCenterRef = useRef<{ startX: number; startY: number; basePts: Vec2[] } | null>(null);
  const gridActive = mappingStyle === 'grid' || snapGridEnabled;
  const gridStepPx = Math.max(16, snapGridSize * 2);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (draggingIdx === null) return;
    const move = (e: PointerEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      let px = e.clientX - rect.left;
      let py = e.clientY - rect.top;
      if (gridActive) {
        px = Math.round(px / gridStepPx) * gridStepPx;
        py = Math.round(py / gridStepPx) * gridStepPx;
      }
      const nx = Math.max(0.05, Math.min(0.95, px / rect.width));
      const ny = Math.max(0.08, Math.min(0.86, py / rect.height));
      setPts((prev) => prev.map((p, i) => (i === draggingIdx ? { x: nx, y: ny } : p)));
    };
    const up = () => setDraggingIdx(null);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [draggingIdx, gridActive, gridStepPx]);

  const startMoveAll = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    dragCenterRef.current = { startX: e.clientX, startY: e.clientY, basePts: pts };
    const move = (ev: PointerEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      const base = dragCenterRef.current;
      if (!rect || !base) return;
      let dxPx = ev.clientX - base.startX;
      let dyPx = ev.clientY - base.startY;
      if (gridActive) {
        dxPx = Math.round(dxPx / gridStepPx) * gridStepPx;
        dyPx = Math.round(dyPx / gridStepPx) * gridStepPx;
      }
      const dx = dxPx / rect.width;
      const dy = dyPx / rect.height;
      setPts(
        base.basePts.map((p) => ({
          x: Math.max(0.04, Math.min(0.96, p.x + dx)),
          y: Math.max(0.08, Math.min(0.88, p.y + dy)),
        })),
      );
    };
    const up = () => {
      dragCenterRef.current = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const screenPts = useMemo(
    () => pts.map((p) => ({ x: p.x * size.w, y: p.y * size.h })),
    [pts, size.h, size.w],
  );

  const handleConfirm = () => {
    const cam = buildProjectorCamera(projector, size.w, size.h, viewZoom);
    const p = screenPts;
    const topFace = createQuadShapeFromScreenPoints(
      [p[2], p[0], p[1], p[3]],
      cam,
      size.w,
      size.h,
      'Cube Top',
      shapeCount,
      '#8B7CF6',
    );
    const leftFace = createQuadShapeFromScreenPoints(
      [p[2], p[3], p[5], p[4]],
      cam,
      size.w,
      size.h,
      'Cube Left',
      shapeCount + 1,
      '#34D399',
    );
    const rightFace = createQuadShapeFromScreenPoints(
      [p[3], p[1], p[6], p[5]],
      cam,
      size.w,
      size.h,
      'Cube Right',
      shapeCount + 2,
      '#22D3EE',
    );
    onConfirm([topFace, leftFace, rightFace]);
  };

  const toPoly = (idxs: number[]) =>
    idxs.map((i) => `${screenPts[i].x.toFixed(1)},${screenPts[i].y.toFixed(1)}`).join(' ');

  return (
    <div ref={containerRef} className="pointer-events-auto absolute inset-0 z-40 select-none bg-[#161424]">
      {/* Grid + Opaque Checkerboard 3D Cube Faces */}
      <svg className="h-full w-full">
        <defs>
          {renderBuilderGridPattern('cubeBuilderGrid', gridStepPx)}
          {renderCheckerPattern('cubeTopChecker', '#8B7CF6', '#5647B8')}
          {renderCheckerPattern('cubeLeftChecker', '#34D399', '#198761')}
          {renderCheckerPattern('cubeRightChecker', '#22D3EE', '#117D91')}
        </defs>
        {gridActive && (
          <g>
            <rect width="100%" height="100%" fill="url(#cubeBuilderGrid)" />
            <line x1="50%" y1="0" x2="50%" y2="100%" stroke="rgba(52,211,153,0.28)" strokeWidth="1" />
            <line x1="0" y1="50%" x2="100%" y2="50%" stroke="rgba(52,211,153,0.28)" strokeWidth="1" />
          </g>
        )}
        <polygon
          points={toPoly([2, 0, 1, 3])}
          fill="url(#cubeTopChecker)"
          fillOpacity="1"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <polygon
          points={toPoly([2, 3, 5, 4])}
          fill="url(#cubeLeftChecker)"
          fillOpacity="1"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <polygon
          points={toPoly([3, 1, 6, 5])}
          fill="url(#cubeRightChecker)"
          fillOpacity="1"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
      </svg>

      {/* Hint badge + Mapping Style switcher */}
      <div className="pointer-events-auto absolute top-3 left-1/2 flex max-w-[calc(100%-16px)] -translate-x-1/2 items-center gap-2 rounded-full border border-white/15 bg-[#161424]/92 px-3 py-1 text-xs font-medium text-white shadow-lg">
        <span className="truncate whitespace-nowrap">Drag corners onto your cube — splits into 3 faces</span>
        {onCycleMappingStyle && (
          <button
            type="button"
            onClick={onCycleMappingStyle}
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
              gridActive
                ? 'border-[#34D399]/80 bg-[#34D399]/20 text-[#34D399]'
                : 'border-white/20 bg-white/10 text-[#d5d0eb] hover:bg-white/15'
            }`}
          >
            <Grid3X3 className="h-3 w-3" />
            {STYLE_LABEL[mappingStyle]}
          </button>
        )}
      </div>

      {/* 7 draggable cube corner handles */}
      {screenPts.map((sp, i) => (
        <button
          key={i}
          type="button"
          aria-label={`Drag cube corner ${i + 1}`}
          onPointerDown={(e) => {
            e.stopPropagation();
            setDraggingIdx(i);
          }}
          style={{ left: sp.x, top: sp.y, transform: 'translate(-50%, -50%)' }}
          className={`pointer-events-auto absolute h-8 w-8 cursor-grab touch-none rounded-full border-2 shadow-lg transition-transform active:cursor-grabbing ${
            draggingIdx === i
              ? 'scale-125 border-[#34D399] bg-[#34D399]/35'
              : 'border-white bg-[#161424]/85 hover:border-[#8B7CF6]'
          }`}
        />
      ))}

      {/* Floating move-all handle */}
      <button
        type="button"
        onPointerDown={startMoveAll}
        title="Drag to move entire cube"
        className="pointer-events-auto absolute right-5 bottom-20 flex h-11 w-11 cursor-grab touch-none items-center justify-center rounded-full border border-white/20 bg-[#242136]/95 text-[#c4b5fd] shadow-xl active:cursor-grabbing"
      >
        <Move className="h-5 w-5" />
      </button>

      {/* Compact Cancel / OK bar */}
      <div className="pointer-events-auto absolute inset-x-0 bottom-5 flex items-center justify-center gap-2.5 px-4">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#ef4444]/90 px-5 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-[#dc2626]"
        >
          <Trash2 className="h-4 w-4 shrink-0" />
          Cancel
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#8B7CF6] px-6 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-[#7A68F0]"
        >
          <Check className="h-4 w-4 shrink-0" />
          OK
        </button>
      </div>
    </div>
  );
};

interface BoxBuilderOverlayProps {
  projector: ProjectorSettings;
  shapeCount: number;
  viewZoom?: EditorViewZoom;
  mappingStyle?: MappingStyle;
  snapGridEnabled?: boolean;
  snapGridSize?: number;
  onCycleMappingStyle?: () => void;
  onCancel: () => void;
  onConfirm: (shapes: MappedShape[]) => void;
}

export const BoxBuilderOverlay: React.FC<BoxBuilderOverlayProps> = ({
  projector,
  shapeCount,
  viewZoom,
  mappingStyle = 'corner_pin',
  snapGridEnabled = false,
  snapGridSize = 16,
  onCycleMappingStyle,
  onCancel,
  onConfirm,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [boxW, setBoxW] = useState(260);
  const [boxH, setBoxH] = useState(160);
  const [boxD, setBoxD] = useState(90);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [center, setCenter] = useState<Vec2>({ x: 0.5, y: 0.42 });
  // Normalized back-wall perspective offset (-1..1 inside the available front-minus-back margin)
  const [backOffsetNorm, setBackOffsetNorm] = useState<Vec2>({ x: 0, y: 0 });
  const [joyKnob, setJoyKnob] = useState<Vec2>({ x: 0, y: 0 });
  const joyVecRef = useRef<Vec2>({ x: 0, y: 0 });
  const joyPadRef = useRef<HTMLDivElement | null>(null);
  const [activeDrag, setActiveDrag] = useState<'none' | 'move' | 'rotate' | 'scale' | 'joy'>('none');
  const dragRef = useRef<{
    startX: number;
    startY: number;
    baseCenter: Vec2;
    baseRot: number;
    baseAngle: number;
    baseW: number;
    baseH: number;
    baseDist: number;
  } | null>(null);
  const gridActive = mappingStyle === 'grid' || snapGridEnabled;
  const gridStepPx = Math.max(16, snapGridSize * 2);

  // Smooth spring-back joystick loop steering the inner back wall continuously while held
  useEffect(() => {
    if (activeDrag !== 'joy') return;
    let rafId = 0;
    let lastTs = performance.now();
    const step = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      const v = joyVecRef.current;
      if (Math.abs(v.x) > 0.04 || Math.abs(v.y) > 0.04) {
        const speed = 1.65; // full edge-to-edge sweep in ~1.2s at full stick deflection
        setBackOffsetNorm((prev) => ({
          x: Math.max(-0.96, Math.min(0.96, prev.x + v.x * speed * dt)),
          y: Math.max(-0.96, Math.min(0.96, prev.y + v.y * speed * dt)),
        }));
      }
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeDrag]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  const maxBoxW = Math.min(560, Math.max(220, size.w - 40));
  const maxBoxH = Math.min(380, Math.max(180, size.h - 200));

  const cx = center.x * size.w;
  const cy = center.y * size.h;
  const hw = boxW * 0.5;
  const hh = boxH * 0.5;
  const backScale = Math.max(0.38, 1 - boxD / 240);
  const rad = (rotationDeg * Math.PI) / 180;
  const cosR = Math.cos(rad);
  const sinR = Math.sin(rad);

  const rotatePoint = (px: number, py: number): Vec2 => {
    const dx = px - cx;
    const dy = py - cy;
    return {
      x: cx + dx * cosR - dy * sinR,
      y: cy + dx * sinR + dy * cosR,
    };
  };

  // 1-point perspective shift + user joystick steering of the recessed back wall
  const vpX = size.w * 0.5;
  const vpY = size.h * 0.42;
  const perspShift = (1 - backScale) * 0.28;
  const maxBackShiftX = Math.max(0, hw * (1 - backScale));
  const maxBackShiftY = Math.max(0, hh * (1 - backScale));
  const combinedBackOffX = Math.max(
    -maxBackShiftX,
    Math.min(maxBackShiftX, (vpX - cx) * perspShift + backOffsetNorm.x * maxBackShiftX),
  );
  const combinedBackOffY = Math.max(
    -maxBackShiftY,
    Math.min(maxBackShiftY, (vpY - cy) * perspShift + backOffsetNorm.y * maxBackShiftY),
  );

  // Unrotated outer front rectangle & inner recessed back rectangle (rotated cleanly around box center)
  const fLocal = {
    tl: { x: cx - hw, y: cy - hh },
    tr: { x: cx + hw, y: cy - hh },
    br: { x: cx + hw, y: cy + hh },
    bl: { x: cx - hw, y: cy + hh },
  };
  const bCx = cx + combinedBackOffX;
  const bCy = cy + combinedBackOffY;
  const bLocal = {
    tl: { x: bCx - hw * backScale, y: bCy - hh * backScale },
    tr: { x: bCx + hw * backScale, y: bCy - hh * backScale },
    br: { x: bCx + hw * backScale, y: bCy + hh * backScale },
    bl: { x: bCx - hw * backScale, y: bCy + hh * backScale },
  };

  const f = {
    tl: rotatePoint(fLocal.tl.x, fLocal.tl.y),
    tr: rotatePoint(fLocal.tr.x, fLocal.tr.y),
    br: rotatePoint(fLocal.br.x, fLocal.br.y),
    bl: rotatePoint(fLocal.bl.x, fLocal.bl.y),
  };
  const b = {
    tl: rotatePoint(bLocal.tl.x, bLocal.tl.y),
    tr: rotatePoint(bLocal.tr.x, bLocal.tr.y),
    br: rotatePoint(bLocal.br.x, bLocal.br.y),
    bl: rotatePoint(bLocal.bl.x, bLocal.bl.y),
  };

  // Control handle positions hugging the rotated box corners (matching the reference video)
  const offsetOut = (pt: Vec2, dist: number): Vec2 => {
    const dx = pt.x - cx;
    const dy = pt.y - cy;
    const len = Math.max(1, Math.hypot(dx, dy));
    return { x: pt.x + (dx / len) * dist, y: pt.y + (dy / len) * dist };
  };
  const rotateHandlePos = offsetOut(f.tr, 34);
  const scaleHandlePos = offsetOut(f.br, 30);
  const joyPadPos = {
    x: Math.max(60, Math.min(size.w - 60, f.br.x + 56)),
    y: Math.max(96, Math.min(size.h - 232, f.br.y + 52)),
  };
  const JOY_MAX_RADIUS = 28;

  const updateJoystickFromEvent = (clientX: number, clientY: number) => {
    const pad = joyPadRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const padCx = rect.left + rect.width * 0.5;
    const padCy = rect.top + rect.height * 0.5;
    let dx = clientX - padCx;
    let dy = clientY - padCy;
    const dist = Math.hypot(dx, dy);
    if (dist > JOY_MAX_RADIUS) {
      dx = (dx / dist) * JOY_MAX_RADIUS;
      dy = (dy / dist) * JOY_MAX_RADIUS;
    }
    setJoyKnob({ x: dx, y: dy });
    // Rotate joystick vector into the box's local unrotated axes so steering always matches screen direction
    const nx = dx / JOY_MAX_RADIUS;
    const ny = dy / JOY_MAX_RADIUS;
    joyVecRef.current = {
      x: nx * cosR + ny * sinR,
      y: -nx * sinR + ny * cosR,
    };
  };

  const startJoystickDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setActiveDrag('joy');
    updateJoystickFromEvent(e.clientX, e.clientY);
  };

  const moveJoystickDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeDrag !== 'joy') return;
    e.stopPropagation();
    updateJoystickFromEvent(e.clientX, e.clientY);
  };

  const endJoystickDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeDrag !== 'joy') return;
    e.stopPropagation();
    joyVecRef.current = { x: 0, y: 0 };
    setJoyKnob({ x: 0, y: 0 });
    setActiveDrag('none');
  };

  const startBoxMove = (e: React.PointerEvent<HTMLElement | SVGPolygonElement>) => {
    e.stopPropagation();
    setActiveDrag('move');
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      baseCenter: center,
      baseRot: rotationDeg,
      baseAngle: 0,
      baseW: boxW,
      baseH: boxH,
      baseDist: 1,
    };
    const onMove = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      let dxPx = ev.clientX - d.startX;
      let dyPx = ev.clientY - d.startY;
      if (gridActive) {
        dxPx = Math.round(dxPx / gridStepPx) * gridStepPx;
        dyPx = Math.round(dyPx / gridStepPx) * gridStepPx;
      }
      setCenter({
        x: Math.max(0.14, Math.min(0.86, d.baseCenter.x + dxPx / Math.max(1, size.w))),
        y: Math.max(0.14, Math.min(0.72, d.baseCenter.y + dyPx / Math.max(1, size.h))),
      });
    };
    const onUp = () => {
      dragRef.current = null;
      setActiveDrag('none');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startBoxRotate = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const absCx = rect.left + cx;
    const absCy = rect.top + cy;
    const startAngle = Math.atan2(e.clientY - absCy, e.clientX - absCx);
    setActiveDrag('rotate');
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      baseCenter: center,
      baseRot: rotationDeg,
      baseAngle: startAngle,
      baseW: boxW,
      baseH: boxH,
      baseDist: 1,
    };
    const onMove = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const curAngle = Math.atan2(ev.clientY - absCy, ev.clientX - absCx);
      let nextDeg = d.baseRot + ((curAngle - d.baseAngle) * 180) / Math.PI;
      // Soft snap to 0 / 90 / 180 / -90 when close
      const nearestRight = Math.round(nextDeg / 90) * 90;
      if (Math.abs(nextDeg - nearestRight) < 3) nextDeg = nearestRight;
      setRotationDeg(nextDeg);
    };
    const onUp = () => {
      dragRef.current = null;
      setActiveDrag('none');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startBoxScale = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const absCx = rect.left + cx;
    const absCy = rect.top + cy;
    const startDist = Math.max(12, Math.hypot(e.clientX - absCx, e.clientY - absCy));
    setActiveDrag('scale');
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      baseCenter: center,
      baseRot: rotationDeg,
      baseAngle: 0,
      baseW: boxW,
      baseH: boxH,
      baseDist: startDist,
    };
    const onMove = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const curDist = Math.max(12, Math.hypot(ev.clientX - absCx, ev.clientY - absCy));
      const ratio = curDist / d.baseDist;
      const nextW = Math.max(80, Math.min(maxBoxW, Math.round(d.baseW * ratio)));
      const nextH = Math.max(60, Math.min(maxBoxH, Math.round(d.baseH * ratio)));
      setBoxW(nextW);
      setBoxH(nextH);
    };
    const onUp = () => {
      dragRef.current = null;
      setActiveDrag('none');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleConfirm = () => {
    const cam = buildProjectorCamera(projector, size.w, size.h, viewZoom);
    const backWall = createQuadShapeFromScreenPoints(
      [b.tl, b.tr, b.br, b.bl],
      cam,
      size.w,
      size.h,
      'Box Back',
      shapeCount,
      '#8B7CF6',
    );
    const topWall = createQuadShapeFromScreenPoints(
      [f.tl, f.tr, b.tr, b.tl],
      cam,
      size.w,
      size.h,
      'Box Top',
      shapeCount + 1,
      '#34D399',
    );
    const bottomWall = createQuadShapeFromScreenPoints(
      [b.bl, b.br, f.br, f.bl],
      cam,
      size.w,
      size.h,
      'Box Floor',
      shapeCount + 2,
      '#22D3EE',
    );
    const leftWall = createQuadShapeFromScreenPoints(
      [f.tl, b.tl, b.bl, f.bl],
      cam,
      size.w,
      size.h,
      'Box Left',
      shapeCount + 3,
      '#F59E0B',
    );
    const rightWall = createQuadShapeFromScreenPoints(
      [b.tr, f.tr, f.br, b.br],
      cam,
      size.w,
      size.h,
      'Box Right',
      shapeCount + 4,
      '#EC4899',
    );
    onConfirm([backWall, topWall, bottomWall, leftWall, rightWall]);
  };

  const toPoly = (arr: Vec2[]) => arr.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <div ref={containerRef} className="pointer-events-auto absolute inset-0 z-40 select-none bg-[#161424]">
      {/* Subtle stage alignment grid + clean 3D hollow box wireframe */}
      <svg className="h-full w-full">
        <defs>{renderBuilderGridPattern('boxBuilderGrid', gridStepPx)}</defs>
        {gridActive && (
          <g>
            <rect width="100%" height="100%" fill="url(#boxBuilderGrid)" />
            <line x1="50%" y1="0" x2="50%" y2="100%" stroke="rgba(52,211,153,0.28)" strokeWidth="1" />
            <line x1="0" y1="50%" x2="100%" y2="50%" stroke="rgba(52,211,153,0.28)" strokeWidth="1" />
          </g>
        )}

        {/* Translucent dark walls so alignment grid shows cleanly beneath */}
        <polygon
          points={toPoly([f.tl, f.tr, b.tr, b.tl])}
          fill="rgba(30, 27, 46, 0.55)"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <polygon
          points={toPoly([b.bl, b.br, f.br, f.bl])}
          fill="rgba(30, 27, 46, 0.55)"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <polygon
          points={toPoly([f.tl, b.tl, b.bl, f.bl])}
          fill="rgba(36, 33, 54, 0.58)"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <polygon
          points={toPoly([b.tr, f.tr, f.br, b.br])}
          fill="rgba(36, 33, 54, 0.58)"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <polygon
          points={toPoly([b.tl, b.tr, b.br, b.bl])}
          fill="rgba(22, 20, 36, 0.65)"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* Crisp front frame + interactive drag body */}
        <polygon
          points={toPoly([f.tl, f.tr, f.br, f.bl])}
          fill="transparent"
          stroke="#FFFFFF"
          strokeWidth="3"
          strokeLinejoin="round"
          className="pointer-events-auto cursor-grab active:cursor-grabbing"
          onPointerDown={startBoxMove}
        />
      </svg>

      {/* Mapping Style toggle pill */}
      {onCycleMappingStyle && (
        <div className="pointer-events-auto absolute top-3 left-1/2 flex max-w-[calc(100%-16px)] -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-white/15 bg-[#161424]/92 px-3 py-1 text-xs font-medium text-white shadow-lg">
          <span>Box Builder</span>
          <button
            type="button"
            onClick={onCycleMappingStyle}
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
              gridActive
                ? 'border-[#34D399]/80 bg-[#34D399]/20 text-[#34D399]'
                : 'border-white/20 bg-white/10 text-[#d5d0eb] hover:bg-white/15'
            }`}
          >
            <Grid3X3 className="h-3 w-3" />
            {STYLE_LABEL[mappingStyle]}
          </button>
        </div>
      )}

      {/* Top-right Rotate handle (Box-only feature) */}
      <button
        type="button"
        onPointerDown={startBoxRotate}
        onDoubleClick={() => setRotationDeg(0)}
        aria-label="Rotate box"
        title="Drag to rotate box (double-click to reset)"
        style={{
          left: Math.max(24, Math.min(size.w - 24, rotateHandlePos.x)),
          top: Math.max(54, Math.min(size.h - 210, rotateHandlePos.y)),
          transform: 'translate(-50%, -50%)',
        }}
        className={`pointer-events-auto absolute flex h-11 w-11 cursor-grab touch-none items-center justify-center rounded-full border text-white shadow-xl transition-transform active:cursor-grabbing ${
          activeDrag === 'rotate'
            ? 'scale-110 border-white bg-[#6855D6]'
            : 'border-white/25 bg-[#6855D6]/95 hover:bg-[#5B48C4]'
        }`}
      >
        <RotateCw className="h-5 w-5" />
      </button>

      {/* Bottom-right Scale / Resize handle (Box-only feature) */}
      <button
        type="button"
        onPointerDown={startBoxScale}
        aria-label="Resize box"
        title="Drag diagonally to scale box"
        style={{
          left: Math.max(24, Math.min(size.w - 24, scaleHandlePos.x)),
          top: Math.max(54, Math.min(size.h - 190, scaleHandlePos.y)),
          transform: 'translate(-50%, -50%)',
        }}
        className={`pointer-events-auto absolute flex h-11 w-11 cursor-nwse-resize touch-none items-center justify-center rounded-full border text-white shadow-xl transition-transform ${
          activeDrag === 'scale'
            ? 'scale-110 border-white bg-[#6855D6]'
            : 'border-white/25 bg-[#6855D6]/95 hover:bg-[#5B48C4]'
        }`}
      >
        <Maximize2 className="h-5 w-5" />
      </button>

      {/* Spring-back Perspective Joystick (Box-only feature: steers inner back wall depth perspective) */}
      <div
        ref={joyPadRef}
        role="application"
        aria-label="Box perspective joystick — drag to shift back wall, double-click to center"
        title="Hold & drag to steer inner box wall (double-click to center)"
        onPointerDown={startJoystickDrag}
        onPointerMove={moveJoystickDrag}
        onPointerUp={endJoystickDrag}
        onPointerCancel={endJoystickDrag}
        onDoubleClick={() => setBackOffsetNorm({ x: 0, y: 0 })}
        style={{
          left: joyPadPos.x,
          top: joyPadPos.y,
          transform: 'translate(-50%, -50%)',
        }}
        className={`pointer-events-auto absolute flex h-24 w-24 cursor-grab touch-none items-center justify-center rounded-full border bg-[#242136]/85 shadow-2xl backdrop-blur-md transition-colors active:cursor-grabbing ${
          activeDrag === 'joy' ? 'border-[#8B7CF6]' : 'border-white/20 hover:border-white/35'
        }`}
      >
        {/* Inner crosshair guide ring */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute h-12 w-12 rounded-full border border-white/[0.08]"
        />
        {/* Spring-back purple thumbstick knob */}
        <div
          style={{
            transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)`,
            transition: activeDrag === 'joy' ? 'none' : 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className={`pointer-events-none flex h-10 w-10 items-center justify-center rounded-full border text-white shadow-lg ${
            activeDrag === 'joy'
              ? 'border-white bg-[#6855D6] ring-4 ring-[#8B7CF6]/30'
              : 'border-white/25 bg-[#6855D6]/95 ring-4 ring-[#6855D6]/20'
          }`}
        >
          <Move className="h-4 w-4" />
        </div>
      </div>

      {/* Sliders Panel + Delete / OK */}
      <div className="pointer-events-auto absolute inset-x-0 bottom-4 mx-auto w-[calc(100%-24px)] max-w-md space-y-3 rounded-3xl border border-white/10 bg-[#1e1b2e]/95 p-4 shadow-2xl backdrop-blur-md">
        <div className="space-y-2.5 text-xs">
          <div className="flex items-center gap-3">
            <span className="w-12 font-medium text-[#d5d0eb]">Width</span>
            <input
              type="range"
              aria-label="Box width"
              min={80}
              max={maxBoxW}
              step={gridActive ? Math.max(8, snapGridSize) : 1}
              value={boxW}
              onChange={(e) => setBoxW(Number(e.target.value))}
              className="studio-slider flex-1"
            />
          </div>
          <div className="flex items-center gap-3">
            <span className="w-12 font-medium text-[#d5d0eb]">Height</span>
            <input
              type="range"
              aria-label="Box height"
              min={60}
              max={maxBoxH}
              step={gridActive ? Math.max(8, snapGridSize) : 1}
              value={boxH}
              onChange={(e) => setBoxH(Number(e.target.value))}
              className="studio-slider flex-1"
            />
          </div>
          <div className="flex items-center gap-3">
            <span className="w-12 font-medium text-[#d5d0eb]">Depth</span>
            <input
              type="range"
              aria-label="Box depth"
              min={12}
              max={150}
              value={boxD}
              onChange={(e) => setBoxD(Number(e.target.value))}
              className="studio-slider flex-1"
            />
          </div>
        </div>

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#ef4444] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#dc2626]"
          >
            <Trash2 className="h-4 w-4 shrink-0" />
            Delete
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="inline-flex h-11 flex-[1.6] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#6855D6] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#5B48C4]"
          >
            <Check className="h-4 w-4 shrink-0" />
            OK
          </button>
        </div>
      </div>
    </div>
  );
};
