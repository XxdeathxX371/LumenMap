import {
  MappedShape,
  ParametricShapeConfig,
  ParametricShapeKind,
  Vec2,
} from '../types/studio';
import { createShape } from '../data/defaultScene';

export interface ParametricShapeMeta {
  kind: ParametricShapeKind;
  label: string;
  description: string;
}

export const PARAMETRIC_SHAPE_CATALOG: ParametricShapeMeta[] = [
  { kind: 'triangle', label: 'Triangle', description: 'Adjustable peak tilt' },
  { kind: 'polygon', label: 'Polygon', description: '3–12 sides or Star' },
  { kind: 'arch', label: 'Arch', description: 'Curved dome top' },
  { kind: 'ring', label: 'Ring', description: 'Hollow circle halo' },
  { kind: 'ribbon', label: 'Ribbon', description: 'Thin LED light bar' },
  { kind: 'grid_panel', label: 'Grid Wall', description: 'Auto-spaced tiles' },
  { kind: 'frame', label: 'Frame', description: 'Hollow border rig' },
];

export const SHAPE_COLOR_TAGS: string[] = [
  '#8B7CF6',
  '#34D399',
  '#38BDF8',
  '#F43F5E',
  '#F59E0B',
  '#EC4899',
  '#A855F7',
  '#94A3B8',
];

export function generateOutlinePoints(config: ParametricShapeConfig): Vec2[] {
  switch (config.kind) {
    case 'triangle': {
      const skew = Math.max(-0.7, Math.min(0.7, config.skew ?? 0));
      return [
        { x: skew, y: 1.0 },
        { x: 1.0, y: -0.85 },
        { x: -1.0, y: -0.85 },
      ];
    }
    case 'polygon': {
      const sides = Math.max(3, Math.min(12, Math.round(config.sides ?? 6)));
      const star = Boolean(config.starMode);
      const inner = Math.max(0.2, Math.min(0.85, config.starInnerRatio ?? 0.48));
      const count = star ? sides * 2 : sides;
      const pts: Vec2[] = [];
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count - Math.PI / 2;
        const r = star && i % 2 === 1 ? inner : 1.0;
        pts.push({
          x: +(Math.cos(angle) * r).toFixed(4),
          y: +(-Math.sin(angle) * r).toFixed(4),
        });
      }
      return pts;
    }
    case 'arch': {
      const archH = Math.max(0.15, Math.min(1.2, config.archHeight ?? 0.85));
      const pts: Vec2[] = [
        { x: -0.95, y: -1.0 },
        { x: 0.95, y: -1.0 },
      ];
      const baseTopY = 1.0 - archH;
      const segs = 12;
      for (let i = 0; i <= segs; i += 1) {
        const t = i / segs;
        const theta = t * Math.PI;
        pts.push({
          x: +(Math.cos(theta) * 0.95).toFixed(4),
          y: +(baseTopY + Math.sin(theta) * archH).toFixed(4),
        });
      }
      return pts;
    }
    default:
      return [
        { x: -1, y: -1 },
        { x: 1, y: -1 },
        { x: 1, y: 1 },
        { x: -1, y: 1 },
      ];
  }
}

/**
 * Generates a native 3x3 curved mesh warp grid for Cylinder or Dome projection surfaces.
 */
export function buildCurveMeshWarp(
  curveMode: 'none' | 'cylinder' | 'dome',
  curveAmount: number,
): Vec2[] {
  const amt = Math.max(-100, Math.min(100, curveAmount)) / 100;
  const pts: Vec2[] = [];
  // Row-major 3x3: top (r=0), mid (r=1), bottom (r=2); left (c=0), center (c=1), right (c=2)
  for (let r = 0; r < 3; r += 1) {
    const ny = r === 0 ? 1 : r === 1 ? 0 : -1;
    for (let c = 0; c < 3; c += 1) {
      const nx = c === 0 ? -1 : c === 1 ? 0 : 1;
      if (curveMode === 'none' || Math.abs(amt) < 0.001) {
        pts.push({ x: 0, y: 0 });
      } else if (curveMode === 'cylinder') {
        // Horizontal barrel/column arc: top & bottom bow symmetrically at center
        const bowY = nx === 0 ? amt * 0.28 * ny : 0;
        const squeezeX = r === 1 ? 0 : -nx * Math.abs(amt) * 0.08;
        pts.push({ x: +squeezeX.toFixed(4), y: +bowY.toFixed(4) });
      } else {
        // Dome: radial pillow warp pushing middle edges outward
        const dx = nx * (r === 1 ? amt * 0.24 : 0);
        const dy = ny * (c === 1 ? amt * 0.24 : 0);
        pts.push({ x: +dx.toFixed(4), y: +dy.toFixed(4) });
      }
    }
  }
  return pts;
}

