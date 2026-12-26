import * as THREE from 'three';
import { CornerPins, MappedShape, ProjectorSettings, Vec2 } from '../types/studio';
import { createShape } from '../data/defaultScene';

export interface EditorViewZoom {
  zoom: number;
  pan: Vec2;
}

export const DEFAULT_VIEW_ZOOM: EditorViewZoom = { zoom: 1, pan: { x: 0, y: 0 } };

export function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
}

/**
 * Validates that a 4-corner quad [tl, tr, br, bl] is strictly convex (non-self-intersecting)
 * with consistent winding and non-degenerate area.
 */
export function isConvexQuad(pts: [Vec2, Vec2, Vec2, Vec2], minArea = 1e-4): boolean {
  let sign = 0;
  let twiceArea = 0;
  for (let i = 0; i < 4; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const c = pts[(i + 2) % 4];
    if (
      !Number.isFinite(a.x) ||
      !Number.isFinite(a.y) ||
      !Number.isFinite(b.x) ||
      !Number.isFinite(b.y) ||
      !Number.isFinite(c.x) ||
      !Number.isFinite(c.y)
    ) {
      return false;
    }
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < minArea * 0.5) return false;
    const curSign = cross > 0 ? 1 : -1;
    if (sign === 0) sign = curSign;
    else if (curSign !== sign) return false;
    twiceArea += a.x * b.y - b.x * a.y;
  }
  return Math.abs(twiceArea) * 0.5 >= minArea;
}

/**
 * Builds a Three.js PerspectiveCamera matching ProjectionStage's virtual projector camera exactly.
 */
export function buildProjectorCamera(
  projector: ProjectorSettings,
  width: number,
  height: number,
  viewZoom?: EditorViewZoom,
): THREE.PerspectiveCamera {
  const safeW = Math.max(width, 1);
  const safeH = Math.max(height, 1);
  const cam = new THREE.PerspectiveCamera(projector.fov, safeW / safeH, 0.1, 100);
  cam.position.set(projector.position.x, projector.position.y, projector.position.z);
  cam.rotation.set(
    THREE.MathUtils.degToRad(projector.rotation.x),
    THREE.MathUtils.degToRad(projector.rotation.y),
    THREE.MathUtils.degToRad(projector.rotation.z),
  );
  const safeZoom = Math.max(0.25, Math.min(4.0, viewZoom?.zoom ?? 1));
  const panX = viewZoom?.pan?.x ?? 0;
  const panY = viewZoom?.pan?.y ?? 0;
  cam.zoom = safeZoom;
  cam.setViewOffset(
    safeW,
    safeH,
    (-projector.lensShift.x * 0.65 * safeZoom - panX) * safeW,
    (projector.lensShift.y * 0.65 * safeZoom - panY) * safeH,
    safeW,
    safeH,
  );
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
  return cam;
}

export function buildShapeMatrix(shape: MappedShape): THREE.Matrix4 {
  const pos = new THREE.Vector3(shape.position.x, shape.position.y, shape.position.z);
  const euler = new THREE.Euler(
    THREE.MathUtils.degToRad(shape.rotation.x),
    THREE.MathUtils.degToRad(shape.rotation.y),
    THREE.MathUtils.degToRad(shape.rotation.z),
    'XYZ',
  );
  const quat = new THREE.Quaternion().setFromEuler(euler);
  const scl = new THREE.Vector3(shape.scale.x, shape.scale.y, shape.scale.z);
  return new THREE.Matrix4().compose(pos, quat, scl);
}

/**
 * Projects a shape-local XY point into viewport pixel coordinates.
 */
export function localToScreen(
  localPt: Vec2,
  shape: MappedShape,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
): Vec2 {
  const worldPt = new THREE.Vector3(localPt.x, localPt.y, 0).applyMatrix4(buildShapeMatrix(shape));
  return worldToScreen(worldPt, camera, width, height);
}

/**
 * Projects a world-space point into viewport pixel coordinates safely (clamps points behind camera).
 */
export function worldToScreen(
  worldPt: THREE.Vector3,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
): Vec2 {
  const camPt = worldPt.clone().applyMatrix4(camera.matrixWorldInverse);
  if (camPt.z > -0.05) camPt.z = -0.05;
  const v = camPt.applyMatrix4(camera.projectionMatrix);
  if (!Number.isFinite(v.x) || !Number.isFinite(v.y)) {
    return { x: width * 0.5, y: height * 0.5 };
  }
  return {
    x: (v.x * 0.5 + 0.5) * width,
    y: (-v.y * 0.5 + 0.5) * height,
  };
}

/**
 * Intersects a viewport screen ray with a shape's local XY plane and returns local coords.
 */
