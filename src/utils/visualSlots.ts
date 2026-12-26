import {
  DEFAULT_COLOR_GRADE,
  DEFAULT_VISUAL_ADJUST,
  MappedShape,
  SceneVisualSlot,
  TimelineOverrides,
  TimelineParamTarget,
} from '../types/studio';

export const FULL_PROJECTOR_SHAPE_ID = '__lumen_full_projector_bg__';

export function createVisualSlotFromShape(shape: MappedShape, order: number): SceneVisualSlot {
  return {
    id: `vslot_${shape.id}`,
    name: shape.name,
    hidden: !shape.visible,
    order,
    fullProjector: false,
    shapeIds: [shape.id],
    visualSource: shape.visualSource ?? 'shader',
    effect: { ...shape.effect },
    blendMode: shape.blendMode,
    opacity: shape.opacity ?? 1,
    mediaDataUrl: shape.mediaDataUrl,
    mediaFileName: shape.mediaFileName,
    videoDataUrl: shape.videoDataUrl,
    videoFileName: shape.videoFileName,
    videoPlayback: shape.videoPlayback ? { ...shape.videoPlayback } : undefined,
    sketchDataUrl: shape.sketchDataUrl,
    sketchAnimation: shape.sketchAnimation,
    mediaFitMode: shape.mediaFitMode,
    mediaZoom: shape.mediaZoom,
    mediaPan: shape.mediaPan ? { ...shape.mediaPan } : undefined,
    visualFitMode: shape.visualFitMode,
    visualCrop: shape.visualCrop ? { ...shape.visualCrop } : undefined,
    visualAdjust: shape.visualAdjust ? { ...shape.visualAdjust } : { ...DEFAULT_VISUAL_ADJUST },
    fxStack: shape.fxStack ? shape.fxStack.map((f) => ({ ...f })) : undefined,
    colorGrade: shape.colorGrade ? { ...shape.colorGrade } : { ...DEFAULT_COLOR_GRADE },
    chromaKey: shape.chromaKey ? { ...shape.chromaKey } : undefined,
    colorTint: shape.colorTint ? { ...shape.colorTint } : undefined,
    flipH: shape.flipH,
    flipV: shape.flipV,
    audioBand: shape.audioBand,
  };
}

