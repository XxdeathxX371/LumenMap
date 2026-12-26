import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CircleDashed,
  Contrast,
  Copy,
  Download,
  Eclipse,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Grid,
  Info,
  LayoutGrid,
  Maximize2,
  MoreVertical,
  Move,
  MoveHorizontal,
  Palette,
  Pencil,
  Pin,
  Plus,
  Rainbow,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Shuffle,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  CornerPins,
  DEFAULT_COLOR_GRADE,
  DEFAULT_VIDEO_PLAYBACK,
  DEFAULT_VISUAL_ADJUST,
  MappedShape,
  MediaFitMode,
  PlayFxItem,
  PlayFxType,
  SceneVisualSlot,
  VisualAdjustParams,
  VisualFitMode,
} from '../types/studio';
import { loadCustomSwatches, saveCustomSwatches } from '../utils/studioCustomization';
import { ShapeMiniMapThumb, useSceneMiniMapData } from './ShapeMiniMapThumb';

type PlayTab = 'shapes' | 'adjust' | 'fit' | 'effects';
type FxSubTab = 'pre' | 'post' | 'about';

const FX_CATALOG: Array<{
  type: PlayFxType;
  label: string;
  defaultAmt: number;
  hasSpeed?: boolean;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { type: 'tile', label: 'Tile', defaultAmt: 40, Icon: LayoutGrid },
  { type: 'slide', label: 'Slide', defaultAmt: 100, hasSpeed: true, Icon: MoveHorizontal },
  { type: 'kaleidoscope', label: 'Kaleidoscope', defaultAmt: 55, Icon: Snowflake },
  { type: 'rotate', label: 'Rotate', defaultAmt: 100, hasSpeed: true, Icon: RotateCw },
  { type: 'zoom', label: 'Zoom', defaultAmt: 50, Icon: ZoomIn },
  { type: 'blur', label: 'Blur', defaultAmt: 35, Icon: CircleDashed },
  { type: 'bw', label: 'B&W', defaultAmt: 100, Icon: Contrast },
  { type: 'invert', label: 'Invert', defaultAmt: 100, Icon: Eclipse },
  { type: 'color_cycle', label: 'Color Cycle', defaultAmt: 85, hasSpeed: true, Icon: Rainbow },
  { type: 'mirror', label: 'Mirror', defaultAmt: 60, Icon: FlipHorizontal2 },
];

export interface AdjustPresetItem {
  id: string;
  name: string;
  values: VisualAdjustParams;
  color?: string;
  secondaryColor?: string;
  pinned?: boolean;
}

const ADJUST_PRESETS_STORAGE_KEY = 'lumenmap_adjust_presets_v1';

const DEFAULT_ADJUST_PRESETS: AdjustPresetItem[] = [
  {
    id: 'preset_a',
    name: 'Preset A',
    values: { opacity: 100, color: 50, rainbow: 35, motion: 55, density: 50, shape: 55, warp: 10, detail: 60 },
    color: '#8B7CF6',
    secondaryColor: '#34D399',
  },
  {
    id: 'preset_b',
    name: 'Preset B',
    values: { opacity: 85, color: 18, rainbow: 72, motion: 70, density: 75, shape: 70, warp: 45, detail: 70 },
    color: '#22D3EE',
    secondaryColor: '#EC4899',
  },
  {
    id: 'preset_c',
    name: 'Preset C',
    values: { opacity: 95, color: 82, rainbow: 20, motion: 35, density: 35, shape: 80, warp: 0, detail: 80 },
    color: '#F59E0B',
    secondaryColor: '#8B7CF6',
  },
];

function cloneDefaultAdjustPresets(): AdjustPresetItem[] {
  return DEFAULT_ADJUST_PRESETS.map((p) => ({
    id: p.id,
    name: p.name,
    values: { ...p.values },
    color: p.color,
    secondaryColor: p.secondaryColor,
    pinned: p.pinned,
  }));
}

function loadSavedAdjustPresets(): AdjustPresetItem[] {
  try {
    const raw = localStorage.getItem(ADJUST_PRESETS_STORAGE_KEY);
    if (!raw) return cloneDefaultAdjustPresets();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return cloneDefaultAdjustPresets();
    const valid: AdjustPresetItem[] = [];
    for (const item of parsed) {
      if (
        item &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        item.values &&
        typeof item.values === 'object'
      ) {
        valid.push({
          id: item.id,
          name: item.name.trim() || 'Preset',
          values: { ...DEFAULT_VISUAL_ADJUST, ...item.values },
          color: typeof item.color === 'string' ? item.color : undefined,
          secondaryColor: typeof item.secondaryColor === 'string' ? item.secondaryColor : undefined,
          pinned: Boolean(item.pinned),
        });
      }
    }
    return valid;
  } catch {
    return cloneDefaultAdjustPresets();
  }
}

