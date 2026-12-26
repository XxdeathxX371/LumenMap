import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EyeOff, Pipette, Shapes } from 'lucide-react';

export type HeroParticleShape = 'projector' | 'prism' | 'arch' | 'sphere' | 'ring';
export type ProjectorHeroScope = 'home' | 'editor';

interface Particle3D {
  x: number;
  y: number;
  z: number;
  size: number;
  intensity: number;
  kind: 'core' | 'accent' | 'glow' | 'dust';
  phase: number;
}

const HERO_SHAPES: Array<{ id: HeroParticleShape; label: string }> = [
  { id: 'projector', label: 'Projector' },
  { id: 'prism', label: 'Prism' },
  { id: 'arch', label: 'Arch' },
  { id: 'sphere', label: 'Sphere' },
  { id: 'ring', label: 'Wave Ring' },
];

const COLOR_PRESETS: Array<{ label: string; hex: string }> = [
  { label: 'Pure White', hex: '#F1EFFA' },
  { label: 'Violet', hex: '#A78BFA' },
  { label: 'Cyan', hex: '#38BDF8' },
  { label: 'Emerald', hex: '#34D399' },
  { label: 'Amber', hex: '#FBBF24' },
  { label: 'Rose', hex: '#FB7185' },
  { label: 'Blue', hex: '#60A5FA' },
  { label: 'Magenta', hex: '#E879F9' },
];

const STORAGE_COLOR_KEY = 'lumenmap_empty_projector_color';
const STORAGE_SHAPE_KEY = 'lumenmap_hero_3d_shape';
const STORAGE_ROTATE_KEY = 'lumenmap_hero_3d_rotate_enabled';
const STORAGE_ZOOM_KEY = 'lumenmap_hero_3d_zoom_enabled';

const COLOR_EVENT = 'lumenmap-projector-color-change';
const SHAPE_EVENT = 'lumenmap-projector-shape-change';
const VISIBILITY_EVENT = 'lumenmap-projector-visibility-change';
const ROTATE_EVENT = 'lumenmap-projector-rotate-change';
const ZOOM_EVENT = 'lumenmap-projector-zoom-change';

const DEFAULT_COLOR = '#F1EFFA';
const DEFAULT_SHAPE: HeroParticleShape = 'projector';
const PARTICLE_COUNT = 1080;
const MIN_ZOOM = 0.65;
const MAX_ZOOM = 1.85;

function visibilityStorageKey(scope: ProjectorHeroScope): string {
  return scope === 'home'
    ? 'lumenmap_home_3d_projector_enabled'
    : 'lumenmap_editor_3d_projector_enabled';
}

export function useProjectorHeroEnabled(
  scope: ProjectorHeroScope,
): [boolean, (next: boolean) => void] {
  const [enabled, setEnabled] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(visibilityStorageKey(scope)) !== '0';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const onSync = (e: Event) => {
      const detail = (e as CustomEvent<{ scope: ProjectorHeroScope; enabled: boolean }>).detail;
      if (detail && detail.scope === scope) {
        setEnabled((prev) => (prev === detail.enabled ? prev : detail.enabled));
      }
    };
    window.addEventListener(VISIBILITY_EVENT, onSync);
    return () => window.removeEventListener(VISIBILITY_EVENT, onSync);
  }, [scope]);

  const update = useCallback(
    (next: boolean) => {
      setEnabled(next);
      try {
        window.localStorage.setItem(visibilityStorageKey(scope), next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      window.dispatchEvent(
        new CustomEvent(VISIBILITY_EVENT, { detail: { scope, enabled: next } }),
      );
    },
    [scope],
  );

  return [enabled, update];
}

function createSyncedBoolHook(storageKey: string, eventName: string) {
  return function useSyncedBool(): [boolean, (next: boolean) => void] {
    const [enabled, setEnabled] = useState<boolean>(() => {
      try {
        return window.localStorage.getItem(storageKey) !== '0';
      } catch {
        return true;
      }
    });

    useEffect(() => {
      const onSync = (e: Event) => {
        const next = (e as CustomEvent<boolean>).detail;
        if (typeof next === 'boolean') {
          setEnabled((prev) => (prev === next ? prev : next));
        }
      };
      window.addEventListener(eventName, onSync);
      return () => window.removeEventListener(eventName, onSync);
    }, []);

    const update = useCallback((next: boolean) => {
      setEnabled(next);
      try {
        window.localStorage.setItem(storageKey, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      window.dispatchEvent(new CustomEvent(eventName, { detail: next }));
    }, []);

    return [enabled, update];
  };
}

export const useProjectorHeroRotateEnabled = createSyncedBoolHook(
  STORAGE_ROTATE_KEY,
  ROTATE_EVENT,
);
export const useProjectorHeroZoomEnabled = createSyncedBoolHook(
  STORAGE_ZOOM_KEY,
  ZOOM_EVENT,
);

function isValidShape(v: string | null): v is HeroParticleShape {
  return HERO_SHAPES.some((s) => s.id === v);
}

export function useProjectorHeroShape(): [HeroParticleShape, (next: HeroParticleShape) => void] {
  const [shape, setShape] = useState<HeroParticleShape>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_SHAPE_KEY);
      return isValidShape(saved) ? saved : DEFAULT_SHAPE;
    } catch {
      return DEFAULT_SHAPE;
    }
  });

  useEffect(() => {
    const onSync = (e: Event) => {
      const next = (e as CustomEvent<string>).detail;
      if (isValidShape(next)) {
        setShape((prev) => (prev === next ? prev : next));
      }
    };
    window.addEventListener(SHAPE_EVENT, onSync);
    return () => window.removeEventListener(SHAPE_EVENT, onSync);
  }, []);

  const update = useCallback((next: HeroParticleShape) => {
    setShape(next);
    try {
      window.localStorage.setItem(STORAGE_SHAPE_KEY, next);
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(new CustomEvent(SHAPE_EVENT, { detail: next }));
  }, []);

  return [shape, update];
}