export function buildParametricShapes(
  kind: ParametricShapeKind,
  baseIndex: number,
  overrides?: Partial<ParametricShapeConfig>,
): MappedShape[] {
  const seed = Date.now();
  const makeId = (idx: number) => `shape_${seed}_${idx}_${Math.random().toString(36).slice(2, 6)}`;

  switch (kind) {
    case 'triangle': {
      const config: ParametricShapeConfig = { kind: 'triangle', skew: 0, ...overrides };
      return [
        {
          ...createShape('outline', baseIndex),
          id: makeId(0),
          name: `Triangle ${baseIndex + 1}`,
          scale: { x: 1.5, y: 1.5, z: 1 },
          outlinePoints: generateOutlinePoints(config),
          parametric: config,
          effect: { preset: 'shape_aware_neon', color: '#38BDF8', secondaryColor: '#8B7CF6', speed: 1.0, intensity: 1.3 },
        },
      ];
    }
    case 'polygon': {
      const config: ParametricShapeConfig = {
        kind: 'polygon',
        sides: 6,
        starMode: false,
        starInnerRatio: 0.48,
        ...overrides,
      };
      return [
        {
          ...createShape('outline', baseIndex),
          id: makeId(0),
          name: `${config.starMode ? 'Star' : 'Hexagon'} ${baseIndex + 1}`,
          scale: { x: 1.45, y: 1.45, z: 1 },
          outlinePoints: generateOutlinePoints(config),
          parametric: config,
          effect: { preset: 'geometric_shimmer', color: '#8B7CF6', secondaryColor: '#34D399', speed: 1.0, intensity: 1.3 },
        },
      ];
    }
    case 'arch': {
      const config: ParametricShapeConfig = { kind: 'arch', archHeight: 0.85, ...overrides };
      return [
        {
          ...createShape('outline', baseIndex),
          id: makeId(0),
          name: `Arch ${baseIndex + 1}`,
          scale: { x: 1.75, y: 2.0, z: 1 },
          outlinePoints: generateOutlinePoints(config),
          parametric: config,
          effect: { preset: 'contour_waves', color: '#34D399', secondaryColor: '#22D3EE', speed: 0.95, intensity: 1.35 },
        },
      ];
    }
    case 'ring': {
      const inner = Math.max(0.15, Math.min(0.88, overrides?.innerRadius ?? 0.58));
      const config: ParametricShapeConfig = { kind: 'ring', innerRadius: inner };
      const outerShape: MappedShape = {
        ...createShape('circle', baseIndex),
        id: makeId(0),
        name: `Ring ${baseIndex + 1}`,
        scale: { x: 2.2, y: 2.2, z: 1 },
        parametric: config,
        effect: { preset: 'rainbow_pulse', color: '#22D3EE', secondaryColor: '#A855F7', speed: 1.0, intensity: 1.3 },
      };
      const innerCutout: MappedShape = {
        ...createShape('circle', baseIndex + 1),
        id: makeId(1),
        name: `Ring Hole ${baseIndex + 1}`,
        isMask: true,
        position: { ...outerShape.position, z: 0.04 },
        scale: { x: +(2.2 * inner).toFixed(3), y: +(2.2 * inner).toFixed(3), z: 1 },
        parametric: config,
      };
      return [outerShape, innerCutout];
    }
    case 'ribbon': {
      const config: ParametricShapeConfig = { kind: 'ribbon', ...overrides };
      return [
        {
          ...createShape('square', baseIndex),
          id: makeId(0),
          name: `LED Bar ${baseIndex + 1}`,
          scale: { x: 4.2, y: 0.36, z: 1 },
          cornerRadius: 0.45,
          parametric: config,
          effect: { preset: 'pixel_matrix', color: '#F43F5E', secondaryColor: '#8B7CF6', speed: 1.35, intensity: 1.4 },
        },
      ];
    }
    case 'frame': {
      const bw = Math.max(0.08, Math.min(0.45, overrides?.borderWidth ?? 0.16));
      const config: ParametricShapeConfig = { kind: 'frame', borderWidth: bw };
      const outerW = 3.8;
      const outerH = 2.4;
      const outerShape: MappedShape = {
        ...createShape('square', baseIndex),
        id: makeId(0),
        name: `Frame ${baseIndex + 1}`,
        scale: { x: outerW, y: outerH, z: 1 },
        parametric: config,
        effect: { preset: 'shape_aware_neon', color: '#F59E0B', secondaryColor: '#EC4899', speed: 1.0, intensity: 1.35 },
      };
      const cutout: MappedShape = {
        ...createShape('square', baseIndex + 1),
        id: makeId(1),
        name: `Frame Cutout ${baseIndex + 1}`,
        isMask: true,
        position: { ...outerShape.position, z: 0.05 },
        scale: {
          x: +(outerW * (1 - bw * 2)).toFixed(3),
          y: +(outerH * (1 - bw * 2)).toFixed(3),
          z: 1,
        },
        parametric: config,
      };
      return [outerShape, cutout];
    }
    case 'grid_panel': {
      const rows = Math.max(1, Math.min(6, Math.round(overrides?.rows ?? 2)));
      const cols = Math.max(1, Math.min(6, Math.round(overrides?.cols ?? 3)));
      const gap = Math.max(0.02, Math.min(0.5, overrides?.gap ?? 0.16));
      const totalW = 4.2;
      const totalH = 2.4;
      const cellW = (totalW - gap * (cols - 1)) / cols;
      const cellH = (totalH - gap * (rows - 1)) / rows;
      const shapes: MappedShape[] = [];
      let idx = 0;
      const groupId = `grid_${seed}`;
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const x = -totalW / 2 + cellW / 2 + c * (cellW + gap);
          const y = totalH / 2 - cellH / 2 - r * (cellH + gap);
          shapes.push({
            ...createShape('square', baseIndex + idx),
            id: makeId(idx),
            groupId,
            name: `Tile ${r + 1}×${c + 1}`,
            position: { x: +x.toFixed(3), y: +y.toFixed(3), z: 0 },
            scale: { x: +Math.max(0.2, cellW).toFixed(3), y: +Math.max(0.2, cellH).toFixed(3), z: 1 },
            parametric: { kind: 'grid_panel', rows, cols, gap },
            effect: {
              preset: (idx % 2 === 0 ? 'pixel_matrix' : 'synthwave_grid'),
              color: idx % 2 === 0 ? '#38BDF8' : '#8B7CF6',
              secondaryColor: '#34D399',
              speed: 1.1,
              intensity: 1.25,
            },
          });
          idx += 1;
        }
      }
      return shapes;
    }
  }
}

