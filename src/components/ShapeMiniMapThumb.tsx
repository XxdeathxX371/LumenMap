import React, { useMemo } from 'react';
import * as THREE from 'three';
import { MappedShape, Vec2 } from '../types/studio';
import {
  buildShapeMatrix,
  getOutlineCenteredLocalPoints,
  getShapeLocalCorners,
} from '../utils/stageProjection';

export interface MiniMapShapeGeom {
  id: string;
  isMask: boolean;
  visible: boolean;
  /** World-space closed polygon points (in scene XY units) */
  points: Vec2[];
  /** Optional rounded corner radius factor [0..0.45] for quad corner rounding */
  cornerRadius: number;
  /** Whether the polygon was built from smooth curves/circle (skip extra corner rounding) */
  isSmooth: boolean;
  /** Optional inner wireframe segments for 3D cube/box shapes in world XY */
  innerSegments?: Array<[Vec2, Vec2]>;
}

export interface SceneMiniMapData {
  geoms: MiniMapShapeGeom[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

const CIRCLE_SEGMENTS = 24;
const BEZIER_SEGMENTS = 10;

function sampleBilinearQuadPoint(
  tl: Vec2,
  tr: Vec2,
  br: Vec2,
  bl: Vec2,
  u: number,
  v: number,
): Vec2 {
  const topX = tl.x + (tr.x - tl.x) * u;
  const topY = tl.y + (tr.y - tl.y) * u;
  const botX = bl.x + (br.x - bl.x) * u;
  const botY = bl.y + (br.y - bl.y) * u;
  return {
    x: topX + (botX - topX) * v,
    y: topY + (botY - topY) * v,
  };
}

function sampleCubicEdge(
  a: Vec2,
  b: Vec2,
  curve: { c1: Vec2; c2: Vec2 } | undefined,
  rev: boolean,
): Vec2[] {
  if (!curve) return [b];
  const c1x = a.x + (b.x - a.x) / 3 + (rev ? curve.c2.x : curve.c1.x);
  const c1y = a.y + (b.y - a.y) / 3 + (rev ? curve.c2.y : curve.c1.y);
  const c2x = a.x + ((b.x - a.x) * 2) / 3 + (rev ? curve.c1.x : curve.c2.x);
  const c2y = a.y + ((b.y - a.y) * 2) / 3 + (rev ? curve.c1.y : curve.c2.y);

  const out: Vec2[] = [];
  for (let i = 1; i <= BEZIER_SEGMENTS; i++) {
    const t = i / BEZIER_SEGMENTS;
    const mt = 1 - t;
    out.push({
      x:
        mt * mt * mt * a.x +
        3 * mt * mt * t * c1x +
        3 * mt * t * t * c2x +
        t * t * t * b.x,
      y:
        mt * mt * mt * a.y +
        3 * mt * mt * t * c1y +
        3 * mt * t * t * c2y +
        t * t * t * b.y,
    });
  }
  return out;
}

function projectLocalPoint(pt: Vec2, mat: THREE.Matrix4, tmp: THREE.Vector3, z = 0): Vec2 {
  tmp.set(pt.x, pt.y, z).applyMatrix4(mat);
  return { x: tmp.x, y: tmp.y };
}

function buildRoundedQuadPoints(corners: Vec2[], radiusRatio: number): Vec2[] {
  const r = Math.max(0, Math.min(0.45, radiusRatio));
  if (r <= 0.015 || corners.length !== 4) return corners;
  const out: Vec2[] = [];
  const steps = 4;
  for (let i = 0; i < 4; i++) {
    const prev = corners[(i + 3) % 4];
    const curr = corners[i];
    const next = corners[(i + 1) % 4];
    const start = {
      x: curr.x + (prev.x - curr.x) * r,
      y: curr.y + (prev.y - curr.y) * r,
    };
    const end = {
      x: curr.x + (next.x - curr.x) * r,
      y: curr.y + (next.y - curr.y) * r,
    };
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const mt = 1 - t;
      out.push({
        x: mt * mt * start.x + 2 * mt * t * curr.x + t * t * end.x,
        y: mt * mt * start.y + 2 * mt * t * curr.y + t * t * end.y,
      });
    }
  }
  return out;
}

export function computeShapeMiniMapGeom(shape: MappedShape): MiniMapShapeGeom {
  const mat = buildShapeMatrix(shape);
  const tmp = new THREE.Vector3();

  if (shape.type === 'outline' && shape.outlinePoints && shape.outlinePoints.length >= 3) {
    const centered = getOutlineCenteredLocalPoints(shape.outlinePoints);
    return {
      id: shape.id,
      isMask: Boolean(shape.isMask),
      visible: shape.visible,
      points: centered.map((p) => projectLocalPoint(p, mat, tmp)),
      cornerRadius: 0,
      isSmooth: false,
    };
  }

  if (shape.type === 'circle') {
    const c = getShapeLocalCorners(shape);
    const pts: Vec2[] = [];
    for (let i = 0; i < CIRCLE_SEGMENTS; i++) {
      const ang = (i / CIRCLE_SEGMENTS) * Math.PI * 2;
      const u = 0.5 + 0.5 * Math.cos(ang);
      const v = 0.5 - 0.5 * Math.sin(ang);
      const lp = sampleBilinearQuadPoint(c.tl, c.tr, c.br, c.bl, u, v);
      pts.push(projectLocalPoint(lp, mat, tmp));
    }
    return {
      id: shape.id,
      isMask: Boolean(shape.isMask),
      visible: shape.visible,
      points: pts,
      cornerRadius: 0,
      isSmooth: true,
    };
  }

  if (shape.type === 'cube' || shape.type === 'box') {
    // Project front & back corners for crisp 3D box/cube miniature silhouette
    const front = [
      projectLocalPoint({ x: -0.5, y: 0.5 }, mat, tmp, 0.35),
      projectLocalPoint({ x: 0.5, y: 0.5 }, mat, tmp, 0.35),
      projectLocalPoint({ x: 0.5, y: -0.5 }, mat, tmp, 0.35),
      projectLocalPoint({ x: -0.5, y: -0.5 }, mat, tmp, 0.35),
    ];
    const back = [
      projectLocalPoint({ x: -0.32, y: 0.32 }, mat, tmp, -0.35),
      projectLocalPoint({ x: 0.32, y: 0.32 }, mat, tmp, -0.35),
      projectLocalPoint({ x: 0.32, y: -0.32 }, mat, tmp, -0.35),
      projectLocalPoint({ x: -0.32, y: -0.32 }, mat, tmp, -0.35),
    ];
    const innerSegments: Array<[Vec2, Vec2]> = [
      [back[0], back[1]],
      [back[1], back[2]],
      [back[2], back[3]],
      [back[3], back[0]],
      [front[0], back[0]],
      [front[1], back[1]],
      [front[2], back[2]],
      [front[3], back[3]],
    ];
    return {
      id: shape.id,
      isMask: Boolean(shape.isMask),
      visible: shape.visible,
      points: front,
      cornerRadius: 0,
      isSmooth: false,
      innerSegments,
    };
  }

  const c = getShapeLocalCorners(shape);
  const ec = shape.edgeCurves;
  const hasCurve = Boolean(ec && (ec.top || ec.right || ec.bottom || ec.left));

  if (hasCurve) {
    const localPts: Vec2[] = [
      c.tl,
      ...sampleCubicEdge(c.tl, c.tr, ec?.top, false),
      ...sampleCubicEdge(c.tr, c.br, ec?.right, false),
      ...sampleCubicEdge(c.br, c.bl, ec?.bottom, true),
      ...sampleCubicEdge(c.bl, c.tl, ec?.left, true),
    ];
    return {
      id: shape.id,
      isMask: Boolean(shape.isMask),
      visible: shape.visible,
      points: localPts.map((p) => projectLocalPoint(p, mat, tmp)),
      cornerRadius: 0,
      isSmooth: true,
    };
  }

  const localQuad = [c.tl, c.tr, c.br, c.bl];
  const r = Math.max(0, Math.min(0.45, (shape.cornerRadius ?? 0)));
  const finalLocal = r > 0.015 ? buildRoundedQuadPoints(localQuad, r) : localQuad;

  return {
    id: shape.id,
    isMask: Boolean(shape.isMask),
    visible: shape.visible,
    points: finalLocal.map((p) => projectLocalPoint(p, mat, tmp)),
    cornerRadius: r,
    isSmooth: r > 0.015,
  };
}

export function buildSceneMiniMapData(shapes: MappedShape[]): SceneMiniMapData {
  const geoms = shapes.map(computeShapeMiniMapGeom);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const g of geoms) {
    for (const p of g.points) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    if (g.innerSegments) {
      for (const [a, b] of g.innerSegments) {
        if (a.x < minX) minX = a.x;
        if (a.x > maxX) maxX = a.x;
        if (a.y < minY) minY = a.y;
        if (a.y > maxY) maxY = a.y;
        if (b.x < minX) minX = b.x;
        if (b.x > maxX) maxX = b.x;
        if (b.y < minY) minY = b.y;
        if (b.y > maxY) maxY = b.y;
      }
    }
  }
  if (!Number.isFinite(minX)) {
    minX = -1;
    maxX = 1;
    minY = -1;
    maxY = 1;
  }
  return { geoms, minX, maxX, minY, maxY };
}