function isValidHex(value: string | null): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = isValidHex(hex) ? hex.slice(1) : DEFAULT_COLOR.slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Normalize any point list to an exact fixed length so morphing is seamless. */
function normalizeCloud(pts: Particle3D[], targetLen: number, seed: number): Particle3D[] {
  const rand = mulberry32(seed);
  if (pts.length === targetLen) return pts;
  if (pts.length > targetLen) {
    const out: Particle3D[] = [];
    for (let i = 0; i < targetLen; i++) {
      out.push(pts[Math.floor((i / targetLen) * pts.length)]);
    }
    return out;
  }
  const out = pts.slice();
  while (out.length < targetLen) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    const dist = 0.85 + rand() * 0.8;
    out.push({
      x: Math.sin(phi) * Math.cos(theta) * dist,
      y: Math.cos(phi) * dist * 0.72,
      z: Math.sin(phi) * Math.sin(theta) * dist,
      size: 0.6 + rand() * 0.6,
      intensity: 0.14 + rand() * 0.22,
      kind: 'dust',
      phase: rand() * Math.PI * 2,
    });
  }
  return out;
}

function buildProjectorCloud(): Particle3D[] {
  const pts: Particle3D[] = [];
  const rand = mulberry32(20261226);
  const push = (x: number, y: number, z: number, size: number, intensity: number, kind: Particle3D['kind']) => {
    pts.push({ x, y, z: z - 0.1, size, intensity, kind, phase: rand() * Math.PI * 2 });
  };

  const bx = 0.36;
  const by = 0.25;
  const bzMin = -0.62;
  const bzMax = 0.28;
  const cy = -0.16;

  // Chassis ribs
  for (let r = 0; r < 9; r++) {
    const f = r / 8;
    const z = bzMin + (bzMax - bzMin) * f;
    const isEnd = r === 0 || r === 8;
    const inset = isEnd ? 0.94 : 1;
    const count = isEnd ? 40 : 22;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const exp = 0.38;
      push(
        Math.sign(ca) * Math.pow(Math.abs(ca), exp) * bx * inset,
        cy + Math.sign(sa) * Math.pow(Math.abs(sa), exp) * by * inset,
        z,
        isEnd ? 1.2 : 0.9,
        isEnd ? 0.9 : 0.54,
        'core',
      );
    }
  }

  // Chassis stipple
  for (let i = 0; i < 200; i++) {
    const face = rand();
    const u = (rand() - 0.5) * 2;
    const z = bzMin + rand() * (bzMax - bzMin);
    if (face < 0.3) push(bx, cy + u * by * 0.88, z, 0.82, 0.42 + rand() * 0.24, 'core');
    else if (face < 0.6) push(-bx, cy + u * by * 0.88, z, 0.82, 0.42 + rand() * 0.24, 'core');
    else if (face < 0.82) push(u * bx * 0.88, cy + by, z, 0.82, 0.44 + rand() * 0.22, 'core');
    else push(u * bx * 0.88, cy - by, z, 0.82, 0.34 + rand() * 0.2, 'core');
  }

  // Twin film reels
  const addReel = (centerZ: number, radius: number) => {
    const reelY = cy + by + radius * 0.82;
    const halfThick = 0.068;
    for (const sideX of [-halfThick, halfThick]) {
      [radius, radius * 0.72, radius * 0.44].forEach((rr, idx) => {
        const cnt = Math.max(14, Math.round(rr * 85));
        for (let i = 0; i < cnt; i++) {
          const a = (i / cnt) * Math.PI * 2 + idx * 0.14;
          push(sideX, reelY + Math.sin(a) * rr, centerZ + Math.cos(a) * rr, idx === 0 ? 1.25 : 0.9, idx === 0 ? 0.95 : 0.6, 'core');
        }
      });
      for (let sp = 0; sp < 5; sp++) {
        const a = (sp / 5) * Math.PI * 2 + (centerZ > 0 ? 0.3 : 0.8);
        for (let k = 1; k <= 5; k++) {
          const rr = (k / 5) * radius * 0.94;
          push(sideX, reelY + Math.sin(a) * rr, centerZ + Math.cos(a) * rr, 0.92, 0.72, 'core');
        }
      }
    }
  };
  addReel(-0.31, 0.34);
  addReel(0.24, 0.28);

  // Lens barrel & dome
  const lensY = cy + 0.02;
  const barrelStages = [
    { z: 0.28, r: 0.19, count: 28 },
    { z: 0.42, r: 0.185, count: 28 },
    { z: 0.56, r: 0.165, count: 30 },
    { z: 0.66, r: 0.195, count: 38 },
  ];
  for (const st of barrelStages) {
    for (let i = 0; i < st.count; i++) {
      const a = (i / st.count) * Math.PI * 2;
      push(Math.cos(a) * st.r, lensY + Math.sin(a) * st.r, st.z, 1.28, 0.95, 'accent');
    }
  }
  for (const ringFrac of [0.32, 0.68]) {
    const rr = ringFrac * 0.15;
    const z = 0.665 + Math.cos(ringFrac * (Math.PI / 2)) * 0.055;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      push(Math.cos(a) * rr, lensY + Math.sin(a) * rr, z, 1.35, 1.0, 'accent');
    }
  }
  push(0, lensY, 0.72, 2.0, 1.15, 'accent');

  // Volumetric beam cone
  const beamOriginZ = 0.71;
  const beamLen = 0.92;
  for (let s = 1; s <= 5; s++) {
    const f = s / 5;
    const z = beamOriginZ + f * beamLen;
    const r = 0.12 + f * 0.44;
    const fade = Math.pow(1 - f, 1.25);
    const cnt = Math.round(14 + f * 16);
    for (let i = 0; i < cnt; i++) {
      const a = (i / cnt) * Math.PI * 2 + s * 0.4;
      push(Math.cos(a) * r, lensY + Math.sin(a) * r, z, 0.95 + (1 - f) * 0.4, fade * 0.75, 'glow');
    }
  }

  return normalizeCloud(pts, PARTICLE_COUNT, 101);
}