function saveAdjustPresets(list: AdjustPresetItem[]): void {
  try {
    localStorage.setItem(ADJUST_PRESETS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

function getNextPresetName(list: AdjustPresetItem[]): string {
  const existing = new Set(list.map((p) => p.name.trim().toLowerCase()));
  for (let i = 0; i < 26; i++) {
    const letter = String.fromCharCode(65 + i);
    const candidate = `Preset ${letter}`;
    if (!existing.has(candidate.toLowerCase())) return candidate;
  }
  let n = list.length + 1;
  while (existing.has(`preset ${n}`)) n++;
  return `Preset ${n}`;
}

const SOLID_SWATCHES = ['#FFFFFF', '#8B7CF6', '#34D399', '#22D3EE', '#F59E0B', '#EC4899', '#EF4444'];

const DEFAULT_CROP: CornerPins = {
  tl: { x: 0, y: 1 },
  tr: { x: 1, y: 1 },
  br: { x: 1, y: 0 },
  bl: { x: 0, y: 0 },
};

const MIN_CROP_SIZE = 0.1;

function rectToCornerPins(minX: number, minY: number, maxX: number, maxY: number): CornerPins {
  const x0 = +Math.max(0, Math.min(1 - MIN_CROP_SIZE, minX)).toFixed(4);
  const y0 = +Math.max(0, Math.min(1 - MIN_CROP_SIZE, minY)).toFixed(4);
  const x1 = +Math.max(x0 + MIN_CROP_SIZE, Math.min(1, maxX)).toFixed(4);
  const y1 = +Math.max(y0 + MIN_CROP_SIZE, Math.min(1, maxY)).toFixed(4);
  return {
    tl: { x: x0, y: y1 },
    tr: { x: x1, y: y1 },
    br: { x: x1, y: y0 },
    bl: { x: x0, y: y0 },
  };
}

function getCropRect(crop: CornerPins) {
  const minX = Math.max(0, Math.min(1 - MIN_CROP_SIZE, Math.min(crop.tl.x, crop.bl.x)));
  const maxX = Math.max(minX + MIN_CROP_SIZE, Math.min(1, Math.max(crop.tr.x, crop.br.x)));
  const minY = Math.max(0, Math.min(1 - MIN_CROP_SIZE, Math.min(crop.bl.y, crop.br.y)));
  const maxY = Math.max(minY + MIN_CROP_SIZE, Math.min(1, Math.max(crop.tl.y, crop.tr.y)));
  return { minX, minY, maxX, maxY };
}

export function getShapeVisualBackdrop(shape: MappedShape): {
  background: string;
  imageUrl?: string;
  videoUrl?: string;
  mediaFitMode: MediaFitMode;
  mediaZoom: number;
  mediaPan: { x: number; y: number };
  flipH: boolean;
  flipV: boolean;
  filter: string;
  opacity: number;
} {
  const adj = { ...DEFAULT_VISUAL_ADJUST, ...(shape.visualAdjust ?? {}) };
  const cg = { ...DEFAULT_COLOR_GRADE, ...(shape.colorGrade ?? {}) };
  const isDirectMedia =
    shape.visualSource === 'solid' ||
    shape.visualSource === 'image' ||
    shape.visualSource === 'video' ||
    shape.visualSource === 'live_video' ||
    shape.visualSource === 'sketch' ||
    shape.effect.preset === 'solid_color';

  const hueDeg = Math.round(((adj.color - 50) / 50) * 180 + (cg.hue ?? 0));
  const satPct = Math.round((cg.saturation ?? 1) * 100);
  const briPct = isDirectMedia
    ? Math.round((cg.brightness ?? 1) * 100)
    : Math.round((cg.brightness ?? 1) * (0.55 + (adj.detail / 100) * 1.15) * 100);
  const conPct = isDirectMedia
    ? Math.round((cg.contrast ?? 1) * 100)
    : Math.round((cg.contrast ?? 1) * (0.65 + (adj.shape / 100) * 1.0) * 100);

  let bwAmt = 0;
  let invAmt = 0;
  for (const fx of shape.fxStack ?? []) {
    if (!fx.enabled) continue;
    if (fx.type === 'bw') bwAmt = Math.max(bwAmt, fx.amount / 100);
    if (fx.type === 'invert') invAmt = Math.max(invAmt, fx.amount / 100);
  }

  const filter = [
    `hue-rotate(${hueDeg}deg)`,
    `saturate(${Math.max(0, satPct)}%)`,
    `brightness(${Math.max(15, Math.min(220, briPct))}%)`,
    `contrast(${Math.max(40, Math.min(220, conPct))}%)`,
    bwAmt > 0.01 ? `grayscale(${Math.round(bwAmt * 100)}%)` : '',
    invAmt > 0.01 ? `invert(${Math.round(invAmt * 100)}%)` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const primary = shape.effect.color || '#8B7CF6';
  const secondary = shape.effect.secondaryColor || '#34D399';
  const opacity = Math.max(0, Math.min(1, (shape.opacity ?? 1) * (adj.opacity / 100)));
  const mediaFitMode: MediaFitMode = shape.mediaFitMode ?? 'fill';
  const mediaZoom = shape.mediaZoom ?? 1;
  const mediaPan = shape.mediaPan ?? { x: 0, y: 0 };
  const flipH = Boolean(shape.flipH);
  const flipV = Boolean(shape.flipV);

  const common = { mediaFitMode, mediaZoom, mediaPan, flipH, flipV, filter, opacity };

  if (shape.visualSource === 'video' && shape.videoDataUrl) {
    return { ...common, background: '#090810', videoUrl: shape.videoDataUrl };
  }
  if (
    shape.mediaDataUrl &&
    (shape.visualSource === 'image' || (!shape.visualSource && shape.type === 'png'))
  ) {
    return { ...common, background: '#090810', imageUrl: shape.mediaDataUrl };
  }
  if (shape.sketchDataUrl && shape.visualSource === 'sketch') {
    return { ...common, background: '#090810', imageUrl: shape.sketchDataUrl };
  }
  if (shape.visualSource === 'solid' || shape.effect.preset === 'solid_color') {
    return { ...common, background: primary };
  }

  switch (shape.effect.preset) {
    case 'rainbow_pulse':
      return {
        ...common,
        background: 'linear-gradient(135deg, #ec4899, #8b7cf6, #22d3ee, #34d399, #f59e0b)',
      };
    case 'synthwave_grid':
      return {
        ...common,
        background: `linear-gradient(180deg, #1b0a33 0%, ${primary} 52%, ${secondary} 100%)`,
      };
    case 'tunnel_vortex':
      return {
        ...common,
        background: `repeating-radial-gradient(circle at 50% 50%, ${primary} 0px, ${primary} 8px, #0b0816 8px, ${secondary} 18px)`,
      };
    case 'liquid_blobs':
      return {
        ...common,
        background: `radial-gradient(circle at 30% 35%, ${primary}, transparent 55%), radial-gradient(circle at 72% 68%, ${secondary}, transparent 55%), #0c0a18`,
      };
    case 'pixel_matrix':
      return {
        ...common,
        background: `repeating-linear-gradient(0deg, ${primary}33 0 6px, transparent 6px 12px), repeating-linear-gradient(90deg, ${secondary}44 0 6px, #0e0b1a 6px 12px)`,
      };
    case 'contour_waves':
      return {
        ...common,
        background: `repeating-radial-gradient(circle at 50% 50%, ${primary} 0 3px, ${secondary}55 3px 9px, #0c0a18 9px 15px)`,
      };
    case 'geometric_shimmer':
      return {
        ...common,
        background: `linear-gradient(135deg, ${primary} 25%, ${secondary} 25%, ${secondary} 50%, #1a1530 50%, #1a1530 75%, ${primary} 75%)`,
      };
    case 'spotlight_sweep':
      return {
        ...common,
        background: `linear-gradient(115deg, #0d0a1a 22%, ${primary} 48%, #ffffff 50%, ${secondary} 54%, #0d0a1a 78%)`,
      };
    case 'wireframe_trace':
      return {
        ...common,
        background: `radial-gradient(circle at 50% 50%, #131120 55%, ${primary} 100%)`,
      };
    case 'audio_spectrum':
      return {
        ...common,
        background: `repeating-linear-gradient(90deg, #0b0a14 0px, #0b0a14 4px, transparent 4px, transparent 8px), linear-gradient(0deg, ${secondary} 0%, ${primary} 100%)`,
      };
    case 'audio_waveform':
      return {
        ...common,
        background: `radial-gradient(ellipse at 50% 50%, ${primary} 0%, ${secondary} 45%, #0c0a18 90%)`,
      };
    case 'audio_radial':
      return {
        ...common,
        background: `radial-gradient(circle, #0c0a18 22%, ${primary} 38%, ${secondary} 62%, #0c0a18 84%)`,
      };
    case 'audio_plasma':
      return {
        ...common,
        background: `linear-gradient(125deg, #0b0918 0%, ${primary} 35%, ${secondary} 68%, #0b0918 100%)`,
      };
    case 'audio_ribbons':
      return {
        ...common,
        background: `linear-gradient(160deg, #090714 16%, ${primary} 42%, #ffffff 50%, ${secondary} 58%, #090714 84%)`,
      };
    case 'audio_particles':
      return {
        ...common,
        background: `radial-gradient(circle at 30% 35%, ${primary} 0%, transparent 32%), radial-gradient(circle at 72% 60%, ${secondary} 0%, transparent 30%), #090714`,
      };
    case 'audio_vu_meter':
      return {
        ...common,
        background: `repeating-linear-gradient(0deg, #0b0a14 0px, #0b0a14 4px, transparent 4px, transparent 8px), linear-gradient(90deg, ${secondary} 0%, ${primary} 50%, ${secondary} 100%)`,
      };
    case 'milkdrop':
      return {
        ...common,
        background: `conic-gradient(from 45deg at 50% 50%, ${primary}, ${secondary}, #8B7CF6, ${primary})`,
      };
    default:
      return {
        ...common,
        background: `radial-gradient(circle at 35% 30%, ${primary}, ${secondary} 75%, #120f24 100%)`,
      };
  }
}

interface PlayModeDockProps {
  shapes: MappedShape[];
  selectedShapeId: string | null;
  dockHeightVh: number;
  onChangeDockHeightVh: (vh: number) => void;
  onSelectShape: (id: string | null) => void;
  onUpdateShape: (id: string, patch: Partial<MappedShape>, recordHistory?: boolean) => void;
  onApplyAdjustToAll: (patch: Partial<MappedShape>) => void;
  onDuplicateShape: (id: string) => void;
  onDeleteShape: (id: string) => void;
  onReorderShape: (id: string, dir: 'up' | 'down') => void;
  onOpenSelectVisual: () => void;
  visualSlots?: SceneVisualSlot[];
  activeVisualSlotId?: string | null;
  onSelectVisualSlot?: (slotId: string) => void;
  onAddVisualSlot?: () => void;
  onToggleVisualSlotFullProjector?: (slotId: string) => void;
  onToggleVisualSlotShape?: (slotId: string, shapeId: string) => void;
  onAssignVisualSlotAll?: (slotId: string) => void;
  onClearVisualSlot?: (slotId: string) => void;
  onDuplicateVisualSlot?: (slotId: string) => void;
  onDeleteVisualSlot?: (slotId: string) => void;
  onToggleVisualSlotHidden?: (slotId: string) => void;
  onReorderVisualSlot?: (slotId: string, dir: 'up' | 'down') => void;
}

export const PlayModeDock: React.FC<PlayModeDockProps> = ({
  shapes,
  selectedShapeId,
  dockHeightVh,
  onChangeDockHeightVh,
  onSelectShape,
  onUpdateShape,
  onApplyAdjustToAll,
  onDuplicateShape,
  onDeleteShape,
  onReorderShape,
  onOpenSelectVisual,
  visualSlots,
  activeVisualSlotId,
  onSelectVisualSlot,
  onAddVisualSlot,
  onToggleVisualSlotFullProjector,
  onToggleVisualSlotShape,
  onAssignVisualSlotAll,
  onClearVisualSlot,
  onDuplicateVisualSlot,
  onDeleteVisualSlot,
  onToggleVisualSlotHidden,
  onReorderVisualSlot,
}) => {
  const [tab, setTab] = useState<PlayTab>('shapes');
  const [applyAll, setApplyAll] = useState(false);
  const [fxStage, setFxStage] = useState<FxSubTab>('pre');
  const [fxPickerOpen, setFxPickerOpen] = useState(false);
  const [presets, setPresets] = useState<AdjustPresetItem[]>(() => loadSavedAdjustPresets());
  const [activePresetId, setActivePresetId] = useState<string | null>(() => {
    const initial = loadSavedAdjustPresets();
    return initial[0]?.id ?? null;
  });
  const [presetMenu, setPresetMenu] = useState<{
    presetId: string;
    x: number;
    y: number;
    openAbove: boolean;
  } | null>(null);
  const [renamingPreset, setRenamingPreset] = useState<{ id: string; draft: string } | null>(null);
  const [presetNotice, setPresetNotice] = useState<string | null>(null);
  const [savedSwatches, setSavedSwatches] = useState(() => loadCustomSwatches());
  const presetFileRef = useRef<HTMLInputElement | null>(null);
  const presetStripRef = useRef<HTMLDivElement | null>(null);
  const presetNoticeTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef(false);
  const cropBoxRef = useRef<HTMLDivElement | null>(null);
  const sliderDraggingRef = useRef(false);

  const showPresetNotice = (msg: string) => {
    setPresetNotice(msg);
    if (presetNoticeTimerRef.current) window.clearTimeout(presetNoticeTimerRef.current);
    presetNoticeTimerRef.current = window.setTimeout(() => {
      setPresetNotice(null);
      presetNoticeTimerRef.current = null;
    }, 1700);
  };

  useEffect(() => {
    const reset = () => {
      sliderDraggingRef.current = false;
    };
    window.addEventListener('pointerup', reset);
    window.addEventListener('pointercancel', reset);
    return () => {
      window.removeEventListener('pointerup', reset);
      window.removeEventListener('pointercancel', reset);
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
      if (presetNoticeTimerRef.current) window.clearTimeout(presetNoticeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!presetMenu && !renamingPreset) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPresetMenu(null);
        setRenamingPreset(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [presetMenu, renamingPreset]);

  const selectedShape = useMemo(
    () => shapes.find((s) => s.id === selectedShapeId) ?? shapes[0] ?? null,
    [shapes, selectedShapeId],
  );
  const hasSlotMode = Boolean(visualSlots && onSelectVisualSlot);
  const activeSlot = useMemo(
    () =>
      hasSlotMode
        ? visualSlots!.find((s) => s.id === activeVisualSlotId) ?? visualSlots![0] ?? null
        : null,
    [activeVisualSlotId, hasSlotMode, visualSlots],
  );
  const sceneMiniMapData = useSceneMiniMapData(shapes);

  const adjust: VisualAdjustParams = {
    ...DEFAULT_VISUAL_ADJUST,
    ...(selectedShape?.visualAdjust ?? {}),
  };

  const colorGrade = {
    ...DEFAULT_COLOR_GRADE,
    ...(selectedShape?.colorGrade ?? {}),
  };

  const isMediaVisual =
    selectedShape?.visualSource === 'image' ||
    selectedShape?.visualSource === 'video' ||
    selectedShape?.visualSource === 'live_video' ||
    selectedShape?.visualSource === 'sketch' ||
    (selectedShape?.type === 'png' &&
      selectedShape.visualSource !== 'shader' &&
      selectedShape.visualSource !== 'solid');

  const isSolidVisual =
    !isMediaVisual &&
    (selectedShape?.visualSource === 'solid' || selectedShape?.effect.preset === 'solid_color');

  const mediaFitMode: MediaFitMode = selectedShape?.mediaFitMode ?? 'fill';
  const mediaZoom = selectedShape?.mediaZoom ?? 1;
  const mediaPan = selectedShape?.mediaPan ?? { x: 0, y: 0 };

  const fitMode: VisualFitMode = selectedShape?.visualFitMode ?? 'fit';
  const crop: CornerPins = selectedShape?.visualCrop ?? DEFAULT_CROP;
  const { minX, minY, maxX, maxY } = getCropRect(crop);
  const fxStack: PlayFxItem[] = selectedShape?.fxStack ?? [];
  const visibleFx = fxStack.filter((f) => f.stage === (fxStage === 'post' ? 'post' : 'pre'));

  const applyPatch = (patch: Partial<MappedShape>, record = false) => {
    if (!selectedShape) return;
    if (applyAll) {
      onApplyAdjustToAll(patch);
    } else {
      onUpdateShape(selectedShape.id, patch, record);
    }
  };

  const applySliderPatch = (patch: Partial<MappedShape>) => {
    const rec = !sliderDraggingRef.current;
    sliderDraggingRef.current = true;
    applyPatch(patch, rec);
  };

  const updateAdjust = (key: keyof VisualAdjustParams, value: number) => {
    if (!selectedShape) return;
    setActivePresetId(null);
    applySliderPatch({ visualAdjust: { ...adjust, [key]: value } });
  };

  const updateColorGrade = (key: keyof typeof DEFAULT_COLOR_GRADE, value: number) => {
    if (!selectedShape) return;
    applySliderPatch({ colorGrade: { ...colorGrade, [key]: value } });
  };

  const persistPresets = (next: AdjustPresetItem[]) => {
    setPresets(next);
    saveAdjustPresets(next);
  };

  const applyPresetItem = (preset: AdjustPresetItem) => {
    setActivePresetId(preset.id);
    if (selectedShape) {
      const patch: Partial<MappedShape> = {
        visualAdjust: { ...preset.values },
      };
      if (preset.color || preset.secondaryColor) {
        patch.effect = {
          ...selectedShape.effect,
          ...(preset.color ? { color: preset.color } : {}),
          ...(preset.secondaryColor ? { secondaryColor: preset.secondaryColor } : {}),
        };
      }
      applyPatch(patch, true);
    }
  };

  const handleCreatePreset = () => {
    const name = getNextPresetName(presets);
    const created: AdjustPresetItem = {
      id: `preset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      values: { ...adjust },
      color: selectedShape?.effect.color,
      secondaryColor: selectedShape?.effect.secondaryColor,
    };
    const next = [...presets, created];
    persistPresets(next);
    setActivePresetId(created.id);
    setPresetMenu(null);
    showPresetNotice(`Created ${name}`);
    window.requestAnimationFrame(() => {
      const strip = presetStripRef.current;
      if (strip) {
        strip.scrollTo({ left: strip.scrollWidth, behavior: 'smooth' });
      }
    });
  };

  const openPresetMenuForElement = (presetId: string, el: HTMLElement | null) => {
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuWidth = 212;
    const menuHeight = 250;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const clampedX = Math.max(10, Math.min(vw - menuWidth - 10, rect.left + rect.width / 2 - menuWidth / 2));
    const spaceBelow = vh - rect.bottom;
    const openAbove = spaceBelow < menuHeight + 16 && rect.top > menuHeight + 16;
    const y = openAbove ? rect.top - 8 : rect.bottom + 8;
    setPresetMenu({ presetId, x: clampedX, y, openAbove });
  };

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  };

  const handlePresetPointerDown = (presetId: string, e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button === 2) return;
    clearLongPress();
    longPressTriggeredRef.current = false;
    longPressOriginRef.current = { x: e.clientX, y: e.clientY };
    const targetEl = e.currentTarget;
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      openPresetMenuForElement(presetId, targetEl);
      clearLongPress();
    }, 440);
  };

  const handlePresetPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = longPressOriginRef.current;
    if (!origin) return;
    if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 10) {
      clearLongPress();
    }
  };

  const handleUpdatePreset = (presetId: string) => {
    const target = presets.find((p) => p.id === presetId);
    if (!target) return;
    const next = presets.map((p) =>
      p.id === presetId
        ? {
            ...p,
            values: { ...adjust },
            color: selectedShape?.effect.color ?? p.color,
            secondaryColor: selectedShape?.effect.secondaryColor ?? p.secondaryColor,
          }
        : p,
    );
    persistPresets(next);
    setActivePresetId(presetId);
    setPresetMenu(null);
    showPresetNotice(`Updated ${target.name}`);
  };

  const handleTogglePinPreset = (presetId: string) => {
    const target = presets.find((p) => p.id === presetId);
    if (!target) return;
    const next = presets.map((p) => (p.id === presetId ? { ...p, pinned: !p.pinned } : p));
    persistPresets(next);
    setPresetMenu(null);
    showPresetNotice(target.pinned ? `Unpinned ${target.name}` : `Pinned ${target.name}`);
  };

  const handleStartRenamePreset = (presetId: string) => {
    const target = presets.find((p) => p.id === presetId);
    if (!target) return;
    setPresetMenu(null);
    setRenamingPreset({ id: target.id, draft: target.name });
  };

  const handleCommitRenamePreset = () => {
    if (!renamingPreset) return;
    const cleaned = renamingPreset.draft.trim();
    if (!cleaned) {
      setRenamingPreset(null);
      return;
    }
    const next = presets.map((p) => (p.id === renamingPreset.id ? { ...p, name: cleaned } : p));
    persistPresets(next);
    setRenamingPreset(null);
    showPresetNotice(`Renamed to ${cleaned}`);
  };

  const handleDeletePreset = (presetId: string) => {
    const target = presets.find((p) => p.id === presetId);
    if (!target) return;
    const next = presets.filter((p) => p.id !== presetId);
    persistPresets(next);
    if (activePresetId === presetId) setActivePresetId(null);
    setPresetMenu(null);
    showPresetNotice(`Deleted ${target.name}`);
  };

  const handleRestoreAllPresets = () => {
    const defaults = cloneDefaultAdjustPresets();
    persistPresets(defaults);
    setActivePresetId(defaults[0]?.id ?? null);
    setPresetMenu(null);
    if (defaults[0]) {
      applyPresetItem(defaults[0]);
    }
    showPresetNotice('Restored default presets');
  };

  const handleExportPresetsJson = () => {
    const blob = new Blob(
      [JSON.stringify({ type: 'lumenmap_adjust_presets', version: 1, presets }, null, 2)],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lumenmap-adjust-presets.json';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setPresetMenu(null);
    showPresetNotice('Exported presets');
  };

  const handleImportPresetsFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const raw = JSON.parse(String(reader.result || '{}'));
        const list = Array.isArray(raw) ? raw : Array.isArray(raw?.presets) ? raw.presets : [];
        const imported: AdjustPresetItem[] = [];
        for (const item of list) {
          if (item && typeof item.name === 'string' && item.values && typeof item.values === 'object') {
            imported.push({
              id: `preset_imp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              name: item.name.trim() || 'Imported Preset',
              values: { ...DEFAULT_VISUAL_ADJUST, ...item.values },
              color: typeof item.color === 'string' ? item.color : undefined,
              secondaryColor: typeof item.secondaryColor === 'string' ? item.secondaryColor : undefined,
              pinned: Boolean(item.pinned),
            });
          }
        }
        if (imported.length === 0) {
          showPresetNotice('No valid presets found');
          return;
        }
        persistPresets([...imported, ...presets]);
        showPresetNotice(`Imported ${imported.length} preset(s)`);
      } catch {
        showPresetNotice('Invalid preset file');
      }
    };
    reader.readAsText(file);
  };

  const sortedPresets = useMemo(
    () =>
      [...presets].sort((a, b) => {
        if (a.pinned && !b.pinned) return -1;
        if (!a.pinned && b.pinned) return 1;
        return 0;
      }),
    [presets],
  );

  const handleRandomize = () => {
    const r = (min: number, max: number) => Math.round(min + Math.random() * (max - min));
    setActivePresetId(null);
    applyPatch(
      {
        visualAdjust: {
          opacity: r(70, 100),
          color: r(0, 100),
          rainbow: r(0, 95),
          motion: r(25, 95),
          density: r(20, 90),
          shape: r(30, 90),
          warp: r(0, 85),
          detail: r(40, 95),
        },
      },
      true,
    );
  };

  const addEffect = (type: PlayFxType) => {
    if (!selectedShape) return;
    const stage: 'pre' | 'post' = fxStage === 'post' ? 'post' : 'pre';
    const meta = FX_CATALOG.find((c) => c.type === type)!;
    const next: PlayFxItem = {
      id: `fx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      enabled: true,
      amount: meta.defaultAmt,
      speed: meta.hasSpeed ? 35 : 0,
      stage,
    };
    applyPatch({ fxStack: [...fxStack, next] }, true);
    setFxPickerOpen(false);
  };

  const updateFx = (id: string, patch: Partial<PlayFxItem>, isSlider = false) => {
    if (!selectedShape) return;
    const nextStack = fxStack.map((f) => (f.id === id ? { ...f, ...patch } : f));
    if (isSlider) {
      applySliderPatch({ fxStack: nextStack });
    } else {
      applyPatch({ fxStack: nextStack }, true);
    }
  };

  const removeFx = (id: string) => {
    if (!selectedShape) return;
    applyPatch({ fxStack: fxStack.filter((f) => f.id !== id) }, true);
  };

  // Resizable dock handle drag
  const startDockResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const startVh = dockHeightVh;
    const move = (ev: PointerEvent) => {
      const deltaVh = ((startY - ev.clientY) / Math.max(window.innerHeight, 400)) * 100;
      onChangeDockHeightVh(Math.round(Math.max(18, Math.min(62, startVh + deltaVh))));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  // Exact pointer-down snapshot crop drag supporting Crop / Aspect / Uniform
  const startCropDrag = (corner: keyof CornerPins, e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (!selectedShape) return;

    const startRect = getCropRect(crop);
    const startW = Math.max(MIN_CROP_SIZE, startRect.maxX - startRect.minX);
    const startH = Math.max(MIN_CROP_SIZE, startRect.maxY - startRect.minY);
    const startAspect = startW / startH;
    const cx = (startRect.minX + startRect.maxX) * 0.5;
    const cy = (startRect.minY + startRect.maxY) * 0.5;
    const activeMode: VisualFitMode = fitMode === 'fit' ? 'crop' : fitMode;

    // Anchor is the opposite corner for Crop and Aspect modes
    const anchorX = corner === 'tl' || corner === 'bl' ? startRect.maxX : startRect.minX;
    const anchorY = corner === 'tl' || corner === 'tr' ? startRect.minY : startRect.maxY;
    const dirX = corner === 'tl' || corner === 'bl' ? -1 : 1;
    const dirY = corner === 'tl' || corner === 'tr' ? 1 : -1;

    const startCornerX = dirX > 0 ? startRect.maxX : startRect.minX;
    const startCornerY = dirY > 0 ? startRect.maxY : startRect.minY;
    const startDist = Math.max(0.05, Math.hypot(startCornerX - cx, startCornerY - cy));

    let recordedCrop = false;
    const move = (ev: PointerEvent) => {
      const box = cropBoxRef.current?.getBoundingClientRect();
      if (!box) return;
      const px = Math.max(0, Math.min(1, (ev.clientX - box.left) / box.width));
      const py = Math.max(0, Math.min(1, 1 - (ev.clientY - box.top) / box.height));

      let nextMinX = startRect.minX;
      let nextMaxX = startRect.maxX;
      let nextMinY = startRect.minY;
      let nextMaxY = startRect.maxY;

      if (activeMode === 'uniform') {
        // Uniform symmetric scaling around fixed center (cx, cy)
        const dist = Math.hypot(px - cx, py - cy);
        let scale = Math.max(0.15, dist / startDist);
        // Clamp scale so all 4 edges stay strictly inside [0, 1]
        const maxScaleX = Math.min(cx / (startW * 0.5), (1 - cx) / (startW * 0.5));
        const maxScaleY = Math.min(cy / (startH * 0.5), (1 - cy) / (startH * 0.5));
        const minScale = Math.max(MIN_CROP_SIZE / startW, MIN_CROP_SIZE / startH);
        scale = Math.max(minScale, Math.min(scale, maxScaleX, maxScaleY));

        const halfW = startW * 0.5 * scale;
        const halfH = startH * 0.5 * scale;
        nextMinX = cx - halfW;
        nextMaxX = cx + halfW;
        nextMinY = cy - halfH;
        nextMaxY = cy + halfH;
      } else if (activeMode === 'aspect') {
        // Aspect-ratio locked scaling with opposite corner pinned
        const rawW = (px - anchorX) * dirX;
        const rawH = (py - anchorY) * dirY;
        const targetW = Math.max(rawW, rawH * startAspect);
        const maxW = dirX > 0 ? 1 - anchorX : anchorX;
        const maxH = dirY > 0 ? 1 - anchorY : anchorY;
        const maxAllowedW = Math.min(maxW, maxH * startAspect);
        const minAllowedW = Math.max(MIN_CROP_SIZE, MIN_CROP_SIZE * startAspect);
        const clampedW = Math.max(minAllowedW, Math.min(targetW, maxAllowedW));
        const clampedH = clampedW / startAspect;

        const movingX = anchorX + dirX * clampedW;
        const movingY = anchorY + dirY * clampedH;
        nextMinX = Math.min(anchorX, movingX);
        nextMaxX = Math.max(anchorX, movingX);
        nextMinY = Math.min(anchorY, movingY);
        nextMaxY = Math.max(anchorY, movingY);
      } else {
        // Free rectangular Crop resizing (opposite corner stays fixed)
        const movingX = dirX > 0 ? Math.max(anchorX + MIN_CROP_SIZE, px) : Math.min(anchorX - MIN_CROP_SIZE, px);
        const movingY = dirY > 0 ? Math.max(anchorY + MIN_CROP_SIZE, py) : Math.min(anchorY - MIN_CROP_SIZE, py);
        nextMinX = Math.min(anchorX, movingX);
        nextMaxX = Math.max(anchorX, movingX);
        nextMinY = Math.min(anchorY, movingY);
        nextMaxY = Math.max(anchorY, movingY);
      }

      const nextPins = rectToCornerPins(nextMinX, nextMinY, nextMaxX, nextMaxY);
      const rec = !recordedCrop;
      recordedCrop = true;
      applyPatch({ visualFitMode: activeMode, visualCrop: nextPins }, rec);
    };

    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  // Drag inside crop window to reposition/pan it cleanly
  const startCropPan = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!selectedShape) return;
    const startRect = getCropRect(crop);
    const w = startRect.maxX - startRect.minX;
    const h = startRect.maxY - startRect.minY;
    if (w >= 0.99 && h >= 0.99) return;

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    let recordedPan = false;
    const move = (ev: PointerEvent) => {
      const box = cropBoxRef.current?.getBoundingClientRect();
      if (!box) return;
      const dx = (ev.clientX - startClientX) / box.width;
      const dy = -(ev.clientY - startClientY) / box.height;
      const nx = Math.max(0, Math.min(1 - w, startRect.minX + dx));
      const ny = Math.max(0, Math.min(1 - h, startRect.minY + dy));
      const rec = !recordedPan;
      recordedPan = true;
      applyPatch(
        {
          visualFitMode: fitMode === 'fit' ? 'crop' : fitMode,
          visualCrop: rectToCornerPins(nx, ny, nx + w, ny + h),
        },
        rec,
      );
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const setFitMode = (mode: VisualFitMode) => {
    if (!selectedShape) return;
    if (mode === 'fit') {
      applyPatch({ visualFitMode: 'fit', visualCrop: DEFAULT_CROP }, true);
    } else {
      applyPatch({ visualFitMode: mode }, true);
    }
  };

  const backdrop = selectedShape ? getShapeVisualBackdrop(selectedShape) : null;
  const dockRootRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    const el = dockRootRef.current;
    if (!el) return;
    const syncPlayDockHeight = () => {
      const rect = el.getBoundingClientRect();
      if (rect.height > 0) {
        document.documentElement.style.setProperty('--lumen-play-dock-h', `${Math.ceil(rect.height)}px`);
      }
    };
    syncPlayDockHeight();
    const ro = new ResizeObserver(syncPlayDockHeight);
    ro.observe(el);
    window.addEventListener('resize', syncPlayDockHeight);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', syncPlayDockHeight);
      document.documentElement.style.setProperty('--lumen-play-dock-h', '0px');
    };
  }, [dockHeightVh, tab]);

  return (
    <div ref={dockRootRef} className="pointer-events-auto absolute inset-x-0 bottom-0 z-30 flex flex-col border-t border-white/10 bg-[#161424]/95 backdrop-blur-md">
      {/* Draggable resize handle pill */}
      <div
        onPointerDown={startDockResize}
        role="separator"
        aria-orientation="horizontal"
        aria-label="Drag to resize controls panel"
        className="flex cursor-ns-resize touch-none justify-center pt-2 pb-1.5"
      >
        <div className="h-1.5 w-11 rounded-full bg-white/30 transition-colors hover:bg-[#8B7CF6]" />
      </div>

      {/* Tab Body */}
      <div
        style={{ height: `${dockHeightVh}vh` }}
        className="overflow-y-auto px-3 pb-2.5"
      >
        {!selectedShape && !activeSlot ? (
          <div className="py-8 text-center text-xs text-[#9E99B8]">
            No visuals or shapes yet — tap + to add a visual, or switch to Fit mode to map a shape.
          </div>
        ) : tab === 'shapes' ? (
          <div className="space-y-2.5">
            {hasSlotMode && activeSlot ? (
              <>
                {/* Quiet assignment summary */}
                <div className="flex items-center justify-between px-0.5 text-[11px] text-[#9E99B8]">
                  <span className="truncate font-medium text-[#d5d0eb]">{activeSlot.name}</span>
                  <span className="shrink-0 tabular-nums">
                    {!activeSlot.fullProjector && activeSlot.shapeIds.length === 0
                      ? 'No shapes assigned'
                      : [
                          activeSlot.fullProjector ? 'Full projector' : null,
                          activeSlot.shapeIds.length > 0
                            ? `${activeSlot.shapeIds.length} ${activeSlot.shapeIds.length === 1 ? 'shape' : 'shapes'}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                  </span>
                </div>

                {/* Video 1 Assignment Row: Slot 1 = Full Projector, then Shape Thumbnails, then All / Clear */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <button
                    type="button"
                    onClick={() => onToggleVisualSlotFullProjector?.(activeSlot.id)}
                    title="Assign visual to the entire projector output background"
                    className={`flex h-12 min-w-[66px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-2 text-[10px] font-semibold transition-colors ${
                      activeSlot.fullProjector
                        ? 'border-[#34D399] bg-[#34D399]/20 text-white shadow-[0_0_0_1px_rgba(52,211,153,0.35)]'
                        : 'border-white/15 bg-[#242136] text-[#c7c2df] hover:border-white/30 hover:text-white'
                    }`}
                  >
                    <span
                      className={`flex h-6 w-8 items-center justify-center rounded border ${
                        activeSlot.fullProjector
                          ? 'border-[#34D399] bg-[#34D399]/20'
                          : 'border-white/35 bg-black/25'
                      }`}
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </span>
                    <span className="whitespace-nowrap">Full</span>
                  </button>

                  {shapes.map((sh) => {
                    const assigned = activeSlot.shapeIds.includes(sh.id);
                    return (
                      <button
                        key={sh.id}
                        type="button"
                        onClick={() => {
                          onToggleVisualSlotShape?.(activeSlot.id, sh.id);
                          onSelectShape(sh.id);
                        }}
                        className={`flex h-12 shrink-0 items-center gap-2 rounded-xl border px-2.5 text-xs font-medium transition-colors ${
                          assigned
                            ? 'border-[#8B7CF6] bg-[#8B7CF6]/25 text-white'
                            : 'border-white/10 bg-[#242136] text-[#9E99B8] hover:border-white/25 hover:text-white'
                        }`}
                      >
                        <ShapeMiniMapThumb
                          shape={sh}
                          active={assigned}
                          sceneData={sceneMiniMapData}
                          compact
                        />
                        <span className="max-w-[78px] truncate">{sh.name}</span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      const allSelected =
                        shapes.length > 0 && activeSlot.shapeIds.length === shapes.length;
                      if (allSelected) {
                        onClearVisualSlot?.(activeSlot.id);
                      } else {
                        onAssignVisualSlotAll?.(activeSlot.id);
                      }
                    }}
                    className={`h-12 shrink-0 rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
                      shapes.length > 0 && activeSlot.shapeIds.length === shapes.length
                        ? 'border-[#34D399] bg-[#34D399]/20 text-[#34D399]'
                        : 'border-white/10 bg-[#242136] text-white hover:border-white/25'
                    }`}
                  >
                    {shapes.length > 0 && activeSlot.shapeIds.length === shapes.length
                      ? 'Clear'
                      : 'All'}
                  </button>

                  {(activeSlot.fullProjector || activeSlot.shapeIds.length > 0) &&
                    !(shapes.length > 0 && activeSlot.shapeIds.length === shapes.length) && (
                      <button
                        type="button"
                        onClick={() => onClearVisualSlot?.(activeSlot.id)}
                        className="h-12 shrink-0 rounded-xl border border-white/10 bg-[#242136] px-3 text-xs font-medium text-[#d5d0eb] hover:border-white/25 hover:text-white"
                      >
                        Clear
                      </button>
                    )}
                </div>

                {/* Per-Visual Action Grid */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onOpenSelectVisual}
                    className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-[#242136] px-3 py-2.5 text-xs font-medium text-white hover:border-[#8B7CF6]/60"
                  >
                    <Palette className="h-4 w-4 text-[#8B7CF6]" />
                    Replace Visual
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onDuplicateVisualSlot
                        ? onDuplicateVisualSlot(activeSlot.id)
                        : selectedShape && onDuplicateShape(selectedShape.id)
                    }
                    className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-[#242136] px-3 py-2.5 text-xs font-medium text-white hover:bg-[#302c46]"
                  >
                    <Copy className="h-4 w-4 text-[#9E99B8]" />
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onReorderVisualSlot
                        ? onReorderVisualSlot(activeSlot.id, 'down')
                        : selectedShape && onReorderShape(selectedShape.id, 'down')
                    }
                    className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-[#242136] px-3 py-2.5 text-xs font-medium text-white hover:bg-[#302c46]"
                  >
                    <ArrowDown className="h-4 w-4 text-[#9E99B8]" />
                    Move Backward
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onReorderVisualSlot
                        ? onReorderVisualSlot(activeSlot.id, 'up')
                        : selectedShape && onReorderShape(selectedShape.id, 'up')
                    }
                    className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-[#242136] px-3 py-2.5 text-xs font-medium text-white hover:bg-[#302c46]"
                  >
                    <ArrowUp className="h-4 w-4 text-[#9E99B8]" />
                    Move Forward
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onToggleVisualSlotHidden
                        ? onToggleVisualSlotHidden(activeSlot.id)
                        : selectedShape &&
                          onUpdateShape(selectedShape.id, { visible: !selectedShape.visible }, true)
                    }
                    className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-[#242136] px-3 py-2.5 text-xs font-medium text-white hover:bg-[#302c46]"
                  >
                    {!activeSlot.hidden ? (
                      <EyeOff className="h-4 w-4 text-[#9E99B8]" />
                    ) : (
                      <Eye className="h-4 w-4 text-[#34D399]" />
                    )}
                    {!activeSlot.hidden ? 'Hide' : 'Show'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      selectedShape &&
                      applyPatch(
                        {
                          visualAdjust: { ...DEFAULT_VISUAL_ADJUST },
                          colorGrade: { ...DEFAULT_COLOR_GRADE },
                          fxStack: [],
                          visualCrop: DEFAULT_CROP,
                          visualFitMode: 'fit',
                          mediaFitMode: 'fill',
                          mediaZoom: 1,
                          mediaPan: { x: 0, y: 0 },
                        },
                        true,
                      )
                    }
                    className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-[#242136] px-3 py-2.5 text-xs font-medium text-white hover:bg-[#302c46]"
                  >
                    <RotateCcw className="h-4 w-4 text-[#34D399]" />
                    Reset Settings
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onDeleteVisualSlot
                      ? onDeleteVisualSlot(activeSlot.id)
                      : selectedShape && onDeleteShape(selectedShape.id)
                  }
                  className="flex w-full items-center gap-2 rounded-xl border border-[#ef4444]/25 bg-[#ef4444]/10 px-3 py-2.5 text-xs font-semibold text-[#f87171] hover:bg-[#ef4444]/20"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete Visual
                </button>
              </>
            ) : (
              <>
                {/* Legacy Shape Selector Row */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {shapes.map((sh) => {
                    const active = applyAll || sh.id === selectedShape?.id;
                    return (
                      <button
                        key={sh.id}
                        type="button"
                        onClick={() => {
                          setApplyAll(false);
                          onSelectShape(sh.id);
                        }}
                        className={`flex h-12 shrink-0 items-center gap-2 rounded-xl border px-2.5 text-xs font-medium transition-colors ${
                          active
                            ? 'border-[#8B7CF6] bg-[#8B7CF6]/25 text-white'
                            : 'border-white/10 bg-[#242136] text-[#9E99B8] hover:text-white'
                        }`}
                      >
                        <ShapeMiniMapThumb
                          shape={sh}
                          active={active}
                          sceneData={sceneMiniMapData}
                          compact
                        />
                        <span className="max-w-[82px] truncate">{sh.name}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setApplyAll((v) => !v)}
                    className={`h-12 shrink-0 rounded-xl border px-3.5 text-xs font-semibold ${
                      applyAll
                        ? 'border-[#34D399] bg-[#34D399]/20 text-[#34D399]'
                        : 'border-white/10 bg-[#242136] text-white'
                    }`}
                  >
                    {applyAll ? 'Clear' : 'All'}
                  </button>
                </div>

                {/* Action Grid */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onOpenSelectVisual}
                    className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-[#242136] px-3 py-2.5 text-xs font-medium text-white hover:border-[#8B7CF6]/60"
                  >
                    <Palette className="h-4 w-4 text-[#8B7CF6]" />
                    Replace Visual
                  </button>
                  <button
                    type="button"
                    onClick={() => selectedShape && onDuplicateShape(selectedShape.id)}
                    className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-[#242136] px-3 py-2.5 text-xs font-medium text-white hover:bg-[#302c46]"
                  >
                    <Copy className="h-4 w-4 text-[#9E99B8]" />
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => selectedShape && onReorderShape(selectedShape.id, 'down')}
                    className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-[#242136] px-3 py-2.5 text-xs font-medium text-white hover:bg-[#302c46]"
                  >
                    <ArrowDown className="h-4 w-4 text-[#9E99B8]" />
                    Move Backward
                  </button>
                  <button
                    type="button"
                    onClick={() => selectedShape && onReorderShape(selectedShape.id, 'up')}
                    className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-[#242136] px-3 py-2.5 text-xs font-medium text-white hover:bg-[#302c46]"
                  >
                    <ArrowUp className="h-4 w-4 text-[#9E99B8]" />
                    Move Forward
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      selectedShape &&
                      onUpdateShape(selectedShape.id, { visible: !selectedShape.visible }, true)
                    }
                    className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-[#242136] px-3 py-2.5 text-xs font-medium text-white hover:bg-[#302c46]"
                  >
                    {selectedShape?.visible ? (
                      <EyeOff className="h-4 w-4 text-[#9E99B8]" />
                    ) : (
                      <Eye className="h-4 w-4 text-[#34D399]" />
                    )}
                    {selectedShape?.visible ? 'Hide' : 'Show'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      applyPatch(
                        {
                          visualAdjust: { ...DEFAULT_VISUAL_ADJUST },
                          colorGrade: { ...DEFAULT_COLOR_GRADE },
                          fxStack: [],
                          visualCrop: DEFAULT_CROP,
                          visualFitMode: 'fit',
                          mediaFitMode: 'fill',
                          mediaZoom: 1,
                          mediaPan: { x: 0, y: 0 },
                        },
                        true,
                      )
                    }
                    className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-[#242136] px-3 py-2.5 text-xs font-medium text-white hover:bg-[#302c46]"
                  >
                    <RotateCcw className="h-4 w-4 text-[#34D399]" />
                    Reset Settings
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => selectedShape && onDeleteShape(selectedShape.id)}
                  className="flex w-full items-center gap-2 rounded-xl border border-[#ef4444]/25 bg-[#ef4444]/10 px-3 py-2.5 text-xs font-semibold text-[#f87171] hover:bg-[#ef4444]/20"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete Shape
                </button>
              </>
            )}
          </div>
        ) : tab === 'adjust' ? (
          isMediaVisual ? (
            <div className="space-y-2.5">
              {/* Fill / Cover / Contain Framing Mode Selector (Fill = zero margins edge-to-edge) */}
              <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#242136] p-1">
                {(
                  [
                    ['fill', 'Fill (Full)'],
                    ['cover', 'Cover'],
                    ['contain', 'Contain'],
                  ] as Array<[MediaFitMode, string]>
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => applyPatch({ mediaFitMode: mode }, true)}
                    className={`rounded-xl py-2 text-xs font-semibold transition-colors ${
                      mediaFitMode === mode
                        ? 'bg-[#8B7CF6] text-white'
                        : 'text-[#9E99B8] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Scale, Offset X, Offset Y, Opacity, Brightness, Contrast, Saturation, Hue */}
              <div className="space-y-2">
                <div className="flex items-center gap-3 rounded-xl bg-[#242136]/80 px-3 py-2">
                  <span className="w-20 text-xs font-medium text-[#d5d0eb]">Scale</span>
                  <input
                    type="range"
                    min={50}
                    max={250}
                    value={Math.round(mediaZoom * 100)}
                    onChange={(e) => applySliderPatch({ mediaZoom: Number(e.target.value) / 100 })}
                    className="flex-1 accent-[#8B7CF6]"
                  />
                  <span className="w-11 text-right text-xs font-semibold text-white">
                    {Math.round(mediaZoom * 100)}%
                  </span>
                </div>

                <div className="flex items-center gap-3 rounded-xl bg-[#242136]/80 px-3 py-2">
                  <span className="w-20 text-xs font-medium text-[#d5d0eb]">Offset X</span>
                  <input
                    type="range"
                    min={-50}
                    max={50}
                    value={Math.round(mediaPan.x * 100)}
                    onChange={(e) =>
                      applySliderPatch({ mediaPan: { ...mediaPan, x: Number(e.target.value) / 100 } })
                    }
                    className="flex-1 accent-[#8B7CF6]"
                  />
                  <span className="w-11 text-right text-xs font-semibold text-white">
                    {Math.round(mediaPan.x * 100)}%
                  </span>
                </div>

                <div className="flex items-center gap-3 rounded-xl bg-[#242136]/80 px-3 py-2">
                  <span className="w-20 text-xs font-medium text-[#d5d0eb]">Offset Y</span>
                  <input
                    type="range"
                    min={-50}
                    max={50}
                    value={Math.round(mediaPan.y * 100)}
                    onChange={(e) =>
                      applySliderPatch({ mediaPan: { ...mediaPan, y: Number(e.target.value) / 100 } })
                    }
                    className="flex-1 accent-[#8B7CF6]"
                  />
                  <span className="w-11 text-right text-xs font-semibold text-white">
                    {Math.round(mediaPan.y * 100)}%
                  </span>
                </div>

                <div className="flex items-center gap-3 rounded-xl bg-[#242136]/80 px-3 py-2">
                  <span className="w-20 text-xs font-medium text-[#d5d0eb]">Opacity</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={adjust.opacity}
                    onChange={(e) => updateAdjust('opacity', Number(e.target.value))}
                    className="flex-1 accent-[#8B7CF6]"
                  />
                  <span className="w-11 text-right text-xs font-semibold text-white">
                    {adjust.opacity}%
                  </span>
                </div>

                <div className="flex items-center gap-3 rounded-xl bg-[#242136]/80 px-3 py-2">
                  <span className="w-20 text-xs font-medium text-[#d5d0eb]">Brightness</span>
                  <input
                    type="range"
                    min={10}
                    max={200}
                    value={Math.round((colorGrade.brightness ?? 1) * 100)}
                    onChange={(e) => updateColorGrade('brightness', Number(e.target.value) / 100)}
                    className="flex-1 accent-[#8B7CF6]"
                  />
                  <span className="w-11 text-right text-xs font-semibold text-white">
                    {Math.round((colorGrade.brightness ?? 1) * 100)}%
                  </span>
                </div>

                <div className="flex items-center gap-3 rounded-xl bg-[#242136]/80 px-3 py-2">
                  <span className="w-20 text-xs font-medium text-[#d5d0eb]">Contrast</span>
                  <input
                    type="range"
                    min={20}
                    max={200}
                    value={Math.round((colorGrade.contrast ?? 1) * 100)}
                    onChange={(e) => updateColorGrade('contrast', Number(e.target.value) / 100)}
                    className="flex-1 accent-[#8B7CF6]"
                  />
                  <span className="w-11 text-right text-xs font-semibold text-white">
                    {Math.round((colorGrade.contrast ?? 1) * 100)}%
                  </span>
                </div>

                <div className="flex items-center gap-3 rounded-xl bg-[#242136]/80 px-3 py-2">
                  <span className="w-20 text-xs font-medium text-[#d5d0eb]">Saturation</span>
                  <input
                    type="range"
                    min={0}
                    max={200}
                    value={Math.round((colorGrade.saturation ?? 1) * 100)}
                    onChange={(e) => updateColorGrade('saturation', Number(e.target.value) / 100)}
                    className="flex-1 accent-[#8B7CF6]"
                  />
                  <span className="w-11 text-right text-xs font-semibold text-white">
                    {Math.round((colorGrade.saturation ?? 1) * 100)}%
                  </span>
                </div>

                <div className="flex items-center gap-3 rounded-xl bg-[#242136]/80 px-3 py-2">
                  <span className="w-20 text-xs font-medium text-[#d5d0eb]">Hue</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={adjust.color}
                    onChange={(e) => updateAdjust('color', Number(e.target.value))}
                    className="flex-1 accent-[#8B7CF6]"
                  />
                  <span className="w-11 text-right text-xs font-semibold text-white">
                    {Math.round(((adjust.color - 50) / 50) * 180)}°
                  </span>
                </div>
              </div>

              {/* Inline Video / Image Preview */}
              {selectedShape.visualSource === 'video' && selectedShape.videoDataUrl && (
                <div className="overflow-hidden rounded-xl border border-white/10 bg-black">
                  <video
                    src={selectedShape.videoDataUrl}
                    controls
                    playsInline
                    muted
                    preload="metadata"
                    className="max-h-36 w-full object-contain"
                  />
                </div>
              )}

              {/* Quick Media Actions */}
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => applyPatch({ flipH: !selectedShape.flipH }, true)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                    selectedShape.flipH
                      ? 'bg-[#8B7CF6] text-white'
                      : 'border border-white/10 bg-[#242136] text-[#d5d0eb]'
                  }`}
                >
                  Flip H
                </button>
                <button
                  type="button"
                  onClick={() => applyPatch({ flipV: !selectedShape.flipV }, true)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                    selectedShape.flipV
                      ? 'bg-[#8B7CF6] text-white'
                      : 'border border-white/10 bg-[#242136] text-[#d5d0eb]'
                  }`}
                >
                  Flip V
                </button>
                {selectedShape.visualSource === 'video' && (
                  <button
                    type="button"
                    onClick={() => {
                      const vp = { ...DEFAULT_VIDEO_PLAYBACK, ...(selectedShape.videoPlayback ?? {}) };
                      applyPatch({ videoPlayback: { ...vp, playing: !vp.playing } }, true);
                    }}
                    className="rounded-xl border border-white/10 bg-[#242136] px-3 py-1.5 text-xs font-semibold text-[#34D399]"
                  >
                    {(selectedShape.videoPlayback?.playing ?? true) ? 'Pause Video' : 'Play Video'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    applyPatch(
                      {
                        mediaFitMode: 'fill',
                        mediaZoom: 1,
                        mediaPan: { x: 0, y: 0 },
                        flipH: false,
                        flipV: false,
                        visualAdjust: { ...DEFAULT_VISUAL_ADJUST },
                        colorGrade: { ...DEFAULT_COLOR_GRADE },
                      },
                      true,
                    )
                  }
                  className="ml-auto flex items-center gap-1 rounded-xl border border-white/10 bg-[#242136] px-3 py-1.5 text-xs font-semibold text-[#d5d0eb] hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              </div>
            </div>
          ) : isSolidVisual ? (
            <div className="space-y-3">
              {/* Solid Color Swatch Row + Saved Palette Library */}
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                {Array.from(
                  new Set([...SOLID_SWATCHES, ...savedSwatches.map((sw) => sw.hex)]),
                ).map((hex) => {
                  const active = selectedShape.effect.color.toLowerCase() === hex.toLowerCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() =>
                        applyPatch({ effect: { ...selectedShape.effect, color: hex } }, true)
                      }
                      aria-label={`Set solid color ${hex}`}
                      style={{ backgroundColor: hex }}
                      className={`h-8 w-8 shrink-0 rounded-full border-2 transition-transform ${
                        active ? 'scale-110 border-white shadow-lg' : 'border-white/15'
                      }`}
                    />
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    const hex = selectedShape.effect.color;
                    if (savedSwatches.some((s) => s.hex.toLowerCase() === hex.toLowerCase())) {
                      showPresetNotice('Already in swatches');
                      return;
                    }
                    const next = saveCustomSwatches([
                      ...savedSwatches,
                      { id: `sw_${Date.now()}`, name: hex.toUpperCase(), hex },
                    ]);
                    setSavedSwatches(next);
                    showPresetNotice(`Saved swatch ${hex.toUpperCase()}`);
                  }}
                  title="Save active color to Palette Swatches"
                  className="flex h-8 shrink-0 items-center gap-1 rounded-full border border-white/15 bg-[#242136] px-2.5 text-[11px] font-medium text-[#d5d0eb] hover:border-[#8B7CF6] hover:text-white"
                >
                  <Plus className="h-3 w-3" />
                  Save
                </button>
              </div>

              {/* Clean Opacity / Hue / Saturation / Brightness Sliders */}
              <div className="space-y-2">
                <div className="flex items-center gap-3 rounded-xl bg-[#242136]/80 px-3 py-2.5">
                  <span className="w-20 text-xs font-medium text-[#d5d0eb]">Opacity</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={adjust.opacity}
                    onChange={(e) => updateAdjust('opacity', Number(e.target.value))}
                    className="flex-1 accent-[#8B7CF6]"
                  />
                  <span className="w-10 text-right text-xs font-semibold text-white">
                    {adjust.opacity}%
                  </span>
                </div>

                <div className="flex items-center gap-3 rounded-xl bg-[#242136]/80 px-3 py-2.5">
                  <span className="w-20 text-xs font-medium text-[#d5d0eb]">Hue</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={adjust.color}
                    onChange={(e) => updateAdjust('color', Number(e.target.value))}
                    className="flex-1 accent-[#8B7CF6]"
                  />
                  <span className="w-10 text-right text-xs font-semibold text-white">
                    {Math.round(((adjust.color - 50) / 50) * 180)}°
                  </span>
                </div>

                <div className="flex items-center gap-3 rounded-xl bg-[#242136]/80 px-3 py-2.5">
                  <span className="w-20 text-xs font-medium text-[#d5d0eb]">Saturation</span>
                  <input
                    type="range"
                    min={0}
                    max={200}
                    value={Math.round((colorGrade.saturation ?? 1) * 100)}
                    onChange={(e) => updateColorGrade('saturation', Number(e.target.value) / 100)}
                    className="flex-1 accent-[#8B7CF6]"
                  />
                  <span className="w-10 text-right text-xs font-semibold text-white">
                    {Math.round((colorGrade.saturation ?? 1) * 100)}%
                  </span>
                </div>

                <div className="flex items-center gap-3 rounded-xl bg-[#242136]/80 px-3 py-2.5">
                  <span className="w-20 text-xs font-medium text-[#d5d0eb]">Brightness</span>
                  <input
                    type="range"
                    min={10}
                    max={200}
                    value={Math.round((colorGrade.brightness ?? 1) * 100)}
                    onChange={(e) => updateColorGrade('brightness', Number(e.target.value) / 100)}
                    className="flex-1 accent-[#8B7CF6]"
                  />
                  <span className="w-10 text-right text-xs font-semibold text-white">
                    {Math.round((colorGrade.brightness ?? 1) * 100)}%
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {/* Custom Presets: (+) Create, saved presets with colors/pins, Random, Export/Import */}
              <input
                ref={presetFileRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportPresetsFile}
                className="hidden"
              />
              <div className="space-y-1.5">
                <div
                  ref={presetStripRef}
                  className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                  <button
                    type="button"
                    onClick={handleCreatePreset}
                    aria-label="Create new preset from current settings"
                    title="Create new preset (with colors)"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/12 bg-[#242136] text-[#d5d0eb] transition-colors hover:border-[#8B7CF6] hover:bg-[#8B7CF6] hover:text-white active:scale-95"
                  >
                    <Plus className="h-4 w-4" />
                  </button>

                  {sortedPresets.map((preset) => {
                    const isActive = activePresetId === preset.id;
                    return (
                      <div
                        key={preset.id}
                        className={`relative flex shrink-0 items-center rounded-full transition-colors ${
                          isActive
                            ? 'bg-[#8B7CF6] text-white shadow-sm'
                            : 'border border-white/10 bg-[#242136] text-[#d5d0eb] hover:border-white/25'
                        }`}
                      >
                        <button
                          type="button"
                          style={{ WebkitTouchCallout: 'none' }}
                          onPointerDown={(e) => handlePresetPointerDown(preset.id, e)}
                          onPointerMove={handlePresetPointerMove}
                          onPointerUp={clearLongPress}
                          onPointerCancel={clearLongPress}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            clearLongPress();
                            openPresetMenuForElement(preset.id, e.currentTarget.parentElement ?? e.currentTarget);
                          }}
                          onClick={() => {
                            if (longPressTriggeredRef.current) {
                              longPressTriggeredRef.current = false;
                              return;
                            }
                            applyPresetItem(preset);
                          }}
                          title="Tap to apply • Hold or right-click to edit"
                          className={`flex shrink-0 select-none items-center gap-1.5 py-1.5 text-xs font-semibold ${
                            isActive ? 'pl-3 pr-1.5' : 'px-3'
                          }`}
                        >
                          {preset.pinned && (
                            <Pin className="h-2.5 w-2.5 shrink-0 fill-current text-amber-300" />
                          )}
                          {(preset.color || preset.secondaryColor) && (
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/30"
                              style={{
                                background: `linear-gradient(135deg, ${preset.color || '#8B7CF6'}, ${preset.secondaryColor || preset.color || '#34D399'})`,
                              }}
                            />
                          )}
                          <span className="max-w-[110px] truncate">{preset.name}</span>
                        </button>
                        {isActive && (
                          <button
                            type="button"
                            aria-label={`Preset options for ${preset.name}`}
                            title="Update, rename, pin, export, or delete preset"
                            onClick={(e) => {
                              e.stopPropagation();
                              openPresetMenuForElement(preset.id, e.currentTarget.parentElement ?? e.currentTarget);
                            }}
                            className="mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25 active:bg-white/35"
                          >
                            <MoreVertical className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={handleRandomize}
                    className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-[#242136] px-3.5 py-1.5 text-xs font-semibold text-[#34D399] hover:border-[#34D399]/50"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    Random
                  </button>

                  <button
                    type="button"
                    onClick={handleExportPresetsJson}
                    title="Export Adjust Presets JSON"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#242136] text-[#9E99B8] hover:text-white"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => presetFileRef.current?.click()}
                    title="Import Adjust Presets JSON"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#242136] text-[#9E99B8] hover:text-white"
                  >
                    <Upload className="h-3.5 w-3.5" />
                  </button>
                </div>

                {presetNotice && (
                  <div className="px-1 text-[11px] font-medium text-[#34D399]">{presetNotice}</div>
                )}
              </div>

              {/* 8 Live Visual Adjust Sliders */}
              {(
                [
                  ['opacity', 'Opacity'],
                  ['color', 'Color'],
                  ['rainbow', 'Rainbow'],
                  ['motion', 'Motion'],
                  ['density', 'Density'],
                  ['shape', 'Shape'],
                  ['warp', 'Warp'],
                  ['detail', 'Detail'],
                ] as Array<[keyof VisualAdjustParams, string]>
              ).map(([key, label]) => (
                <div key={key} className="flex items-center gap-3 rounded-xl bg-[#242136]/80 px-3 py-2">
                  <span className="w-16 text-xs font-medium text-[#d5d0eb]">{label}</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={adjust[key]}
                    onChange={(e) => updateAdjust(key, Number(e.target.value))}
                    className="flex-1 accent-[#8B7CF6]"
                  />
                  <span className="w-8 text-right text-xs font-semibold text-white">{adjust[key]}</span>
                </div>
              ))}
            </div>
          )
        ) : tab === 'fit' ? (
          <div className="space-y-2.5">
            {/* Padded wrapper so 4 draggable corner handles at 0% / 100% are NEVER clipped */}
            <div className="mx-auto w-full max-w-sm p-3.5">
              <div ref={cropBoxRef} className="relative h-36 w-full select-none">
                <div className="relative h-full w-full overflow-hidden rounded-2xl border border-white/15 bg-[#090810]">
                  {backdrop && (
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background: backdrop.imageUrl || backdrop.videoUrl ? undefined : backdrop.background,
                        filter: backdrop.filter,
                        opacity: Math.max(0.25, backdrop.opacity),
                      }}
                    >
                      {backdrop.imageUrl && (
                        <img
                          src={backdrop.imageUrl}
                          alt=""
                          style={{
                            transform: `scale(${backdrop.flipH ? -backdrop.mediaZoom : backdrop.mediaZoom}, ${backdrop.flipV ? -backdrop.mediaZoom : backdrop.mediaZoom}) translate(${backdrop.mediaPan.x * 100}%, ${-backdrop.mediaPan.y * 100}%)`,
                          }}
                          className={`h-full w-full ${
                            backdrop.mediaFitMode === 'contain'
                              ? 'object-contain'
                              : backdrop.mediaFitMode === 'cover'
                                ? 'object-cover'
                                : 'object-fill'
                          }`}
                        />
                      )}
                      {backdrop.videoUrl && (
                        <video
                          src={backdrop.videoUrl}
                          muted
                          autoPlay
                          loop
                          playsInline
                          style={{
                            transform: `scale(${backdrop.flipH ? -backdrop.mediaZoom : backdrop.mediaZoom}, ${backdrop.flipV ? -backdrop.mediaZoom : backdrop.mediaZoom}) translate(${backdrop.mediaPan.x * 100}%, ${-backdrop.mediaPan.y * 100}%)`,
                          }}
                          className={`h-full w-full ${
                            backdrop.mediaFitMode === 'contain'
                              ? 'object-contain'
                              : backdrop.mediaFitMode === 'cover'
                                ? 'object-cover'
                                : 'object-fill'
                          }`}
                        />
                      )}
                    </div>
                  )}

                  {/* Active crop rectangle (box-shadow dims outside area cleanly) */}
                  <div
                    onPointerDown={startCropPan}
                    style={{
                      left: `${minX * 100}%`,
                      top: `${(1 - maxY) * 100}%`,
                      width: `${(maxX - minX) * 100}%`,
                      height: `${(maxY - minY) * 100}%`,
                      boxShadow: '0 0 0 9999px rgba(9, 8, 16, 0.62)',
                    }}
                    className="absolute cursor-move touch-none border-2 border-white"
                  >
                    {/* Rule-of-thirds alignment grid */}
                    <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 opacity-35">
                      <div className="border-r border-b border-white/50" />
                      <div className="border-r border-b border-white/50" />
                      <div className="border-b border-white/50" />
                      <div className="border-r border-b border-white/50" />
                      <div className="border-r border-b border-white/50" />
                      <div className="border-b border-white/50" />
                      <div className="border-r border-white/50" />
                      <div className="border-r border-white/50" />
                      <div />
                    </div>
                  </div>
                </div>

                {/* 4 Draggable Rectangle Corners — positioned outside overflow-hidden so never clipped */}
                {(
                  [
                    { k: 'tl' as const, x: minX, y: maxY },
                    { k: 'tr' as const, x: maxX, y: maxY },
                    { k: 'br' as const, x: maxX, y: minY },
                    { k: 'bl' as const, x: minX, y: minY },
                  ] as const
                ).map(({ k, x, y }) => (
                  <button
                    key={k}
                    type="button"
                    aria-label={`Drag crop corner ${k}`}
                    onPointerDown={(e) => startCropDrag(k, e)}
                    style={{
                      left: `${x * 100}%`,
                      top: `${(1 - y) * 100}%`,
                      transform: 'translate(-50%, -50%)',
                    }}
                    className="absolute z-10 h-6 w-6 cursor-grab touch-none rounded-full border-2 border-white bg-[#161424]/90 shadow-lg active:scale-110 active:cursor-grabbing active:border-[#34D399]"
                  />
                ))}
              </div>
            </div>

            {isMediaVisual && (
              <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#242136] p-1">
                {(
                  [
                    ['fill', 'Fill (Full)'],
                    ['cover', 'Cover'],
                    ['contain', 'Contain'],
                  ] as Array<[MediaFitMode, string]>
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => applyPatch({ mediaFitMode: mode }, true)}
                    className={`rounded-xl py-1.5 text-xs font-semibold transition-colors ${
                      mediaFitMode === mode
                        ? 'bg-[#8B7CF6] text-white'
                        : 'text-[#9E99B8] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {/* Crop / Aspect / Uniform / Fit mode switcher */}
            <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-[#242136] p-1">
              {(
                [
                  ['crop', 'Crop'],
                  ['aspect', 'Aspect'],
                  ['uniform', 'Uniform'],
                  ['fit', 'Fit'],
                ] as Array<[VisualFitMode, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setFitMode(mode)}
                  className={`rounded-xl py-2 text-xs font-semibold transition-colors ${
                    fitMode === mode
                      ? 'bg-[#8B7CF6] text-white'
                      : 'text-[#9E99B8] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Mode hint + exact crop % readout + Reset */}
            <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-[#9E99B8]">
              <span>
                {fitMode === 'aspect'
                  ? 'Corners lock aspect ratio'
                  : fitMode === 'uniform'
                    ? 'Corners scale from center'
                    : fitMode === 'crop'
                      ? 'Drag corners freely or drag inside to pan'
                      : 'Full frame reset — drag a corner to crop'}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                {(minX > 0.005 || maxX < 0.995 || minY > 0.005 || maxY < 0.995) && (
                  <button
                    type="button"
                    onClick={() => setFitMode('fit')}
                    className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-white/20"
                  >
                    Reset
                  </button>
                )}
                <span className="font-mono text-white/80">
                  {Math.round((maxX - minX) * 100)}% × {Math.round((maxY - minY) * 100)}%
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {/* Pre-Crop / Post-Crop / About Effects Tabs */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex rounded-full bg-[#242136] p-0.5">
                {(
                  [
                    ['pre', 'Pre-Crop'],
                    ['post', 'Post-Crop'],
                    ['about', 'About Effects'],
                  ] as Array<[FxSubTab, string]>
                ).map(([s, label]) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setFxStage(s)}
                    className={`rounded-full px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap ${
                      fxStage === s ? 'bg-[#8B7CF6] text-white' : 'text-[#9E99B8] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {fxStage !== 'about' && (
                <button
                  type="button"
                  onClick={() => setFxPickerOpen(true)}
                  className="flex shrink-0 items-center gap-1 rounded-full bg-[#8B7CF6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7A68F0]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              )}
            </div>

            {fxStage === 'about' ? (
              <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#242136]/80 p-3.5 text-xs leading-relaxed text-[#d5d0eb]">
                <div className="flex items-center gap-2 font-semibold text-white">
                  <Info className="h-4 w-4 text-[#8B7CF6]" />
                  Pre-Crop vs Post-Crop Effects
                </div>
                <p>
                  <strong className="text-white">Pre-Crop</strong> effects transform the visual source before your Fit &amp; Crop window is applied—ideal for tiling, sliding, or kaleidoscoping inside a framed region.
                </p>
                <p>
                  <strong className="text-white">Post-Crop</strong> effects run after cropping across the entire mapped shape—best for rotating, zooming, blurring, or cycling colors uniformly across the edge of your shape.
                </p>
                <p className="text-[#9E99B8]">
                  Stack multiple effects together, toggle individual layers ON/OFF, and adjust Amount or Speed in real time.
                </p>
              </div>
            ) : visibleFx.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/10 py-5 text-center text-xs text-[#9E99B8]">
                Effects stack on top of your visual. Try <strong className="text-white">Kaleidoscope</strong> or <strong className="text-white">Tile</strong>.
              </div>
            ) : (
              visibleFx.map((fx) => {
                const meta = FX_CATALOG.find((c) => c.type === fx.type)!;
                const FxIcon = meta.Icon;
                return (
                  <div key={fx.id} className="space-y-2 rounded-2xl border border-white/10 bg-[#242136] p-3">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-xs font-semibold text-white">
                        <FxIcon className="h-3.5 w-3.5 text-[#8B7CF6]" />
                        {meta.label}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateFx(fx.id, { enabled: !fx.enabled })}
                          className={`rounded-lg px-2 py-1 text-[10px] font-semibold ${
                            fx.enabled ? 'bg-[#34D399]/20 text-[#34D399]' : 'bg-white/10 text-[#9E99B8]'
                          }`}
                        >
                          {fx.enabled ? 'ON' : 'OFF'}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeFx(fx.id)}
                          aria-label={`Remove ${meta.label}`}
                          className="rounded-lg bg-[#ef4444]/15 p-1.5 text-[#f87171] hover:bg-[#ef4444]/25"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    {meta.hasSpeed && (
                      <div className="flex items-center gap-3 text-[11px]">
                        <span className="w-12 text-[#9E99B8]">Speed</span>
                        <input
                          type="range"
                          min={-100}
                          max={100}
                          value={fx.speed}
                          onChange={(e) => updateFx(fx.id, { speed: Number(e.target.value) }, true)}
                          className="flex-1 accent-[#8B7CF6]"
                        />
                        <span className="w-8 text-right font-semibold text-white">{fx.speed}</span>
                      </div>
                    )}
                    <div className="flex items-center gap-3 text-[11px]">
                      <span className="w-12 text-[#9E99B8]">Amount</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={fx.amount}
                        onChange={(e) => updateFx(fx.id, { amount: Number(e.target.value) }, true)}
                        className="flex-1 accent-[#8B7CF6]"
                      />
                      <span className="w-8 text-right font-semibold text-white">{fx.amount}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Multi-Visual Slot Strip (when independent visual slots enabled) */}
      {hasSlotMode && visualSlots && (
        <div className="flex items-center gap-1.5 overflow-x-auto border-t border-white/[0.08] bg-[#161322] px-2 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {visualSlots.map((slot) => {
            const isActive = slot.id === activeSlot?.id;
            const bgStyle: React.CSSProperties =
              slot.mediaDataUrl && slot.visualSource === 'image'
                ? { backgroundImage: `url(${slot.mediaDataUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' }
                : {
                    background: `linear-gradient(135deg, ${slot.effect.color || '#8B7CF6'}, ${slot.effect.secondaryColor || '#34D399'})`,
                  };
            return (
              <button
                key={slot.id}
                type="button"
                onClick={() => onSelectVisualSlot?.(slot.id)}
                title={slot.name}
                style={bgStyle}
                className={`relative h-9 w-12 shrink-0 overflow-hidden rounded-lg border-2 transition-all ${
                  isActive
                    ? 'border-[#8B7CF6] shadow-[0_0_0_1px_rgba(139,124,246,0.5)] scale-[1.03]'
                    : 'border-white/15 opacity-75 hover:opacity-100'
                } ${slot.hidden ? 'grayscale opacity-40' : ''}`}
              >
                {slot.fullProjector && (
                  <span className="absolute bottom-0.5 right-0.5 rounded bg-black/75 px-1 text-[8px] font-bold text-[#34D399]">
                    Full
                  </span>
                )}
              </button>
            );
          })}
          {onAddVisualSlot && (
            <button
              type="button"
              onClick={onAddVisualSlot}
              aria-label="Add visual slot"
              title="Add independent visual to scene"
              className="flex h-9 w-10 shrink-0 items-center justify-center rounded-lg border border-dashed border-white/25 bg-white/[0.04] text-[#d5d0eb] hover:border-[#8B7CF6] hover:text-white"
            >
              <Plus className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {/* Bottom Tab Bar + Visual Swatch + Purple "+" Button */}
      <div className="flex items-center gap-1 border-t border-white/[0.08] bg-[#13111f] px-2 pt-2 pb-[max(8px,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={onOpenSelectVisual}
          title="Select Visual"
          className="flex h-11 w-14 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-gradient-to-br from-[#8B7CF6]/40 to-[#34D399]/30 text-white"
        >
          <Palette className="h-4 w-4" />
        </button>

        <div className="grid flex-1 grid-cols-4 gap-0.5 text-[11px] font-medium">
          {(
            [
              ['shapes', 'Shapes', Grid],
              ['adjust', 'Adjust', SlidersHorizontal],
              ['fit', 'Fit', Move],
              ['effects', `Effects${fxStack.length > 0 ? ' •' : ''}`, Sparkles],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 transition-colors ${
                tab === id ? 'text-[#8B7CF6]' : 'text-[#9E99B8] hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => (onAddVisualSlot ? onAddVisualSlot() : onOpenSelectVisual())}
          aria-label="Add visual"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#8B7CF6] text-white shadow-lg hover:bg-[#7A68F0]"
        >
          <Plus className="h-5 w-5 stroke-[2.5]" />
        </button>
      </div>

      {/* Portaled modals/popovers so backdrop-blur on the dock never traps position:fixed */}
      {typeof document !== 'undefined' &&
        fxPickerOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-end justify-center bg-black/75 p-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:items-center"
            onClick={() => setFxPickerOpen(false)}
          >
            <div
              className="lumen-spring-pop max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/10 bg-[#1e1b2e] p-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-base font-semibold text-white">Add Effects</h3>
                <button
                  type="button"
                  onClick={() => setFxPickerOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-xl text-[#9E99B8] hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {FX_CATALOG.map((item) => {
                  const FxIcon = item.Icon;
                  return (
                    <button
                      key={item.type}
                      type="button"
                      onClick={() => addEffect(item.type)}
                      className="flex items-center gap-2.5 rounded-2xl border border-white/[0.08] bg-[#242136] px-3.5 py-3 text-left text-sm font-medium text-white transition-colors hover:border-[#8B7CF6]"
                    >
                      <FxIcon className="h-4 w-4 shrink-0 text-[#8B7CF6]" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Preset Context Menu Popover (Update / Rename / Delete / Restore All) */}
      {typeof document !== 'undefined' &&
        presetMenu &&
        (() => {
          const menuTarget = presets.find((p) => p.id === presetMenu.presetId);
          if (!menuTarget) return null;
          return createPortal(
            <div
              className="fixed inset-0 z-[90]"
              onClick={() => setPresetMenu(null)}
              onContextMenu={(e) => {
                e.preventDefault();
                setPresetMenu(null);
              }}
            >
              <div
                role="menu"
                aria-label={`Options for ${menuTarget.name}`}
                onClick={(e) => e.stopPropagation()}
                style={{
                  left: `${
                    typeof window !== 'undefined'
                      ? Math.max(12, Math.min(window.innerWidth - 220, presetMenu.x))
                      : presetMenu.x
                  }px`,
                  top: `${
                    typeof window !== 'undefined'
                      ? Math.max(12, Math.min(window.innerHeight - 16, presetMenu.y))
                      : presetMenu.y
                  }px`,
                  transform: presetMenu.openAbove ? 'translateY(-100%)' : 'none',
                }}
                className="fixed w-[208px] max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl border border-white/15 bg-[#1e1b2e]/98 p-1.5 text-sm text-white shadow-2xl backdrop-blur-md"
              >
                <div className="truncate px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#9E99B8]">
                  {menuTarget.name}
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleUpdatePreset(menuTarget.id)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-white transition-colors hover:bg-white/10"
                >
                  <RefreshCw className="h-4 w-4 text-[#d5d0eb]" />
                  <span>Update Preset</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleTogglePinPreset(menuTarget.id)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-white transition-colors hover:bg-white/10"
                >
                  <Pin className={`h-4 w-4 ${menuTarget.pinned ? 'text-amber-300' : 'text-[#d5d0eb]'}`} />
                  <span>{menuTarget.pinned ? 'Unpin Preset' : 'Pin Preset'}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleStartRenamePreset(menuTarget.id)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-white transition-colors hover:bg-white/10"
                >
                  <Pencil className="h-4 w-4 text-[#d5d0eb]" />
                  <span>Rename Preset</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportPresetsJson}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-white transition-colors hover:bg-white/10"
                >
                  <Download className="h-4 w-4 text-[#34D399]" />
                  <span>Export JSON</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleDeletePreset(menuTarget.id)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[#f87171] transition-colors hover:bg-[#ef4444]/15"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Delete Preset</span>
                </button>
                <div className="my-1 border-t border-white/10" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleRestoreAllPresets}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[#d5d0eb] transition-colors hover:bg-white/10 hover:text-white"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Restore All Presets</span>
                </button>
              </div>
            </div>,
            document.body,
          );
        })()}

      {/* Rename Preset Modal */}
      {typeof document !== 'undefined' &&
        renamingPreset &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4"
            onClick={() => setRenamingPreset(null)}
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                handleCommitRenamePreset();
              }}
              className="w-full max-w-xs rounded-2xl border border-white/15 bg-[#1e1b2e] p-4 shadow-2xl"
            >
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Rename Preset</h3>
                <button
                  type="button"
                  onClick={() => setRenamingPreset(null)}
                  aria-label="Close rename dialog"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <input
                type="text"
                autoFocus
                maxLength={32}
                value={renamingPreset.draft}
                onChange={(e) =>
                  setRenamingPreset((prev) => (prev ? { ...prev, draft: e.target.value } : null))
                }
                placeholder="Preset name"
                className="w-full rounded-xl border border-white/15 bg-[#141221] px-3 py-2.5 text-sm text-white placeholder-[#A8A3C4] focus:border-[#8B7CF6] focus:outline-none"
              />
              <div className="mt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRenamingPreset(null)}
                  className="rounded-xl border border-white/10 bg-[#242136] px-3 py-2 text-xs font-semibold text-[#d5d0eb] hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!renamingPreset.draft.trim()}
                  className="flex items-center gap-1.5 rounded-xl bg-[#8B7CF6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#7A68F0] disabled:opacity-45"
                >
                  <Check className="h-3.5 w-3.5" />
                  Save
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )}
    </div>
  );
};