export function createEmptyVisualSlot(
  order: number,
  effectPreset: MappedShape['effect']['preset'] = 'tunnel_vortex',
  color = '#8B7CF6',
  secondaryColor = '#34D399',
  name?: string,
): SceneVisualSlot {
  return {
    id: `vslot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: name ?? `Visual ${order + 1}`,
    hidden: false,
    order,
    fullProjector: false,
    shapeIds: [],
    visualSource: 'shader',
    effect: {
      preset: effectPreset,
      color,
      secondaryColor,
      speed: 1,
      intensity: 1,
    },
    blendMode: 'normal',
    opacity: 1,
    visualAdjust: { ...DEFAULT_VISUAL_ADJUST },
    colorGrade: { ...DEFAULT_COLOR_GRADE },
  };
}

export function resolveSceneVisualSlots(
  shapes: MappedShape[],
  existing?: SceneVisualSlot[],
): SceneVisualSlot[] {
  if (existing && existing.length > 0) {
    const validShapeIds = new Set(shapes.map((s) => s.id));
    return existing.map((slot, idx) => ({
      ...slot,
      order: typeof slot.order === 'number' ? slot.order : idx,
      shapeIds: (slot.shapeIds ?? []).filter((id) => validShapeIds.has(id)),
    }));
  }
  return shapes.map((s, idx) => createVisualSlotFromShape(s, idx));
}

export function buildFullProjectorShape(slot: SceneVisualSlot): MappedShape {
  return {
    id: FULL_PROJECTOR_SHAPE_ID,
    name: 'Full Projector Background',
    type: 'square',
    visible: !slot.hidden,
    locked: true,
    muted: false,
    layerOrder: -1000,
    position: { x: 0, y: 0, z: -0.25 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 22, y: 14, z: 1 },
    blendMode: slot.blendMode,
    opacity: slot.opacity ?? 1,
    isMask: false,
    effect: { ...slot.effect },
    visualSource: slot.visualSource,
    cornerWarp: {
      tl: { x: 0, y: 0 },
      tr: { x: 0, y: 0 },
      br: { x: 0, y: 0 },
      bl: { x: 0, y: 0 },
    },
    mediaDataUrl: slot.mediaDataUrl,
    mediaFileName: slot.mediaFileName,
    videoDataUrl: slot.videoDataUrl,
    videoFileName: slot.videoFileName,
    videoPlayback: slot.videoPlayback,
    sketchDataUrl: slot.sketchDataUrl,
    sketchAnimation: slot.sketchAnimation,
    mediaFitMode: slot.mediaFitMode ?? 'cover',
    mediaZoom: slot.mediaZoom ?? 1,
    mediaPan: slot.mediaPan ?? { x: 0, y: 0 },
    visualFitMode: slot.visualFitMode ?? 'fit',
    visualCrop: slot.visualCrop,
    visualAdjust: slot.visualAdjust,
    fxStack: slot.fxStack,
    colorGrade: slot.colorGrade,
    chromaKey: slot.chromaKey,
    colorTint: slot.colorTint,
    flipH: slot.flipH,
    flipV: slot.flipV,
    audioBand: slot.audioBand,
  };
}

export function applyVisualSlotToShape(shape: MappedShape, slot: SceneVisualSlot): MappedShape {
  return {
    ...shape,
    visualSource: slot.visualSource,
    effect: { ...slot.effect },
    blendMode: slot.blendMode,
    opacity: slot.opacity ?? shape.opacity ?? 1,
    mediaDataUrl: slot.mediaDataUrl,
    mediaFileName: slot.mediaFileName,
    videoDataUrl: slot.videoDataUrl,
    videoFileName: slot.videoFileName,
    videoPlayback: slot.videoPlayback,
    sketchDataUrl: slot.sketchDataUrl,
    sketchAnimation: slot.sketchAnimation,
    mediaFitMode: slot.mediaFitMode,
    mediaZoom: slot.mediaZoom,
    mediaPan: slot.mediaPan,
    visualFitMode: slot.visualFitMode,
    visualCrop: slot.visualCrop,
    visualAdjust: slot.visualAdjust,
    fxStack: slot.fxStack,
    colorGrade: slot.colorGrade,
    chromaKey: slot.chromaKey,
    colorTint: slot.colorTint,
    flipH: slot.flipH,
    flipV: slot.flipV,
    audioBand: slot.audioBand,
  };
}

export function getActiveFullProjectorShape(
  slots?: SceneVisualSlot[],
): MappedShape | null {
  if (!slots || slots.length === 0) return null;
  const visibleBg = [...slots]
    .filter((s) => s.fullProjector && !s.hidden)
    .sort((a, b) => a.order - b.order);
  if (visibleBg.length === 0) return null;
  return buildFullProjectorShape(visibleBg[visibleBg.length - 1]);
}

export function applyTimelineOverridesToShape(
  shape: MappedShape,
  overrides: TimelineOverrides | null,
): MappedShape {
  if (!overrides) return shape;
  const scoped = overrides.scopedParams?.[shape.id];
  const merged: Partial<Record<TimelineParamTarget, number>> = {
    ...overrides.params,
    ...(scoped ?? {}),
  };
  if (Object.keys(merged).length === 0) return shape;

  const next: MappedShape = { ...shape };

  if (typeof merged.opacity === 'number') {
    next.opacity = Math.max(0, Math.min(1, (shape.opacity ?? 1) * merged.opacity));
  }
  if (typeof merged.intensity === 'number') {
    next.effect = {
      ...next.effect,
      intensity: Math.max(0, Math.min(4, (shape.effect.intensity ?? 1) * merged.intensity)),
    };
  }
  if (typeof merged.speed === 'number') {
    next.effect = {
      ...next.effect,
      speed: Math.max(0, Math.min(6, (shape.effect.speed ?? 1) * merged.speed)),
    };
  }
  if (typeof merged.hue === 'number') {
    const cg = shape.colorGrade ?? DEFAULT_COLOR_GRADE;
    next.colorGrade = { ...cg, hue: cg.hue + merged.hue };
  }
  const isFullBg = shape.id === FULL_PROJECTOR_SHAPE_ID;
  if (!isFullBg && typeof merged.scale === 'number') {
    next.scale = {
      x: shape.scale.x * merged.scale,
      y: shape.scale.y * merged.scale,
      z: shape.scale.z * merged.scale,
    };
  }
  if (!isFullBg && typeof merged.rotation === 'number') {
    next.rotation = {
      ...shape.rotation,
      z: shape.rotation.z + merged.rotation,
    };
  }
  if (typeof merged.fxAmount === 'number' && shape.fxStack && shape.fxStack.length > 0) {
    next.fxStack = shape.fxStack.map((f) => ({
      ...f,
      amount: Math.max(0, Math.min(100, f.amount * merged.fxAmount!)),
    }));
  }
  if (
    typeof merged.bgStrength === 'number' ||
    typeof merged.bgSoftness === 'number' ||
    typeof merged.bgDespill === 'number'
  ) {
    const ck = shape.chromaKey ?? {
      enabled: true,
      mode: 'luma' as const,
      color: '#000000',
      tolerance: 0.14,
      softness: 0.12,
      despill: 0.35,
      invert: false,
    };
    next.chromaKey = {
      ...ck,
      enabled: true,
      tolerance: typeof merged.bgStrength === 'number' ? merged.bgStrength : ck.tolerance,
      softness: typeof merged.bgSoftness === 'number' ? merged.bgSoftness : ck.softness,
      despill: typeof merged.bgDespill === 'number' ? merged.bgDespill : ck.despill,
    };
  }
  return next;
}
