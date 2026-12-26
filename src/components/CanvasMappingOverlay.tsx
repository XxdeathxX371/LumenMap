import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Folder,
  FolderInput,
  FolderMinus,
  FolderOpen,
  FolderPlus,
  Grid,
  Hand,
  Lock,
  Move,
  MoveDiagonal2,
  Palette,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Scissors,
  Search,
  SlidersHorizontal,
  Spline,
  Square,
  Trash2,
  Undo2,
  Unlock,
  Waypoints,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { CornerPins, EdgeCurves, MappedShape, MappingStyle, ProjectorSettings, StudioSettings, Vec2 } from '../types/studio';
import {
  EditorViewZoom,
  buildProjectorCamera,
  convertQuadToOutline,
  getOutlineCenteredLocalPoints,
  getShapeLocalCorners,
  getStraightenPatch,
  isConvexQuad,
  localToScreen,
  resetOutlineToQuad,
  screenToLocal,
  screenToWorldZ0,
} from '../utils/stageProjection';
import { ShapeMiniMapThumb, useSceneMiniMapData } from './ShapeMiniMapThumb';

type ActiveToolPanel = 'none' | 'round' | 'point' | 'bend' | 'flip' | 'bg_remove';

interface CanvasMappingOverlayProps {
  shapes: MappedShape[];
  selectedShapeId: string | null;
  projector: ProjectorSettings;
  settings: StudioSettings;
  mappingStyle: MappingStyle;
  showMapChecker: boolean;
  onToggleMapChecker: () => void;
  viewZoom: EditorViewZoom;
  onChangeViewZoom: React.Dispatch<React.SetStateAction<EditorViewZoom>>;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSelectShape: (id: string | null) => void;
  onSelectedIdsChange?: (ids: string[]) => void;
  onUpdateShape: (id: string, patch: Partial<MappedShape>, recordHistory?: boolean) => void;
  onBatchUpdateShapes: (ids: string[], patch: Partial<MappedShape>, recordHistory?: boolean) => void;
  onTransformShapes?: (updates: Array<{ id: string; patch: Partial<MappedShape> }>, recordHistory?: boolean) => void;
  onReorderShape: (id: string, direction: 'up' | 'down') => void;
  onDuplicateShape: (id: string) => void;
  onDeleteShape: (id: string) => void;
  onBatchDuplicateShapes?: (ids: string[]) => string[];
  onBatchDeleteShapes?: (ids: string[]) => void;
  onOpenAddSheet: () => void;
  onOpenSelectVisual: () => void;
  onOpenBgRemover?: (shape: MappedShape) => void;
  bgKeyChecker?: boolean;
  onToggleBgKeyChecker?: () => void;
  onOpenInspector: () => void;
  hideBottomDock?: boolean;
  isSplitMode?: boolean;
  autoHideDock?: boolean;
  bottomDockHidden?: boolean;
  onToggleBottomDockHidden?: () => void;
  boundsClassName?: string;
  boundsStyle?: React.CSSProperties;
}

const CORNER_KEYS: Array<keyof CornerPins> = ['tl', 'tr', 'br', 'bl'];
const CORNER_BASE: Record<keyof CornerPins, Vec2> = {
  tl: { x: -0.5, y: 0.5 },
  tr: { x: 0.5, y: 0.5 },
  br: { x: 0.5, y: -0.5 },
  bl: { x: -0.5, y: -0.5 },
};

type SnapLockState =
  | { kind: 'corner'; x: number; y: number }
  | {
      kind: 'axis';
      x: number;
      y: number;
      axisX?: number;
      axisY?: number;
      refX?: Vec2;
      refY?: Vec2;
    }
  | null;

interface MarqueeState {
  start: Vec2;
  current: Vec2;
  moved: boolean;
  pointerId: number;
  hitIds: string[];
}

function pointInPolygon(pt: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersects =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi || 1e-9) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function segmentsIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const cross = (o: Vec2, p: Vec2, q: Vec2) =>
    (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function polygonOverlapsRect(
  poly: Vec2[],
  rect: { x1: number; y1: number; x2: number; y2: number },
): boolean {
  if (poly.length === 0) return false;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    if (p.x >= rect.x1 && p.x <= rect.x2 && p.y >= rect.y1 && p.y <= rect.y2) {
      return true;
    }
  }
  if (maxX < rect.x1 || minX > rect.x2 || maxY < rect.y1 || minY > rect.y2) return false;

  const rectCorners: Vec2[] = [
    { x: rect.x1, y: rect.y1 },
    { x: rect.x2, y: rect.y1 },
    { x: rect.x2, y: rect.y2 },
    { x: rect.x1, y: rect.y2 },
  ];
  for (const rc of rectCorners) {
    if (pointInPolygon(rc, poly)) return true;
  }
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    for (let j = 0; j < 4; j++) {
      if (segmentsIntersect(a, b, rectCorners[j], rectCorners[(j + 1) % 4])) return true;
    }
  }
  return false;
}