function buildPrismCloud(): Particle3D[] {
  const pts: Particle3D[] = [];
  const rand = mulberry32(3030);
  const push = (x: number, y: number, z: number, size: number, intensity: number, kind: Particle3D['kind']) => {
    pts.push({ x, y, z, size, intensity, kind, phase: rand() * Math.PI * 2 });
  };

  // Sharp floating octahedron / diamond prism with glowing inner core
  const verts = [
    [0, 0.88, 0],
    [0, -0.88, 0],
    [0.74, 0, 0],
    [-0.74, 0, 0],
    [0, 0, 0.74],
    [0, 0, -0.74],
  ];
  const edges = [
    [0, 2], [0, 3], [0, 4], [0, 5],
    [1, 2], [1, 3], [1, 4], [1, 5],
    [2, 4], [4, 3], [3, 5], [5, 2],
  ];
  const faces = [
    [0, 2, 4], [0, 4, 3], [0, 3, 5], [0, 5, 2],
    [1, 2, 4], [1, 4, 3], [1, 3, 5], [1, 5, 2],
  ];

  // Crisp luminous edges
  for (const [a, b] of edges) {
    const va = verts[a];
    const vb = verts[b];
    for (let i = 0; i < 32; i++) {
      const t = i / 31;
      push(
        va[0] + (vb[0] - va[0]) * t,
        va[1] + (vb[1] - va[1]) * t,
        va[2] + (vb[2] - va[2]) * t,
        1.25,
        0.96,
        'accent',
      );
    }
  }

  // Faceted surface stipple
  for (let i = 0; i < 420; i++) {
    const f = faces[i % faces.length];
    let u = rand();
    let v = rand();
    if (u + v > 1) {
      u = 1 - u;
      v = 1 - v;
    }
    const w = 1 - u - v;
    const va = verts[f[0]];
    const vb = verts[f[1]];
    const vc = verts[f[2]];
    push(
      va[0] * u + vb[0] * v + vc[0] * w,
      va[1] * u + vb[1] * v + vc[1] * w,
      va[2] * u + vb[2] * v + vc[2] * w,
      0.9,
      0.48 + rand() * 0.3,
      'core',
    );
  }

  // Orbiting light rings
  for (let ring = 0; ring < 2; ring++) {
    const tilt = ring === 0 ? 0.48 : -0.52;
    const r = ring === 0 ? 0.96 : 0.82;
    for (let i = 0; i < 90; i++) {
      const a = (i / 90) * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = z * Math.sin(tilt);
      push(x, y, z * Math.cos(tilt), 0.95, 0.55, 'glow');
    }
  }

  return normalizeCloud(pts, PARTICLE_COUNT, 202);
}