export function useSceneMiniMapData(shapes: MappedShape[]): SceneMiniMapData {
  return useMemo(() => buildSceneMiniMapData(shapes), [shapes]);
}

function getBounds(geom: MiniMapShapeGeom) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of geom.points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  if (!Number.isFinite(minX)) return { minX: -0.5, maxX: 0.5, minY: -0.5, maxY: 0.5 };
  return { minX, maxX, minY, maxY };
}

interface ShapeMiniMapThumbProps {
  shape: MappedShape;
  active: boolean;
  /** Shared precomputed scene mini-map geometry (all shapes in world space) */
  sceneData?: SceneMiniMapData;
  /** When true, renders the full scene layout inside every button; false renders only this shape */
  showSceneLayout?: boolean;
  /** Optional compact size mode for PlayModeDock pills */
  compact?: boolean;
}

export const ShapeMiniMapThumb: React.FC<ShapeMiniMapThumbProps> = ({
  shape,
  active,
  sceneData,
  showSceneLayout = true,
  compact = false,
}) => {
  const vbW = compact ? 36 : 58;
  const vbH = compact ? 26 : 38;
  const padX = compact ? 4 : 6;
  const padY = compact ? 3 : 4;

  const rendered = useMemo(() => {
    const useScene = showSceneLayout && sceneData && sceneData.geoms.length > 0;
    const allGeoms = useScene ? sceneData.geoms : [computeShapeMiniMapGeom(shape)];

    let bounds = useScene
      ? {
          minX: sceneData.minX,
          maxX: sceneData.maxX,
          minY: sceneData.minY,
          maxY: sceneData.maxY,
        }
      : getBounds(allGeoms[0]);

    const worldW = Math.max(0.15, bounds.maxX - bounds.minX);
    const worldH = Math.max(0.15, bounds.maxY - bounds.minY);
    const cx = (bounds.minX + bounds.maxX) * 0.5;
    const cy = (bounds.minY + bounds.maxY) * 0.5;

    const sc = Math.min((vbW - padX * 2) / worldW, (vbH - padY * 2) / worldH);
    const toSvg = (p: Vec2) => ({
      x: +(vbW * 0.5 + (p.x - cx) * sc).toFixed(1),
      y: +(vbH * 0.5 - (p.y - cy) * sc).toFixed(1),
    });

    const siblings: Array<{
      id: string;
      ptsStr: string;
      visible: boolean;
      isMask: boolean;
      inner?: Array<[Vec2, Vec2]>;
    }> = [];
    let focus: {
      id: string;
      ptsStr: string;
      visible: boolean;
      isMask: boolean;
      inner?: Array<[Vec2, Vec2]>;
    } | null = null;

    for (const g of allGeoms) {
      const ptsStr = g.points
        .map((p) => {
          const sp = toSvg(p);
          return `${sp.x},${sp.y}`;
        })
        .join(' ');
      const inner = g.innerSegments?.map(
        ([a, b]) => [toSvg(a), toSvg(b)] as [Vec2, Vec2],
      );
      const entry = { id: g.id, ptsStr, visible: g.visible, isMask: g.isMask, inner };
      if (g.id === shape.id) {
        focus = entry;
      } else {
        siblings.push(entry);
      }
    }

    return { siblings, focus };
  }, [padX, padY, sceneData, shape, showSceneLayout, vbH, vbW]);

  const mediaPreview = useMemo(() => {
    if (shape.isMask) return null;
    if (shape.visualSource === 'video' && shape.videoDataUrl) {
      return { kind: 'video' as const, src: shape.videoDataUrl };
    }
    if (shape.visualSource === 'image' && shape.mediaDataUrl) {
      return { kind: 'image' as const, src: shape.mediaDataUrl };
    }
    if (shape.visualSource === 'sketch') {
      const src = shape.sketchDataUrl || shape.sketchAnimation?.frames?.[0];
      if (src) return { kind: 'sketch' as const, src };
    }
    return null;
  }, [shape.isMask, shape.mediaDataUrl, shape.sketchAnimation, shape.sketchDataUrl, shape.videoDataUrl, shape.visualSource]);

  const focusClipPath = useMemo(() => {
    if (!mediaPreview || !rendered.focus || rendered.focus.isMask || !rendered.focus.visible) {
      return undefined;
    }
    const coords = rendered.focus.ptsStr
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((pair) => {
        const [rawX, rawY] = pair.split(',').map(Number);
        if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return null;
        const xPct = Math.max(0, Math.min(100, (rawX / vbW) * 100)).toFixed(2);
        const yPct = Math.max(0, Math.min(100, (rawY / vbH) * 100)).toFixed(2);
        return `${xPct}% ${yPct}%`;
      })
      .filter((v): v is string => Boolean(v));
    if (coords.length < 3) return undefined;
    return `polygon(${coords.join(', ')})`;
  }, [mediaPreview, rendered.focus, vbH, vbW]);

  const boxSizeClass = compact ? 'h-[26px] w-[36px] shrink-0' : 'h-[38px] w-[58px] shrink-0';

  const svg = (
    <svg
      viewBox={`0 0 ${vbW} ${vbH}`}
      className={`h-full w-full ${mediaPreview ? 'relative z-10' : ''}`}
      aria-hidden="true"
    >
      {/* Non-selected sibling shapes in their real-time world positions */}
      {rendered.siblings.map((sib) => (
        <g key={sib.id} opacity={sib.visible ? (mediaPreview ? 0.5 : 1) : 0.35}>
          <polygon
            points={sib.ptsStr}
            fill={sib.isMask ? 'rgba(0,0,0,0.45)' : mediaPreview ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.09)'}
            stroke={sib.isMask ? 'rgba(239,68,68,0.55)' : 'rgba(255,255,255,0.42)'}
            strokeWidth={compact ? 0.9 : 1}
            strokeLinejoin="round"
            strokeDasharray={sib.visible ? undefined : '2 2'}
          />
          {sib.inner?.map(([a, b], i) => (
            <line
              key={i}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="rgba(255,255,255,0.3)"
              strokeWidth="0.7"
            />
          ))}
        </g>
      ))}

      {/* This button's target shape highlighted cleanly on top */}
      {rendered.focus && (
        <g opacity={rendered.focus.visible ? 1 : 0.45}>
          <polygon
            points={rendered.focus.ptsStr}
            fill={
              rendered.focus.isMask
                ? 'rgba(0,0,0,0.92)'
                : focusClipPath
                  ? 'rgba(0,0,0,0.06)'
                  : active
                    ? '#FFFFFF'
                    : 'rgba(255,255,255,0.58)'
            }
            stroke={
              rendered.focus.isMask
                ? '#ef4444'
                : active
                  ? '#FFFFFF'
                  : 'rgba(255,255,255,0.88)'
            }
            strokeWidth={compact ? 1.15 : 1.25}
            strokeLinejoin="round"
            strokeDasharray={rendered.focus.visible ? undefined : '2 2'}
          />
          {rendered.focus.inner?.map(([a, b], i) => (
            <line
              key={i}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={
                focusClipPath
                  ? 'rgba(255,255,255,0.65)'
                  : active
                    ? '#161424'
                    : 'rgba(22,20,36,0.75)'
              }
              strokeWidth="0.85"
            />
          ))}
        </g>
      )}
    </svg>
  );

  const mediaBackdrop =
    mediaPreview && focusClipPath ? (
      mediaPreview.kind === 'video' ? (
        <video
          src={mediaPreview.src}
          muted
          playsInline
          autoPlay
          loop
          preload="metadata"
          style={{ clipPath: focusClipPath, WebkitClipPath: focusClipPath }}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <img
          src={mediaPreview.src}
          alt=""
          draggable={false}
          style={{ clipPath: focusClipPath, WebkitClipPath: focusClipPath }}
          className={`pointer-events-none absolute inset-0 h-full w-full ${
            mediaPreview.kind === 'sketch' ? 'bg-black object-contain' : 'object-cover'
          }`}
        />
      )
    ) : null;

  const viewportStage = (
    <span className={`relative block ${boxSizeClass}`}>
      {mediaBackdrop}
      {svg}
    </span>
  );

  if (compact) {
    return (
      <span
        className={`relative flex h-8 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border ${
          active
            ? 'border-white/80 bg-[#1e1b2e]'
            : 'border-white/10 bg-[#161424]/80'
        }`}
      >
        {viewportStage}
      </span>
    );
  }

  return (
    <div
      className={`relative flex h-12 w-[66px] shrink-0 items-center justify-center overflow-hidden rounded-xl border transition-colors ${
        active
          ? 'border-white bg-[#2c2842] shadow-lg shadow-black/45 ring-1 ring-white/25'
          : 'border-white/12 bg-[#1e1b2e]/95 hover:border-white/35'
      } ${!shape.visible ? 'opacity-45' : ''}`}
    >
      {viewportStage}
    </div>
  );
};