export const CanvasMappingOverlay: React.FC<CanvasMappingOverlayProps> = ({
  shapes,
  selectedShapeId,
  projector,
  settings,
  mappingStyle,
  showMapChecker,
  onToggleMapChecker,
  viewZoom,
  onChangeViewZoom,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSelectShape,
  onSelectedIdsChange,
  onUpdateShape,
  onBatchUpdateShapes,
  onTransformShapes,
  onReorderShape,
  onDuplicateShape,
  onDeleteShape,
  onBatchDuplicateShapes,
  onBatchDeleteShapes,
  onOpenAddSheet,
  onOpenSelectVisual,
  onOpenBgRemover,
  bgKeyChecker = false,
  onToggleBgKeyChecker,
  onOpenInspector,
  hideBottomDock = false,
  isSplitMode = false,
  autoHideDock = false,
  bottomDockHidden,
  onToggleBottomDockHidden,
  boundsClassName = 'inset-0',
  boundsStyle,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 800, h: 600, top: 0 });
  const [activeTool, setActiveTool] = useState<ActiveToolPanel>('none');
  const [selectedVertexIdx, setSelectedVertexIdx] = useState<number | null>(null);
  const [selectedCurveHandle, setSelectedCurveHandle] = useState<{ edge: keyof EdgeCurves; which: 'c1' | 'c2' } | null>(null);
  const [showResetPolyModal, setShowResetPolyModal] = useState(false);
  const [dragInfo, setDragInfo] = useState<string | null>(null);
  const [dragGuidePos, setDragGuidePos] = useState<Vec2 | null>(null);
  const [snapLock, setSnapLock] = useState<SnapLockState>(null);
  const lastSnapKeyRef = useRef<string | null>(null);
  const [popPulse, setPopPulse] = useState<{ x: number; y: number; key: number } | null>(null);
  const popPulseTimerRef = useRef<number>(0);
  const prevShapeCountRef = useRef<number>(shapes.length);
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const [panMode, setPanMode] = useState(false);
  const [dockRevealed, setDockRevealed] = useState(false);
  const [localBottomDockHidden, setLocalBottomDockHidden] = useState(false);
  const isBottomDockHidden = bottomDockHidden ?? localBottomDockHidden;
  const toggleBottomDockHidden = () => {
    if (onToggleBottomDockHidden) {
      onToggleBottomDockHidden();
    } else {
      setLocalBottomDockHidden((v) => !v);
    }
  };
  const [layersMenuOpen, setLayersMenuOpen] = useState(false);
  const [layersPanelWidthPct, setLayersPanelWidthPct] = useState(76);
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [customFolders, setCustomFolders] = useState<string[]>([]);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingShapeId, setRenamingShapeId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [folderPickerShapeId, setFolderPickerShapeId] = useState<string | null>(null);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [pickMode, setPickMode] = useState(false);
  const [editorCollapsed, setEditorCollapsed] = useState(false);
  const [topToolsHidden, setTopToolsHidden] = useState(false);
  useEffect(() => {
    setEditorCollapsed(false);
  }, [selectedShapeId]);
  useEffect(() => {
    return () => window.clearTimeout(popPulseTimerRef.current);
  }, []);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBulkAction, setConfirmBulkAction] = useState<{
    kind: 'delete' | 'duplicate';
    ids: string[];
  } | null>(null);
  const [marquee, setMarquee] = useState<MarqueeState | null>(null);
  const marqueeRef = useRef<MarqueeState | null>(null);
  const layersMenuRef = useRef<HTMLDivElement | null>(null);
  const bottomDockRef = useRef<HTMLDivElement | null>(null);
  const zoomAnimRef = useRef<number>(0);
  const zoomTargetRef = useRef<EditorViewZoom>(viewZoom);

  useEffect(() => {
    if (!layersMenuOpen) return;
    const onOutside = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (layersMenuRef.current && target && !layersMenuRef.current.contains(target)) {
        setLayersMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onOutside, true);
    return () => window.removeEventListener('pointerdown', onOutside, true);
  }, [layersMenuOpen]);
  const didRecordDragRef = useRef(false);
  const shapePointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const sliderArmedRef = useRef(true);
  const viewZoomRef = useRef(viewZoom);
  viewZoomRef.current = viewZoom;

  useEffect(() => () => cancelAnimationFrame(zoomAnimRef.current), []);

  const isZoomModified =
    Math.abs(viewZoom.zoom - 1) > 0.005 ||
    Math.abs(viewZoom.pan.x) > 0.002 ||
    Math.abs(viewZoom.pan.y) > 0.002;

  const clampZoom = (z: number) => Math.max(0.35, Math.min(3.0, +z.toFixed(4)));
  const clampPan = (p: Vec2): Vec2 => ({
    x: Math.max(-1.25, Math.min(1.25, +p.x.toFixed(4))),
    y: Math.max(-1.25, Math.min(1.25, +p.y.toFixed(4))),
  });

  const cancelZoomAnim = () => {
    if (zoomAnimRef.current) {
      cancelAnimationFrame(zoomAnimRef.current);
      zoomAnimRef.current = 0;
    }
  };

  const animateZoomTo = (target: EditorViewZoom) => {
    zoomTargetRef.current = {
      zoom: clampZoom(target.zoom),
      pan: clampPan(target.pan),
    };
    if (settings.disableAppAnimations) {
      cancelZoomAnim();
      onChangeViewZoom(zoomTargetRef.current);
      return;
    }
    if (zoomAnimRef.current) return;
    const step = () => {
      const cur = viewZoomRef.current;
      const tgt = zoomTargetRef.current;
      const dz = tgt.zoom - cur.zoom;
      const dx = tgt.pan.x - cur.pan.x;
      const dy = tgt.pan.y - cur.pan.y;
      if (Math.abs(dz) < 0.0015 && Math.abs(dx) < 0.0005 && Math.abs(dy) < 0.0005) {
        onChangeViewZoom(tgt);
        zoomAnimRef.current = 0;
        return;
      }
      const next: EditorViewZoom = {
        zoom: +(cur.zoom + dz * 0.28).toFixed(4),
        pan: {
          x: +(cur.pan.x + dx * 0.28).toFixed(4),
          y: +(cur.pan.y + dy * 0.28).toFixed(4),
        },
      };
      onChangeViewZoom(next);
      zoomAnimRef.current = requestAnimationFrame(step);
    };
    zoomAnimRef.current = requestAnimationFrame(step);
  };

  const computeZoomAtPoint = (base: EditorViewZoom, nextZoomRaw: number, sx: number, sy: number, w: number, h: number): EditorViewZoom => {
    const nextZoom = clampZoom(nextZoomRaw);
    const ratio = nextZoom / Math.max(base.zoom, 0.01);
    const ox = (sx - w * 0.5) / Math.max(w, 1);
    const oy = (sy - h * 0.5) / Math.max(h, 1);
    return {
      zoom: nextZoom,
      pan: clampPan({
        x: ox - (ox - base.pan.x) * ratio,
        y: oy - (oy - base.pan.y) * ratio,
      }),
    };
  };

  const applyZoomAtScreenPoint = (nextZoomRaw: number, sx: number, sy: number, smooth = false) => {
    if (smooth) {
      const base = zoomAnimRef.current ? zoomTargetRef.current : viewZoomRef.current;
      animateZoomTo(computeZoomAtPoint(base, nextZoomRaw, sx, sy, size.w, size.h));
      return;
    }
    cancelZoomAnim();
    onChangeViewZoom((prev) => computeZoomAtPoint(prev, nextZoomRaw, sx, sy, size.w, size.h));
  };

  const adjustZoom = (delta: number) => {
    const base = zoomAnimRef.current ? zoomTargetRef.current : viewZoomRef.current;
    applyZoomAtScreenPoint(base.zoom + delta, size.w * 0.5, size.h * 0.5, true);
  };

  const setZoomLevel = (z: number) => {
    applyZoomAtScreenPoint(z, size.w * 0.5, size.h * 0.5, false);
  };

  const cornerLongPressRef = useRef<number>(0);
  const lastCornerPinTapRef = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const dragRef = useRef<
    | {
        kind: 'corner';
        key: keyof CornerPins;
        startScreen?: Vec2;
        startOffset?: Vec2;
        fineMode?: boolean;
        fineAnchorScreen?: Vec2;
        fineAnchorOffset?: Vec2;
      }
    | { kind: 'vertex'; index: number }
    | { kind: 'bezier'; edge: keyof EdgeCurves; which: 'c1' | 'c2' }
    | { kind: 'move'; startWorld: Vec2; basePos: Vec2 }
    | { kind: 'rotate'; center: Vec2; startAngle: number; baseRotZ: number }
    | { kind: 'scale'; center: Vec2; startDist: number; baseScale: { x: number; y: number; z: number } }
    | {
        kind: 'group_move';
        startWorld: Vec2;
        items: Array<{ id: string; basePos: { x: number; y: number; z: number } }>;
      }
    | {
        kind: 'group_rotate';
        center: Vec2;
        worldCenter: Vec2;
        startAngle: number;
        items: Array<{ id: string; basePos: { x: number; y: number; z: number }; baseRot: { x: number; y: number; z: number } }>;
      }
    | {
        kind: 'group_scale';
        center: Vec2;
        worldCenter: Vec2;
        startDist: number;
        items: Array<{
          id: string;
          is3D: boolean;
          basePos: { x: number; y: number; z: number };
          baseScale: { x: number; y: number; z: number };
        }>;
      }
    | null
  >(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () =>
      setSize({
        w: Math.max(el.clientWidth, 1),
        h: Math.max(el.clientHeight, 1),
        top: Math.max(0, el.offsetTop),
      });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [boundsClassName, boundsStyle, isSplitMode]);

  // Mouse-wheel zoom, two-finger pinch zoom/pan, and empty-space drag pan on parent stage host
  useEffect(() => {
    const host = containerRef.current?.parentElement;
    if (!host) return;

    const pointers = new Map<number, Vec2>();
    let pinchStart: {
      dist: number;
      mid: Vec2;
      baseZoom: number;
      basePan: Vec2;
    } | null = null;
    let panDrag: {
      pointerId: number;
      startX: number;
      startY: number;
      basePan: Vec2;
      moved: boolean;
    } | null = null;
    let lastEmptyTapAt = 0;
    let lastTwoFingerAt = 0;
    let twoFingerStartAt = 0;
    let twoFingerMoved = false;

    const isInsideBounds = (clientX: number, clientY: number) => {
      const box = containerRef.current?.getBoundingClientRect();
      if (!box) return false;
      return clientX >= box.left && clientX <= box.right && clientY >= box.top && clientY <= box.bottom;
    };

    const onWheel = (e: WheelEvent) => {
      if (!isInsideBounds(e.clientX, e.clientY)) return;
      e.preventDefault();
      const rect = (containerRef.current ?? host).getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      const base = zoomAnimRef.current ? zoomTargetRef.current : viewZoomRef.current;
      animateZoomTo(
        computeZoomAtPoint(base, base.zoom * factor, sx, sy, rect.width, rect.height),
      );
    };

    const onPointerDown = (e: PointerEvent) => {
      // 1. If currently dragging a shape/handle, NEVER start camera pan/zoom
      if (dragRef.current !== null) return;

      const target = e.target as HTMLElement | null;
      if (!isInsideBounds(e.clientX, e.clientY)) return;
      if (layersMenuRef.current && target && layersMenuRef.current.contains(target)) return;

      // 2. Ignore if user touched ANY handle, button, shape polygon/path, circle, or overlay UI
      if (
        target?.closest('[data-overlay-ui="true"]') ||
        target?.closest('[data-interactive-handle="true"]') ||
        target?.closest('button') ||
        target?.closest('svg') ||
        target?.closest('path') ||
        target?.closest('polygon') ||
        target?.closest('circle') ||
        target?.closest('.shape-handle') ||
        target?.closest('.interactive-shape')
      ) {
        return;
      }

      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        pinchStart = {
          dist: Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
          mid: { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 },
          baseZoom: viewZoomRef.current.zoom,
          basePan: { ...viewZoomRef.current.pan },
        };
        twoFingerStartAt = performance.now();
        twoFingerMoved = false;
        panDrag = null;
        return;
      }
      if (pointers.size === 1) {
        const now = performance.now();
        if (now - lastEmptyTapAt < 280) {
          animateZoomTo({ zoom: 1, pan: { x: 0, y: 0 } });
          lastEmptyTapAt = 0;
        } else {
          lastEmptyTapAt = now;
        }
        const cur = viewZoomRef.current;
        if (!settings.lockCanvasPan && (panMode || e.button === 1)) {
          panDrag = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            basePan: { ...cur.pan },
            moved: false,
          };
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      // If user is currently dragging an object or handle, the camera MUST NEVER MOVE!
      if (dragRef.current !== null) {
        pointers.clear();
        panDrag = null;
        pinchStart = null;
        return;
      }
      if (pointers.has(e.pointerId)) {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      const rect = (containerRef.current ?? host).getBoundingClientRect();
      const w = Math.max(rect.width, 1);
      const h = Math.max(rect.height, 1);

      if (pinchStart && pointers.size >= 2) {
        cancelZoomAnim();
        const curPinch = pinchStart;
        const pts = Array.from(pointers.values());
        const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        if (Math.abs(dist - curPinch.dist) > 8) twoFingerMoved = true;
        const mid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
        if (Math.hypot(mid.x - curPinch.mid.x, mid.y - curPinch.mid.y) > 8) twoFingerMoved = true;
        const nextZoom = Math.max(0.35, Math.min(3.0, +(curPinch.baseZoom * (dist / curPinch.dist)).toFixed(3)));
        const ratio = nextZoom / Math.max(curPinch.baseZoom, 0.01);
        const mx = curPinch.mid.x - rect.left;
        const my = curPinch.mid.y - rect.top;
        const ox = (mx - w * 0.5) / w;
        const oy = (my - h * 0.5) / h;
        const dx = (mid.x - curPinch.mid.x) / w;
        const dy = (mid.y - curPinch.mid.y) / h;
        const basePanX = curPinch.basePan?.x ?? 0;
        const basePanY = curPinch.basePan?.y ?? 0;
        onChangeViewZoom({
          zoom: nextZoom,
          pan: {
            x: Math.max(-1.25, Math.min(1.25, +(ox - (ox - basePanX) * ratio + dx).toFixed(4))),
            y: Math.max(-1.25, Math.min(1.25, +(oy - (oy - basePanY) * ratio + dy).toFixed(4))),
          },
        });
        return;
      }

      if (panDrag && panDrag.pointerId === e.pointerId) {
        const dxPx = e.clientX - panDrag.startX;
        const dyPx = e.clientY - panDrag.startY;
        if (Math.hypot(dxPx, dyPx) > 6) {
          panDrag.moved = true;
          const currentBasePanX = panDrag.basePan?.x ?? 0;
          const currentBasePanY = panDrag.basePan?.y ?? 0;
          onChangeViewZoom((prev) => ({
            ...prev,
            pan: {
              x: Math.max(-1.25, Math.min(1.25, +(currentBasePanX + dxPx / w).toFixed(4))),
              y: Math.max(-1.25, Math.min(1.25, +(currentBasePanY + dyPx / h).toFixed(4))),
            },
          }));
        }
      }
    };

    const onPointerUpOrCancel = (e: PointerEvent) => {
      if (pointers.size === 2 && !twoFingerMoved && performance.now() - twoFingerStartAt < 260) {
        const now = performance.now();
        if (now - lastTwoFingerAt < 380 && canUndo) {
          onUndo();
          lastTwoFingerAt = 0;
        } else {
          lastTwoFingerAt = now;
        }
      }
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinchStart = null;
      if (panDrag && panDrag.pointerId === e.pointerId) panDrag = null;
    };

    host.addEventListener('wheel', onWheel, { passive: false });
    host.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUpOrCancel);
    window.addEventListener('pointercancel', onPointerUpOrCancel);
    return () => {
      host.removeEventListener('wheel', onWheel);
      host.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUpOrCancel);
      window.removeEventListener('pointercancel', onPointerUpOrCancel);
    };
  }, [onChangeViewZoom, panMode, settings.lockCanvasPan]);

  const selectedShape = useMemo(
    () => shapes.find((s) => s.id === selectedShapeId) ?? null,
    [shapes, selectedShapeId],
  );
  const sceneMiniMapData = useSceneMiniMapData(shapes);

  type LayerEntry =
    | { kind: 'folder'; id: string; title: string; custom: boolean; items: MappedShape[] }
    | { kind: 'shape'; shape: MappedShape };

  const sortedShapesDesc = useMemo(
    () => [...shapes].sort((a, b) => b.layerOrder - a.layerOrder),
    [shapes],
  );

  const availableFolderNames = useMemo(() => {
    const names = new Set<string>(customFolders);
    for (const sh of shapes) {
      if (sh.groupId) names.add(sh.groupId);
      else if (/^Cube\b/i.test(sh.name)) names.add('Cube');
      else if (/^Box\b/i.test(sh.name)) names.add('Box');
    }
    return Array.from(names);
  }, [customFolders, shapes]);

  const layerEntries = useMemo<LayerEntry[]>(() => {
    const entries: LayerEntry[] = [];
    const folderIndexMap = new Map<string, number>();

    const getFolderInfo = (sh: MappedShape): { id: string; title: string; custom: boolean } | null => {
      if (sh.groupId) return { id: `group_${sh.groupId}`, title: sh.groupId, custom: true };
      if (/^Cube\b/i.test(sh.name)) return { id: 'folder_cube', title: 'Cube', custom: false };
      if (/^Box\b/i.test(sh.name)) return { id: 'folder_box', title: 'Box', custom: false };
      return null;
    };

    for (const sh of sortedShapesDesc) {
      const folder = getFolderInfo(sh);
      if (folder) {
        const existingIdx = folderIndexMap.get(folder.id);
        if (existingIdx !== undefined) {
          const entry = entries[existingIdx];
          if (entry.kind === 'folder') entry.items.push(sh);
        } else {
          folderIndexMap.set(folder.id, entries.length);
          entries.push({
            kind: 'folder',
            id: folder.id,
            title: folder.title,
            custom: folder.custom,
            items: [sh],
          });
        }
      } else {
        entries.push({ kind: 'shape', shape: sh });
      }
    }

    for (const cf of customFolders) {
      if (!folderIndexMap.has(`group_${cf}`)) {
        entries.unshift({
          kind: 'folder',
          id: `group_${cf}`,
          title: cf,
          custom: true,
          items: [],
        });
      }
    }
    return entries;
  }, [customFolders, sortedShapesDesc]);

  // Keep multi-selection pruned to existing shapes and exit Select mode if canvas is empty
  useEffect(() => {
    if (shapes.length === 0) {
      setSelectedIds((prev) => (prev.length === 0 ? prev : []));
      setPickMode(false);
      setMultiSelectMode(false);
      marqueeRef.current = null;
      setMarquee(null);
      return;
    }
    const valid = new Set(shapes.map((s) => s.id));
    setSelectedIds((prev) => {
      const next = prev.filter((id) => valid.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [shapes]);

  const effectiveSelectedIds = useMemo(() => {
    const valid = new Set(shapes.map((s) => s.id));
    const cleaned = selectedIds.filter((id) => valid.has(id));
    if (cleaned.length > 0) return cleaned;
    return selectedShapeId && valid.has(selectedShapeId) ? [selectedShapeId] : [];
  }, [selectedIds, selectedShapeId, shapes]);

  const selectedIdSet = useMemo(() => new Set(effectiveSelectedIds), [effectiveSelectedIds]);
  const isMultiSelected = effectiveSelectedIds.length >= 2;

  // Expose live bottom editor dock + contextual bar height so toasts/banners/split-controls clear it accurately
  useLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    const dockShowing = !hideBottomDock && !isBottomDockHidden && (!autoHideDock || dockRevealed);
    const el = dockShowing ? bottomDockRef.current : null;
    if (!el) {
      document.documentElement.style.setProperty('--lumen-editor-bottom-h', hideBottomDock ? '0px' : '56px');
      return () => {
        document.documentElement.style.setProperty('--lumen-editor-bottom-h', '0px');
      };
    }
    const syncBottomHeight = () => {
      const rect = el.getBoundingClientRect();
      if (rect.height > 0) {
        document.documentElement.style.setProperty('--lumen-editor-bottom-h', `${Math.ceil(rect.height)}px`);
      }
    };
    syncBottomHeight();
    const ro = new ResizeObserver(syncBottomHeight);
    ro.observe(el);
    window.addEventListener('resize', syncBottomHeight);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', syncBottomHeight);
      document.documentElement.style.setProperty('--lumen-editor-bottom-h', '0px');
    };
  }, [hideBottomDock, isBottomDockHidden, autoHideDock, dockRevealed, editorCollapsed, activeTool, pickMode, isMultiSelected, selectedShapeId]);

  useEffect(() => {
    onSelectedIdsChange?.(effectiveSelectedIds);
  }, [effectiveSelectedIds, onSelectedIdsChange]);

  const toggleSelectShapeId = (id: string) => {
    const base = selectedIds.length > 0 ? selectedIds : selectedShapeId ? [selectedShapeId] : [];
    const exists = base.includes(id);
    const next = exists ? base.filter((x) => x !== id) : [...base, id];
    setSelectedIds(next);
    onSelectShape(next.length > 0 ? next[next.length - 1] : null);
  };

  const selectFolderIds = (folderIds: string[]) => {
    const unlocked = folderIds.filter((id) => {
      const s = shapes.find((x) => x.id === id);
      return s && s.visible && !s.locked;
    });
    const target = unlocked.length > 0 ? unlocked : folderIds;
    if (target.length === 0) return;
    setSelectedIds(target);
    onSelectShape(target[0]);
    if (target.length >= 2) {
      setActiveTool('none');
      setLayersMenuOpen(false);
    }
  };

  const toggleFolderSelection = (folderIds: string[]) => {
    if (folderIds.length === 0) return;
    const base = selectedIds.length > 0 ? selectedIds : selectedShapeId ? [selectedShapeId] : [];
    const baseSet = new Set(base);
    const allIn = folderIds.every((id) => baseSet.has(id));
    const next = allIn
      ? base.filter((id) => !folderIds.includes(id))
      : Array.from(new Set([...base, ...folderIds]));
    setSelectedIds(next);
    if (next.length > 0) onSelectShape(next[0]);
  };

  const clearMultiSelection = () => {
    setSelectedIds([]);
    setMultiSelectMode(false);
    setPickMode(false);
    marqueeRef.current = null;
    setMarquee(null);
  };

  const enterPickMode = () => {
    setActiveTool('none');
    setPanMode(false);
    setLayersMenuOpen(false);
    setMultiSelectMode(true);
    setPickMode(true);
    if (selectedIds.length === 0 && selectedShapeId) {
      setSelectedIds([selectedShapeId]);
    }
  };

  const exitPickModeToMove = () => {
    setPickMode(false);
    marqueeRef.current = null;
    setMarquee(null);
    if (effectiveSelectedIds.length < 2) {
      setMultiSelectMode(false);
    }
  };

  const handleExecuteConfirmedBulkAction = () => {
    if (!confirmBulkAction) return;
    const { kind, ids } = confirmBulkAction;
    setConfirmBulkAction(null);
    if (ids.length === 0) return;

    if (kind === 'delete') {
      if (onBatchDeleteShapes) {
        onBatchDeleteShapes(ids);
      } else {
        ids.forEach((id) => onDeleteShape(id));
      }
      clearMultiSelection();
      return;
    }

    if (kind === 'duplicate') {
      const createdIds = onBatchDuplicateShapes ? onBatchDuplicateShapes(ids) : [];
      if (createdIds.length >= 2) {
        setPickMode(false);
        setMultiSelectMode(true);
        setSelectedIds(createdIds);
        onSelectShape(createdIds[0]);
      } else if (createdIds.length === 1) {
        setPickMode(false);
        setMultiSelectMode(false);
        setSelectedIds([]);
        onSelectShape(createdIds[0]);
      } else {
        ids.forEach((id) => onDuplicateShape(id));
      }
    }
  };

  useEffect(() => {
    if (!pickMode && !confirmBulkAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (confirmBulkAction) {
          setConfirmBulkAction(null);
          return;
        }
        if (pickMode) {
          exitPickModeToMove();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [confirmBulkAction, pickMode, effectiveSelectedIds.length]);

  const handleShapeRowSelect = (id: string, additive: boolean) => {
    if (additive || multiSelectMode || pickMode) {
      toggleSelectShapeId(id);
      return;
    }
    setSelectedIds([]);
    onSelectShape(id);
    setEditorCollapsed(false);
  };

  // Reset contextual vertex selection when shape changes
  useEffect(() => {
    setSelectedVertexIdx(null);
    if (!selectedShape) setActiveTool('none');
  }, [selectedShape?.id]);

  const camera = useMemo(
    () => buildProjectorCamera(projector, size.w, size.h, viewZoom),
    [projector, size.h, size.w, viewZoom],
  );

  // Trigger a crisp shape-add pop ring whenever new shapes are added
  useEffect(() => {
    if (shapes.length > prevShapeCountRef.current) {
      const added = shapes[shapes.length - 1];
      if (added) {
        const pt = localToScreen({ x: 0, y: 0 }, added, camera, size.w, size.h);
        setPopPulse({ x: pt.x, y: pt.y, key: Date.now() });
        window.clearTimeout(popPulseTimerRef.current);
        popPulseTimerRef.current = window.setTimeout(() => setPopPulse(null), 320);
      }
    }
    prevShapeCountRef.current = shapes.length;
  }, [shapes, camera, size.h, size.w]);

  // Projected screen-space vertices for the active shape
  const projected = useMemo(() => {
    if (!selectedShape || !selectedShape.visible || selectedShape.locked) return null;
    if (selectedShape.type === 'box' || selectedShape.type === 'cube') {
      // For 3D box/cube primitives we still show center bounding handles for quick move/rotate/scale
      const corners = getShapeLocalCorners(selectedShape);
      const pts = CORNER_KEYS.map((k) => localToScreen(corners[k], selectedShape, camera, size.w, size.h));
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      return {
        isQuad: false,
        isOutline: false,
        is3D: true,
        pts,
        minX: Math.min(...xs),
        maxX: Math.max(...xs),
        minY: Math.min(...ys),
        maxY: Math.max(...ys),
        cx: pts.reduce((a, p) => a + p.x, 0) / pts.length,
        cy: pts.reduce((a, p) => a + p.y, 0) / pts.length,
      };
    }

    if (selectedShape.type === 'outline' && selectedShape.outlinePoints && selectedShape.outlinePoints.length >= 3) {
      const centered = getOutlineCenteredLocalPoints(selectedShape.outlinePoints);
      const pts = centered.map((p) => localToScreen(p, selectedShape, camera, size.w, size.h));
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      return {
        isQuad: false,
        isOutline: true,
        is3D: false,
        pts,
        minX: Math.min(...xs),
        maxX: Math.max(...xs),
        minY: Math.min(...ys),
        maxY: Math.max(...ys),
        cx: pts.reduce((a, p) => a + p.x, 0) / pts.length,
        cy: pts.reduce((a, p) => a + p.y, 0) / pts.length,
      };
    }

    const corners = getShapeLocalCorners(selectedShape);
    const pts = CORNER_KEYS.map((k) => localToScreen(corners[k], selectedShape, camera, size.w, size.h));
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    return {
      isQuad: true,
      isOutline: false,
      is3D: false,
      pts,
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minY: Math.min(...ys),
      maxY: Math.max(...ys),
      cx: pts.reduce((a, p) => a + p.x, 0) / pts.length,
      cy: pts.reduce((a, p) => a + p.y, 0) / pts.length,
    };
  }, [camera, selectedShape, size.h, size.w]);

  // Unified bounding box for 2+ selected shapes (or an entire selected folder like Box)
  const groupProjected = useMemo(() => {
    if (effectiveSelectedIds.length < 2) return null;
    const activeShapes = shapes.filter((s) => selectedIdSet.has(s.id) && s.visible && !s.locked);
    if (activeShapes.length < 2) return null;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let sumWX = 0;
    let sumWY = 0;
    const outlines: Array<{ id: string; ptsStr: string }> = [];

    for (const sh of activeShapes) {
      sumWX += sh.position.x;
      sumWY += sh.position.y;
      const localPts =
        sh.type === 'outline' && sh.outlinePoints && sh.outlinePoints.length >= 3
          ? getOutlineCenteredLocalPoints(sh.outlinePoints)
          : CORNER_KEYS.map((k) => getShapeLocalCorners(sh)[k]);
      const pts = localPts.map((lp) => localToScreen(lp, sh, camera, size.w, size.h));
      for (const p of pts) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      outlines.push({
        id: sh.id,
        ptsStr: pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
      });
    }

    if (!Number.isFinite(minX)) return null;
    return {
      shapes: activeShapes,
      outlines,
      minX,
      maxX,
      minY,
      maxY,
      cx: (minX + maxX) * 0.5,
      cy: (minY + maxY) * 0.5,
      worldCenter: { x: sumWX / activeShapes.length, y: sumWY / activeShapes.length },
    };
  }, [camera, effectiveSelectedIds.length, selectedIdSet, shapes, size.h, size.w]);

  // Global pointer drag handler
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      const rect = containerRef.current?.getBoundingClientRect();
      if (!drag || !rect) return;
      const isGroupDrag =
        drag.kind === 'group_move' || drag.kind === 'group_rotate' || drag.kind === 'group_scale';
      if (!isGroupDrag && !selectedShape) return;

      const applyBatchTransforms = (
        updates: Array<{ id: string; patch: Partial<MappedShape> }>,
        record: boolean,
      ) => {
        if (onTransformShapes) {
          onTransformShapes(updates, record);
        } else {
          updates.forEach((u, i) => onUpdateShape(u.id, u.patch, i === 0 && record));
        }
      };

      let sx = e.clientX - rect.left;
      let sy = e.clientY - rect.top;
      const shouldRecord = !didRecordDragRef.current;

      const triggerSnapFeedback = (key: string | null) => {
        if (key && key !== lastSnapKeyRef.current) {
          lastSnapKeyRef.current = key;
          try {
            navigator.vibrate?.(8);
          } catch {
            // ignore unsupported vibration API
          }
        } else if (!key) {
          lastSnapKeyRef.current = null;
        }
      };

      const collectNeighborScreenPoints = (excludeIds: Set<string>, w: number, h: number) => {
        const targets: Array<{ x: number; y: number; id: string }> = [];
        for (const other of shapes) {
          if (excludeIds.has(other.id) || !other.visible) continue;
          if (other.type === 'outline' && other.outlinePoints && other.outlinePoints.length >= 3) {
            const pts = getOutlineCenteredLocalPoints(other.outlinePoints);
            pts.forEach((lp, idx) => {
              const sp = localToScreen(lp, other, camera, w, h);
              targets.push({ x: sp.x, y: sp.y, id: `${other.id}_v${idx}` });
            });
          } else {
            const oc = getShapeLocalCorners(other);
            for (const k of CORNER_KEYS) {
              const sp = localToScreen(oc[k], other, camera, w, h);
              targets.push({ x: sp.x, y: sp.y, id: `${other.id}_${k}` });
            }
          }
        }
        return targets;
      };

      const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
      const cornerSnapRadius = isTouch ? 24 : 18;

      if (drag.kind === 'group_move') {
        const worldNow = screenToWorldZ0(sx, sy, camera, rect.width, rect.height);
        const sens = settings.touchSensitivity ?? 1;
        const isGridSnap = mappingStyle === 'grid' || Boolean(settings.snapGridEnabled);
        const gridPx = settings.snapGridSize ?? 16;
        const step = gridPx <= 8 ? 0.05 : gridPx <= 16 ? 0.1 : 0.2;
        let dx = (worldNow.x - drag.startWorld.x) * sens;
        let dy = (worldNow.y - drag.startWorld.y) * sens;
        let snappedToCorner = false;
        let snapPt: Vec2 | null = null;
        let snapKey: string | null = null;

        if (settings.snapCorners) {
          const groupIds = new Set(drag.items.map((it) => it.id));
          const targets = collectNeighborScreenPoints(groupIds, rect.width, rect.height);
          if (targets.length > 0) {
            let bestDist = isTouch ? 18 : 14;
            let bestCorner: Vec2 | null = null;
            let bestTarget: Vec2 | null = null;
            let bestId: string | null = null;
            for (const it of drag.items) {
              const baseShape = shapes.find((s) => s.id === it.id);
              if (!baseShape || baseShape.type === 'cube' || baseShape.type === 'box') continue;
              const candidate: MappedShape = {
                ...baseShape,
                position: { x: it.basePos.x + dx, y: it.basePos.y + dy, z: it.basePos.z },
              };
              const localPts =
                candidate.type === 'outline' && candidate.outlinePoints && candidate.outlinePoints.length >= 3
                  ? getOutlineCenteredLocalPoints(candidate.outlinePoints)
                  : CORNER_KEYS.map((k) => getShapeLocalCorners(candidate)[k]);
              for (const lp of localPts) {
                const sp = localToScreen(lp, candidate, camera, rect.width, rect.height);
                for (const t of targets) {
                  const d = Math.hypot(sp.x - t.x, sp.y - t.y);
                  if (d < bestDist) {
                    bestDist = d;
                    bestCorner = sp;
                    bestTarget = { x: t.x, y: t.y };
                    bestId = t.id;
                  }
                }
              }
            }
            if (bestCorner && bestTarget) {
              const wCorner = screenToWorldZ0(bestCorner.x, bestCorner.y, camera, rect.width, rect.height);
              const wTarget = screenToWorldZ0(bestTarget.x, bestTarget.y, camera, rect.width, rect.height);
              dx += wTarget.x - wCorner.x;
              dy += wTarget.y - wCorner.y;
              snappedToCorner = true;
              snapPt = bestTarget;
              snapKey = bestId;
            }
          }
        }

        if (!snappedToCorner && isGridSnap) {
          const gridStepPx = settings.snapGridEnabled ? (settings.snapGridSize ?? 16) : 36;
          // Snap delta in screen pixel increments matching the visible stage grid
          const originWorld = screenToWorldZ0(0, 0, camera, rect.width, rect.height);
          const gridWorld = screenToWorldZ0(gridStepPx, gridStepPx, camera, rect.width, rect.height);
          const worldStepX = Math.max(0.01, Math.abs(gridWorld.x - originWorld.x));
          const worldStepY = Math.max(0.01, Math.abs(gridWorld.y - originWorld.y));
          dx = Math.round(dx / worldStepX) * worldStepX;
          dy = Math.round(dy / worldStepY) * worldStepY;
        }
        triggerSnapFeedback(snappedToCorner ? snapKey : null);
        setSnapLock(snappedToCorner && snapPt ? { kind: 'corner', x: snapPt.x, y: snapPt.y } : null);
        const digits = snappedToCorner || isGridSnap ? 4 : 3;
        didRecordDragRef.current = true;
        setDragInfo(
          snappedToCorner
            ? `Group Snapped (${drag.items.length})`
            : isGridSnap
              ? `Grid (${dx.toFixed(2)}, ${dy.toFixed(2)})`
              : `Move ${drag.items.length} shapes (${dx.toFixed(2)}, ${dy.toFixed(2)})`,
        );
        applyBatchTransforms(
          drag.items.map((it) => ({
            id: it.id,
            patch: {
              position: {
                x: +(it.basePos.x + dx).toFixed(digits),
                y: +(it.basePos.y + dy).toFixed(digits),
                z: it.basePos.z,
              },
            },
          })),
          shouldRecord,
        );
        return;
      }

      if (drag.kind === 'group_rotate') {
        const ang = Math.atan2(sy - drag.center.y, sx - drag.center.x);
        let degDelta = ((ang - drag.startAngle) * 180) / Math.PI;
        if (mappingStyle === 'grid' || settings.snapGridEnabled) {
          degDelta = Math.round(degDelta / 5) * 5;
        }
        const rad = (-degDelta * Math.PI) / 180;
        const cosR = Math.cos(rad);
        const sinR = Math.sin(rad);
        didRecordDragRef.current = true;
        setDragInfo(`Rotate ${drag.items.length} (${Math.round(-degDelta)}°)`);
        applyBatchTransforms(
          drag.items.map((it) => {
            const ox = it.basePos.x - drag.worldCenter.x;
            const oy = it.basePos.y - drag.worldCenter.y;
            return {
              id: it.id,
              patch: {
                position: {
                  x: +(drag.worldCenter.x + ox * cosR - oy * sinR).toFixed(4),
                  y: +(drag.worldCenter.y + ox * sinR + oy * cosR).toFixed(4),
                  z: it.basePos.z,
                },
                rotation: {
                  ...it.baseRot,
                  z: Math.round(it.baseRot.z - degDelta),
                },
              },
            };
          }),
          shouldRecord,
        );
        return;
      }

      if (drag.kind === 'group_scale') {
        const dist = Math.max(12, Math.hypot(sx - drag.center.x, sy - drag.center.y));
        const ratio = Math.max(0.2, Math.min(4.0, dist / Math.max(12, drag.startDist)));
        didRecordDragRef.current = true;
        setDragInfo(`Scale ${drag.items.length} (${Math.round(ratio * 100)}%)`);
        applyBatchTransforms(
          drag.items.map((it) => ({
            id: it.id,
            patch: {
              position: {
                x: +(drag.worldCenter.x + (it.basePos.x - drag.worldCenter.x) * ratio).toFixed(4),
                y: +(drag.worldCenter.y + (it.basePos.y - drag.worldCenter.y) * ratio).toFixed(4),
                z: it.basePos.z,
              },
              scale: {
                x: +Math.max(0.15, it.baseScale.x * ratio).toFixed(4),
                y: +Math.max(0.15, it.baseScale.y * ratio).toFixed(4),
                z: +Math.max(0.15, it.baseScale.z * (it.is3D ? ratio : 1)).toFixed(4),
              },
            },
          })),
          shouldRecord,
        );
        return;
      }

      if (!selectedShape) return;

      if (drag.kind === 'corner') {
        if (!drag.fineMode && drag.startScreen && Math.hypot(sx - drag.startScreen.x, sy - drag.startScreen.y) > 6) {
          window.clearTimeout(cornerLongPressRef.current);
          cornerLongPressRef.current = 0;
        }
        if (drag.fineMode) {
          const anchorS = drag.fineAnchorScreen ?? { x: sx, y: sy };
          const anchorO = drag.fineAnchorOffset ?? selectedShape.cornerWarp[drag.key];
          const fineFactor = 0.28;
          const baseLocal = screenToLocal(anchorS.x, anchorS.y, selectedShape, camera, rect.width, rect.height);
          const curLocal = screenToLocal(sx, sy, selectedShape, camera, rect.width, rect.height);
          if (!baseLocal || !curLocal) return;
          const ox = +Math.max(-2.5, Math.min(2.5, anchorO.x + (curLocal.x - baseLocal.x) * fineFactor)).toFixed(4);
          const oy = +Math.max(-2.5, Math.min(2.5, anchorO.y + (curLocal.y - baseLocal.y) * fineFactor)).toFixed(4);
          if (!Number.isFinite(ox) || !Number.isFinite(oy)) return;
          const nextWarp: CornerPins = { ...selectedShape.cornerWarp, [drag.key]: { x: ox, y: oy } };
          const candidateCorners = getShapeLocalCorners({ ...selectedShape, cornerWarp: nextWarp });
          if (!isConvexQuad([candidateCorners.tl, candidateCorners.tr, candidateCorners.br, candidateCorners.bl], 0.005)) {
            setDragInfo('Keep corners uncrossed');
            return;
          }
          didRecordDragRef.current = true;
          setDragGuidePos({ x: sx, y: sy });
          setDragInfo(`Fine ${drag.key.toUpperCase()} (${ox.toFixed(3)}, ${oy.toFixed(3)})`);
          onUpdateShape(selectedShape.id, { cornerWarp: nextWarp }, shouldRecord);
          return;
        }

        const isGridSnap = mappingStyle === 'grid' || Boolean(settings.snapGridEnabled);
        const gridStepPx = settings.snapGridEnabled ? (settings.snapGridSize ?? 16) : 36;
        const axisThreshold = isTouch ? 12 : 9;

        let snappedToCorner = false;
        let snappedAxis = false;
        let gridSnapped = false;
        let snapKey: string | null = null;
        let axisX: number | undefined;
        let axisY: number | undefined;
        let refX: Vec2 | undefined;
        let refY: Vec2 | undefined;

        const targets = settings.snapCorners
          ? collectNeighborScreenPoints(new Set([selectedShape.id]), rect.width, rect.height)
          : [];

        if (settings.snapCorners) {
          let bestDist = cornerSnapRadius;
          let snapX = sx;
          let snapY = sy;

          // 1) Magnetic corner/vertex weld to neighboring shapes
          for (const t of targets) {
            const d = Math.hypot(sx - t.x, sy - t.y);
            if (d < bestDist) {
              bestDist = d;
              snapX = t.x;
              snapY = t.y;
              snappedToCorner = true;
              snapKey = t.id;
            }
          }

          // 2) Independent X & Y straight-edge alignment:
          //    same-shape sibling corners (straight 0°/90° edges), neighboring shapes, and stage centerlines
          if (!snappedToCorner) {
            const axisCandidates: Array<{ x: number; y: number; priority: number; id: string; hasRef: boolean }> = [
              { x: rect.width * 0.5, y: rect.height * 0.5, priority: 1, id: 'stage_center', hasRef: false },
            ];
            const ownCorners = getShapeLocalCorners(selectedShape);
            for (const k of CORNER_KEYS) {
              if (k === drag.key) continue;
              const sp = localToScreen(ownCorners[k], selectedShape, camera, rect.width, rect.height);
              axisCandidates.push({ x: sp.x, y: sp.y, priority: 0, id: `self_${k}`, hasRef: true });
            }
            for (const t of targets) {
              axisCandidates.push({ x: t.x, y: t.y, priority: 1.5, id: t.id, hasRef: true });
            }

            let bestScoreX = axisThreshold + 10;
            let bestCandX: (typeof axisCandidates)[number] | null = null;
            let bestScoreY = axisThreshold + 10;
            let bestCandY: (typeof axisCandidates)[number] | null = null;

            for (const c of axisCandidates) {
              const dx = Math.abs(sx - c.x);
              if (dx <= axisThreshold) {
                const score = dx + c.priority;
                if (score < bestScoreX) {
                  bestScoreX = score;
                  bestCandX = c;
                }
              }
              const dy = Math.abs(sy - c.y);
              if (dy <= axisThreshold) {
                const score = dy + c.priority;
                if (score < bestScoreY) {
                  bestScoreY = score;
                  bestCandY = c;
                }
              }
            }

            if (bestCandX) {
              snapX = bestCandX.x;
              axisX = snapX;
              refX = bestCandX.hasRef ? { x: bestCandX.x, y: bestCandX.y } : undefined;
              snappedAxis = true;
              snapKey = `ax_${bestCandX.id}`;
            }
            if (bestCandY) {
              snapY = bestCandY.y;
              axisY = snapY;
              refY = bestCandY.hasRef ? { x: bestCandY.x, y: bestCandY.y } : undefined;
              snappedAxis = true;
              snapKey = snapKey ? `${snapKey}_ay_${bestCandY.id}` : `ay_${bestCandY.id}`;
            }
          }
          sx = snapX;
          sy = snapY;
        }

        // 3) True screen-grid snapping on any unaligned axis (never overrides a corner weld or X/Y axis lock)
        if (!snappedToCorner && isGridSnap) {
          if (axisX === undefined) {
            sx = Math.round(sx / gridStepPx) * gridStepPx;
            gridSnapped = true;
          }
          if (axisY === undefined) {
            sy = Math.round(sy / gridStepPx) * gridStepPx;
            gridSnapped = true;
          }
        }

        triggerSnapFeedback(snappedToCorner || snappedAxis ? snapKey : null);
        setSnapLock(
          snappedToCorner
            ? { kind: 'corner', x: sx, y: sy }
            : snappedAxis
              ? { kind: 'axis', x: sx, y: sy, axisX, axisY, refX, refY }
              : null,
        );

        const local = screenToLocal(sx, sy, selectedShape, camera, rect.width, rect.height);
        if (!local) return;
        const base = CORNER_BASE[drag.key];
        const snappedAny = snappedToCorner || snappedAxis || gridSnapped;
        const digits = snappedAny ? 4 : 3;
        const ox = +Math.max(-2.5, Math.min(2.5, local.x - base.x)).toFixed(digits);
        const oy = +Math.max(-2.5, Math.min(2.5, local.y - base.y)).toFixed(digits);
        if (!Number.isFinite(ox) || !Number.isFinite(oy)) return;
        const nextWarp: CornerPins = {
          ...selectedShape.cornerWarp,
          [drag.key]: { x: ox, y: oy },
        };
        const candidateCorners = getShapeLocalCorners({
          ...selectedShape,
          cornerWarp: nextWarp,
        });
        if (!isConvexQuad([candidateCorners.tl, candidateCorners.tr, candidateCorners.br, candidateCorners.bl], 0.005)) {
          setDragInfo('Keep corners uncrossed');
          return;
        }
        didRecordDragRef.current = true;
        setDragGuidePos({ x: sx, y: sy });
        setDragInfo(
          snappedToCorner
            ? 'Corner Snapped'
            : axisX !== undefined && axisY !== undefined
              ? 'Straight (X & Y)'
              : axisX !== undefined
                ? 'Vertical Aligned'
                : axisY !== undefined
                  ? 'Horizontal Level'
                  : gridSnapped
                    ? `Grid (${Math.round(sx)}, ${Math.round(sy)})`
                    : `${drag.key.toUpperCase()} (${ox.toFixed(2)}, ${oy.toFixed(2)})`,
        );
        onUpdateShape(
          selectedShape.id,
          { cornerWarp: nextWarp },
          shouldRecord,
        );
        return;
      }

      if (drag.kind === 'bezier') {
        const local = screenToLocal(sx, sy, selectedShape, camera, rect.width, rect.height);
        if (!local) return;
        const c = getShapeLocalCorners(selectedShape);
        const edgeEndpoints: Record<keyof EdgeCurves, [Vec2, Vec2]> = {
          top: [c.tl, c.tr],
          right: [c.tr, c.br],
          bottom: [c.bl, c.br],
          left: [c.tl, c.bl],
        };
        const [a, b] = edgeEndpoints[drag.edge];
        const t = drag.which === 'c1' ? 1 / 3 : 2 / 3;
        const baseX = a.x + (b.x - a.x) * t;
        const baseY = a.y + (b.y - a.y) * t;
        const offset: Vec2 = {
          x: +Math.max(-2.5, Math.min(2.5, local.x - baseX)).toFixed(3),
          y: +Math.max(-2.5, Math.min(2.5, local.y - baseY)).toFixed(3),
        };
        const prevEdge = selectedShape.edgeCurves?.[drag.edge] ?? { c1: { x: 0, y: 0 }, c2: { x: 0, y: 0 } };
        didRecordDragRef.current = true;
        setDragGuidePos({ x: sx, y: sy });
        onUpdateShape(
          selectedShape.id,
          {
            edgeCurves: {
              ...(selectedShape.edgeCurves ?? {}),
              [drag.edge]: { ...prevEdge, [drag.which]: offset },
            },
          },
          shouldRecord,
        );
        return;
      }

      if (drag.kind === 'vertex' && selectedShape.outlinePoints) {
        const isGridSnap = mappingStyle === 'grid' || Boolean(settings.snapGridEnabled);
        const gridStepPx = settings.snapGridEnabled ? (settings.snapGridSize ?? 16) : 36;
        const axisThreshold = isTouch ? 12 : 9;

        let snappedToCorner = false;
        let snappedAxis = false;
        let gridSnapped = false;
        let snapKey: string | null = null;
        let axisX: number | undefined;
        let axisY: number | undefined;
        let refX: Vec2 | undefined;
        let refY: Vec2 | undefined;

        const centered = getOutlineCenteredLocalPoints(selectedShape.outlinePoints);

        if (settings.snapCorners) {
          const targets = collectNeighborScreenPoints(new Set([selectedShape.id]), rect.width, rect.height);
          let bestDist = cornerSnapRadius;
          let snapX = sx;
          let snapY = sy;

          // 1) Magnetic weld to neighboring shapes' corners/points
          for (const t of targets) {
            const d = Math.hypot(sx - t.x, sy - t.y);
            if (d < bestDist) {
              bestDist = d;
              snapX = t.x;
              snapY = t.y;
              snappedToCorner = true;
              snapKey = t.id;
            }
          }

          // 2) Independent X & Y straight-edge alignment:
          //    same-shape sibling points, neighboring shapes, and stage centerlines
          if (!snappedToCorner) {
            const axisCandidates: Array<{ x: number; y: number; priority: number; id: string; hasRef: boolean }> = [
              { x: rect.width * 0.5, y: rect.height * 0.5, priority: 1, id: 'stage_center', hasRef: false },
            ];
            centered.forEach((lp, idx) => {
              if (idx === drag.index) return;
              const sp = localToScreen(lp, selectedShape, camera, rect.width, rect.height);
              axisCandidates.push({ x: sp.x, y: sp.y, priority: 0, id: `self_v${idx}`, hasRef: true });
            });
            for (const t of targets) {
              axisCandidates.push({ x: t.x, y: t.y, priority: 1.5, id: t.id, hasRef: true });
            }

            let bestScoreX = axisThreshold + 10;
            let bestCandX: (typeof axisCandidates)[number] | null = null;
            let bestScoreY = axisThreshold + 10;
            let bestCandY: (typeof axisCandidates)[number] | null = null;

            for (const c of axisCandidates) {
              const dx = Math.abs(sx - c.x);
              if (dx <= axisThreshold) {
                const score = dx + c.priority;
                if (score < bestScoreX) {
                  bestScoreX = score;
                  bestCandX = c;
                }
              }
              const dy = Math.abs(sy - c.y);
              if (dy <= axisThreshold) {
                const score = dy + c.priority;
                if (score < bestScoreY) {
                  bestScoreY = score;
                  bestCandY = c;
                }
              }
            }

            if (bestCandX) {
              snapX = bestCandX.x;
              axisX = snapX;
              refX = bestCandX.hasRef ? { x: bestCandX.x, y: bestCandX.y } : undefined;
              snappedAxis = true;
              snapKey = `ax_${bestCandX.id}`;
            }
            if (bestCandY) {
              snapY = bestCandY.y;
              axisY = snapY;
              refY = bestCandY.hasRef ? { x: bestCandY.x, y: bestCandY.y } : undefined;
              snappedAxis = true;
              snapKey = snapKey ? `${snapKey}_ay_${bestCandY.id}` : `ay_${bestCandY.id}`;
            }
          }
          sx = snapX;
          sy = snapY;
        }

        // 3) True screen-grid snapping on any unaligned axis
        if (!snappedToCorner && isGridSnap) {
          if (axisX === undefined) {
            sx = Math.round(sx / gridStepPx) * gridStepPx;
            gridSnapped = true;
          }
          if (axisY === undefined) {
            sy = Math.round(sy / gridStepPx) * gridStepPx;
            gridSnapped = true;
          }
        }

        triggerSnapFeedback(snappedToCorner || snappedAxis ? snapKey : null);
        setSnapLock(
          snappedToCorner
            ? { kind: 'corner', x: sx, y: sy }
            : snappedAxis
              ? { kind: 'axis', x: sx, y: sy, axisX, axisY, refX, refY }
              : null,
        );

        const local = screenToLocal(sx, sy, selectedShape, camera, rect.width, rect.height);
        if (!local) return;
        const updated = centered.map((pt, idx) =>
          idx === drag.index ? { x: local.x, y: local.y } : { x: pt.x, y: pt.y },
        );
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const p of updated) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
        const ox = (minX + maxX) * 0.5;
        const oy = (minY + maxY) * 0.5;
        const rotZ = (selectedShape.rotation.z * Math.PI) / 180;
        const wx = ox * selectedShape.scale.x * Math.cos(rotZ) - oy * selectedShape.scale.y * Math.sin(rotZ);
        const wy = ox * selectedShape.scale.x * Math.sin(rotZ) + oy * selectedShape.scale.y * Math.cos(rotZ);
        const snappedAny = snappedToCorner || snappedAxis || gridSnapped;
        const digits = snappedAny ? 4 : 3;
        didRecordDragRef.current = true;
        setDragGuidePos({ x: sx, y: sy });
        setDragInfo(
          snappedToCorner
            ? 'Corner Snapped'
            : axisX !== undefined && axisY !== undefined
              ? 'Straight (X & Y)'
              : axisX !== undefined
                ? 'Vertical Aligned'
                : axisY !== undefined
                  ? 'Horizontal Level'
                  : gridSnapped
                    ? `Grid (${Math.round(sx)}, ${Math.round(sy)})`
                    : `Point ${drag.index + 1}`,
        );
        onUpdateShape(
          selectedShape.id,
          {
            position: {
              ...selectedShape.position,
              x: +(selectedShape.position.x + wx).toFixed(digits),
              y: +(selectedShape.position.y + wy).toFixed(digits),
            },
            outlinePoints: updated.map((p) => ({
              x: +(p.x - ox).toFixed(digits),
              y: +(p.y - oy).toFixed(digits),
            })),
          },
          shouldRecord,
        );
        return;
      }

      if (drag.kind === 'move') {
        const worldNow = screenToWorldZ0(sx, sy, camera, rect.width, rect.height);
        const sens = settings.touchSensitivity ?? 1;
        const isGridSnap = mappingStyle === 'grid' || Boolean(settings.snapGridEnabled);
        const gridStepPx = settings.snapGridEnabled ? (settings.snapGridSize ?? 16) : 36;
        let nx = drag.basePos.x + (worldNow.x - drag.startWorld.x) * sens;
        let ny = drag.basePos.y + (worldNow.y - drag.startWorld.y) * sens;
        let snappedToCorner = false;
        let snapPt: Vec2 | null = null;
        let snapKey: string | null = null;

        // Flush corner-to-corner body snap when dragging a shape near another shape
        if (settings.snapCorners && selectedShape.type !== 'cube' && selectedShape.type !== 'box') {
          const targets = collectNeighborScreenPoints(new Set([selectedShape.id]), rect.width, rect.height);
          if (targets.length > 0) {
            const candidate: MappedShape = {
              ...selectedShape,
              position: { ...selectedShape.position, x: nx, y: ny },
            };
            const localPts =
              candidate.type === 'outline' && candidate.outlinePoints && candidate.outlinePoints.length >= 3
                ? getOutlineCenteredLocalPoints(candidate.outlinePoints)
                : CORNER_KEYS.map((k) => getShapeLocalCorners(candidate)[k]);
            let bestDist = isTouch ? 18 : 14;
            let bestCorner: Vec2 | null = null;
            let bestTarget: Vec2 | null = null;
            let bestId: string | null = null;
            for (const lp of localPts) {
              const sp = localToScreen(lp, candidate, camera, rect.width, rect.height);
              for (const t of targets) {
                const d = Math.hypot(sp.x - t.x, sp.y - t.y);
                if (d < bestDist) {
                  bestDist = d;
                  bestCorner = sp;
                  bestTarget = { x: t.x, y: t.y };
                  bestId = t.id;
                }
              }
            }
            if (bestCorner && bestTarget) {
              const wCorner = screenToWorldZ0(bestCorner.x, bestCorner.y, camera, rect.width, rect.height);
              const wTarget = screenToWorldZ0(bestTarget.x, bestTarget.y, camera, rect.width, rect.height);
              nx += wTarget.x - wCorner.x;
              ny += wTarget.y - wCorner.y;
              snappedToCorner = true;
              snapPt = bestTarget;
              snapKey = bestId;
            }
          }
        }

        if (!snappedToCorner && isGridSnap) {
          const candidate: MappedShape = {
            ...selectedShape,
            position: { ...selectedShape.position, x: nx, y: ny },
          };
          const centerS = localToScreen({ x: 0, y: 0 }, candidate, camera, rect.width, rect.height);
          const gx = Math.round(centerS.x / gridStepPx) * gridStepPx;
          const gy = Math.round(centerS.y / gridStepPx) * gridStepPx;
          const snappedWorld = screenToWorldZ0(gx, gy, camera, rect.width, rect.height);
          nx = snappedWorld.x;
          ny = snappedWorld.y;
          setDragGuidePos({ x: gx, y: gy });
        }
        triggerSnapFeedback(snappedToCorner ? snapKey : null);
        setSnapLock(snappedToCorner && snapPt ? { kind: 'corner', x: snapPt.x, y: snapPt.y } : null);
        const digits = snappedToCorner || isGridSnap ? 4 : 3;
        nx = +nx.toFixed(digits);
        ny = +ny.toFixed(digits);
        didRecordDragRef.current = true;
        setDragInfo(
          snappedToCorner
            ? 'Corner Snapped'
            : isGridSnap
              ? `Grid (${nx.toFixed(2)}, ${ny.toFixed(2)})`
              : `Move (${nx.toFixed(2)}, ${ny.toFixed(2)})`,
        );
        onUpdateShape(
          selectedShape.id,
          { position: { ...selectedShape.position, x: nx, y: ny } },
          shouldRecord,
        );
        return;
      }

      if (drag.kind === 'rotate') {
        const ang = Math.atan2(sy - drag.center.y, sx - drag.center.x);
        const degDelta = ((ang - drag.startAngle) * 180) / Math.PI;
        let nextZ = Math.round(drag.baseRotZ - degDelta);
        if (mappingStyle === 'grid' || settings.snapGridEnabled) {
          nextZ = Math.round(nextZ / 5) * 5;
        }
        didRecordDragRef.current = true;
        setDragInfo(`${nextZ}°`);
        onUpdateShape(
          selectedShape.id,
          { rotation: { ...selectedShape.rotation, z: nextZ } },
          shouldRecord,
        );
        return;
      }

      if (drag.kind === 'scale') {
        const dist = Math.max(12, Math.hypot(sx - drag.center.x, sy - drag.center.y));
        const ratio = Math.max(0.2, Math.min(4.0, dist / Math.max(12, drag.startDist)));
        didRecordDragRef.current = true;
        setDragInfo(`${Math.round(ratio * 100)}%`);
        onUpdateShape(
          selectedShape.id,
          {
            scale: {
              x: +Math.max(0.2, drag.baseScale.x * ratio).toFixed(3),
              y: +Math.max(0.2, drag.baseScale.y * ratio).toFixed(3),
              z: +Math.max(0.2, drag.baseScale.z * (selectedShape.type === 'cube' || selectedShape.type === 'box' ? ratio : 1)).toFixed(3),
            },
          },
          shouldRecord,
        );
      }
    };

    const onUp = () => {
      window.clearTimeout(cornerLongPressRef.current);
      cornerLongPressRef.current = 0;
      if (dragRef.current) {
        dragRef.current = null;
        didRecordDragRef.current = false;
        lastSnapKeyRef.current = null;
        setDragInfo(null);
        setDragGuidePos(null);
        setSnapLock(null);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.clearTimeout(cornerLongPressRef.current);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [
    camera,
    mappingStyle,
    onTransformShapes,
    onUpdateShape,
    selectedShape,
    settings.snapCorners,
    settings.snapGridEnabled,
    settings.snapGridSize,
    settings.touchSensitivity,
    shapes,
  ]);

  const handleInsertPoint = (edgeIndex: number) => {
    if (!selectedShape) return;
    if (selectedShape.type === 'outline' && selectedShape.outlinePoints && selectedShape.outlinePoints.length >= 3) {
      const pts = getOutlineCenteredLocalPoints(selectedShape.outlinePoints);
      const a = pts[edgeIndex % pts.length];
      const b = pts[(edgeIndex + 1) % pts.length];
      const mid = { x: +((a.x + b.x) * 0.5).toFixed(3), y: +((a.y + b.y) * 0.5).toFixed(3) };
      const next = [...pts];
      next.splice((edgeIndex % pts.length) + 1, 0, mid);
      onUpdateShape(selectedShape.id, { outlinePoints: next }, true);
      setSelectedVertexIdx((edgeIndex % pts.length) + 1);
      return;
    }
    const converted = convertQuadToOutline(selectedShape, edgeIndex);
    onUpdateShape(selectedShape.id, converted, true);
    setSelectedVertexIdx((edgeIndex % 4) + 1);
  };

  const handleDeleteVertex = (idx: number) => {
    if (!selectedShape || !selectedShape.outlinePoints || selectedShape.outlinePoints.length <= 3) return;
    const next = selectedShape.outlinePoints.filter((_, i) => i !== idx);
    onUpdateShape(selectedShape.id, { outlinePoints: next }, true);
    setSelectedVertexIdx(null);
  };

  const handleToggleBend = () => {
    if (!selectedShape) return;
    if (selectedShape.type === 'outline' && (selectedShape.outlinePoints?.length ?? 0) > 4) {
      setShowResetPolyModal(true);
      return;
    }
    setActiveTool((prev) => (prev === 'bend' ? 'none' : 'bend'));
  };

  const handleConfirmResetToPolygon = () => {
    if (!selectedShape) return;
    const quad = resetOutlineToQuad(selectedShape);
    onUpdateShape(selectedShape.id, quad, true);
    setShowResetPolyModal(false);
    setActiveTool('bend');
  };

  const handleStraightenShape = () => {
    if (!selectedShape) return;
    onUpdateShape(selectedShape.id, getStraightenPatch(selectedShape), true);
    setSelectedCurveHandle(null);
  };

  const handleResetTransform = () => {
    if (!selectedShape) return;
    onUpdateShape(
      selectedShape.id,
      {
        rotation: { x: 0, y: 0, z: 0 },
        cornerWarp: {
          tl: { x: 0, y: 0 },
          tr: { x: 0, y: 0 },
          br: { x: 0, y: 0 },
          bl: { x: 0, y: 0 },
        },
        edgeCurves: undefined,
        cornerRadius: 0,
        bendAmount: 0,
        flipH: false,
        flipV: false,
      },
      true,
    );
    setSelectedCurveHandle(null);
  };

  const pinDim =
    settings.pinHandleSize === 'lg'
      ? 'h-12 w-12'
      : settings.pinHandleSize === 'sm'
        ? 'h-8 w-8'
        : 'h-10 w-10';

  const pinRadius = settings.pinHandleSize === 'lg' ? 24 : settings.pinHandleSize === 'sm' ? 16 : 20;
  const actionRadius = 22; // 44px button radius
  const minPinClearance = pinRadius + actionRadius + 10; // >= 10px visible breathing gap from corner pin rings
  const diagClearance = Math.ceil(minPinClearance / Math.SQRT2);

  const dockShowing = !hideBottomDock && !isBottomDockHidden && (!autoHideDock || dockRevealed);
  const bottomDockReserve = !dockShowing
    ? 60
    : pickMode || isMultiSelected
      ? 152
      : selectedShape && !editorCollapsed
        ? activeTool === 'bg_remove'
          ? 330
          : activeTool === 'round' || activeTool === 'bend' || activeTool === 'flip'
            ? 226
            : 162
        : 108;

  const topSafeY = topToolsHidden ? 32 : 82;
  const bottomSafeY = Math.max(topSafeY + 24, size.h - bottomDockReserve);
  const minSafeX = 28;
  const maxSafeX = Math.max(minSafeX + 16, size.w - 28);

  const pickClearHandlePos = (
    candidates: Vec2[],
    avoidPts: Vec2[],
    requiredSep: number,
  ): Vec2 => {
    let bestPt: Vec2 | null = null;
    let bestScore = -Infinity;
    for (const raw of candidates) {
      const clamped = {
        x: Math.max(minSafeX, Math.min(maxSafeX, raw.x)),
        y: Math.max(topSafeY, Math.min(bottomSafeY, raw.y)),
      };
      let minDist = Infinity;
      for (const a of avoidPts) {
        const d = Math.hypot(clamped.x - a.x, clamped.y - a.y);
        if (d < minDist) minDist = d;
      }
      if (minDist >= requiredSep) return clamped;
      if (minDist > bestScore) {
        bestScore = minDist;
        bestPt = clamped;
      }
    }
    return (
      bestPt ?? {
        x: Math.max(minSafeX, Math.min(maxSafeX, candidates[0]?.x ?? size.w * 0.5)),
        y: Math.max(topSafeY, Math.min(bottomSafeY, candidates[0]?.y ?? size.h * 0.5)),
      }
    );
  };

  const polyStr = projected ? projected.pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') : '';

  const rotateBtnPos = projected
    ? pickClearHandlePos(
        [
          { x: projected.maxX + diagClearance, y: projected.minY - diagClearance },
          { x: projected.minX - diagClearance, y: projected.minY - diagClearance },
          { x: projected.cx, y: projected.minY - minPinClearance },
          { x: projected.minX - diagClearance, y: projected.maxY + diagClearance },
        ],
        projected.pts,
        minPinClearance,
      )
    : null;

  const scaleBtnPos = projected
    ? pickClearHandlePos(
        [
          { x: projected.maxX + diagClearance, y: projected.maxY + diagClearance },
          { x: projected.minX - diagClearance, y: projected.maxY + diagClearance },
          { x: projected.cx, y: projected.maxY + minPinClearance },
          { x: projected.minX - diagClearance, y: projected.minY - diagClearance },
        ],
        rotateBtnPos ? [...projected.pts, rotateBtnPos] : projected.pts,
        minPinClearance,
      )
    : null;

  const moveBtnPos = projected
    ? (() => {
        const boxW = projected.maxX - projected.minX;
        const boxH = projected.maxY - projected.minY;
        const placeInside = boxW >= 76 && boxH >= 76;
        return {
          x: Math.max(minSafeX, Math.min(maxSafeX, placeInside ? projected.cx : projected.minX - diagClearance)),
          y: Math.max(topSafeY, Math.min(bottomSafeY, projected.cy)),
        };
      })()
    : null;

  const groupRotateBtnPos = groupProjected
    ? pickClearHandlePos(
        [
          { x: groupProjected.maxX + diagClearance, y: groupProjected.minY - diagClearance },
          { x: groupProjected.minX - diagClearance, y: groupProjected.minY - diagClearance },
          { x: groupProjected.cx, y: groupProjected.minY - minPinClearance },
        ],
        [
          { x: groupProjected.minX, y: groupProjected.minY },
          { x: groupProjected.maxX, y: groupProjected.minY },
          { x: groupProjected.maxX, y: groupProjected.maxY },
          { x: groupProjected.minX, y: groupProjected.maxY },
        ],
        minPinClearance,
      )
    : null;

  const groupScaleBtnPos = groupProjected
    ? pickClearHandlePos(
        [
          { x: groupProjected.maxX + diagClearance, y: groupProjected.maxY + diagClearance },
          { x: groupProjected.minX - diagClearance, y: groupProjected.maxY + diagClearance },
          { x: groupProjected.cx, y: groupProjected.maxY + minPinClearance },
        ],
        [
          { x: groupProjected.minX, y: groupProjected.minY },
          { x: groupProjected.maxX, y: groupProjected.minY },
          { x: groupProjected.maxX, y: groupProjected.maxY },
          { x: groupProjected.minX, y: groupProjected.maxY },
          ...(groupRotateBtnPos ? [groupRotateBtnPos] : []),
        ],
        minPinClearance,
      )
    : null;

  return (
    <>
    <div
      ref={containerRef}
      style={boundsStyle}
      className={`pointer-events-none absolute z-[25] select-none ${
        isSplitMode ? 'overflow-hidden' : ''
      } ${boundsClassName}`}
    >
      {/* Dedicated Canvas Pan grab surface when Hand Pan Mode is active */}
      {panMode && !pickMode && (
        <div
          aria-label="Pan canvas area"
          className="pointer-events-auto absolute inset-0 z-[35] cursor-grab touch-none active:cursor-grabbing"
        />
      )}

      {/* Mobile Select Mode Canvas Layer: Tap shapes to toggle OR drag selection box */}
      {pickMode && (
        <>
          <div
            role="region"
            aria-label="Tap shapes or drag a box to select multiple"
            className="pointer-events-auto absolute inset-0 z-[29] cursor-crosshair touch-none"
            onPointerDown={(e) => {
              e.stopPropagation();
              const rect = containerRef.current?.getBoundingClientRect();
              if (!rect) return;
              (e.currentTarget as HTMLElement)?.setPointerCapture?.(e.pointerId);
              const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
              const next: MarqueeState = {
                start: pt,
                current: pt,
                moved: false,
                pointerId: e.pointerId,
                hitIds: [],
              };
              marqueeRef.current = next;
              setMarquee(next);
            }}
            onPointerMove={(e) => {
              const cur = marqueeRef.current;
              const rect = containerRef.current?.getBoundingClientRect();
              if (!cur || cur.pointerId !== e.pointerId || !rect) return;
              e.stopPropagation();
              const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
              const moved = cur.moved || Math.hypot(pt.x - cur.start.x, pt.y - cur.start.y) >= 6;
              let hitIds: string[] = [];
              if (moved) {
                const box = {
                  x1: Math.min(cur.start.x, pt.x),
                  y1: Math.min(cur.start.y, pt.y),
                  x2: Math.max(cur.start.x, pt.x),
                  y2: Math.max(cur.start.y, pt.y),
                };
                hitIds = shapes
                  .filter((s) => s.visible && !s.locked)
                  .filter((s) => {
                    const localPts =
                      s.type === 'outline' && s.outlinePoints && s.outlinePoints.length >= 3
                        ? getOutlineCenteredLocalPoints(s.outlinePoints)
                        : CORNER_KEYS.map((k) => getShapeLocalCorners(s)[k]);
                    const screenPoly = localPts.map((lp) => localToScreen(lp, s, camera, rect.width, rect.height));
                    return polygonOverlapsRect(screenPoly, box);
                  })
                  .map((s) => s.id);
              }
              const next: MarqueeState = { ...cur, current: pt, moved, hitIds };
              marqueeRef.current = next;
              setMarquee(next);
            }}
            onPointerUp={(e) => {
              const cur = marqueeRef.current;
              const rect = containerRef.current?.getBoundingClientRect();
              if (!cur || cur.pointerId !== e.pointerId) return;
              e.stopPropagation();
              marqueeRef.current = null;
              setMarquee(null);

              if (!cur.moved && rect) {
                const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
                const hit = sortedShapesDesc
                  .filter((s) => s.visible && !s.locked)
                  .find((s) => {
                    const localPts =
                      s.type === 'outline' && s.outlinePoints && s.outlinePoints.length >= 3
                        ? getOutlineCenteredLocalPoints(s.outlinePoints)
                        : CORNER_KEYS.map((k) => getShapeLocalCorners(s)[k]);
                    const screenPoly = localPts.map((lp) => localToScreen(lp, s, camera, rect.width, rect.height));
                    return pointInPolygon(pt, screenPoly);
                  });
                if (hit) {
                  toggleSelectShapeId(hit.id);
                  try {
                    navigator.vibrate?.(8);
                  } catch {
                    // ignore
                  }
                }
              } else if (cur.hitIds.length > 0) {
                const base = selectedIds.length > 0 ? selectedIds : selectedShapeId ? [selectedShapeId] : [];
                const merged = Array.from(new Set([...base, ...cur.hitIds]));
                setSelectedIds(merged);
                if (merged.length > 0) onSelectShape(merged[merged.length - 1]);
                try {
                  navigator.vibrate?.(10);
                } catch {
                  // ignore
                }
              }
            }}
            onPointerCancel={() => {
              marqueeRef.current = null;
              setMarquee(null);
            }}
          />

          {/* Live highlight outlines for selected shapes & drag-box preview */}
          <svg className="pointer-events-none absolute inset-0 z-[28] h-full w-full">
            {shapes
              .filter((s) => s.visible && !s.locked)
              .map((s) => {
                const isSel = selectedIdSet.has(s.id);
                const isPreview = Boolean(marquee?.hitIds.includes(s.id));
                if (!isSel && !isPreview) return null;
                const localPts =
                  s.type === 'outline' && s.outlinePoints && s.outlinePoints.length >= 3
                    ? getOutlineCenteredLocalPoints(s.outlinePoints)
                    : CORNER_KEYS.map((k) => getShapeLocalCorners(s)[k]);
                const ptsStr = localPts
                  .map((lp) => {
                    const sp = localToScreen(lp, s, camera, size.w, size.h);
                    return `${sp.x.toFixed(1)},${sp.y.toFixed(1)}`;
                  })
                  .join(' ');
                return (
                  <polygon
                    key={s.id}
                    points={ptsStr}
                    fill={isPreview ? 'rgba(139,124,246,0.22)' : 'rgba(104,85,214,0.14)'}
                    stroke={isPreview ? '#C4B5FD' : '#8B7CF6'}
                    strokeWidth={isPreview ? '2.5' : '2'}
                    strokeLinejoin="round"
                  />
                );
              })}

            {marquee?.moved && (
              <rect
                x={Math.min(marquee.start.x, marquee.current.x)}
                y={Math.min(marquee.start.y, marquee.current.y)}
                width={Math.abs(marquee.current.x - marquee.start.x)}
                height={Math.abs(marquee.current.y - marquee.start.y)}
                rx="6"
                fill="rgba(104,85,214,0.18)"
                stroke="#8B7CF6"
                strokeWidth="2"
                strokeDasharray="6 4"
              />
            )}
          </svg>
        </>
      )}

      {/* Layers button + dropdown are rendered in the unified top HUD row outside boundsStyle */}

      {/* Live precision crosshair guides when dragging pins */}
      {dragGuidePos && settings.showCrosshairOnDrag !== false && (
        <div className="pointer-events-none absolute inset-0 z-20">
          <div
            style={{ top: dragGuidePos.y }}
            className="absolute inset-x-0 h-px border-t border-dashed border-[#34D399]/75"
          />
          <div
            style={{ left: dragGuidePos.x }}
            className="absolute inset-y-0 w-px border-l border-dashed border-[#34D399]/75"
          />
        </div>
      )}

      {/* Magnetic Corner Snap Lock Halo & Expanding Pulse Ripple */}
      {snapLock && (
        <svg className="pointer-events-none absolute inset-0 z-40 h-full w-full">
          {snapLock.kind === 'corner' ? (
            <g>
              <circle
                cx={snapLock.x}
                cy={snapLock.y}
                r="20"
                fill="rgba(52,211,153,0.16)"
                stroke="#34D399"
                strokeWidth="2"
              />
              <circle
                cx={snapLock.x}
                cy={snapLock.y}
                r="5"
                fill="#FFFFFF"
                stroke="#34D399"
                strokeWidth="2"
              />
            </g>
          ) : (
            <g>
              {snapLock.axisX !== undefined && (
                <line
                  x1={snapLock.axisX}
                  y1={0}
                  x2={snapLock.axisX}
                  y2={size.h}
                  stroke="#34D399"
                  strokeWidth="1.75"
                  strokeDasharray="6 4"
                />
              )}
              {snapLock.axisY !== undefined && (
                <line
                  x1={0}
                  y1={snapLock.axisY}
                  x2={size.w}
                  y2={snapLock.axisY}
                  stroke="#34D399"
                  strokeWidth="1.75"
                  strokeDasharray="6 4"
                />
              )}
              {snapLock.refX && (
                <circle
                  cx={snapLock.refX.x}
                  cy={snapLock.refX.y}
                  r="6"
                  fill="rgba(52,211,153,0.28)"
                  stroke="#34D399"
                  strokeWidth="2"
                />
              )}
              {snapLock.refY && (
                <circle
                  cx={snapLock.refY.x}
                  cy={snapLock.refY.y}
                  r="6"
                  fill="rgba(52,211,153,0.28)"
                  stroke="#34D399"
                  strokeWidth="2"
                />
              )}
              <circle
                cx={snapLock.x}
                cy={snapLock.y}
                r="5"
                fill="#FFFFFF"
                stroke="#34D399"
                strokeWidth="2"
              />
            </g>
          )}
        </svg>
      )}
      {snapLock?.kind === 'corner' && (
        <span
          key={`${Math.round(snapLock.x)}_${Math.round(snapLock.y)}`}
          aria-hidden="true"
          style={{ left: snapLock.x, top: snapLock.y }}
          className="lumen-snap-pulse pointer-events-none absolute z-40 h-9 w-9 rounded-full border-2 border-[#34D399]"
        />
      )}
      {popPulse && (
        <span
          key={popPulse.key}
          aria-hidden="true"
          style={{ left: popPulse.x - 36, top: popPulse.y - 36 }}
          className="lumen-shape-pop pointer-events-none absolute z-40 h-[72px] w-[72px] rounded-2xl border-2 border-[#9d7bfa] bg-[#9d7bfa]/10"
        />
      )}

      {/* Live drag feedback readout (positioned below unified top HUD bar so it never overlaps) */}
      {dragInfo && (
        <div
          className={`pointer-events-none absolute left-1/2 z-40 -translate-x-1/2 rounded-full border bg-[#161424]/92 px-3 py-1 text-xs font-semibold text-white shadow-lg ${
            topToolsHidden ? 'top-4' : 'top-[62px]'
          } ${
            snapLock ? 'border-[#34D399]/75 text-[#34D399]' : 'border-[#8B7CF6]/50'
          }`}
        >
          {dragInfo}
        </div>
      )}

      {/* Group Selection Bounding Box + Move / Rotate / Scale All Selected Shapes (e.g. entire Box folder) */}
      {!pickMode && groupProjected && (
        <>
          <svg className="pointer-events-none absolute inset-0 h-full w-full">
            {groupProjected.outlines.map((o) => (
              <polygon
                key={o.id}
                points={o.ptsStr}
                fill="rgba(52,211,153,0.10)"
                stroke="#34D399"
                strokeWidth="2"
                strokeLinejoin="round"
              />
            ))}
            <rect
              data-interactive-handle="true"
              x={groupProjected.minX - 6}
              y={groupProjected.minY - 6}
              width={Math.max(12, groupProjected.maxX - groupProjected.minX + 12)}
              height={Math.max(12, groupProjected.maxY - groupProjected.minY + 12)}
              rx="10"
              fill="rgba(139,124,246,0.05)"
              stroke="#8B7CF6"
              strokeWidth="2"
              strokeDasharray="6 4"
              style={{ pointerEvents: 'all' }}
              className="pointer-events-auto cursor-move touch-none"
              onPointerDown={(e) => {
                e.stopPropagation();
                (e.currentTarget as SVGElement)?.setPointerCapture?.(e.pointerId);
                const rect = containerRef.current?.getBoundingClientRect();
                if (!rect) return;
                const worldStart = screenToWorldZ0(e.clientX - rect.left, e.clientY - rect.top, camera, rect.width, rect.height);
                didRecordDragRef.current = false;
                dragRef.current = {
                  kind: 'group_move',
                  startWorld: { x: worldStart.x, y: worldStart.y },
                  items: groupProjected.shapes.map((s) => ({
                    id: s.id,
                    basePos: { ...s.position },
                  })),
                };
              }}
            />
          </svg>

          {/* Group Center Move Handle */}
          <button
            type="button"
            data-interactive-handle="true"
            aria-label={`Drag to move ${groupProjected.shapes.length} selected shapes`}
            title={`Move all ${groupProjected.shapes.length} selected shapes`}
            onPointerDown={(e) => {
              e.stopPropagation();
              (e.currentTarget as HTMLElement)?.setPointerCapture?.(e.pointerId);
              const rect = containerRef.current?.getBoundingClientRect();
              if (!rect) return;
              const worldStart = screenToWorldZ0(e.clientX - rect.left, e.clientY - rect.top, camera, rect.width, rect.height);
              didRecordDragRef.current = false;
              dragRef.current = {
                kind: 'group_move',
                startWorld: { x: worldStart.x, y: worldStart.y },
                items: groupProjected.shapes.map((s) => ({
                  id: s.id,
                  basePos: { ...s.position },
                })),
              };
            }}
            style={{
              left: Math.max(minSafeX, Math.min(maxSafeX, groupProjected.cx)),
              top: Math.max(topSafeY, Math.min(bottomSafeY, groupProjected.cy)),
              transform: 'translate(-50%, -50%)',
            }}
            className="pointer-events-auto absolute z-30 flex h-12 w-12 cursor-move touch-none items-center justify-center rounded-full border-2 border-white bg-[#6855D6] text-white shadow-2xl shadow-[#6855D6]/40 transition-transform hover:scale-105 active:scale-95"
          >
            <Move className="h-5 w-5" />
          </button>

          {/* Group Top-Right Rotate Handle */}
          {groupRotateBtnPos && (
            <button
              type="button"
              data-interactive-handle="true"
              aria-label="Drag to rotate all selected shapes"
              title="Rotate group"
              onPointerDown={(e) => {
                e.stopPropagation();
                (e.currentTarget as HTMLElement)?.setPointerCapture?.(e.pointerId);
                const rect = containerRef.current?.getBoundingClientRect();
                if (!rect) return;
                const sx = e.clientX - rect.left;
                const sy = e.clientY - rect.top;
                didRecordDragRef.current = false;
                dragRef.current = {
                  kind: 'group_rotate',
                  center: { x: groupProjected.cx, y: groupProjected.cy },
                  worldCenter: groupProjected.worldCenter,
                  startAngle: Math.atan2(sy - groupProjected.cy, sx - groupProjected.cx),
                  items: groupProjected.shapes.map((s) => ({
                    id: s.id,
                    basePos: { ...s.position },
                    baseRot: { ...s.rotation },
                  })),
                };
              }}
              style={{
                left: groupRotateBtnPos.x,
                top: groupRotateBtnPos.y,
                transform: 'translate(-50%, -50%)',
              }}
              className="pointer-events-auto absolute z-30 flex h-11 w-11 cursor-grab touch-none items-center justify-center rounded-full bg-[#8B7CF6] text-white shadow-xl shadow-[#8B7CF6]/30 transition-transform hover:scale-105 active:cursor-grabbing"
            >
              <RotateCw className="h-5 w-5" />
            </button>
          )}

          {/* Group Bottom-Right Scale Handle */}
          {groupScaleBtnPos && (
            <button
              type="button"
              data-interactive-handle="true"
              aria-label="Drag to scale all selected shapes"
              title="Scale group"
              onPointerDown={(e) => {
                e.stopPropagation();
                (e.currentTarget as HTMLElement)?.setPointerCapture?.(e.pointerId);
                const rect = containerRef.current?.getBoundingClientRect();
                if (!rect) return;
                const sx = e.clientX - rect.left;
                const sy = e.clientY - rect.top;
                didRecordDragRef.current = false;
                dragRef.current = {
                  kind: 'group_scale',
                  center: { x: groupProjected.cx, y: groupProjected.cy },
                  worldCenter: groupProjected.worldCenter,
                  startDist: Math.max(12, Math.hypot(sx - groupProjected.cx, sy - groupProjected.cy)),
                  items: groupProjected.shapes.map((s) => ({
                    id: s.id,
                    is3D: s.type === 'cube' || s.type === 'box',
                    basePos: { ...s.position },
                    baseScale: { ...s.scale },
                  })),
                };
              }}
              style={{
                left: groupScaleBtnPos.x,
                top: groupScaleBtnPos.y,
                transform: 'translate(-50%, -50%)',
              }}
              className="pointer-events-auto absolute z-30 flex h-11 w-11 cursor-grab touch-none items-center justify-center rounded-full bg-[#8B7CF6] text-white shadow-xl shadow-[#8B7CF6]/30 transition-transform hover:scale-105 active:cursor-grabbing"
            >
              <MoveDiagonal2 className="h-5 w-5" />
            </button>
          )}
        </>
      )}

      {/* Selected Shape Direct SVG Outline + Body Drag Area */}
      {!pickMode && !groupProjected && projected && selectedShape && (
        <>
          <svg className="pointer-events-none absolute inset-0 h-full w-full">
            {/* Grid Snap alignment cross lines through shape center */}
            {mappingStyle === 'grid' && (
              <g
                stroke="#34D399"
                strokeOpacity={settings.gridOpacity ?? 0.4}
                strokeWidth="1"
                strokeDasharray="4 4"
              >
                <line x1={projected.cx} y1={Math.max(0, projected.minY - 28)} x2={projected.cx} y2={Math.min(size.h, projected.maxY + 28)} />
                <line x1={Math.max(0, projected.minX - 28)} y1={projected.cy} x2={Math.min(size.w, projected.maxX + 28)} y2={projected.cy} />
              </g>
            )}
            {/* Click-and-drag shape polygon / curved Bezier body to move it directly */}
            {projected.isQuad && selectedShape.edgeCurves && Object.keys(selectedShape.edgeCurves).length > 0 ? (() => {
              const c = getShapeLocalCorners(selectedShape);
              const ec = selectedShape.edgeCurves;
              const edgeSeg = (a: Vec2, b: Vec2, curve?: { c1: Vec2; c2: Vec2 }) => {
                const sb = localToScreen(b, selectedShape, camera, size.w, size.h);
                if (!curve) return `L ${sb.x.toFixed(1)} ${sb.y.toFixed(1)}`;
                const sc1 = localToScreen(
                  { x: a.x + (b.x - a.x) / 3 + curve.c1.x, y: a.y + (b.y - a.y) / 3 + curve.c1.y },
                  selectedShape,
                  camera,
                  size.w,
                  size.h,
                );
                const sc2 = localToScreen(
                  { x: a.x + ((b.x - a.x) * 2) / 3 + curve.c2.x, y: a.y + ((b.y - a.y) * 2) / 3 + curve.c2.y },
                  selectedShape,
                  camera,
                  size.w,
                  size.h,
                );
                return `C ${sc1.x.toFixed(1)} ${sc1.y.toFixed(1)}, ${sc2.x.toFixed(1)} ${sc2.y.toFixed(1)}, ${sb.x.toFixed(1)} ${sb.y.toFixed(1)}`;
              };
              const stl = localToScreen(c.tl, selectedShape, camera, size.w, size.h);
              const d = [
                `M ${stl.x.toFixed(1)} ${stl.y.toFixed(1)}`,
                edgeSeg(c.tl, c.tr, ec.top),
                edgeSeg(c.tr, c.br, ec.right),
                edgeSeg(c.br, c.bl, ec.bottom ? { c1: ec.bottom.c2, c2: ec.bottom.c1 } : undefined),
                edgeSeg(c.bl, c.tl, ec.left ? { c1: ec.left.c2, c2: ec.left.c1 } : undefined),
                'Z',
              ].join(' ');
              return (
                <path
                  data-interactive-handle="true"
                  d={d}
                  fill="rgba(139,124,246,0.06)"
                  stroke={settings.selectionBorderColor ?? '#FFFFFF'}
                  strokeOpacity="0.85"
                  strokeWidth="2"
                  style={{ pointerEvents: 'all' }}
                  className="pointer-events-auto cursor-move touch-none"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    (e.currentTarget as SVGElement)?.setPointerCapture?.(e.pointerId);
                    const rect = containerRef.current?.getBoundingClientRect();
                    if (!rect) return;
                    const worldStart = screenToWorldZ0(e.clientX - rect.left, e.clientY - rect.top, camera, rect.width, rect.height);
                    shapePointerDownPosRef.current = { x: e.clientX, y: e.clientY };
                    didRecordDragRef.current = false;
                    dragRef.current = {
                      kind: 'move',
                      startWorld: { x: worldStart.x, y: worldStart.y },
                      basePos: { x: selectedShape.position.x, y: selectedShape.position.y },
                    };
                  }}
                  onPointerUp={(e) => {
                    if (shapePointerDownPosRef.current) {
                      const dist = Math.hypot(
                        e.clientX - shapePointerDownPosRef.current.x,
                        e.clientY - shapePointerDownPosRef.current.y,
                      );
                      shapePointerDownPosRef.current = null;
                      if (!didRecordDragRef.current && dist < 8) {
                        setEditorCollapsed((prev) => !prev);
                      }
                    }
                  }}
                />
              );
            })() : (
              <polygon
                data-interactive-handle="true"
                points={polyStr}
                fill="rgba(139,124,246,0.06)"
                stroke={settings.selectionBorderColor ?? '#FFFFFF'}
                strokeOpacity="0.85"
                strokeWidth="2"
                style={{ pointerEvents: 'all' }}
                className="pointer-events-auto cursor-move touch-none"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  (e.currentTarget as SVGElement)?.setPointerCapture?.(e.pointerId);
                  const rect = containerRef.current?.getBoundingClientRect();
                  if (!rect) return;
                  const worldStart = screenToWorldZ0(e.clientX - rect.left, e.clientY - rect.top, camera, rect.width, rect.height);
                  shapePointerDownPosRef.current = { x: e.clientX, y: e.clientY };
                  didRecordDragRef.current = false;
                  dragRef.current = {
                    kind: 'move',
                    startWorld: { x: worldStart.x, y: worldStart.y },
                    basePos: { x: selectedShape.position.x, y: selectedShape.position.y },
                  };
                }}
                onPointerUp={(e) => {
                  if (shapePointerDownPosRef.current) {
                    const dist = Math.hypot(
                      e.clientX - shapePointerDownPosRef.current.x,
                      e.clientY - shapePointerDownPosRef.current.y,
                    );
                    shapePointerDownPosRef.current = null;
                    if (!didRecordDragRef.current && dist < 8) {
                      setEditorCollapsed((prev) => !prev);
                    }
                  }
                }}
              />
            )}
          </svg>

          {/* Direct Draggable Corner Pins (Quad Shapes) */}
          {projected.isQuad &&
            CORNER_KEYS.map((key, idx) => {
              const p = projected.pts[idx];
              const pinBorderColor = settings.pinHandleColor ?? '#FFFFFF';
              const handleShape = settings.pinHandleShape ?? 'circle';
              return (
                <button
                  key={key}
                  type="button"
                  data-interactive-handle="true"
                  aria-label={`Drag ${key.toUpperCase()} corner pin`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    const rect = containerRef.current?.getBoundingClientRect();
                    const sx = rect ? e.clientX - rect.left : p.x;
                    const sy = rect ? e.clientY - rect.top : p.y;
                    const now = performance.now();
                    if (lastCornerPinTapRef.current.key === key && now - lastCornerPinTapRef.current.at < 300) {
                      lastCornerPinTapRef.current = { key: '', at: 0 };
                      window.clearTimeout(cornerLongPressRef.current);
                      onUpdateShape(
                        selectedShape.id,
                        {
                          cornerWarp: {
                            tl: { x: 0, y: 0 },
                            tr: { x: 0, y: 0 },
                            br: { x: 0, y: 0 },
                            bl: { x: 0, y: 0 },
                          },
                        },
                        true,
                      );
                      setPopPulse({ x: p.x, y: p.y, key: Date.now() });
                      window.clearTimeout(popPulseTimerRef.current);
                      popPulseTimerRef.current = window.setTimeout(() => setPopPulse(null), 320);
                      setDragInfo('Corners reset');
                      window.setTimeout(() => setDragInfo((prev) => (prev === 'Corners reset' ? null : prev)), 900);
                      return;
                    }
                    lastCornerPinTapRef.current = { key, at: now };
                    (e.currentTarget as HTMLElement)?.setPointerCapture?.(e.pointerId);
                    didRecordDragRef.current = false;
                    const startOffset = { ...selectedShape.cornerWarp[key] };
                    dragRef.current = { kind: 'corner', key, startScreen: { x: sx, y: sy }, startOffset, fineMode: false };
                    window.clearTimeout(cornerLongPressRef.current);
                    cornerLongPressRef.current = window.setTimeout(() => {
                      const cur = dragRef.current;
                      if (cur && cur.kind === 'corner' && cur.key === key && !cur.fineMode) {
                        cur.fineMode = true;
                        cur.fineAnchorScreen = { x: sx, y: sy };
                        cur.fineAnchorOffset = { ...selectedShape.cornerWarp[key] };
                        setSnapLock({ kind: 'corner', x: p.x, y: p.y });
                        setDragInfo(`Fine ${key.toUpperCase()}`);
                        try {
                          navigator.vibrate?.(12);
                        } catch {
                          // Ignore unsupported vibration API
                        }
                      }
                    }, 320);
                  }}
                  style={{
                    left: p.x,
                    top: p.y,
                    transform:
                      handleShape === 'diamond'
                        ? 'translate(-50%, -50%) rotate(45deg)'
                        : 'translate(-50%, -50%)',
                    borderColor: pinBorderColor,
                  }}
                  className={`pointer-events-auto absolute z-30 flex cursor-grab touch-none items-center justify-center border-2 bg-transparent shadow-lg active:cursor-grabbing active:bg-[#34D399]/25 ${
                    handleShape === 'circle' ? 'rounded-full' : 'rounded-md'
                  } ${pinDim}`}
                />
              );
            })}

          {/* Direct Draggable Polygon Vertices (Outline Shapes) */}
          {projected.isOutline &&
            projected.pts.map((p, idx) => {
              const isSel = selectedVertexIdx === idx;
              return (
                <React.Fragment key={idx}>
                  <button
                    type="button"
                    aria-label={`Drag polygon point ${idx + 1}`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedVertexIdx(idx);
                      dragRef.current = { kind: 'vertex', index: idx };
                    }}
                    style={{ left: p.x, top: p.y, transform: 'translate(-50%, -50%)' }}
                    className={`pointer-events-auto absolute z-30 flex cursor-grab touch-none items-center justify-center rounded-full border-2 transition-transform active:cursor-grabbing ${
                      isSel
                        ? 'h-9 w-9 border-[#8B7CF6] bg-[#8B7CF6]/45 scale-110'
                        : 'h-8 w-8 border-white bg-[#161424]/70 hover:scale-110'
                    }`}
                  />
                  {isSel && (selectedShape.outlinePoints?.length ?? 0) > 3 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteVertex(idx);
                      }}
                      aria-label="Delete selected point"
                      style={{
                        left: Math.max(24, Math.min(size.w - 24, p.x + (p.x > size.w - 54 ? -28 : 28))),
                        top: Math.max(topSafeY - 12, Math.min(bottomSafeY, p.y - 26)),
                        transform: 'translate(-50%, -50%)',
                      }}
                      className="pointer-events-auto absolute z-30 flex h-8 w-8 items-center justify-center rounded-xl bg-[#ef4444] text-white shadow-xl hover:bg-[#dc2626]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </React.Fragment>
              );
            })}

          {/* Edge Midpoint "+" Buttons (Point Mode) */}
          {activeTool === 'point' &&
            !projected.is3D &&
            projected.pts.map((p, idx) => {
              const next = projected.pts[(idx + 1) % projected.pts.length];
              const mx = (p.x + next.x) * 0.5;
              const my = (p.y + next.y) * 0.5;
              return (
                <button
                  key={`mid_${idx}`}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleInsertPoint(idx);
                  }}
                  aria-label={`Add point on edge ${idx + 1}`}
                  style={{ left: mx, top: my, transform: 'translate(-50%, -50%)' }}
                  className="pointer-events-auto absolute z-30 flex h-7 w-7 items-center justify-center rounded-lg border border-[#8B7CF6]/40 bg-white/95 text-[#161424] shadow-lg transition-transform hover:scale-110"
                >
                  <Plus className="h-4 w-4 stroke-[2.6]" />
                </button>
              );
            })}

          {/* TRUE Per-Edge Cubic Bezier Curve Handles (Bend Mode — exact match to video!) */}
          {activeTool === 'bend' &&
            projected.isQuad &&
            (() => {
              const c = getShapeLocalCorners(selectedShape);
              const edgeDefs: Array<{
                key: keyof EdgeCurves;
                a: Vec2;
                b: Vec2;
                outward: Vec2;
              }> = [
                { key: 'top', a: c.tl, b: c.tr, outward: { x: 0, y: 0.22 } },
                { key: 'right', a: c.tr, b: c.br, outward: { x: 0.22, y: 0 } },
                { key: 'bottom', a: c.bl, b: c.br, outward: { x: 0, y: -0.22 } },
                { key: 'left', a: c.tl, b: c.bl, outward: { x: -0.22, y: 0 } },
              ];
              return (
                <>
                  {/* Render smooth SVG Bezier paths & tangent guide lines */}
                  <svg className="pointer-events-none absolute inset-0 h-full w-full">
                    {edgeDefs.map(({ key, a, b }) => {
                      const curve = selectedShape.edgeCurves?.[key];
                      if (!curve) return null;
                      const sa = localToScreen(a, selectedShape, camera, size.w, size.h);
                      const sb = localToScreen(b, selectedShape, camera, size.w, size.h);
                      const sc1 = localToScreen(
                        { x: a.x + (b.x - a.x) / 3 + curve.c1.x, y: a.y + (b.y - a.y) / 3 + curve.c1.y },
                        selectedShape,
                        camera,
                        size.w,
                        size.h,
                      );
                      const sc2 = localToScreen(
                        { x: a.x + ((b.x - a.x) * 2) / 3 + curve.c2.x, y: a.y + ((b.y - a.y) * 2) / 3 + curve.c2.y },
                        selectedShape,
                        camera,
                        size.w,
                        size.h,
                      );
                      const d = `M ${sa.x.toFixed(1)} ${sa.y.toFixed(1)} C ${sc1.x.toFixed(1)} ${sc1.y.toFixed(1)}, ${sc2.x.toFixed(1)} ${sc2.y.toFixed(1)}, ${sb.x.toFixed(1)} ${sb.y.toFixed(1)}`;
                      return (
                        <g key={key}>
                          <line x1={sa.x} y1={sa.y} x2={sc1.x} y2={sc1.y} stroke="#8B7CF6" strokeWidth="1.8" strokeDasharray="4 3" />
                          <line x1={sb.x} y1={sb.y} x2={sc2.x} y2={sc2.y} stroke="#8B7CF6" strokeWidth="1.8" strokeDasharray="4 3" />
                          <path d={d} fill="none" stroke="#34D399" strokeWidth="2.5" />
                        </g>
                      );
                    })}
                  </svg>

                  {/* Per-edge "+" activator buttons OR draggable square Bezier tangent handles */}
                  {edgeDefs.map(({ key, a, b }) => {
                    const curve = selectedShape.edgeCurves?.[key];
                    if (!curve) {
                      const mid = localToScreen(
                        { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 },
                        selectedShape,
                        camera,
                        size.w,
                        size.h,
                      );
                      return (
                        <button
                          key={`bend_add_${key}`}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateShape(
                              selectedShape.id,
                              {
                                edgeCurves: {
                                  ...(selectedShape.edgeCurves ?? {}),
                                  [key]: { c1: { x: 0, y: 0 }, c2: { x: 0, y: 0 } },
                                },
                              },
                              true,
                            );
                          }}
                          aria-label={`Bend ${key} edge`}
                          style={{ left: mid.x, top: mid.y, transform: 'translate(-50%, -50%)' }}
                          className="pointer-events-auto absolute z-30 flex h-8 w-8 items-center justify-center rounded-lg border border-[#8B7CF6] bg-white/95 text-[#161424] shadow-xl transition-transform hover:scale-110"
                        >
                          <Plus className="h-4 w-4 stroke-[2.8]" />
                        </button>
                      );
                    }

                    const handles: Array<{ which: 'c1' | 'c2'; pt: Vec2 }> = [
                      {
                        which: 'c1',
                        pt: localToScreen(
                          { x: a.x + (b.x - a.x) / 3 + curve.c1.x, y: a.y + (b.y - a.y) / 3 + curve.c1.y },
                          selectedShape,
                          camera,
                          size.w,
                          size.h,
                        ),
                      },
                      {
                        which: 'c2',
                        pt: localToScreen(
                          { x: a.x + ((b.x - a.x) * 2) / 3 + curve.c2.x, y: a.y + ((b.y - a.y) * 2) / 3 + curve.c2.y },
                          selectedShape,
                          camera,
                          size.w,
                          size.h,
                        ),
                      },
                    ];

                    return handles.map(({ which, pt }) => {
                      const isSel = selectedCurveHandle?.edge === key && selectedCurveHandle.which === which;
                      return (
                        <React.Fragment key={`${key}_${which}`}>
                          <button
                            type="button"
                            aria-label={`Drag ${key} curve handle ${which}`}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              setSelectedCurveHandle({ edge: key, which });
                              dragRef.current = { kind: 'bezier', edge: key, which };
                            }}
                            style={{ left: pt.x, top: pt.y, transform: 'translate(-50%, -50%)' }}
                            className={`pointer-events-auto absolute z-30 flex h-7 w-7 cursor-grab touch-none items-center justify-center rounded-md border-2 shadow-lg transition-transform active:cursor-grabbing ${
                              isSel
                                ? 'scale-110 border-white bg-[#8B7CF6]'
                                : 'border-white bg-[#161424]/85 hover:border-[#34D399]'
                            }`}
                          />
                          {isSel && (
                            <button
                              type="button"
                              aria-label={`Straighten ${key} edge`}
                              onClick={(e) => {
                                e.stopPropagation();
                                const nextCurves = { ...(selectedShape.edgeCurves ?? {}) };
                                delete nextCurves[key];
                                onUpdateShape(
                                  selectedShape.id,
                                  { edgeCurves: Object.keys(nextCurves).length > 0 ? nextCurves : undefined },
                                  true,
                                );
                                setSelectedCurveHandle(null);
                              }}
                              style={{
                                left: Math.max(24, Math.min(size.w - 24, pt.x + (pt.x > size.w - 52 ? -26 : 26))),
                                top: Math.max(topSafeY - 12, Math.min(bottomSafeY, pt.y - 24)),
                                transform: 'translate(-50%, -50%)',
                              }}
                              className="pointer-events-auto absolute z-30 flex h-7 w-7 items-center justify-center rounded-lg bg-[#ef4444] text-white shadow-xl hover:bg-[#dc2626]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </React.Fragment>
                      );
                    });
                  })}
                </>
              );
            })()}

          {/* Floating 4-Way Move Cross Handle (easy drag-to-move, highlighted in Grid Snap mode) */}
          {moveBtnPos && (
            <button
              type="button"
              data-interactive-handle="true"
              aria-label="Drag cross handle to move shape"
              title="Drag to move shape"
              onPointerDown={(e) => {
                e.stopPropagation();
                (e.currentTarget as HTMLElement)?.setPointerCapture?.(e.pointerId);
                const rect = containerRef.current?.getBoundingClientRect();
                if (!rect) return;
                const worldStart = screenToWorldZ0(e.clientX - rect.left, e.clientY - rect.top, camera, rect.width, rect.height);
                shapePointerDownPosRef.current = { x: e.clientX, y: e.clientY };
                didRecordDragRef.current = false;
                dragRef.current = {
                  kind: 'move',
                  startWorld: { x: worldStart.x, y: worldStart.y },
                  basePos: { x: selectedShape.position.x, y: selectedShape.position.y },
                };
              }}
              onPointerUp={(e) => {
                if (shapePointerDownPosRef.current) {
                  const dist = Math.hypot(
                    e.clientX - shapePointerDownPosRef.current.x,
                    e.clientY - shapePointerDownPosRef.current.y,
                  );
                  shapePointerDownPosRef.current = null;
                  if (!didRecordDragRef.current && dist < 8) {
                    setEditorCollapsed((prev) => !prev);
                  }
                }
              }}
              style={{ left: moveBtnPos.x, top: moveBtnPos.y, transform: 'translate(-50%, -50%)' }}
              className={`pointer-events-auto absolute z-30 flex h-11 w-11 cursor-move touch-none items-center justify-center rounded-full border shadow-xl transition-transform hover:scale-105 active:scale-95 ${
                mappingStyle === 'grid'
                  ? 'border-[#34D399] bg-[#1e1b2e]/95 text-[#34D399] shadow-[#34D399]/25'
                  : 'border-white/30 bg-[#242136]/90 text-white hover:border-[#34D399]'
              }`}
            >
              <Move className="h-5 w-5" />
            </button>
          )}

          {/* Floating Purple Rotate Button */}
          {rotateBtnPos && (
            <button
              type="button"
              data-interactive-handle="true"
              aria-label="Drag to rotate shape"
              onPointerDown={(e) => {
                e.stopPropagation();
                (e.currentTarget as HTMLElement)?.setPointerCapture?.(e.pointerId);
                const rect = containerRef.current?.getBoundingClientRect();
                if (!rect) return;
                const sx = e.clientX - rect.left;
                const sy = e.clientY - rect.top;
                didRecordDragRef.current = false;
                dragRef.current = {
                  kind: 'rotate',
                  center: { x: projected.cx, y: projected.cy },
                  startAngle: Math.atan2(sy - projected.cy, sx - projected.cx),
                  baseRotZ: selectedShape.rotation.z,
                };
              }}
              style={{ left: rotateBtnPos.x, top: rotateBtnPos.y, transform: 'translate(-50%, -50%)' }}
              className="pointer-events-auto absolute z-30 flex h-11 w-11 cursor-grab touch-none items-center justify-center rounded-full bg-[#8B7CF6] text-white shadow-xl shadow-[#8B7CF6]/30 transition-transform hover:scale-105 active:cursor-grabbing"
            >
              <RotateCw className="h-5 w-5" />
            </button>
          )}

          {/* Floating Purple Scale Button */}
          {scaleBtnPos && (
            <button
              type="button"
              data-interactive-handle="true"
              aria-label="Drag to scale shape"
              onPointerDown={(e) => {
                e.stopPropagation();
                (e.currentTarget as HTMLElement)?.setPointerCapture?.(e.pointerId);
                const rect = containerRef.current?.getBoundingClientRect();
                if (!rect) return;
                const sx = e.clientX - rect.left;
                const sy = e.clientY - rect.top;
                didRecordDragRef.current = false;
                dragRef.current = {
                  kind: 'scale',
                  center: { x: projected.cx, y: projected.cy },
                  startDist: Math.max(12, Math.hypot(sx - projected.cx, sy - projected.cy)),
                  baseScale: { ...selectedShape.scale },
                };
              }}
              style={{ left: scaleBtnPos.x, top: scaleBtnPos.y, transform: 'translate(-50%, -50%)' }}
              className="pointer-events-auto absolute z-30 flex h-11 w-11 cursor-grab touch-none items-center justify-center rounded-full bg-[#8B7CF6] text-white shadow-xl shadow-[#8B7CF6]/30 transition-transform hover:scale-105 active:cursor-grabbing"
            >
              <MoveDiagonal2 className="h-5 w-5" />
            </button>
          )}
        </>
      )}

    </div>

      {/* Unified Top Floating HUD Row (Layers + Undo/Redo/Grid + Zoom + Collapse) — zero overlap across mobile & Split Preview */}
      {!topToolsHidden ? (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={isSplitMode && size.top > 0 ? { top: `${size.top + 12}px` } : undefined}
          className={`pointer-events-none absolute inset-x-3 top-3 z-40 flex items-start justify-between gap-2 ${
            settings.leftHandedMode ? 'flex-row-reverse' : ''
          }`}
        >
          {/* Left: Collapsible Folder Layer Menu (shrinks gracefully with truncate so it never meets Undo) */}
          {shapes.length > 0 && settings.miniMapThumbnails !== false ? (
            <div
              ref={layersMenuRef}
              className={`pointer-events-auto relative z-[53] flex min-w-0 flex-1 flex-col ${
                settings.leftHandedMode ? 'items-end' : 'items-start'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setLayersMenuOpen((v) => {
                    const next = !v;
                    if (next) setZoomMenuOpen(false);
                    return next;
                  });
                }}
                aria-expanded={layersMenuOpen}
                aria-label="Toggle layer folders menu"
                className={`flex h-9 max-w-full items-center gap-1.5 rounded-full border px-2.5 shadow-xl backdrop-blur-sm touch-manipulation transition-colors sm:h-11 sm:max-w-[230px] sm:gap-2 sm:px-3 ${
                  layersMenuOpen
                    ? 'border-[#8B7CF6]/80 bg-[#2c2842]/95 text-white'
                    : 'border-white/10 bg-[#242136]/92 text-white hover:bg-[#2c2842] active:bg-[#2c2842]'
                }`}
              >
                {layersMenuOpen ? (
                  <FolderOpen className="h-4 w-4 shrink-0 text-[#8B7CF6]" />
                ) : (
                  <Folder className="h-4 w-4 shrink-0 text-[#8B7CF6]" />
                )}
                <span className="min-w-0 truncate text-xs font-medium text-white">
                  {isMultiSelected
                    ? `${effectiveSelectedIds.length} selected`
                    : selectedShape
                      ? selectedShape.name
                      : 'Layers'}
                </span>
                <span className="shrink-0 rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#d5d0eb]">
                  {shapes.length}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-[#9E99B8] transition-transform duration-200 ${
                    layersMenuOpen ? 'rotate-180 text-white' : ''
                  }`}
                />
              </button>

              {/* Hamburger-style slide-down Folder Layer Menu */}
              {layersMenuOpen && (
                <div
                  style={{
                    width: `min(${Math.max(248, Math.round((Math.max(54, Math.min(92, layersPanelWidthPct)) / 100) * 380))}px, calc(100vw - 24px))`,
                  }}
                  className={`absolute top-11 sm:top-12 ${
                    settings.leftHandedMode ? 'right-0' : 'left-0'
                  } z-[54] max-h-[65vh] origin-top overflow-hidden rounded-2xl border border-white/12 bg-[#1a172a]/96 shadow-2xl backdrop-blur-md`}
                >
                <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-white/[0.08] px-3 py-2">
                  <span className="text-[11px] font-semibold tracking-wide text-[#d5d0eb]">
                    Shape Layers
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (multiSelectMode || isMultiSelected) {
                          clearMultiSelection();
                        } else {
                          setMultiSelectMode(true);
                          if (selectedShapeId && selectedIds.length === 0) {
                            setSelectedIds([selectedShapeId]);
                          }
                        }
                      }}
                      title={multiSelectMode || isMultiSelected ? 'Exit multi-select' : 'Select multiple shapes'}
                      className={`flex h-7 items-center gap-1 rounded-lg border px-2 text-[10px] font-semibold touch-manipulation transition-colors ${
                        multiSelectMode || isMultiSelected
                          ? 'border-[#8B7CF6] bg-[#8B7CF6] text-white'
                          : 'border-white/10 bg-[#242136] text-[#d5d0eb] hover:border-[#8B7CF6]/60 hover:text-white'
                      }`}
                    >
                      <CheckSquare className="h-3 w-3" />
                      <span>{multiSelectMode || isMultiSelected ? 'Done' : 'Select'}</span>
                    </button>
                    {shapes.some((s) => !s.visible) && (
                      <button
                        type="button"
                        onClick={() => {
                          const hiddenIds = shapes.filter((s) => !s.visible).map((s) => s.id);
                          if (hiddenIds.length > 0) onBatchUpdateShapes(hiddenIds, { visible: true }, true);
                        }}
                        className="h-7 rounded-lg bg-[#34D399]/15 px-2 text-[10px] font-semibold text-[#34D399] touch-manipulation hover:bg-[#34D399]/25"
                      >
                        Show All
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingFolder((v) => !v);
                        setNewFolderName(`Folder ${availableFolderNames.length + 1}`);
                      }}
                      title="Create folder"
                      className="flex h-7 items-center gap-1 rounded-lg border border-white/10 bg-[#242136] px-2 text-[10px] font-semibold text-[#c4b5fd] touch-manipulation hover:border-[#8B7CF6]/60 hover:text-white"
                    >
                      <FolderPlus className="h-3 w-3" />
                      <span>+ Folder</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLayersMenuOpen(false)}
                      aria-label="Close layers menu"
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-[#9E99B8] touch-manipulation hover:bg-white/10 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Easy Panel Size Slider */}
                <div className="border-b border-white/[0.06] bg-[#161424]/60 px-3 py-1.5">
                  <label className="flex items-center gap-2 text-xs">
                    <span className="shrink-0 text-[10px] font-medium text-[#d5d0eb]">Panel Size</span>
                    <input
                      type="range"
                      min={54}
                      max={92}
                      step={1}
                      value={layersPanelWidthPct}
                      onChange={(e) => setLayersPanelWidthPct(Number(e.target.value))}
                      aria-label="Shape Layers panel size"
                      className="studio-slider flex-1"
                    />
                    <span className="w-8 text-right font-mono text-[10px] tabular-nums text-white">
                      {layersPanelWidthPct}%
                    </span>
                  </label>
                </div>

                {/* Inline New Folder Creator */}
                {creatingFolder && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const trimmed = newFolderName.trim();
                      if (!trimmed) return;
                      setCustomFolders((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
                      if (selectedShape) {
                        onUpdateShape(selectedShape.id, { groupId: trimmed }, true);
                      }
                      setCreatingFolder(false);
                      setNewFolderName('');
                    }}
                    className="flex items-center gap-1.5 border-b border-white/[0.08] bg-[#242136]/75 px-2.5 py-2"
                  >
                    <input
                      type="text"
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      placeholder="Folder name..."
                      autoFocus
                      className="min-w-0 flex-1 rounded-lg border border-white/15 bg-[#161424] px-2.5 py-1 text-xs text-white outline-none focus:border-[#8B7CF6]"
                    />
                    <button
                      type="submit"
                      className="flex h-7 items-center gap-1 rounded-lg bg-[#8B7CF6] px-2.5 text-[11px] font-semibold text-white"
                    >
                      <Check className="h-3 w-3" />
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreatingFolder(false)}
                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-[#9E99B8] hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </form>
                )}

                <div className="max-h-[calc(60vh-44px)] space-y-1.5 overflow-y-auto p-2">
                  {layerEntries.map((entry) => {
                    const renderLayerRow = (sh: MappedShape, nested: boolean) => {
                      const isSel = isMultiSelected || multiSelectMode ? selectedIdSet.has(sh.id) : sh.id === selectedShapeId;
                      const isRenaming = renamingShapeId === sh.id;
                      const showFolderPick = folderPickerShapeId === sh.id;
                      const layerPosIdx = sortedShapesDesc.findIndex((x) => x.id === sh.id);
                      const canMoveUp = layerPosIdx > 0;
                      const canMoveDown = layerPosIdx >= 0 && layerPosIdx < sortedShapesDesc.length - 1;

                      return (
                        <div
                          key={sh.id}
                          className={`rounded-xl border transition-colors ${
                            nested
                              ? isSel
                                ? 'border-[#8B7CF6]/55 bg-[#8B7CF6]/20 text-white'
                                : 'border-transparent bg-white/[0.02] text-[#d5d0eb] hover:bg-white/[0.06]'
                              : isSel
                                ? 'border-[#8B7CF6]/55 bg-[#8B7CF6]/20 text-white'
                                : 'border-white/[0.06] bg-[#242136]/65 text-[#d5d0eb] hover:bg-[#2c2842]/80'
                          } ${!sh.visible ? 'opacity-55' : ''}`}
                        >
                          <div className="flex items-center gap-1 px-2 py-1.5">
                            {isRenaming ? (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  const nextName = renameDraft.trim();
                                  if (nextName) onUpdateShape(sh.id, { name: nextName }, true);
                                  setRenamingShapeId(null);
                                }}
                                className="flex min-w-0 flex-1 items-center gap-1"
                              >
                                <input
                                  type="text"
                                  value={renameDraft}
                                  onChange={(e) => setRenameDraft(e.target.value)}
                                  autoFocus
                                  className="min-w-0 flex-1 rounded-md border border-[#8B7CF6] bg-[#161424] px-2 py-1 text-xs text-white outline-none"
                                />
                                <button
                                  type="submit"
                                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#8B7CF6] text-white"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                              </form>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => handleShapeRowSelect(sh.id, e.shiftKey || e.metaKey || e.ctrlKey)}
                                className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left"
                              >
                                {(multiSelectMode || isMultiSelected) && (
                                  isSel ? (
                                    <CheckSquare className="h-4 w-4 shrink-0 text-[#8B7CF6]" />
                                  ) : (
                                    <Square className="h-4 w-4 shrink-0 text-[#9E99B8]" />
                                  )
                                )}
                                <span
                                  className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/25"
                                  style={{ backgroundColor: sh.isMask ? '#000000' : sh.effect.color }}
                                />
                                <span className="truncate text-xs font-medium">{sh.name}</span>
                              </button>
                            )}

                            <button
                              type="button"
                              title={sh.visible ? 'Hide layer' : 'Show layer'}
                              aria-label={sh.visible ? `Hide ${sh.name}` : `Show ${sh.name}`}
                              onClick={() => onUpdateShape(sh.id, { visible: !sh.visible }, true)}
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/10 hover:text-white"
                            >
                              {sh.visible ? (
                                <Eye className="h-4 w-4 text-[#34D399]" />
                              ) : (
                                <EyeOff className="h-4 w-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              title={sh.locked ? 'Unlock layer' : 'Lock layer'}
                              aria-label={sh.locked ? `Unlock ${sh.name}` : `Lock ${sh.name}`}
                              onClick={() => onUpdateShape(sh.id, { locked: !sh.locked }, true)}
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/10 hover:text-white"
                            >
                              {sh.locked ? (
                                <Lock className="h-3.5 w-3.5 text-amber-300" />
                              ) : (
                                <Unlock className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>

                          {/* Functional Layer Controls when selected (Order, Folder, Rename, Duplicate, Delete) */}
                          {isSel && !isRenaming && (
                            <div className="space-y-1.5 border-t border-white/[0.08] px-2 py-1.5">
                              <div className="flex items-center justify-between gap-1">
                                <button
                                  type="button"
                                  disabled={!canMoveUp}
                                  onClick={() => onReorderShape(sh.id, 'down')}
                                  title="Bring layer forward"
                                  className="flex h-7 flex-1 items-center justify-center rounded-lg bg-white/[0.06] text-[#d5d0eb] hover:bg-white/15 disabled:opacity-30"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={!canMoveDown}
                                  onClick={() => onReorderShape(sh.id, 'up')}
                                  title="Send layer backward"
                                  className="flex h-7 flex-1 items-center justify-center rounded-lg bg-white/[0.06] text-[#d5d0eb] hover:bg-white/15 disabled:opacity-30"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFolderPickerShapeId((prev) => (prev === sh.id ? null : sh.id))
                                  }
                                  title="Move to folder"
                                  className={`flex h-7 flex-1 items-center justify-center rounded-lg ${
                                    showFolderPick
                                      ? 'bg-[#8B7CF6] text-white'
                                      : 'bg-white/[0.06] text-[#c4b5fd] hover:bg-white/15'
                                  }`}
                                >
                                  <FolderInput className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenamingShapeId(sh.id);
                                    setRenameDraft(sh.name);
                                  }}
                                  title="Rename layer"
                                  className="flex h-7 flex-1 items-center justify-center rounded-lg bg-white/[0.06] text-[#d5d0eb] hover:bg-white/15"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDuplicateShape(sh.id)}
                                  title="Duplicate layer"
                                  className="flex h-7 flex-1 items-center justify-center rounded-lg bg-white/[0.06] text-[#d5d0eb] hover:bg-white/15"
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteShape(sh.id)}
                                  title="Delete layer"
                                  className="flex h-7 flex-1 items-center justify-center rounded-lg bg-[#ef4444]/15 text-[#f87171] hover:bg-[#ef4444]/25"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              {showFolderPick && (
                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                  {availableFolderNames.map((fn) => (
                                    <button
                                      key={fn}
                                      type="button"
                                      onClick={() => {
                                        onUpdateShape(sh.id, { groupId: fn }, true);
                                        setFolderPickerShapeId(null);
                                      }}
                                      className={`rounded-md border px-2 py-0.5 text-[10px] font-medium ${
                                        sh.groupId === fn
                                          ? 'border-[#8B7CF6] bg-[#8B7CF6]/30 text-white'
                                          : 'border-white/10 bg-[#161424] text-[#d5d0eb] hover:border-[#8B7CF6]/60'
                                      }`}
                                    >
                                      {fn}
                                    </button>
                                  ))}
                                  {sh.groupId && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onUpdateShape(sh.id, { groupId: undefined }, true);
                                        setFolderPickerShapeId(null);
                                      }}
                                      className="rounded-md border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[10px] text-[#f87171]"
                                    >
                                      Remove from folder
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCreatingFolder(true);
                                      setNewFolderName(`Folder ${availableFolderNames.length + 1}`);
                                      setFolderPickerShapeId(null);
                                    }}
                                    className="rounded-md border border-dashed border-[#8B7CF6]/60 px-2 py-0.5 text-[10px] text-[#c4b5fd]"
                                  >
                                    + New
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    };

                    if (entry.kind === 'folder') {
                      const isCollapsed = Boolean(collapsedFolders[entry.id]);
                      const anyVisible = entry.items.some((s) => s.visible);
                      const allLocked = entry.items.length > 0 && entry.items.every((s) => s.locked);
                      const containsSelected = entry.items.some((s) => s.id === selectedShapeId);
                      return (
                        <div
                          key={entry.id}
                          className={`rounded-xl border transition-colors ${
                            containsSelected
                              ? 'border-[#8B7CF6]/45 bg-[#242136]/85'
                              : 'border-white/[0.08] bg-[#242136]/55'
                          }`}
                        >
                          <div className="flex items-center gap-1 px-2 py-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedFolders((prev) => ({ ...prev, [entry.id]: !prev[entry.id] }))
                              }
                              className="flex min-w-0 flex-1 items-center gap-1.5 py-0.5 text-left"
                            >
                              {isCollapsed ? (
                                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#9E99B8]" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#9E99B8]" />
                              )}
                              {isCollapsed ? (
                                <Folder className="h-4 w-4 shrink-0 text-[#8B7CF6]" />
                              ) : (
                                <FolderOpen className="h-4 w-4 shrink-0 text-[#8B7CF6]" />
                              )}
                              <span className="truncate text-xs font-semibold text-white">
                                {entry.title}
                              </span>
                              <span className="rounded-full bg-white/10 px-1.5 text-[10px] text-[#9E99B8]">
                                {entry.items.length}
                              </span>
                            </button>
                            {entry.items.length > 0 && (
                              <>
                                {(multiSelectMode || isMultiSelected) ? (
                                  <button
                                    type="button"
                                    title={`Toggle all shapes in ${entry.title}`}
                                    aria-label={`Toggle select all in ${entry.title}`}
                                    onClick={() => toggleFolderSelection(entry.items.map((s) => s.id))}
                                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                                      entry.items.every((s) => selectedIdSet.has(s.id))
                                        ? 'bg-[#8B7CF6]/25 text-[#c4b5fd]'
                                        : 'text-[#9E99B8] hover:bg-white/10 hover:text-white'
                                    }`}
                                  >
                                    {entry.items.every((s) => selectedIdSet.has(s.id)) ? (
                                      <CheckSquare className="h-4 w-4 text-[#8B7CF6]" />
                                    ) : (
                                      <Square className="h-4 w-4" />
                                    )}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    title={`Select & move all in ${entry.title}`}
                                    aria-label={`Move all shapes in ${entry.title}`}
                                    onClick={() => selectFolderIds(entry.items.map((s) => s.id))}
                                    className="flex h-8 items-center gap-1 rounded-lg border border-[#8B7CF6]/35 bg-[#8B7CF6]/15 px-2 text-[10px] font-semibold text-[#c4b5fd] hover:bg-[#8B7CF6]/30 hover:text-white"
                                  >
                                    <Move className="h-3.5 w-3.5" />
                                    <span>All</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  title={anyVisible ? `Hide ${entry.title}` : `Show ${entry.title}`}
                                  onClick={() => {
                                    onBatchUpdateShapes(
                                      entry.items.map((s) => s.id),
                                      { visible: !anyVisible },
                                      true,
                                    );
                                  }}
                                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/10 hover:text-white"
                                >
                                  {anyVisible ? (
                                    <Eye className="h-4 w-4 text-[#34D399]" />
                                  ) : (
                                    <EyeOff className="h-4 w-4" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  title={allLocked ? `Unlock ${entry.title}` : `Lock ${entry.title}`}
                                  onClick={() => {
                                    onBatchUpdateShapes(
                                      entry.items.map((s) => s.id),
                                      { locked: !allLocked },
                                      true,
                                    );
                                  }}
                                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/10 hover:text-white"
                                >
                                  {allLocked ? (
                                    <Lock className="h-3.5 w-3.5 text-amber-300" />
                                  ) : (
                                    <Unlock className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </>
                            )}
                            {entry.custom && (
                              <button
                                type="button"
                                title="Ungroup folder"
                                onClick={() => {
                                  if (entry.items.length > 0) {
                                    onBatchUpdateShapes(
                                      entry.items.map((s) => s.id),
                                      { groupId: undefined },
                                      true,
                                    );
                                  }
                                  setCustomFolders((prev) => prev.filter((f) => f !== entry.title));
                                }}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/10 hover:text-[#f87171]"
                              >
                                <FolderMinus className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>

                          {!isCollapsed && (
                            <div className="ml-3 space-y-1 border-l border-white/10 pb-2 pl-2 pr-1.5">
                              {entry.items.length === 0 ? (
                                <p className="px-2 py-1 text-[10px] text-[#9E99B8]">
                                  Empty folder — select a shape & tap folder icon to move it here
                                </p>
                              ) : (
                                entry.items.map((sh) => renderLayerRow(sh, true))
                              )}
                            </div>
                          )}
                        </div>
                      );
                    }

                    return renderLayerRow(entry.shape, false);
                  })}
                </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1" />
          )}

          {/* Right: Undo / Redo / Checkerboard pill + Magnifying Glass zoom + Quick Hide */}
          <div
            className={`pointer-events-auto relative z-[51] flex shrink-0 flex-col ${
              settings.leftHandedMode ? 'items-start' : 'items-end'
            }`}
          >
            <div className="flex items-center gap-1 sm:gap-2">
              <div className="flex items-center gap-0.5 rounded-full border border-white/10 bg-[#242136]/92 p-0.5 shadow-xl backdrop-blur-sm sm:gap-1 sm:p-1">
                <button
                  type="button"
                  onClick={onUndo}
                  disabled={!canUndo}
                  title="Undo (Ctrl+Z)"
                  aria-label="Undo"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10 disabled:opacity-30 sm:h-9 sm:w-9"
                >
                  <Undo2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </button>
                <button
                  type="button"
                  onClick={onRedo}
                  disabled={!canRedo}
                  title="Redo (Ctrl+Y)"
                  aria-label="Redo"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10 disabled:opacity-30 sm:h-9 sm:w-9"
                >
                  <Redo2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </button>
                <div className="mx-0.5 h-4 w-px bg-white/10 sm:h-5" />
                <button
                  type="button"
                  onClick={onToggleMapChecker}
                  title={showMapChecker ? 'Showing checkerboard preview (tap for live visuals)' : 'Show alignment checkerboard'}
                  aria-label="Toggle checkerboard preview"
                  className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors sm:h-9 sm:w-9 ${
                    showMapChecker
                      ? 'bg-[#8B7CF6] text-white'
                      : 'text-[#9E99B8] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Grid className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setZoomMenuOpen((v) => {
                    const next = !v;
                    if (next) setLayersMenuOpen(false);
                    return next;
                  });
                }}
                title={`Zoom canvas (${Math.round(viewZoom.zoom * 100)}%)`}
                aria-label="Zoom canvas"
                className={`relative flex h-9 w-9 items-center justify-center rounded-full border shadow-xl backdrop-blur-sm transition-colors sm:h-11 sm:w-11 ${
                  zoomMenuOpen || isZoomModified
                    ? 'border-[#8B7CF6]/80 bg-[#2c2842]/95 text-white'
                    : 'border-white/10 bg-[#242136]/92 text-white hover:bg-[#2c2842]'
                }`}
              >
                <Search className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
                {isZoomModified && (
                  <span className="absolute -bottom-1.5 rounded-full bg-[#8B7CF6] px-1.5 text-[9px] font-bold leading-tight text-white shadow">
                    {Math.round(viewZoom.zoom * 100)}%
                  </span>
                )}
              </button>

              {/* Quick Hide Button for Top Toolbar */}
              <button
                type="button"
                onClick={() => {
                  setTopToolsHidden(true);
                  setZoomMenuOpen(false);
                }}
                title="Hide top tools (clear canvas view)"
                aria-label="Hide top toolbar"
                className="flex h-9 w-8 items-center justify-center rounded-full border border-white/10 bg-[#242136]/92 text-[#9E99B8] shadow-xl backdrop-blur-sm transition-colors hover:bg-white/10 hover:text-white active:bg-white/20 sm:h-11 sm:w-10"
              >
                <ChevronUp className="h-4 w-4" />
              </button>
            </div>

            {zoomMenuOpen && (
              <div
                className={`pointer-events-auto absolute top-full mt-2 z-[51] ${
                  settings.leftHandedMode ? 'left-0' : 'right-0'
                } flex max-w-[calc(100vw-24px)] items-center gap-1 rounded-2xl border border-white/10 bg-[#1e1b2e]/95 px-2 py-1.5 shadow-2xl backdrop-blur-md sm:gap-1.5 sm:px-2.5 sm:py-2`}
              >
                <button
                  type="button"
                  onClick={() => adjustZoom(-0.2)}
                  disabled={viewZoom.zoom <= 0.36}
                  title="Zoom out"
                  aria-label="Zoom out"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-white transition-colors hover:bg-white/15 disabled:opacity-35"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>

                <input
                  type="range"
                  min={35}
                  max={300}
                  step={5}
                  value={Math.round(viewZoom.zoom * 100)}
                  onChange={(e) => setZoomLevel(Number(e.target.value) / 100)}
                  aria-label="Canvas zoom percentage"
                  className="w-20 accent-[#8B7CF6] sm:w-32"
                />

                <button
                  type="button"
                  onClick={() => adjustZoom(0.2)}
                  disabled={viewZoom.zoom >= 2.99}
                  title="Zoom in"
                  aria-label="Zoom in"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-white transition-colors hover:bg-white/15 disabled:opacity-35"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>

                <div className="mx-0.5 h-5 w-px shrink-0 bg-white/10" />

                <button
                  type="button"
                  onClick={() => setPanMode((v) => !v)}
                  title={panMode ? 'Pan mode active (drag canvas to move)' : 'Drag canvas to pan'}
                  aria-label="Toggle canvas pan mode"
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors ${
                    panMode
                      ? 'bg-[#8B7CF6] text-white'
                      : 'bg-white/[0.06] text-[#9E99B8] hover:bg-white/15 hover:text-white'
                  }`}
                >
                  <Hand className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    animateZoomTo({ zoom: 1, pan: { x: 0, y: 0 } });
                    setPanMode(false);
                  }}
                  title="Reset zoom to 100%"
                  aria-label="Reset zoom"
                  className="flex h-8 shrink-0 items-center gap-1 rounded-xl bg-white/[0.06] px-2 text-[11px] font-semibold text-[#d5d0eb] transition-colors hover:bg-white/15 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>{Math.round(viewZoom.zoom * 100)}%</span>
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setTopToolsHidden(false)}
          style={isSplitMode && size.top > 0 ? { top: `${size.top + 12}px` } : undefined}
          title="Show top tools (Layers, Undo, Redo, Zoom)"
          aria-label="Show top toolbar"
          className={`pointer-events-auto absolute top-3 z-40 flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-[#242136]/90 px-3 text-xs font-semibold text-white shadow-xl backdrop-blur-sm hover:bg-[#2c2842] active:scale-95 transition-all ${
            settings.leftHandedMode ? 'left-3' : 'right-3'
          }`}
        >
          <ChevronDown className="h-3.5 w-3.5 text-[#8B7CF6]" />
          <span>Tools</span>
        </button>
      )}

      {/* Bottom Dock: fixed full-width at the bottom of the full stage viewport even in Split Preview */}
      {!hideBottomDock && ((autoHideDock && !dockRevealed) || isBottomDockHidden) && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            marginLeft: settings.leftHandedMode ? 'var(--lumen-editor-bar-margin, 12px)' : undefined,
            marginRight: settings.leftHandedMode ? undefined : 'var(--lumen-editor-bar-margin, 12px)',
            marginBottom: 'calc(var(--lumen-editor-bar-margin, 12px) + env(safe-area-inset-bottom, 0px))',
          }}
          className={`lumen-spring-up pointer-events-auto absolute bottom-0 z-[38] flex items-center gap-1.5 ${
            settings.leftHandedMode ? 'left-0' : 'right-0'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              if (autoHideDock && !dockRevealed) setDockRevealed(true);
              if (isBottomDockHidden) toggleBottomDockHidden();
            }}
            aria-label="Show bottom editor bar"
            title="Show bottom editor bar"
            className="flex h-10 items-center gap-1.5 rounded-full border border-white/15 bg-[#14111d]/92 px-3.5 text-xs font-semibold text-[#d5d0eb] shadow-xl backdrop-blur-md transition-all hover:border-[#9d7bfa]/60 hover:text-white active:scale-95"
          >
            <ChevronUp className="h-3.5 w-3.5 text-[#9d7bfa]" />
            <span>Bar</span>
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onOpenAddSheet}
            aria-label="Add shape"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#9d7bfa] text-white shadow-lg shadow-[#9d7bfa]/25 touch-manipulation hover:bg-[#8c67f8] active:bg-[#7b58f2]"
          >
            <Plus className="h-5 w-5 stroke-[2.4]" />
          </button>
        </div>
      )}

      {!hideBottomDock && !isBottomDockHidden && (!autoHideDock || dockRevealed) && (
      <div
        ref={bottomDockRef}
        onPointerDown={(e) => e.stopPropagation()}
        className="lumen-spring-up pointer-events-none absolute inset-x-0 bottom-0 z-[38] flex max-w-full flex-col"
      >
        {/* Sub-Panel: Round Corners */}
        {!editorCollapsed && !isMultiSelected && selectedShape && activeTool === 'round' && (
          <div
            style={{
              marginLeft: 'var(--lumen-editor-bar-margin, 12px)',
              marginRight: 'var(--lumen-editor-bar-margin, 12px)',
            }}
            className="pointer-events-auto mb-2 flex items-center gap-3 rounded-2xl border border-white/10 bg-[#1e1b2e]/95 px-4 py-3 shadow-2xl backdrop-blur-sm"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#8B7CF6]/20 text-[#8B7CF6]">
              <div className="grid h-5 w-5 grid-cols-2 gap-0.5">
                <span className="rounded-tl-md bg-[#8B7CF6]" />
                <span className="rounded-tr-md bg-[#8B7CF6]" />
                <span className="rounded-bl-md bg-[#8B7CF6]" />
                <span className="rounded-br-md bg-[#8B7CF6]" />
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={0.48}
              step={0.01}
              value={selectedShape.cornerRadius ?? 0}
              onPointerDown={() => {
                sliderArmedRef.current = true;
              }}
              onChange={(e) => {
                const rec = sliderArmedRef.current;
                sliderArmedRef.current = false;
                onUpdateShape(selectedShape.id, { cornerRadius: Number(e.target.value) }, rec);
              }}
              className="flex-1 accent-[#8B7CF6]"
            />
            <span className="w-9 text-right text-xs font-semibold text-white">
              {Math.round(((selectedShape.cornerRadius ?? 0) / 0.48) * 100)}
            </span>
          </div>
        )}

        {/* Sub-Panel: Bend Curvature + Reset Edge Curves */}
        {!editorCollapsed && !isMultiSelected && selectedShape && activeTool === 'bend' && (
          <div
            style={{
              marginLeft: 'var(--lumen-editor-bar-margin, 12px)',
              marginRight: 'var(--lumen-editor-bar-margin, 12px)',
            }}
            className="pointer-events-auto mb-2 flex items-center gap-3 rounded-2xl border border-white/10 bg-[#1e1b2e]/95 px-4 py-3 shadow-2xl backdrop-blur-sm"
          >
            <span className="text-xs font-semibold text-[#d5d0eb]">Bend</span>
            <input
              type="range"
              min={-100}
              max={100}
              step={1}
              value={selectedShape.bendAmount ?? 0}
              onPointerDown={() => {
                sliderArmedRef.current = true;
              }}
              onChange={(e) => {
                const rec = sliderArmedRef.current;
                sliderArmedRef.current = false;
                onUpdateShape(selectedShape.id, { bendAmount: Number(e.target.value) }, rec);
              }}
              className="flex-1 accent-[#8B7CF6]"
            />
            <span className="w-8 text-right text-xs font-semibold text-white">
              {selectedShape.bendAmount ?? 0}
            </span>
            {((selectedShape.bendAmount ?? 0) !== 0 ||
              (selectedShape.edgeCurves && Object.keys(selectedShape.edgeCurves).length > 0)) && (
              <button
                type="button"
                onClick={() => {
                  onUpdateShape(selectedShape.id, { edgeCurves: undefined, bendAmount: 0 }, true);
                  setSelectedCurveHandle(null);
                }}
                className="rounded-lg bg-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-[#c4b5fd] hover:bg-white/15"
              >
                Reset
              </button>
            )}
          </div>
        )}

        {/* Sub-Panel: Flip & Rotate Quick Actions */}
        {!editorCollapsed && !isMultiSelected && selectedShape && activeTool === 'flip' && (
          <div
            style={{
              marginLeft: 'var(--lumen-editor-bar-margin, 12px)',
              marginRight: 'var(--lumen-editor-bar-margin, 12px)',
            }}
            className="pointer-events-auto mb-2 grid grid-cols-4 gap-1.5 rounded-2xl border border-white/10 bg-[#1e1b2e]/95 p-1.5 shadow-2xl backdrop-blur-sm"
          >
            <button
              type="button"
              onClick={() =>
                onUpdateShape(
                  selectedShape.id,
                  { rotation: { ...selectedShape.rotation, z: (selectedShape.rotation.z + 90) % 360 } },
                  true,
                )
              }
              className="flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-medium text-white hover:bg-white/10"
            >
              <RotateCw className="h-4 w-4 text-[#c4b5fd]" />
              Rotate
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateShape(selectedShape.id, { flipH: !selectedShape.flipH }, true)
              }
              className={`flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-medium ${
                selectedShape.flipH ? 'bg-[#8B7CF6] text-white' : 'text-white hover:bg-white/10'
              }`}
            >
              <FlipHorizontal2 className="h-4 w-4" />
              Flip H
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateShape(selectedShape.id, { flipV: !selectedShape.flipV }, true)
              }
              className={`flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-medium ${
                selectedShape.flipV ? 'bg-[#8B7CF6] text-white' : 'text-white hover:bg-white/10'
              }`}
            >
              <FlipVertical2 className="h-4 w-4" />
              Flip V
            </button>
            <button
              type="button"
              onClick={handleResetTransform}
              className="flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-medium text-white hover:bg-white/10"
            >
              <RotateCcw className="h-4 w-4 text-[#34D399]" />
              Reset
            </button>
          </div>
        )}

        {/* Sub-Panel: Live Visual Background Removal (Luma / Chroma Key) */}
        {!editorCollapsed && !isMultiSelected && selectedShape && activeTool === 'bg_remove' && (() => {
          const ck = selectedShape.chromaKey ?? {
            enabled: false,
            mode: 'luma' as const,
            color: '#000000',
            tolerance: 0.14,
            softness: 0.12,
            despill: 0.35,
            invert: false,
          };
          const activeMode = ck.mode ?? 'chroma';
          const presets: Array<{
            label: string;
            color: string;
            mode: 'luma' | 'chroma';
            tolerance: number;
            softness: number;
            despill: number;
            swatchClass: string;
          }> = [
            {
              label: 'Black',
              color: '#000000',
              mode: 'luma',
              tolerance: 0.14,
              softness: 0.12,
              despill: 0.35,
              swatchClass: 'bg-black border-white/30',
            },
            {
              label: 'White',
              color: '#ffffff',
              mode: 'luma',
              tolerance: 0.16,
              softness: 0.12,
              despill: 0.25,
              swatchClass: 'bg-white border-black/20',
            },
            {
              label: 'Green',
              color: '#00ff00',
              mode: 'chroma',
              tolerance: 0.32,
              softness: 0.14,
              despill: 0.5,
              swatchClass: 'bg-[#00ff00] border-white/20',
            },
            {
              label: 'Blue',
              color: '#0044ff',
              mode: 'chroma',
              tolerance: 0.32,
              softness: 0.14,
              despill: 0.5,
              swatchClass: 'bg-[#0044ff] border-white/20',
            },
          ];
          const applyPatch = (patch: Partial<typeof ck>, recordHistory = false) => {
            onUpdateShape(
              selectedShape.id,
              {
                chromaKey: {
                  enabled: ck.enabled,
                  mode: activeMode,
                  color: ck.color,
                  tolerance: ck.tolerance,
                  softness: ck.softness,
                  despill: ck.despill ?? 0,
                  invert: Boolean(ck.invert),
                  ...patch,
                },
              },
              recordHistory,
            );
          };
          return (
            <div
              style={{
                marginLeft: 'var(--lumen-editor-bar-margin, 12px)',
                marginRight: 'var(--lumen-editor-bar-margin, 12px)',
              }}
              className="pointer-events-auto mb-2 space-y-2 rounded-2xl border border-white/10 bg-[#1a1628]/95 p-2.5 shadow-2xl backdrop-blur-md"
            >
              {/* Header row */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Scissors className="h-3.5 w-3.5 shrink-0 text-[#f472b6]" />
                  <span className="truncate text-[11px] font-semibold text-white">Remove BG</span>
                  <button
                    type="button"
                    onClick={() => applyPatch({ enabled: !ck.enabled }, true)}
                    className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                      ck.enabled
                        ? 'bg-[#34D399]/20 text-[#34D399] ring-1 ring-[#34D399]/40'
                        : 'bg-white/[0.08] text-[#9E99B8] hover:text-white'
                    }`}
                  >
                    {ck.enabled ? 'On' : 'Off'}
                  </button>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {onToggleBgKeyChecker && (
                    <button
                      type="button"
                      onClick={onToggleBgKeyChecker}
                      title="Toggle transparency checkerboard preview behind stage"
                      className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-medium transition-colors ${
                        bgKeyChecker
                          ? 'bg-[#8B7CF6]/25 text-[#d8b4fe] ring-1 ring-[#8B7CF6]/45'
                          : 'bg-white/[0.06] text-[#c7c2df] hover:bg-white/12'
                      }`}
                    >
                      <Grid className="h-3 w-3" />
                      Grid
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => applyPatch({ invert: !ck.invert, enabled: true }, true)}
                    className={`rounded-lg px-2 py-1 text-[10px] font-medium transition-colors ${
                      ck.invert
                        ? 'bg-[#f472b6]/25 text-[#f9a8d4] ring-1 ring-[#f472b6]/40'
                        : 'bg-white/[0.06] text-[#c7c2df] hover:bg-white/12'
                    }`}
                  >
                    Invert
                  </button>
                  {ck.enabled && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateShape(
                          selectedShape.id,
                          {
                            chromaKey: {
                              enabled: false,
                              mode: 'luma',
                              color: '#000000',
                              tolerance: 0.14,
                              softness: 0.12,
                              despill: 0.35,
                              invert: false,
                            },
                          },
                          true,
                        )
                      }
                      className="rounded-lg bg-white/[0.06] px-2 py-1 text-[10px] font-medium text-[#c4b5fd] hover:bg-white/12"
                    >
                      Reset
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTool('none')}
                    aria-label="Close Remove BG panel"
                    className="flex h-6 w-6 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Presets + Mode + Custom Color row */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {presets.map((preset) => {
                  const isActive =
                    ck.enabled &&
                    ck.color.toLowerCase() === preset.color &&
                    activeMode === preset.mode;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        applyPatch(
                          {
                            enabled: true,
                            color: preset.color,
                            mode: preset.mode,
                            tolerance: preset.tolerance,
                            softness: preset.softness,
                            despill: preset.despill,
                          },
                          true,
                        )
                      }
                      className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors ${
                        isActive
                          ? 'border-[#34D399] bg-[#34D399]/18 text-white'
                          : 'border-white/10 bg-[#120f1c] text-[#c7c2df] hover:bg-white/[0.08]'
                      }`}
                    >
                      <span className={`h-2.5 w-2.5 rounded-full border ${preset.swatchClass}`} />
                      {preset.label}
                    </button>
                  );
                })}
                <label
                  title="Pick custom background color"
                  className="flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-white/10 bg-[#120f1c] px-1.5 py-0.5 text-[10px] font-medium text-[#c7c2df] hover:bg-white/[0.08]"
                >
                  <input
                    type="color"
                    value={ck.color}
                    onChange={(e) =>
                      applyPatch(
                        {
                          enabled: true,
                          color: e.target.value,
                          mode: 'chroma',
                        },
                        false,
                      )
                    }
                    aria-label="Pick background color to remove"
                    className="h-4 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                  Pick
                </label>
                <div className="ml-auto flex shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#120f1c]">
                  <button
                    type="button"
                    onClick={() => applyPatch({ mode: 'luma', enabled: true }, true)}
                    className={`px-2 py-1 text-[10px] font-semibold ${
                      activeMode === 'luma'
                        ? 'bg-[#8B7CF6] text-white'
                        : 'text-[#9E99B8] hover:text-white'
                    }`}
                  >
                    Luma
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPatch({ mode: 'chroma', enabled: true }, true)}
                    className={`px-2 py-1 text-[10px] font-semibold ${
                      activeMode === 'chroma'
                        ? 'bg-[#8B7CF6] text-white'
                        : 'text-[#9E99B8] hover:text-white'
                    }`}
                  >
                    Color
                  </button>
                </div>
              </div>

              {/* Live Sliders */}
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3 sm:gap-3">
                <label className="flex items-center gap-2 text-[10px]">
                  <span className="w-14 shrink-0 text-[#b7b1cf]">Strength</span>
                  <input
                    type="range"
                    min={0.01}
                    max={0.85}
                    step={0.01}
                    value={ck.tolerance}
                    onChange={(e) =>
                      applyPatch({ enabled: true, tolerance: parseFloat(e.target.value) })
                    }
                    className="studio-slider flex-1"
                  />
                  <span className="w-8 text-right font-mono text-[10px] tabular-nums text-white">
                    {Math.round(ck.tolerance * 100)}%
                  </span>
                </label>
                <label className="flex items-center gap-2 text-[10px]">
                  <span className="w-14 shrink-0 text-[#b7b1cf]">Soft</span>
                  <input
                    type="range"
                    min={0.01}
                    max={0.45}
                    step={0.01}
                    value={ck.softness}
                    onChange={(e) =>
                      applyPatch({ enabled: true, softness: parseFloat(e.target.value) })
                    }
                    className="studio-slider studio-slider-emerald flex-1"
                  />
                  <span className="w-8 text-right font-mono text-[10px] tabular-nums text-white">
                    {Math.round(ck.softness * 100)}%
                  </span>
                </label>
                <label className="flex items-center gap-2 text-[10px]">
                  <span className="w-14 shrink-0 text-[#b7b1cf]">Clean Edge</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={ck.despill ?? 0.35}
                    onChange={(e) =>
                      applyPatch({ enabled: true, despill: parseFloat(e.target.value) })
                    }
                    className="studio-slider flex-1"
                  />
                  <span className="w-8 text-right font-mono text-[10px] tabular-nums text-white">
                    {Math.round((ck.despill ?? 0.35) * 100)}%
                  </span>
                </label>
              </div>

              {/* Optional secondary action for static image brush cutout */}
              {onOpenBgRemover &&
                (selectedShape.visualSource === 'image' || selectedShape.type === 'png') &&
                selectedShape.mediaDataUrl && (
                  <div className="flex items-center justify-end border-t border-white/[0.06] pt-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenBgRemover(selectedShape)}
                      className="rounded-lg bg-white/[0.06] px-2.5 py-1 text-[10px] font-medium text-[#d5d0eb] hover:bg-white/12 hover:text-white"
                    >
                      Open Brush / Wand Editor
                    </button>
                  </div>
                )}
            </div>
          );
        })()}

        {/* Contextual Action Bar: Pick Mode Bar, Group Multi-Select Actions, OR Single-Shape Tools */}
        {pickMode ? (
          <div
            style={{
              marginLeft: 'var(--lumen-editor-bar-margin, 12px)',
              marginRight: 'var(--lumen-editor-bar-margin, 12px)',
            }}
            className="pointer-events-auto mb-2 flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#14111d]/92 px-2.5 py-2 shadow-xl backdrop-blur-md"
          >
            <span className="shrink-0 whitespace-nowrap text-xs font-semibold tabular-nums text-white">
              {effectiveSelectedIds.length} selected
            </span>
            <span className="hidden shrink-0 whitespace-nowrap text-[11px] text-[#9E99B8] sm:inline">
              · Tap shapes or drag box
            </span>
            <button
              type="button"
              onClick={() => {
                const selectable = shapes.filter((s) => s.visible && !s.locked).map((s) => s.id);
                setSelectedIds(selectable);
                if (selectable.length > 0) onSelectShape(selectable[0]);
              }}
              className="ml-auto flex h-9 shrink-0 items-center rounded-xl bg-white/[0.08] px-2.5 text-[11px] font-semibold text-[#d5d0eb] hover:bg-white/15 hover:text-white whitespace-nowrap"
            >
              All
            </button>
            {effectiveSelectedIds.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIds([]);
                    onSelectShape(null);
                  }}
                  className="flex h-9 shrink-0 items-center rounded-xl bg-white/[0.08] px-2.5 text-[11px] font-semibold text-[#d5d0eb] hover:bg-white/15 hover:text-white whitespace-nowrap"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmBulkAction({
                      kind: 'duplicate',
                      ids: [...effectiveSelectedIds],
                    })
                  }
                  className="flex h-9 shrink-0 items-center gap-1 rounded-xl bg-white/[0.08] px-2.5 text-[11px] font-semibold text-[#d5d0eb] hover:bg-white/15 hover:text-white whitespace-nowrap"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Duplicate
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmBulkAction({
                      kind: 'delete',
                      ids: [...effectiveSelectedIds],
                    })
                  }
                  className="flex h-9 shrink-0 items-center gap-1 rounded-xl bg-[#ef4444]/15 px-2.5 text-[11px] font-semibold text-[#f87171] hover:bg-[#ef4444]/25 whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </>
            )}
            <button
              type="button"
              onClick={exitPickModeToMove}
              className="flex h-9 shrink-0 items-center gap-1 rounded-xl bg-[#6855D6] px-3.5 text-[11px] font-semibold text-white hover:bg-[#5B48C4] whitespace-nowrap"
            >
              {effectiveSelectedIds.length >= 2 ? (
                <>
                  <Move className="h-3.5 w-3.5" />
                  Move
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Done
                </>
              )}
            </button>
          </div>
        ) : isMultiSelected ? (
          <div
            style={{
              marginLeft: 'var(--lumen-editor-bar-margin, 12px)',
              marginRight: 'var(--lumen-editor-bar-margin, 12px)',
            }}
            className="pointer-events-auto mb-2 flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#14111d]/92 px-2.5 py-2 shadow-xl backdrop-blur-md"
          >
            <span className="shrink-0 whitespace-nowrap text-xs font-semibold tabular-nums text-[#c4b5fd]">
              {effectiveSelectedIds.length} selected
            </span>
            <button
              type="button"
              onClick={() => {
                const allHidden = shapes
                  .filter((s) => selectedIdSet.has(s.id))
                  .every((s) => !s.visible);
                onBatchUpdateShapes(effectiveSelectedIds, { visible: allHidden }, true);
              }}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-white/[0.06] px-2.5 text-[11px] font-medium text-[#d5d0eb] hover:bg-white/12 hover:text-white whitespace-nowrap"
            >
              <Eye className="h-3.5 w-3.5 text-[#34D399]" />
              Show/Hide
            </button>
            <button
              type="button"
              onClick={() => {
                const allLocked = shapes
                  .filter((s) => selectedIdSet.has(s.id))
                  .every((s) => s.locked);
                onBatchUpdateShapes(effectiveSelectedIds, { locked: !allLocked }, true);
              }}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-white/[0.06] px-2.5 text-[11px] font-medium text-[#d5d0eb] hover:bg-white/12 hover:text-white whitespace-nowrap"
            >
              <Lock className="h-3.5 w-3.5 text-amber-300" />
              Lock
            </button>
            <button
              type="button"
              onClick={() =>
                setConfirmBulkAction({
                  kind: 'duplicate',
                  ids: [...effectiveSelectedIds],
                })
              }
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-white/[0.06] px-2.5 text-[11px] font-medium text-[#d5d0eb] hover:bg-white/12 hover:text-white whitespace-nowrap"
            >
              <Copy className="h-3.5 w-3.5" />
              Duplicate
            </button>
            <button
              type="button"
              onClick={() =>
                setConfirmBulkAction({
                  kind: 'delete',
                  ids: [...effectiveSelectedIds],
                })
              }
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[#ef4444]/12 px-2.5 text-[11px] font-medium text-[#f87171] hover:bg-[#ef4444]/22 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
            <button
              type="button"
              onClick={clearMultiSelection}
              className="ml-auto flex h-9 shrink-0 items-center gap-1 rounded-xl bg-[#6855D6] px-3 text-[11px] font-semibold text-white hover:bg-[#5B48C4] whitespace-nowrap"
            >
              <Check className="h-3.5 w-3.5" />
              Done
            </button>
          </div>
        ) : selectedShape && !editorCollapsed ? (
          <div
            style={{
              marginLeft: 'var(--lumen-editor-bar-margin, 12px)',
              marginRight: 'var(--lumen-editor-bar-margin, 12px)',
            }}
            className="pointer-events-auto relative mb-2 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#14111d]/92 shadow-xl backdrop-blur-md"
          >
            <div className="flex items-center gap-0.5 overflow-x-auto no-scrollbar px-1.5 py-1.5 pr-6 sm:gap-1 sm:px-2 sm:pr-2">
              <button
                type="button"
                onClick={() => setEditorCollapsed(true)}
                aria-label="Collapse editor bar"
                title="Collapse editor bar"
                className="flex min-w-[48px] shrink-0 flex-col items-center gap-1 rounded-xl px-1.5 py-1.5 text-[10px] font-medium text-[#9E99B8] hover:bg-white/[0.06] hover:text-white whitespace-nowrap sm:min-w-[54px] sm:px-2"
              >
                <ChevronDown className="h-4 w-4" />
                Collapse
              </button>
              <div className="mx-0.5 h-6 w-px shrink-0 bg-white/10" />
              <button
                type="button"
                onClick={() => onDuplicateShape(selectedShape.id)}
                className="flex min-w-[48px] shrink-0 flex-col items-center gap-1 rounded-xl px-1.5 py-1.5 text-[10px] font-medium text-[#d5d0eb] hover:bg-white/[0.06] whitespace-nowrap sm:min-w-[54px] sm:px-2"
              >
                <Copy className="h-4 w-4" />
                Duplicate
              </button>
              <button
                type="button"
                onClick={() => onDeleteShape(selectedShape.id)}
                className="flex min-w-[44px] shrink-0 flex-col items-center gap-1 rounded-xl px-1.5 py-1.5 text-[10px] font-medium text-[#f87171] hover:bg-[#ef4444]/10 whitespace-nowrap sm:min-w-[48px] sm:px-2"
              >
                <Trash2 className="h-4 w-4" />
                Delete
              </button>
              <button
                type="button"
                onClick={() => onUpdateShape(selectedShape.id, { visible: !selectedShape.visible }, true)}
                aria-label={selectedShape.visible ? 'Hide selected shape' : 'Show selected shape'}
                className="flex min-w-[44px] shrink-0 flex-col items-center gap-1 rounded-xl px-1.5 py-1.5 text-[10px] font-medium text-[#d5d0eb] hover:bg-white/[0.06] whitespace-nowrap sm:min-w-[52px] sm:px-2"
              >
                {selectedShape.visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4 text-[#34D399]" />}
                {selectedShape.visible ? 'Hide' : 'Show'}
              </button>
              {selectedShape.type !== 'circle' && selectedShape.type !== 'outline' && (
                <button
                  type="button"
                  onClick={() => setActiveTool((v) => (v === 'round' ? 'none' : 'round'))}
                  className={`flex min-w-[44px] shrink-0 flex-col items-center gap-1 rounded-xl px-1.5 py-1.5 text-[10px] font-medium whitespace-nowrap sm:min-w-[48px] sm:px-2 ${
                    activeTool === 'round' ? 'bg-[#8B7CF6] text-white' : 'text-[#d5d0eb] hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="relative h-4 w-4 rounded-sm border border-dashed border-current" />
                  <span>
                    Round
                    {(selectedShape.cornerRadius ?? 0) > 0.01 ? ' •' : ''}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTool((v) => (v === 'point' ? 'none' : 'point'))}
                className={`flex min-w-[44px] shrink-0 flex-col items-center gap-1 rounded-xl px-1.5 py-1.5 text-[10px] font-medium whitespace-nowrap sm:min-w-[46px] sm:px-2 ${
                  activeTool === 'point' ? 'bg-[#8B7CF6] text-white' : 'text-[#d5d0eb] hover:bg-white/[0.06]'
                }`}
              >
                <Waypoints className="h-4 w-4" />
                Point
              </button>
              <button
                type="button"
                onClick={handleToggleBend}
                className={`flex min-w-[46px] shrink-0 flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-[10px] font-medium whitespace-nowrap ${
                  activeTool === 'bend' ? 'bg-[#8B7CF6] text-white' : 'text-[#d5d0eb] hover:bg-white/[0.06]'
                }`}
              >
                <Spline className="h-4 w-4" />
                Bend
              </button>
              <button
                type="button"
                onClick={() => setActiveTool((v) => (v === 'flip' ? 'none' : 'flip'))}
                className={`flex min-w-[44px] shrink-0 flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-[10px] font-medium whitespace-nowrap ${
                  activeTool === 'flip' ? 'bg-[#8B7CF6] text-white' : 'text-[#d5d0eb] hover:bg-white/[0.06]'
                }`}
              >
                <FlipHorizontal2 className="h-4 w-4" />
                Flip
              </button>
              <button
                type="button"
                onClick={handleStraightenShape}
                title="Straighten skewed corners and tilt back to a level square"
                className="flex min-w-[48px] shrink-0 flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-[10px] font-medium text-[#d5d0eb] hover:bg-white/[0.06] whitespace-nowrap"
              >
                <Square className="h-4 w-4 text-[#34D399]" />
                Square
              </button>
              <button
                type="button"
                onClick={onOpenSelectVisual}
                className="flex min-w-[48px] shrink-0 flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-[10px] font-medium text-[#d5d0eb] hover:bg-white/[0.06] whitespace-nowrap"
              >
                <Palette className="h-4 w-4 text-[#8B7CF6]" />
                Visuals
              </button>
              <button
                type="button"
                onClick={() => setActiveTool((v) => (v === 'bg_remove' ? 'none' : 'bg_remove'))}
                className={`relative flex min-w-[54px] shrink-0 flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-[10px] font-medium whitespace-nowrap ${
                  activeTool === 'bg_remove'
                    ? 'bg-[#8B7CF6] text-white'
                    : 'text-[#d5d0eb] hover:bg-white/[0.06]'
                }`}
                title="Remove visual background live"
              >
                <Scissors
                  className={`h-4 w-4 ${
                    activeTool === 'bg_remove' ? 'text-white' : 'text-[#f472b6]'
                  }`}
                />
                Remove BG
                {selectedShape.chromaKey?.enabled && (
                  <span
                    aria-hidden="true"
                    className="absolute right-1.5 top-1 h-1.5 w-1.5 rounded-full bg-[#34D399]"
                  />
                )}
              </button>
              <button
                type="button"
                onClick={onOpenInspector}
                className="flex min-w-[50px] shrink-0 flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-[10px] font-medium text-[#d5d0eb] hover:bg-white/[0.06] lg:hidden whitespace-nowrap"
              >
                <SlidersHorizontal className="h-4 w-4 text-[#34D399]" />
                More
              </button>
            </div>
            {/* Right-edge scroll cue fade */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-[#14111d] via-[#14111d]/75 to-transparent sm:hidden"
            />
          </div>
        ) : selectedShape && editorCollapsed ? (
          <div className="pointer-events-auto mb-1.5 flex justify-center">
            <button
              type="button"
              onClick={() => setEditorCollapsed(false)}
              className="flex items-center gap-1.5 rounded-full border border-white/15 bg-[#14111d]/90 px-3.5 py-1 text-[11px] font-semibold text-[#c4b5fd] shadow-lg backdrop-blur-md hover:bg-[#242136] hover:text-white active:scale-95 transition-all"
            >
              <ChevronUp className="h-3.5 w-3.5 text-[#8B7CF6]" />
              <span>{selectedShape.name} Tools</span>
            </button>
          </div>
        ) : null}

        {/* Floating Rounded Bottom Editor Dock */}
        {(() => {
          const compactDock = false;
          return (
            <div
              style={{
                marginLeft: compactDock ? '8px' : 'var(--lumen-editor-bar-margin, 12px)',
                marginRight: compactDock ? '8px' : 'var(--lumen-editor-bar-margin, 12px)',
                marginBottom: `calc(${compactDock ? '8px' : 'var(--lumen-editor-bar-margin, 12px)'} + env(safe-area-inset-bottom, 0px))`,
                gap: compactDock ? '6px' : 'var(--lumen-editor-bar-gap, 8px)',
              }}
              className={`pointer-events-auto flex max-w-full items-center rounded-[20px] border border-white/[0.08] bg-[#14111d]/90 shadow-2xl backdrop-blur-md ${
                compactDock ? 'px-2 py-2' : 'px-3 py-2.5'
              }`}
            >
              <div
                style={{ gap: compactDock ? '6px' : 'var(--lumen-editor-bar-gap, 8px)' }}
                className="flex min-w-0 flex-1 items-center overflow-x-auto no-scrollbar"
              >
                {shapes.map((sh) => {
                  const isSelectedThumb =
                    pickMode || multiSelectMode || isMultiSelected
                      ? selectedIdSet.has(sh.id)
                      : sh.id === selectedShapeId;
                  const showBadge = (pickMode || multiSelectMode || isMultiSelected) && isSelectedThumb;
                  return (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={(e) => handleShapeRowSelect(sh.id, e.shiftKey || e.metaKey || e.ctrlKey)}
                      title={sh.name}
                      aria-label={`Select ${sh.name}`}
                      aria-pressed={isSelectedThumb}
                      className="relative shrink-0"
                    >
                      <ShapeMiniMapThumb
                        shape={sh}
                        active={isSelectedThumb}
                        sceneData={sceneMiniMapData}
                        showSceneLayout={settings.miniMapThumbnails !== false}
                        compact={compactDock}
                      />
                      {showBadge && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full border border-[#14111d] bg-[#6855D6] text-white shadow"
                        >
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </span>
                      )}
                    </button>
                  );
                })}
                {shapes.length === 0 && (
                  <span
                    className={`min-w-0 flex-1 leading-tight text-zinc-400 ${
                      compactDock ? 'px-0.5 text-[11px]' : 'px-1 text-sm'
                    }`}
                  >
                    {compactDock ? 'Tap + to add' : 'No shapes yet — tap + to add one'}
                  </span>
                )}
              </div>

              {/* Right action group: Palette, Select, Primary + */}
              <div
                onPointerDown={(e) => e.stopPropagation()}
                style={{ gap: compactDock ? '4px' : 'var(--lumen-editor-bar-gap, 8px)' }}
                className="flex shrink-0 items-center touch-manipulation"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (autoHideDock && dockRevealed) {
                      setDockRevealed(false);
                    } else {
                      toggleBottomDockHidden();
                    }
                  }}
                  aria-label="Hide bottom editor bar"
                  title="Hide editor bar"
                  className="flex h-11 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#1e1a2a]/90 text-zinc-400 touch-manipulation transition-colors hover:border-[#9d7bfa]/50 hover:text-white active:bg-white/10"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>

                {!pickMode && (
                  <button
                    type="button"
                    onClick={onOpenSelectVisual}
                    aria-label="Style and visuals"
                    title="Visuals & Style"
                    className={`flex shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#1e1a2a]/90 text-[#9d7bfa] touch-manipulation transition-colors hover:border-[#9d7bfa]/60 hover:bg-[#272137] active:bg-[#2e2742] ${
                      compactDock ? 'h-10 w-10' : 'h-11 w-11'
                    }`}
                  >
                    <Palette className={compactDock ? 'h-4 w-4' : 'h-5 w-5'} />
                  </button>
                )}

                <button
                  type="button"
                  disabled={shapes.length === 0 && !pickMode}
                  aria-pressed={pickMode}
                  aria-label={pickMode ? 'Finish selecting shapes' : 'Select multiple shapes'}
                  title={pickMode ? 'Done selecting' : 'Select multiple shapes'}
                  onClick={() => {
                    if (pickMode) {
                      exitPickModeToMove();
                    } else {
                      enterPickMode();
                    }
                  }}
                  className={`flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border text-[10px] font-semibold whitespace-nowrap touch-manipulation transition-colors disabled:opacity-45 ${
                    compactDock ? 'h-10 min-w-[44px] px-1.5' : 'h-12 min-w-[52px] px-2'
                  } ${
                    pickMode
                      ? 'border-[#9d7bfa]/80 bg-[#6855D6] text-white shadow-lg shadow-[#6855D6]/30 hover:bg-[#5B48C4]'
                      : isMultiSelected
                        ? 'border-[#9d7bfa]/70 bg-[#6855D6]/25 text-white hover:bg-[#6855D6]/40'
                        : 'border-white/10 bg-[#1e1a2a]/90 text-zinc-300 hover:border-[#9d7bfa]/60 hover:text-white active:bg-[#272137]'
                  }`}
                >
                  <CheckSquare className={compactDock ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
                  <span className={compactDock ? 'text-[9px] leading-none' : ''}>
                    {pickMode ? 'Done' : 'Select'}
                  </span>
                </button>

                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={onOpenAddSheet}
                  aria-label="Add shape"
                  className={`flex shrink-0 items-center justify-center rounded-xl bg-[#9d7bfa] text-white shadow-lg shadow-[#9d7bfa]/25 touch-manipulation transition-colors hover:bg-[#8c67f8] active:bg-[#7b58f2] ${
                    compactDock ? 'h-10 w-10' : 'h-12 w-12'
                  }`}
                >
                  <Plus className={compactDock ? 'h-5 w-5 stroke-[2.4]' : 'h-6 w-6 stroke-[2.4]'} />
                </button>
              </div>
            </div>
          );
        })()}
      </div>
      )}

      {/* In-app "Reset to Polygon?" Confirmation Modal (zero window.confirm) */}
      {showResetPolyModal && (
        <div
          className="pointer-events-auto fixed inset-0 z-[70] flex items-center justify-center bg-black/70 px-4"
          onClick={() => setShowResetPolyModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#242136] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold text-white">Reset to Polygon?</h3>
            <p className="mt-2 text-sm leading-relaxed text-[#9E99B8]">
              You cannot add a bend to a multi-point shape. Reset this shape to a four-corner polygon to continue.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowResetPolyModal(false)}
                className="rounded-xl px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmResetToPolygon}
                className="rounded-xl bg-[#ef4444]/15 px-4 py-2.5 text-sm font-semibold text-[#f87171] hover:bg-[#ef4444]/25"
              >
                Reset to Polygon
              </button>
            </div>
          </div>
        </div>
      )}
      {/* In-app Confirmation Modal for Multi-Delete & Multi-Duplicate */}
      {confirmBulkAction && (() => {
        const affected = shapes.filter((s) => confirmBulkAction.ids.includes(s.id));
        const count = affected.length;
        const previewNames = affected
          .slice(0, 3)
          .map((s) => s.name)
          .join(', ');
        const extra = count > 3 ? ` +${count - 3} more` : '';
        const isDelete = confirmBulkAction.kind === 'delete';

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="bulk-confirm-title"
            className="pointer-events-auto fixed inset-0 z-[70] flex items-center justify-center bg-black/75 px-4 backdrop-blur-xs"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setConfirmBulkAction(null)}
          >
            <div
              className="w-full max-w-sm rounded-3xl border border-white/12 bg-[#242136] p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 id="bulk-confirm-title" className="text-lg font-semibold text-white">
                {isDelete
                  ? count === 1
                    ? `Delete "${affected[0]?.name ?? 'Shape'}"?`
                    : `Delete ${count} Selected Shapes?`
                  : count === 1
                    ? `Duplicate "${affected[0]?.name ?? 'Shape'}"?`
                    : `Duplicate ${count} Selected Shapes?`}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#9E99B8]">
                {isDelete
                  ? `This will remove ${previewNames}${extra} from the current scene. You can still undo right after.`
                  : `This will create ${count === 1 ? 'a copy' : `${count} copies`} (${previewNames}${extra}) offset slightly so you can move them together.`}
              </p>
              <div className="mt-6 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setConfirmBulkAction(null)}
                  className="min-h-[44px] rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleExecuteConfirmedBulkAction}
                  className={`min-h-[44px] rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${
                    isDelete
                      ? 'bg-[#ef4444] text-white hover:bg-[#dc2626]'
                      : 'bg-[#6855D6] text-white hover:bg-[#5B48C4]'
                  }`}
                >
                  {isDelete
                    ? count === 1
                      ? 'Delete Shape'
                      : `Delete ${count} Shapes`
                    : count === 1
                      ? 'Duplicate Shape'
                      : `Duplicate ${count} Shapes`}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </>
  );
};