function buildArchCloud(): Particle3D[] {
  const pts: Particle3D[] = [];
  const rand = mulberry32(4040);
  const push = (x: number, y: number, z: number, size: number, intensity: number, kind: Particle3D['kind']) => {
    pts.push({ x, y, z, size, intensity, kind, phase: rand() * Math.PI * 2 });
  };

  // Architectural stage arch portal with layered concentric ribs
  for (let layer = 0; layer < 8; layer++) {
    const z = -0.36 + (layer / 7) * 0.72;
    const isOuter = layer === 0 || layer === 7;
    const rx = 0.62 - (layer % 2 === 0 ? 0 : 0.04);
    // Semicircular vault
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI;
      push(Math.cos(a) * rx, 0.1 + Math.sin(a) * 0.62, z, isOuter ? 1.25 : 0.95, isOuter ? 0.96 : 0.62, isOuter ? 'accent' : 'core');
    }
    // Left & right pillars
    for (let k = 0; k < 18; k++) {
      const y = -0.68 + (k / 17) * 0.78;
      push(-rx, y, z, isOuter ? 1.2 : 0.9, isOuter ? 0.92 : 0.58, isOuter ? 'accent' : 'core');
      push(rx, y, z, isOuter ? 1.2 : 0.9, isOuter ? 0.92 : 0.58, isOuter ? 'accent' : 'core');
    }
  }

  // Stage floor grid dots
  for (let ix = -5; ix <= 5; ix++) {
    for (let iz = -3; iz <= 3; iz++) {
      push(ix * 0.14, -0.69, iz * 0.13, 0.85, 0.38, 'glow');
    }
  }

  return normalizeCloud(pts, PARTICLE_COUNT, 303);
}

function buildSphereCloud(): Particle3D[] {
  const pts: Particle3D[] = [];
  const rand = mulberry32(5050);
  const push = (x: number, y: number, z: number, size: number, intensity: number, kind: Particle3D['kind']) => {
    pts.push({ x, y, z, size, intensity, kind, phase: rand() * Math.PI * 2 });
  };

  // Latitude & longitude disco/planet wireframe shell using golden spiral + crisp rings
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < 660; i++) {
    const y = 1 - (i / 659) * 2;
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    const r = 0.74;
    push(Math.cos(theta) * radius * r, y * r, Math.sin(theta) * radius * r, 1.05, 0.62 + Math.abs(y) * 0.25, 'core');
  }

  // Bright equatorial & meridian rings
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2;
    push(Math.cos(a) * 0.82, 0, Math.sin(a) * 0.82, 1.3, 0.95, 'accent');
  }
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    push(Math.cos(a) * 0.94, Math.sin(a) * 0.24, Math.sin(a) * 0.94, 0.95, 0.56, 'glow');
  }

  return normalizeCloud(pts, PARTICLE_COUNT, 404);
}

function buildWaveRingCloud(): Particle3D[] {
  const pts: Particle3D[] = [];
  const rand = mulberry32(6060);
  const push = (x: number, y: number, z: number, size: number, intensity: number, kind: Particle3D['kind']) => {
    pts.push({ x, y, z, size, intensity, kind, phase: rand() * Math.PI * 2 });
  };

  // Sculpted harmonic torus waveform ring (reads like sound waves in 3D space)
  const rings = 14;
  const segs = 68;
  for (let r = 0; r < rings; r++) {
    const v = (r / rings) * Math.PI * 2;
    const majorR = 0.64;
    const minorR = 0.22;
    for (let s = 0; s < segs; s++) {
      const u = (s / segs) * Math.PI * 2;
      const wave = 1 + 0.14 * Math.sin(u * 6 + v * 2);
      const rad = majorR + minorR * wave * Math.cos(v);
      const y = minorR * wave * Math.sin(v) + 0.08 * Math.sin(u * 5);
      push(
        Math.cos(u) * rad,
        y,
        Math.sin(u) * rad,
        r % 4 === 0 ? 1.25 : 0.88,
        r % 4 === 0 ? 0.92 : 0.52,
        r % 4 === 0 ? 'accent' : 'core',
      );
    }
  }

  return normalizeCloud(pts, PARTICLE_COUNT, 505);
}

const CLOUD_BUILDERS: Record<HeroParticleShape, () => Particle3D[]> = {
  projector: buildProjectorCloud,
  prism: buildPrismCloud,
  arch: buildArchCloud,
  sphere: buildSphereCloud,
  ring: buildWaveRingCloud,
};