export function screenToLocal(
  screenX: number,
  screenY: number,
  shape: MappedShape,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
): Vec2 | null {
  const safeW = Math.max(width, 1);
  const safeH = Math.max(height, 1);
  const ndc = new THREE.Vector2((screenX / safeW) * 2 - 1, -(screenY / safeH) * 2 + 1);
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(ndc, camera);

  const shapeMat = buildShapeMatrix(shape);
  const normal = new THREE.Vector3(0, 0, 1).transformDirection(shapeMat).normalize();
  const origin = new THREE.Vector3(shape.position.x, shape.position.y, shape.position.z);
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, origin);
  const hit = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(plane, hit)) return null;

  const invMat = shapeMat.clone().invert();
  hit.applyMatrix4(invMat);
  return { x: hit.x, y: hit.y };
}

/**
 * Intersects a viewport screen ray with the world Z=0 plane and returns world XY.
 */
export function screenToWorldZ0(
  screenX: number,
  screenY: number,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
): THREE.Vector3 {
  const safeW = Math.max(width, 1);
  const safeH = Math.max(height, 1);
  const ndc = new THREE.Vector2((screenX / safeW) * 2 - 1, -(screenY / safeH) * 2 + 1);
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(ndc, camera);
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const hit = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(plane, hit)) {
    return new THREE.Vector3(0, 0, 0);
  }
  return hit;
}

/**
 * Returns the 4 local corner coordinates of a quad shape (unit square [-0.5..0.5] + cornerWarp).
 */
export function getShapeLocalCorners(shape: MappedShape): CornerPins {
  const w = shape.cornerWarp;
  return {
    tl: { x: -0.5 + w.tl.x, y: 0.5 + w.tl.y },
    tr: { x: 0.5 + w.tr.x, y: 0.5 + w.tr.y },
    br: { x: 0.5 + w.br.x, y: -0.5 + w.br.y },
    bl: { x: -0.5 + w.bl.x, y: -0.5 + w.bl.y },
  };
}

/**
 * Returns the centered polygon points for an outline shape (matching ExtrudeGeometry.center()).
 */
export function getOutlineCenteredLocalPoints(points: Vec2[]): Vec2[] {
  if (points.length === 0) return [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  return points.map((p) => ({ x: p.x - cx, y: p.y - cy }));
}

/**
 * Builds a single perspective-mapped quad MappedShape that matches 4 exact screen-space points!
 * Points order: [tl, tr, br, bl].
 */
export function createQuadShapeFromScreenPoints(
  pts: [Vec2, Vec2, Vec2, Vec2],
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
  name: string,
  index: number,
  color: string,
): MappedShape {
  const [tlS, trS, brS, blS] = pts;
  const worldCorners = [tlS, trS, brS, blS].map((p) => screenToWorldZ0(p.x, p.y, camera, width, height));
  const cx = (worldCorners[0].x + worldCorners[1].x + worldCorners[2].x + worldCorners[3].x) * 0.25;
  const cy = (worldCorners[0].y + worldCorners[1].y + worldCorners[2].y + worldCorners[3].y) * 0.25;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const wc of worldCorners) {
    if (wc.x < minX) minX = wc.x;
    if (wc.x > maxX) maxX = wc.x;
    if (wc.y < minY) minY = wc.y;
    if (wc.y > maxY) maxY = wc.y;
  }
  const sx = Math.max(0.25, maxX - minX);
  const sy = Math.max(0.25, maxY - minY);

  const toOffset = (wc: THREE.Vector3, baseX: number, baseY: number): Vec2 => ({
    x: +Math.max(-1.8, Math.min(1.8, (wc.x - cx) / sx - baseX)).toFixed(3),
    y: +Math.max(-1.8, Math.min(1.8, (wc.y - cy) / sy - baseY)).toFixed(3),
  });

  const shape = createShape('square', index);
  return {
    ...shape,
    name,
    position: { x: +cx.toFixed(3), y: +cy.toFixed(3), z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: +sx.toFixed(3), y: +sy.toFixed(3), z: 1 },
    cornerWarp: {
      tl: toOffset(worldCorners[0], -0.5, 0.5),
      tr: toOffset(worldCorners[1], 0.5, 0.5),
      br: toOffset(worldCorners[2], 0.5, -0.5),
      bl: toOffset(worldCorners[3], -0.5, -0.5),
    },
    effect: {
      ...shape.effect,
      color,
      preset: 'shape_aware_neon',
    },
  };
}

/**
 * Ramer-Douglas-Peucker stroke simplification for smooth Freehand Outline drawing.
 */
function perpendicularDistance(pt: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx === 0 && dy === 0) return Math.hypot(pt.x - a.x, pt.y - a.y);
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy));
}