export type AlignMode = 'left' | 'center_x' | 'right' | 'top' | 'center_y' | 'bottom';
export type DistributeMode = 'horizontal' | 'vertical';

export function computeAlignedPatches(
  targets: MappedShape[],
  mode: AlignMode,
): Array<{ id: string; patch: Partial<MappedShape> }> {
  if (targets.length === 0) return [];
  if (targets.length === 1) {
    // Align single shape to stage center / edge
    const s = targets[0];
    const hw = Math.abs(s.scale.x) * 0.5;
    const hh = Math.abs(s.scale.y) * 0.5;
    const pos = { ...s.position };
    if (mode === 'center_x') pos.x = 0;
    if (mode === 'center_y') pos.y = 0;
    if (mode === 'left') pos.x = +(-3.2 + hw).toFixed(3);
    if (mode === 'right') pos.x = +(3.2 - hw).toFixed(3);
    if (mode === 'top') pos.y = +(1.9 - hh).toFixed(3);
    if (mode === 'bottom') pos.y = +(-1.9 + hh).toFixed(3);
    return [{ id: s.id, patch: { position: pos } }];
  }
  const minX = Math.min(...targets.map((s) => s.position.x - Math.abs(s.scale.x) * 0.5));
  const maxX = Math.max(...targets.map((s) => s.position.x + Math.abs(s.scale.x) * 0.5));
  const minY = Math.min(...targets.map((s) => s.position.y - Math.abs(s.scale.y) * 0.5));
  const maxY = Math.max(...targets.map((s) => s.position.y + Math.abs(s.scale.y) * 0.5));
  const midX = (minX + maxX) * 0.5;
  const midY = (minY + maxY) * 0.5;

  return targets.map((s) => {
    const hw = Math.abs(s.scale.x) * 0.5;
    const hh = Math.abs(s.scale.y) * 0.5;
    const pos = { ...s.position };
    if (mode === 'left') pos.x = +(minX + hw).toFixed(3);
    if (mode === 'right') pos.x = +(maxX - hw).toFixed(3);
    if (mode === 'center_x') pos.x = +midX.toFixed(3);
    if (mode === 'top') pos.y = +(maxY - hh).toFixed(3);
    if (mode === 'bottom') pos.y = +(minY + hh).toFixed(3);
    if (mode === 'center_y') pos.y = +midY.toFixed(3);
    return { id: s.id, patch: { position: pos } };
  });
}

export function computeDistributedPatches(
  targets: MappedShape[],
  mode: DistributeMode,
): Array<{ id: string; patch: Partial<MappedShape> }> {
  if (targets.length < 3) return [];
  const sorted = [...targets].sort((a, b) =>
    mode === 'horizontal' ? a.position.x - b.position.x : a.position.y - b.position.y,
  );
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const start = mode === 'horizontal' ? first.position.x : first.position.y;
  const end = mode === 'horizontal' ? last.position.x : last.position.y;
  const step = (end - start) / (sorted.length - 1);
  return sorted.map((s, idx) => ({
    id: s.id,
    patch: {
      position: {
        ...s.position,
        x: mode === 'horizontal' ? +(start + step * idx).toFixed(3) : s.position.x,
        y: mode === 'vertical' ? +(start + step * idx).toFixed(3) : s.position.y,
      },
    },
  }));
}