interface ParticleProjectorEmptyStateProps {
  compact?: boolean;
  sizePx?: number;
  showColorPicker?: boolean;
  showShapePicker?: boolean;
  popoverPlacement?: 'top' | 'bottom';
  interactive?: boolean;
  onHide?: () => void;
  className?: string;
}

export const ParticleProjectorEmptyState: React.FC<ParticleProjectorEmptyStateProps> = ({
  compact = false,
  sizePx,
  showColorPicker = true,
  showShapePicker = true,
  popoverPlacement = 'top',
  interactive = true,
  onHide,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controlsRef = useRef<HTMLDivElement | null>(null);
  const [openMenu, setOpenMenu] = useState<'none' | 'color' | 'shape'>('none');
  const [heroShape, setHeroShape] = useProjectorHeroShape();
  const [rotateEnabled] = useProjectorHeroRotateEnabled();
  const [zoomEnabled] = useProjectorHeroZoomEnabled();

  const [colorHex, setColorHex] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_COLOR_KEY);
      return isValidHex(saved) ? saved : DEFAULT_COLOR;
    } catch {
      return DEFAULT_COLOR;
    }
  });

  const clouds = useMemo(
    () => ({
      projector: CLOUD_BUILDERS.projector(),
      prism: CLOUD_BUILDERS.prism(),
      arch: CLOUD_BUILDERS.arch(),
      sphere: CLOUD_BUILDERS.sphere(),
      ring: CLOUD_BUILDERS.ring(),
    }),
    [],
  );

  // Ref-driven animation & gesture state (zero React re-renders during drag/zoom/morph)
  const animRef = useRef({
    yaw: 0.58,
    pitch: -0.34,
    roll: 0.22,
    velYaw: 0,
    velPitch: 0,
    zoom: 1,
    targetZoom: 1,
    dragging: false,
    pointerId: -1,
    lastX: 0,
    lastY: 0,
    lastMoveTime: 0,
    lastTapTime: 0,
    idleBlend: 1,
    pinchStartDist: 0,
    pinchStartZoom: 1,
    morphT: 1,
  });

  const currentPtsRef = useRef<Particle3D[]>(clouds[heroShape].map((p) => ({ ...p })));
  const fromPtsRef = useRef<Particle3D[]>(clouds[heroShape].map((p) => ({ ...p })));
  const targetPtsRef = useRef<Particle3D[]>(clouds[heroShape]);
  const rotateEnabledRef = useRef(rotateEnabled);
  const zoomEnabledRef = useRef(zoomEnabled);
  const colorRef = useRef(hexToRgb(colorHex));

  useEffect(() => {
    rotateEnabledRef.current = rotateEnabled;
    if (!rotateEnabled) {
      animRef.current.dragging = false;
      animRef.current.velYaw = 0;
      animRef.current.velPitch = 0;
    }
  }, [rotateEnabled]);

  useEffect(() => {
    zoomEnabledRef.current = zoomEnabled;
    if (!zoomEnabled) {
      animRef.current.targetZoom = 1;
      animRef.current.pinchStartDist = 0;
    }
  }, [zoomEnabled]);

  useEffect(() => {
    fromPtsRef.current = currentPtsRef.current.map((p) => ({ ...p }));
    targetPtsRef.current = clouds[heroShape];
    animRef.current.morphT = 0;
  }, [heroShape, clouds]);

  useEffect(() => {
    colorRef.current = hexToRgb(colorHex);
    try {
      window.localStorage.setItem(STORAGE_COLOR_KEY, colorHex);
    } catch {
      // Ignore storage errors
    }
  }, [colorHex]);

  useEffect(() => {
    const onColorSync = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (isValidHex(detail)) {
        setColorHex((prev) => (prev === detail ? prev : detail));
      }
    };
    window.addEventListener(COLOR_EVENT, onColorSync);
    return () => window.removeEventListener(COLOR_EVENT, onColorSync);
  }, []);

  const updateColor = (nextHex: string) => {
    setColorHex(nextHex);
    window.dispatchEvent(new CustomEvent(COLOR_EVENT, { detail: nextHex }));
  };

  useEffect(() => {
    if (openMenu === 'none') return;
    const onPointerDown = (e: PointerEvent) => {
      if (controlsRef.current && !controlsRef.current.contains(e.target as Node)) {
        setOpenMenu('none');
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [openMenu]);

  const canvasSize = sizePx ?? (compact ? 176 : 268);

  // Track active pointers for pinch zoom
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvasSize * dpr);
    canvas.height = Math.round(canvasSize * dpr);
    canvas.style.width = `${canvasSize}px`;
    canvas.style.height = `${canvasSize}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let lastTime = performance.now();
    const startTime = lastTime;

    const projected = Array.from({ length: PARTICLE_COUNT }, () => ({
      sx: 0,
      sy: 0,
      depth: 0,
      size: 1,
      alpha: 0,
      kind: 'core' as Particle3D['kind'],
      phase: 0,
    }));

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
      lastTime = now;
      const elapsedSec = prefersReducedMotion ? 0.65 : (now - startTime) * 0.001;
      const { r, g, b } = colorRef.current;
      const st = animRef.current;

      // Smooth morph interpolation (480ms damped ease-out)
      if (st.morphT < 1) {
        st.morphT = prefersReducedMotion ? 1 : Math.min(1, st.morphT + dt / 0.48);
        const eased = 1 - Math.pow(1 - st.morphT, 3);
        const fromArr = fromPtsRef.current;
        const tgtArr = targetPtsRef.current;
        const curArr = currentPtsRef.current;
        const swirl = Math.sin(eased * Math.PI) * 0.14;
        for (let i = 0; i < PARTICLE_COUNT; i++) {
          const a = fromArr[i];
          const bPt = tgtArr[i];
          const cur = curArr[i];
          const mix = eased;
          const x = a.x + (bPt.x - a.x) * mix;
          const y = a.y + (bPt.y - a.y) * mix;
          const z = a.z + (bPt.z - a.z) * mix;
          // Gentle swirl arc during transition
          const cs = Math.cos(swirl * (i % 2 === 0 ? 1 : -1));
          const sn = Math.sin(swirl * (i % 2 === 0 ? 1 : -1));
          cur.x = x * cs - z * sn;
          cur.y = y;
          cur.z = x * sn + z * cs;
          cur.size = a.size + (bPt.size - a.size) * mix;
          cur.intensity = a.intensity + (bPt.intensity - a.intensity) * mix;
          cur.kind = eased >= 0.5 ? bPt.kind : a.kind;
          cur.phase = bPt.phase;
        }
      }

      // Smooth zoom spring
      st.zoom += (st.targetZoom - st.zoom) * Math.min(1, dt * 12);

      if (!st.dragging) {
        const damping = Math.exp(-dt * 3.4);
        st.yaw += st.velYaw * dt;
        st.pitch = Math.max(-1.25, Math.min(1.25, st.pitch + st.velPitch * dt));
        st.velYaw *= damping;
        st.velPitch *= damping;

        const speed = Math.hypot(st.velYaw, st.velPitch);
        if (speed < 0.08 && !prefersReducedMotion) {
          st.idleBlend = Math.min(1, st.idleBlend + dt * 1.1);
          st.yaw += 0.42 * st.idleBlend * dt;
        } else {
          st.idleBlend = Math.max(0, st.idleBlend - dt * 4);
        }
      }

      const yaw = st.yaw;
      const pitch =
        st.pitch +
        (prefersReducedMotion ? 0 : Math.sin(elapsedSec * 0.35) * 0.03 * st.idleBlend);
      const roll = st.roll;

      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cosX = Math.cos(pitch);
      const sinX = Math.sin(pitch);
      const cosZ = Math.cos(roll);
      const sinZ = Math.sin(roll);

      ctx.clearRect(0, 0, canvasSize, canvasSize);

      const cx = canvasSize * 0.5;
      const cy = canvasSize * 0.5;
      const focal = canvasSize * 0.92 * st.zoom;
      const cameraDist = 2.95;
      const scaleMul = (canvasSize / 268) * (0.85 + 0.15 * st.zoom);

      const aura = ctx.createRadialGradient(
        cx,
        cy,
        canvasSize * 0.02,
        cx,
        cy,
        canvasSize * 0.44 * Math.min(1.15, st.zoom),
      );
      aura.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.14)`);
      aura.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, 0.04)`);
      aura.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, canvasSize, canvasSize);

      const curArr = currentPtsRef.current;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const p = curArr[i];
        const x1 = p.x * cosY + p.z * sinY;
        const z1 = -p.x * sinY + p.z * cosY;
        const y2 = p.y * cosX - z1 * sinX;
        const z2 = p.y * sinX + z1 * cosX;
        const x3 = x1 * cosZ - y2 * sinZ;
        const y3 = x1 * sinZ + y2 * cosZ;
        const z3 = z2;

        const perspective = focal / Math.max(0.55, cameraDist - z3);
        const sx = cx + x3 * perspective;
        const sy = cy - y3 * perspective;

        const depthNorm = Math.max(0, Math.min(1, (z3 + 1.15) / 2.3));
        const depthAlpha = 0.22 + depthNorm * 0.82;
        const twinkle =
          p.kind === 'glow'
            ? 0.82 + 0.18 * Math.sin(elapsedSec * 2.2 + p.phase)
            : p.kind === 'accent'
              ? 0.92 + 0.08 * Math.sin(elapsedSec * 1.6 + p.phase)
              : p.kind === 'dust'
                ? 0.65 + 0.35 * Math.sin(elapsedSec * 1.1 + p.phase)
                : 1;

        const slot = projected[i];
        slot.sx = sx;
        slot.sy = sy;
        slot.depth = z3;
        slot.size = Math.max(0.55, p.size * (0.68 + depthNorm * 0.68) * scaleMul);
        slot.alpha = Math.min(1, p.intensity * depthAlpha * twinkle);
        slot.kind = p.kind;
        slot.phase = p.phase;
      }

      projected.sort((a, b) => a.depth - b.depth);

      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const pt = projected[i];
        if (pt.alpha <= 0.02) continue;

        if (pt.kind === 'accent' && pt.alpha > 0.52) {
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${(pt.alpha * 0.25).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, pt.size * 2.3, 0, Math.PI * 2);
          ctx.fill();
        } else if (pt.kind === 'glow') {
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${(pt.alpha * 0.22).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, pt.size * 2.0, 0, Math.PI * 2);
          ctx.fill();
        }

        const lift = pt.kind === 'accent' ? 0.42 : pt.alpha > 0.72 ? 0.18 : 0;
        const cr = Math.round(r + (255 - r) * lift);
        const cg = Math.round(g + (255 - g) * lift);
        const cb = Math.round(b + (255 - b) * lift);
        ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${pt.alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pt.sx, pt.sy, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [canvasSize]);

  // Native non-passive wheel listener for smooth zoom
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !interactive) return;
    const onWheel = (e: WheelEvent) => {
      if (!zoomEnabledRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      const factor = e.deltaY < 0 ? 1.09 : 0.91;
      const st = animRef.current;
      st.targetZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, st.targetZoom * factor));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [interactive]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    if (!rotateEnabledRef.current && !zoomEnabledRef.current) return;
    e.stopPropagation();

    const pointers = pointersRef.current;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const st = animRef.current;
    if (pointers.size === 2 && zoomEnabledRef.current) {
      const pts = Array.from(pointers.values());
      st.pinchStartDist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      st.pinchStartZoom = st.targetZoom;
      st.dragging = false;
      return;
    }

    // Double-tap resets zoom when zoom is enabled
    const now = performance.now();
    if (pointers.size === 1 && zoomEnabledRef.current && now - st.lastTapTime < 280) {
      st.targetZoom = 1;
      st.lastTapTime = 0;
    } else {
      st.lastTapTime = now;
    }

    if (pointers.size === 1 && rotateEnabledRef.current) {
      st.dragging = true;
      st.pointerId = e.pointerId;
      st.lastX = e.clientX;
      st.lastY = e.clientY;
      st.lastMoveTime = now;
      st.velYaw = 0;
      st.velPitch = 0;
      st.idleBlend = 0;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failures
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const pointers = pointersRef.current;
    if (pointers.has(e.pointerId)) {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    const st = animRef.current;

    if (pointers.size >= 2 && zoomEnabledRef.current && st.pinchStartDist > 0) {
      e.stopPropagation();
      const pts = Array.from(pointers.values());
      const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      st.targetZoom = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, st.pinchStartZoom * (dist / st.pinchStartDist)),
      );
      return;
    }

    if (!rotateEnabledRef.current || !st.dragging || e.pointerId !== st.pointerId) return;
    e.stopPropagation();
    const now = performance.now();
    const dx = e.clientX - st.lastX;
    const dy = e.clientY - st.lastY;
    const dt = Math.max(0.004, (now - st.lastMoveTime) * 0.001);

    const dYaw = dx * 0.011;
    const dPitch = -dy * 0.009;
    st.yaw += dYaw;
    st.pitch = Math.max(-1.25, Math.min(1.25, st.pitch + dPitch));

    st.velYaw = st.velYaw * 0.35 + Math.max(-9, Math.min(9, dYaw / dt)) * 0.65;
    st.velPitch = st.velPitch * 0.35 + Math.max(-7, Math.min(7, dPitch / dt)) * 0.65;

    st.lastX = e.clientX;
    st.lastY = e.clientY;
    st.lastMoveTime = now;
  };

  const endDrag = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    const st = animRef.current;
    if (pointersRef.current.size < 2) {
      st.pinchStartDist = 0;
    }
    if (!st.dragging || e.pointerId !== st.pointerId) return;
    st.dragging = false;
    st.pointerId = -1;
    if (performance.now() - st.lastMoveTime > 90) {
      st.velYaw = 0;
      st.velPitch = 0;
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release failures
    }
  };

  const canInteract = interactive && (rotateEnabled || zoomEnabled);
  const activeShapeLabel = HERO_SHAPES.find((s) => s.id === heroShape)?.label ?? 'Projector';

  return (
    <div className={`relative flex flex-col items-center ${className}`}>
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        role={canInteract ? 'img' : undefined}
        aria-label={canInteract ? `Interactive 3D ${activeShapeLabel}` : undefined}
        aria-hidden={canInteract ? undefined : true}
        style={canInteract ? { touchAction: 'none' } : undefined}
        className={`select-none ${
          canInteract
            ? rotateEnabled
              ? 'pointer-events-auto cursor-grab active:cursor-grabbing'
              : 'pointer-events-auto cursor-zoom-in'
            : 'pointer-events-none'
        }`}
      />

      {(showShapePicker || showColorPicker || onHide) && (
        <div
          ref={controlsRef}
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto relative mt-1 flex items-center gap-1.5"
        >
          {showShapePicker && (
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'shape' ? 'none' : 'shape'))}
              aria-expanded={openMenu === 'shape'}
              aria-label="Change 3D shape"
              className="flex items-center gap-1.5 rounded-full border border-white/12 bg-[#14111d]/80 px-2.5 py-1 text-[11px] font-medium text-zinc-300 shadow-md backdrop-blur-md transition-colors hover:border-white/25 hover:text-white active:scale-95 whitespace-nowrap"
            >
              <Shapes className="h-3 w-3 text-[#9d7bfa]" />
              <span>{activeShapeLabel}</span>
            </button>
          )}

          {showColorPicker && (
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'color' ? 'none' : 'color'))}
              aria-expanded={openMenu === 'color'}
              aria-label="Change 3D color"
              className="flex items-center gap-1.5 rounded-full border border-white/12 bg-[#14111d]/80 px-2.5 py-1 text-[11px] font-medium text-zinc-300 shadow-md backdrop-blur-md transition-colors hover:border-white/25 hover:text-white active:scale-95 whitespace-nowrap"
            >
              <span
                className="h-2.5 w-2.5 rounded-full border border-white/30"
                style={{ backgroundColor: colorHex }}
              />
              <span>Color</span>
            </button>
          )}

          {onHide && (
            <button
              type="button"
              onClick={onHide}
              aria-label="Hide 3D projector"
              className="flex items-center gap-1 rounded-full border border-white/12 bg-[#14111d]/80 px-2.5 py-1 text-[11px] font-medium text-zinc-400 shadow-md backdrop-blur-md transition-colors hover:border-white/25 hover:text-white active:scale-95 whitespace-nowrap"
            >
              <EyeOff className="h-3 w-3" />
              <span>Hide</span>
            </button>
          )}

          {showShapePicker && openMenu === 'shape' && (
            <div
              role="dialog"
              aria-label="3D hero shape"
              className={`lumen-spring-pop absolute z-30 flex w-[188px] flex-col gap-1 rounded-2xl border border-white/12 bg-[#171324]/95 p-2 shadow-2xl backdrop-blur-xl ${
                popoverPlacement === 'bottom' ? 'top-full mt-2' : 'bottom-full mb-2'
              }`}
            >
              {HERO_SHAPES.map((s) => {
                const active = s.id === heroShape;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setHeroShape(s.id);
                      setOpenMenu('none');
                    }}
                    className={`flex items-center justify-between rounded-xl px-3 py-1.5 text-left text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[#6855D6] text-white'
                        : 'text-zinc-300 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    <span>{s.label}</span>
                    {active && <span className="text-[10px] opacity-80">On</span>}
                  </button>
                );
              })}
            </div>
          )}

          {showColorPicker && openMenu === 'color' && (
            <div
              role="dialog"
              aria-label="3D particle color"
              className={`lumen-spring-pop absolute z-30 flex w-[216px] flex-col gap-2.5 rounded-2xl border border-white/12 bg-[#171324]/95 p-3 shadow-2xl backdrop-blur-xl ${
                popoverPlacement === 'bottom' ? 'top-full mt-2' : 'bottom-full mb-2'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-wide text-zinc-200">
                  3D Color
                </span>
                <span className="font-mono text-[10px] uppercase text-zinc-400">
                  {colorHex}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {COLOR_PRESETS.map((preset) => {
                  const active = colorHex.toLowerCase() === preset.hex.toLowerCase();
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={() => updateColor(preset.hex)}
                      title={preset.label}
                      aria-label={preset.label}
                      aria-pressed={active}
                      className={`flex h-8 w-full items-center justify-center rounded-lg border transition-transform active:scale-95 ${
                        active
                          ? 'border-white ring-2 ring-white/35'
                          : 'border-white/15 hover:border-white/40'
                      }`}
                      style={{ backgroundColor: preset.hex }}
                    />
                  );
                })}
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition-colors hover:bg-white/[0.08]">
                <span className="flex items-center gap-1.5">
                  <Pipette className="h-3.5 w-3.5 text-zinc-400" />
                  <span>Custom color</span>
                </span>
                <input
                  type="color"
                  value={colorHex}
                  onChange={(e) => updateColor(e.target.value)}
                  className="h-5 w-8 cursor-pointer rounded border-0 bg-transparent p-0"
                  aria-label="Pick custom 3D color"
                />
              </label>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