export function simplifyStrokePoints(points: Vec2[], epsilon = 12): Vec2[] {
  if (points.length <= 3) return points;
  let maxDist = 0;
  let maxIdx = 0;
  const first = points[0];
  const last = points[points.length - 1];
  for (let i = 1; i < points.length - 1; i++) {
    const d = perpendicularDistance(points[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }
  if (maxDist > epsilon) {
    const left = simplifyStrokePoints(points.slice(0, maxIdx + 1), epsilon);
    const right = simplifyStrokePoints(points.slice(maxIdx), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

/**
 * Converts a closed screen-space polygon into a centered Outline MappedShape.
 */
export function createOutlineFromScreenPoints(
  screenPts: Vec2[],
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
  index: number,
): MappedShape {
  const worldPts = screenPts.map((p) => {
    const w = screenToWorldZ0(p.x, p.y, camera, width, height);
    return { x: w.x, y: w.y };
  });

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of worldPts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const localPts = worldPts.map((p) => ({
    x: +(p.x - cx).toFixed(3),
    y: +(p.y - cy).toFixed(3),
  }));

  const shape = createShape('outline', index);
  return {
    ...shape,
    position: { x: +cx.toFixed(3), y: +cy.toFixed(3), z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    outlinePoints: localPts,
    effect: {
      ...shape.effect,
      preset: 'shape_aware_neon',
      color: '#34D399',
    },
  };
}

/**
 * Converts a 4-corner warped quad into a freeform Outline shape preserving its exact screen corners
 * so users can insert new polygon points (+) right on any edge!
 */
export function convertQuadToOutline(
  shape: MappedShape,
  insertEdgeIndex: number,
): MappedShape {
  const corners = getShapeLocalCorners(shape);
  const quad: Vec2[] = [corners.tl, corners.tr, corners.br, corners.bl];
  // Scale into world-plane local units matching shape.scale
  const scaled: Vec2[] = quad.map((p) => ({
    x: p.x * shape.scale.x,
    y: p.y * shape.scale.y,
  }));
  const a = scaled[insertEdgeIndex % 4];
  const b = scaled[(insertEdgeIndex + 1) % 4];
  const mid: Vec2 = { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
  scaled.splice((insertEdgeIndex % 4) + 1, 0, mid);

  // Compute centroid offset to keep world position pinned identically
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of scaled) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const ox = (minX + maxX) * 0.5;
  const oy = (minY + maxY) * 0.5;
  const rotZ = THREE.MathUtils.degToRad(shape.rotation.z);
  const dx = ox * Math.cos(rotZ) - oy * Math.sin(rotZ);
  const dy = ox * Math.sin(rotZ) + oy * Math.cos(rotZ);

  return {
    ...shape,
    type: 'outline',
    position: {
      x: +(shape.position.x + dx).toFixed(3),
      y: +(shape.position.y + dy).toFixed(3),
      z: shape.position.z,
    },
    scale: { x: 1, y: 1, z: 1 },
    cornerWarp: {
      tl: { x: 0, y: 0 },
      tr: { x: 0, y: 0 },
      br: { x: 0, y: 0 },
      bl: { x: 0, y: 0 },
    },
    bendAmount: 0,
    outlinePoints: scaled.map((p) => ({
      x: +(p.x - ox).toFixed(3),
      y: +(p.y - oy).toFixed(3),
    })),
  };
}

/**
 * Resets a multi-point Outline back to a clean 4-corner warped Square polygon (used when applying Bend).
 */
export function resetOutlineToQuad(shape: MappedShape): MappedShape {
  const pts = shape.outlinePoints ?? [];
  let minX = -0.8;
  let maxX = 0.8;
  let minY = -0.8;
  let maxY = 0.8;
  if (pts.length >= 3) {
    minX = Infinity;
    maxX = -Infinity;
    minY = Infinity;
    maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }
  const w = Math.max(0.4, (maxX - minX) * shape.scale.x);
  const h = Math.max(0.4, (maxY - minY) * shape.scale.y);
  return {
    ...shape,
    type: 'square',
    scale: { x: +w.toFixed(3), y: +h.toFixed(3), z: 1 },
    outlinePoints: undefined,
    cornerWarp: {
      tl: { x: 0, y: 0 },
      tr: { x: 0, y: 0 },
      br: { x: 0, y: 0 },
      bl: { x: 0, y: 0 },
    },
  };
}

/**
 * Returns a clean patch that straightens skewed corner warp, rotation tilt, and edge curves
 * back into a level rectangle while preserving the shape's current position, scale, flip, and rounding.
 */
export function getStraightenPatch(shape: MappedShape): Partial<MappedShape> {
  if (shape.type === 'outline') {
    const pts = shape.outlinePoints ?? [];
    if (pts.length === 4) {
      const centered = getOutlineCenteredLocalPoints(pts);
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of centered) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const hw = +Math.max(0.15, (maxX - minX) * 0.5).toFixed(4);
      const hh = +Math.max(0.15, (maxY - minY) * 0.5).toFixed(4);
      return {
        rotation: { x: 0, y: 0, z: 0 },
        edgeCurves: undefined,
        bendAmount: 0,
        outlinePoints: [
          { x: -hw, y: hh },
          { x: hw, y: hh },
          { x: hw, y: -hh },
          { x: -hw, y: -hh },
        ],
      };
    }
    return {
      rotation: { x: 0, y: 0, z: 0 },
      edgeCurves: undefined,
      bendAmount: 0,
    };
  }

  return {
    rotation: { x: 0, y: 0, z: 0 },
    cornerWarp: {
      tl: { x: 0, y: 0 },
      tr: { x: 0, y: 0 },
      br: { x: 0, y: 0 },
      bl: { x: 0, y: 0 },
    },
    edgeCurves: undefined,
    bendAmount: 0,
  };
}

