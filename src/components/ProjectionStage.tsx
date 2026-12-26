import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  AudioReactiveSettings,
  BackgroundSettings,
  CornerPins,
  DEFAULT_AUTOMATION,
  DEFAULT_COLOR_GRADE,
  DEFAULT_EDGE_FEATHER,
  DEFAULT_MESH_WARP,
  DEFAULT_TEXT_STYLE,
  DEFAULT_VIDEO_PLAYBACK,
  DEFAULT_VISUAL_ADJUST,
  GizmoMode,
  KeystoneSettings,
  LfoChannel,
  MappedShape,
  MappingStyle,
  OutputViewMode,
  ProjectorSettings,
  SecondaryDisplayOrientation,
  ShowPlaylistSettings,
  StudioMode,
  StudioSettings,
  TestPatternMode,
  TextStyleSettings,
  Vec2,
} from '../types/studio';
import { AudioLevels } from '../hooks/useAudioReactive';
import { decodeGifTimelineFromBlob } from '../utils/frameSnapper';
import { MilkdropCanvasEngine, getActiveMilkdropPreset } from '../utils/milkdropPreset';
import { SAMPLE_WALL_IMAGE_URL } from '../data/defaultScene';
import {
  EFFECT_PRESET_INDEX,
  KEYSTONE_WARP_FRAG,
  KEYSTONE_WARP_VERT,
  PROJECTION_EFFECT_FRAG,
  PROJECTION_EFFECT_VERT,
  computeInverseHomography,
  orientationToFloat,
} from '../shaders/projectionShaders';
import {
  EditorViewZoom,
  buildProjectorCamera,
  clampFinite,
  isConvexQuad,
  localToScreen,
  screenToLocal,
} from '../utils/stageProjection';
import {
  ParticleProjectorEmptyState,
  useProjectorHeroEnabled,
} from './ParticleProjectorEmptyState';

interface ProjectionStageProps {
  shapes: MappedShape[];
  selectedShapeId: string | null;
  selectedShapeIds?: string[];
  projector: ProjectorSettings;
  keystone: KeystoneSettings;
  background: BackgroundSettings;
  settings: StudioSettings;
  mappingStyle: MappingStyle;
  studioMode: StudioMode;
  gizmoMode: GizmoMode;
  useOrbitCamera: boolean;
  outputViewMode: OutputViewMode;
  isPresenting: boolean;
  editKeystonePins: boolean;
  liveVideoStream: MediaStream | null;
  cameraStream?: MediaStream | null;
  audioLevelsRef: React.RefObject<AudioLevels>;
  audioSettings: AudioReactiveSettings;
  playlistSettings: ShowPlaylistSettings;
  sceneFadeOpacity: number;
  onSelectShape: (id: string | null) => void;
  onTransformCommit: (
    id: string,
    pos: { x: number; y: number; z: number },
    rot: { x: number; y: number; z: number },
    scale: { x: number; y: number; z: number },
  ) => void;
  onKeystoneChange: (corners: CornerPins) => void;
  onUpdateShapeMeshWarp?: (id: string, pts: Vec2[], recordHistory?: boolean) => void;
  onRegisterSnapshot?: (fn: (() => void) | null) => void;
  showMapChecker?: boolean;
  bgKeyChecker?: boolean;
  timelineWipe?: { dir: 'left' | 'right'; progress: number } | null;
  directMappingActive?: boolean;
  hideEmptyState?: boolean;
  lfoChannels?: LfoChannel[];
  bpm?: number;
  editorViewZoom?: EditorViewZoom;
  splitLayout?: 'vertical' | 'horizontal';
  splitPlacement?: 'top' | 'bottom' | 'left' | 'right';
  splitEditorRatio?: number;
  onChangeSplitEditorRatio?: (ratio: number) => void;
  secondaryOrientation?: SecondaryDisplayOrientation;
  hideSplitDivider?: boolean;
  autoHideSplitEditorBar?: boolean;
  bottomDockHidden?: boolean;
  videoElementRef: React.RefObject<HTMLVideoElement | null>;
  onClearTestPattern?: () => void;
  syncAsReceiver?: boolean;
  remoteVideoClockRef?: React.RefObject<Record<string, { anchorTimeSec: number; anchorEpochMs: number; syncNonce?: number }>>;
  onReportVideoClock?: (shapeId: string, timeSec: number) => void;
  paused?: boolean;
}

export function getAspectPresetRatio(preset?: StudioSettings['outputAspectPreset']): number | null {
  if (preset === '16:9') return 16 / 9;
  if (preset === '16:10') return 16 / 10;
  if (preset === '4:3') return 4 / 3;
  return null;
}

export function computeFittedViewport(
  regionW: number,
  regionH: number,
  preset?: StudioSettings['outputAspectPreset'],
): { x: number; y: number; w: number; h: number } {
  const safeW = Math.max(1, Math.floor(regionW));
  const safeH = Math.max(1, Math.floor(regionH));
  const targetAspect = getAspectPresetRatio(preset);
  if (!targetAspect) return { x: 0, y: 0, w: safeW, h: safeH };
  let outW = safeW;
  let outH = Math.round(outW / Math.max(targetAspect, 0.01));
  if (outH > safeH) {
    outH = safeH;
    outW = Math.round(outH * targetAspect);
  }
  const x = Math.floor((safeW - outW) * 0.5);
  const y = Math.floor((safeH - outH) * 0.5);
  return { x, y, w: Math.max(1, outW), h: Math.max(1, outH) };
}

export function computeSplitRegions(
  fullW: number,
  fullH: number,
  placement: 'top' | 'bottom' | 'left' | 'right',
  editorRatio?: number,
  outputAspectPreset?: StudioSettings['outputAspectPreset'],
) {
  const isHoriz = placement === 'left' || placement === 'right';
  const defaultEdRatio = isHoriz ? 0.5 : 0.62;
  const clampedEdRatio = Math.max(
    0.25,
    Math.min(0.75, typeof editorRatio === 'number' && Number.isFinite(editorRatio) ? editorRatio : defaultEdRatio),
  );
  const vertProjRatio = 1 - clampedEdRatio;
  const presetRatio = getAspectPresetRatio(outputAspectPreset);

  if (isHoriz) {
    const edW = Math.floor(fullW * clampedEdRatio);
    const projW = Math.max(fullW - edW, 1);
    const edH = fullH;
    const projH = fullH;
    const edScreenX = placement === 'right' ? 0 : projW;
    const projScreenX = placement === 'right' ? edW : 0;

    let outW = projW;
    let outH = projH;
    if (presetRatio) {
      outW = projW;
      outH = Math.round(outW / Math.max(presetRatio, 0.01));
      if (outH > projH) {
        outH = projH;
        outW = Math.round(outH * presetRatio);
      }
    }
    const outX = projScreenX + Math.floor((projW - outW) * 0.5);
    const outYFromTop = Math.floor((projH - outH) * 0.5);
    const glOutY = Math.floor((projH - outH) * 0.5);

    return {
      isHoriz: true,
      placement,
      editorRatio: clampedEdRatio,
      vertProjRatio,
      edW,
      edH,
      edScreenX,
      edScreenYTop: 0,
      edGlY: 0,
      projScreenX,
      projScreenYTop: 0,
      projGlY: 0,
      projW,
      projH,
      outX,
      outYFromTop,
      glOutY,
      outW: Math.max(1, outW),
      outH: Math.max(1, outH),
    };
  }

  const projH = Math.floor(fullH * vertProjRatio);
  const edH = Math.max(fullH - projH, 1);
  const edW = fullW;
  const projW = fullW;
  const edScreenYTop = placement === 'top' ? projH : 0;
  const projScreenYTop = placement === 'top' ? 0 : edH;
  const edGlY = placement === 'top' ? 0 : projH;
  const projGlY = placement === 'top' ? edH : 0;

  const targetAspect = presetRatio ?? edW / Math.max(edH, 1);
  let outW = projW;
  let outH = Math.round(outW / Math.max(targetAspect, 0.01));
  if (outH > projH) {
    outH = projH;
    outW = Math.round(outH * targetAspect);
  }
  const outX = Math.floor((projW - outW) * 0.5);
  const outYFromTop = projScreenYTop + Math.floor((projH - outH) * 0.5);
  const glOutY = projGlY + Math.floor((projH - outH) * 0.5);

  return {
    isHoriz: false,
    placement,
    editorRatio: clampedEdRatio,
    vertProjRatio,
    edW,
    edH,
    edScreenX: 0,
    edScreenYTop,
    edGlY,
    projScreenX: 0,
    projScreenYTop,
    projGlY,
    projW,
    projH,
    outX,
    outYFromTop,
    glOutY,
    outW: Math.max(1, outW),
    outH: Math.max(1, outH),
  };
}

const TEST_PATTERN_INDEX: Record<TestPatternMode, number> = {
  none: 0,
  grid: 1,
  crosshair: 2,
  color_bars: 3,
  checkerboard: 4,
  focus_rings: 5,
};

const WHITE_TEX_DATA = new Uint8Array([255, 255, 255, 255]);
const BLACK_TEX_DATA = new Uint8Array([0, 0, 0, 255]);

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function createTextTexture(
  text: string,
  fontSize: number,
  style?: TextStyleSettings,
  animTimeSec = 0,
): THREE.CanvasTexture {
  const st = { ...DEFAULT_TEXT_STYLE, ...(style ?? {}) };
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const size = Math.max(36, Math.min(180, fontSize || 96));
    const weight = st.bold ? '700' : '400';
    const italic = st.italic ? 'italic ' : '';
    ctx.font = `${italic}${weight} ${size}px "${st.fontFamily}", system-ui, sans-serif`;
    ctx.textAlign = st.align;
    ctx.textBaseline = 'middle';
    const baseX =
      st.align === 'left' ? 40 : st.align === 'right' ? canvas.width - 40 : canvas.width / 2;
    const raw = text || 'LUMENMAP';
    const display =
      st.letterSpacing > 0
        ? raw.split('').join(' '.repeat(Math.min(2, Math.round(st.letterSpacing / 6))))
        : raw;

    let drawX = baseX;
    let drawY = canvas.height / 2;
    let fillColor: string | CanvasGradient = '#FFFFFF';
    let glowColor = 'rgba(255,255,255,0.45)';
    let glowBlur = 18;
    let alpha = 1;

    if (st.animation === 'marquee') {
      const span = canvas.width + 420;
      const offset = ((animTimeSec * 190) % span) - 210;
      drawX = canvas.width - offset;
      ctx.textAlign = 'center';
    } else if (st.animation === 'pulse') {
      const p = 0.88 + Math.sin(animTimeSec * 4.5) * 0.14;
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.scale(p, p);
      ctx.translate(-canvas.width / 2, -canvas.height / 2);
      glowBlur = 14 + Math.max(0, Math.sin(animTimeSec * 4.5)) * 24;
    } else if (st.animation === 'fade') {
      alpha = 0.25 + (Math.sin(animTimeSec * 2.2) * 0.5 + 0.5) * 0.75;
    } else if (st.animation === 'neon') {
      const flick = Math.sin(animTimeSec * 23) * Math.sin(animTimeSec * 7.3);
      alpha = flick > -0.65 ? 1 : 0.35;
      glowColor = '#34D399';
      glowBlur = flick > -0.65 ? 30 : 6;
      fillColor = '#E6FFFA';
    } else if (st.animation === 'glitch') {
      const jitter = Math.sin(animTimeSec * 37) > 0.78 ? (Math.sin(animTimeSec * 113) * 14) : 0;
      drawX = baseX + jitter;
      drawY = canvas.height / 2 + (jitter !== 0 ? Math.cos(animTimeSec * 91) * 5 : 0);
      if (jitter !== 0) {
        ctx.save();
        ctx.fillStyle = 'rgba(244,63,94,0.85)';
        ctx.fillText(display, drawX - 8, drawY);
        ctx.fillStyle = 'rgba(34,211,238,0.85)';
        ctx.fillText(display, drawX + 8, drawY);
        ctx.restore();
      }
    } else if (st.animation === 'rainbow') {
      const grad = ctx.createLinearGradient(0, 0, canvas.width, 0);
      const shift = (animTimeSec * 110) % 360;
      for (let i = 0; i <= 4; i++) {
        grad.addColorStop(i / 4, `hsl(${(shift + i * 85) % 360}, 95%, 72%)`);
      }
      fillColor = grad;
      glowColor = `hsla(${shift}, 95%, 65%, 0.55)`;
      glowBlur = 22;
    }

    ctx.globalAlpha = alpha;
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = glowBlur;
    if (st.fillMode === 'fill' || st.fillMode === 'both') {
      ctx.fillStyle = fillColor;
      ctx.fillText(display, drawX, drawY);
    }
    if (st.fillMode === 'outline' || st.fillMode === 'both') {
      ctx.strokeStyle = typeof fillColor === 'string' ? fillColor : '#FFFFFF';
      ctx.lineWidth = Math.max(3, size * 0.045);
      ctx.strokeText(display, drawX, drawY);
    }
    ctx.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function normalizeShapeGeometryUVs(geo: THREE.BufferGeometry): void {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  if (!bb) return;
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  const w = Math.max(bb.max.x - bb.min.x, 0.0001);
  const h = Math.max(bb.max.y - bb.min.y, 0.0001);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) - bb.min.x) / w;
    uv[i * 2 + 1] = (pos.getY(i) - bb.min.y) / h;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function buildHollowBoxFrame(material: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const t = 0.055;
  const bars: Array<[number, number, number, number, number, number]> = [
    // Horizontal X bars
    [0, 0.5, 0.5, 1 + t, t, t],
    [0, -0.5, 0.5, 1 + t, t, t],
    [0, 0.5, -0.5, 1 + t, t, t],
    [0, -0.5, -0.5, 1 + t, t, t],
    // Depth Z bars
    [0.5, 0.5, 0, t, t, 1],
    [-0.5, 0.5, 0, t, t, 1],
    [0.5, -0.5, 0, t, t, 1],
    [-0.5, -0.5, 0, t, t, 1],
    // Vertical Y bars
    [0.5, 0, 0.5, t, 1, t],
    [-0.5, 0, 0.5, t, 1, t],
    [0.5, 0, -0.5, t, 1, t],
    [-0.5, 0, -0.5, t, 1, t],
  ];
  for (const [x, y, z, w, h, d] of bars) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    group.add(mesh);
  }
  return group;
}

function createCleanPngFrameTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 512);
    ctx.fillStyle = 'rgba(139, 124, 246, 0.16)';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 6;
    ctx.setLineDash([18, 12]);
    ctx.strokeRect(18, 18, 476, 476);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface ShapeRecord {
  object: THREE.Object3D;
  material: THREE.ShaderMaterial;
  type: MappedShape['type'];
  signature: string;
  textures: THREE.Texture[];
  mediaAspect: number;
  mediaUrl?: string;
  depthUrl?: string;
  videoUrl?: string;
  sketchUrl?: string;
  sketchAnimKey?: string;
  sketchAnimTextures?: Array<THREE.Texture | null>;
  sketchAnimStartTime?: number;
  videoEl?: HTMLVideoElement;
  videoAutoplayFallbackMuted?: boolean;
  usingLiveStream?: boolean;
  liveStreamRef?: MediaStream | null;
  textSig?: string;
  loadToken?: number;
  depthToken?: number;
  lastSyncNonce?: number;
  lastReverseStepMs?: number;
  lastTextAnimTick?: number;
  animatedImageDispose?: () => void;
  milkdropEngine?: MilkdropCanvasEngine;
  milkdropTex?: THREE.CanvasTexture;
  disposed?: boolean;
}

const PIN_KEYS: Array<keyof CornerPins> = ['tl', 'tr', 'br', 'bl'];
const PIN_LABELS: Record<keyof CornerPins, string> = {
  tl: 'TL',
  tr: 'TR',
  br: 'BR',
  bl: 'BL',
};

export const ProjectionStage: React.FC<ProjectionStageProps> = ({
  shapes,
  selectedShapeId,
  selectedShapeIds,
  projector,
  keystone,
  background,
  settings,
  mappingStyle,
  studioMode,
  gizmoMode,
  useOrbitCamera,
  outputViewMode,
  isPresenting,
  editKeystonePins,
  liveVideoStream,
  cameraStream = null,
  audioLevelsRef,
  audioSettings,
  playlistSettings,
  sceneFadeOpacity,
  onSelectShape,
  onTransformCommit,
  onKeystoneChange,
  onUpdateShapeMeshWarp,
  onRegisterSnapshot,
  showMapChecker = false,
  bgKeyChecker = false,
  timelineWipe = null,
  directMappingActive = false,
  hideEmptyState = false,
  lfoChannels = [],
  bpm = 120,
  editorViewZoom,
  splitLayout = 'horizontal',
  splitPlacement,
  splitEditorRatio,
  onChangeSplitEditorRatio,
  secondaryOrientation = 'auto',
  hideSplitDivider = false,
  autoHideSplitEditorBar = false,
  bottomDockHidden = false,
  videoElementRef,
  onClearTestPattern,
  syncAsReceiver = false,
  remoteVideoClockRef,
  onReportVideoClock,
  paused = false,
}) => {
  const resolvedPlacement: 'top' | 'bottom' | 'left' | 'right' =
    splitPlacement ?? (splitLayout === 'vertical' ? 'top' : 'right');
  const [editorProjectorEnabled, setEditorProjectorEnabled] = useProjectorHeroEnabled('editor');
  const mountRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const liveVideoHostRef = useRef<HTMLDivElement | null>(null);
  const bgVideoLocalRef = useRef<HTMLVideoElement | null>(null);
  const meshHistoryRecordedRef = useRef(false);
  const [containerSize, setContainerSize] = useState({ w: 800, h: 600 });
  const [contextLost, setContextLost] = useState(false);
  const [draggingPin, setDraggingPin] = useState<keyof CornerPins | null>(null);
  const [draggingMeshIdx, setDraggingMeshIdx] = useState<number | null>(null);
  const [draggingSplitDivider, setDraggingSplitDivider] = useState(false);

  const propsRef = useRef({
    shapes,
    selectedShapeId,
    selectedShapeIds,
    projector,
    keystone,
    background,
    settings,
    mappingStyle,
    studioMode,
    gizmoMode,
    useOrbitCamera,
    outputViewMode,
    isPresenting,
    liveVideoStream,
    audioSettings,
    playlistSettings,
    showMapChecker,
    directMappingActive,
    lfoChannels,
    bpm,
    editorViewZoom,
    splitLayout,
    splitPlacement: resolvedPlacement,
    splitEditorRatio,
    secondaryOrientation,
    syncAsReceiver,
    paused,
    onReportVideoClock,
    onSelectShape,
    onTransformCommit,
    onKeystoneChange,
    onUpdateShapeMeshWarp,
  });
  propsRef.current = {
    shapes,
    selectedShapeId,
    selectedShapeIds,
    projector,
    keystone,
    background,
    settings,
    mappingStyle,
    studioMode,
    gizmoMode,
    useOrbitCamera,
    outputViewMode,
    isPresenting,
    liveVideoStream,
    audioSettings,
    playlistSettings,
    showMapChecker,
    directMappingActive,
    lfoChannels,
    bpm,
    editorViewZoom,
    splitLayout,
    splitPlacement: resolvedPlacement,
    splitEditorRatio,
    secondaryOrientation,
    syncAsReceiver,
    paused,
    onReportVideoClock,
    onSelectShape,
    onTransformCommit,
    onKeystoneChange,
    onUpdateShapeMeshWarp,
  };

  // Three.js scene lifecycle
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.autoClear = false;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();

    // Virtual Projector Camera3D
    const projCamera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 100);
    projCamera.position.set(0, 0.15, 9.2);

    // Editor Orbit Camera (for inspecting 3D depth/cube/projector frustum)
    const orbitCamera = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 100);
    orbitCamera.position.set(3.6, 2.2, 10.6);
    const orbitControls = new OrbitControls(orbitCamera, renderer.domElement);
    orbitControls.enableDamping = !isSoftwareGl;
    orbitControls.dampingFactor = 0.08;
    orbitControls.target.set(0, 0, 0);

    // Visual projector camera frustum helper (visible ONLY in Orbit Editor mode)
    const projectorHelper = new THREE.CameraHelper(projCamera);
    projectorHelper.visible = false;
    scene.add(projectorHelper);

    // Subtle ground grid helper in Orbit mode
    const floorGrid = new THREE.GridHelper(16, 16, 0x34d399, 0x2c2842);
    floorGrid.position.y = -2.4;
    floorGrid.visible = false;
    scene.add(floorGrid);

    // TransformControls gizmo (attached to selected unlocked shape in editor mode)
    const transformControls = new TransformControls(projCamera, renderer.domElement);
    transformControls.setSize(0.72);
    let isDraggingGizmo = false;
    transformControls.addEventListener('dragging-changed', (event) => {
      isDraggingGizmo = Boolean(event.value);
      orbitControls.enabled = !isDraggingGizmo && propsRef.current.useOrbitCamera;
      if (!isDraggingGizmo && transformControls.object) {
        const obj = transformControls.object;
        const shapeId = obj.userData.shapeId as string | undefined;
        if (shapeId) {
          propsRef.current.onTransformCommit(
            shapeId,
            { x: +obj.position.x.toFixed(3), y: +obj.position.y.toFixed(3), z: +obj.position.z.toFixed(3) },
            {
              x: +THREE.MathUtils.radToDeg(obj.rotation.x).toFixed(1),
              y: +THREE.MathUtils.radToDeg(obj.rotation.y).toFixed(1),
              z: +THREE.MathUtils.radToDeg(obj.rotation.z).toFixed(1),
            },
            { x: +obj.scale.x.toFixed(3), y: +obj.scale.y.toFixed(3), z: +obj.scale.z.toFixed(3) },
          );
        }
      }
    });
    scene.add(transformControls.getHelper());

    // Offscreen render target + fullscreen keystone homography warp pass
    const renderTarget = new THREE.WebGLRenderTarget(1280, 720, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
    });
    const postScene = new THREE.Scene();
    const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const keystoneMaterial = new THREE.ShaderMaterial({
      vertexShader: KEYSTONE_WARP_VERT,
      fragmentShader: KEYSTONE_WARP_FRAG,
      uniforms: {
        tDiffuse: { value: renderTarget.texture },
        uHomographyInv: { value: new THREE.Matrix3().identity() },
        uEdgeSoftness: { value: 0.0 },
        uEdgeFeather: { value: new THREE.Vector4(0, 0, 0, 0) },
        uWallTint: { value: new THREE.Color('#FFFFFF') },
        uBlackout: { value: 0.0 },
        uWhiteout: { value: 0.0 },
        uShowGrid: { value: 0.0 },
        uTestPattern: { value: 0 },
        uOverscan: { value: 0.0 },
        uExposure: { value: 1.0 },
        uEnabled: { value: 1.0 },
        uOrientation: { value: 0.0 },
        uResolution: { value: new THREE.Vector2(1280, 720) },
      },
      depthTest: false,
      depthWrite: false,
    });
    const postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), keystoneMaterial);
    postScene.add(postQuad);

    // Fallback 1x1 textures
    const whiteTex = new THREE.DataTexture(WHITE_TEX_DATA, 1, 1, THREE.RGBAFormat);
    whiteTex.needsUpdate = true;
    const blackTex = new THREE.DataTexture(BLACK_TEX_DATA, 1, 1, THREE.RGBAFormat);
    blackTex.needsUpdate = true;

    // Shared 64x2 live audio texture: row 0 = FFT spectrum bars, row 1 = time-domain waveform
    const AUDIO_TEX_W = 64;
    const audioTexData = new Uint8Array(AUDIO_TEX_W * 2 * 4);
    const audioPeakHold = new Float32Array(AUDIO_TEX_W);
    for (let i = 0; i < AUDIO_TEX_W; i++) {
      const p0 = i * 4;
      audioTexData[p0 + 3] = 255;
      const p1 = (AUDIO_TEX_W + i) * 4;
      audioTexData[p1] = 128;
      audioTexData[p1 + 1] = 128;
      audioTexData[p1 + 2] = 128;
      audioTexData[p1 + 3] = 255;
    }
    const audioTex = new THREE.DataTexture(audioTexData, AUDIO_TEX_W, 2, THREE.RGBAFormat);
    audioTex.minFilter = THREE.LinearFilter;
    audioTex.magFilter = THREE.LinearFilter;
    audioTex.wrapS = THREE.ClampToEdgeWrapping;
    audioTex.wrapT = THREE.ClampToEdgeWrapping;
    audioTex.needsUpdate = true;
    const texLoader = new THREE.TextureLoader();

    // Load blob:/data:/http(s): images cleanly without triggering CORS errors on local URLs in WebViews.
    // Animated GIF/WebP files are decoded via native ImageDecoder so every frame plays inside 3D shapes.
    type WebImageDecoder = {
      tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } | null };
      decode: (opts: { frameIndex: number }) => Promise<{
        image: CanvasImageSource & {
          displayWidth?: number;
          displayHeight?: number;
          codedWidth?: number;
          codedHeight?: number;
          duration?: number;
          close?: () => void;
        };
      }>;
      close: () => void;
    };
    type WebImageDecoderCtor = new (init: { data: BufferSource; type: string }) => WebImageDecoder;

    const loadStaticImageTexture = (
      url: string,
      onLoad: (tex: THREE.Texture, width: number, height: number) => void,
      onError: () => void,
    ) => {
      const img = new Image();
      const isLocalUrl = url.startsWith('blob:') || url.startsWith('data:');
      if (!isLocalUrl) {
        img.crossOrigin = 'anonymous';
      }
      img.decoding = 'async';
      img.onload = () => {
        const tex = new THREE.Texture(img);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.needsUpdate = true;
        onLoad(tex, img.naturalWidth || img.width || 0, img.naturalHeight || img.height || 0);
      };
      img.onerror = () => {
        onError();
      };
      img.src = url;
    };

    const loadSafeImageTexture = (
      url: string,
      onLoad: (tex: THREE.Texture, width: number, height: number, disposeAnim?: () => void) => void,
      onError: () => void,
    ) => {
      const DecoderCtor = (
        window as unknown as { ImageDecoder?: WebImageDecoderCtor }
      ).ImageDecoder;
      const mayBeAnimated =
        /^data:image\/(gif|webp)/i.test(url) ||
        /\.(gif|webp)(\?|#|$)/i.test(url) ||
        url.startsWith('blob:');

      if (!mayBeAnimated) {
        loadStaticImageTexture(url, (tex, w, h) => onLoad(tex, w, h), onError);
        return;
      }

      let cancelled = false;

      const startPureTsGifFallback = async (buf: ArrayBuffer) => {
        try {
          const timeline = await decodeGifTimelineFromBlob(new Blob([buf], { type: 'image/gif' }));
          if (cancelled) return;
          if (!timeline.frames || timeline.frames.length <= 1) {
            loadStaticImageTexture(url, (tex, w, h) => onLoad(tex, w, h), onError);
            return;
          }
          const w = Math.max(1, timeline.width);
          const h = Math.max(1, timeline.height);
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            loadStaticImageTexture(url, (tex, lw, lh) => onLoad(tex, lw, lh), onError);
            return;
          }
          ctx.drawImage(timeline.frames[0].canvas, 0, 0, w, h);

          const tex = new THREE.CanvasTexture(canvas);
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.minFilter = THREE.LinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.generateMipmaps = false;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.needsUpdate = true;

          let stopped = false;
          let timerId: number | null = null;
          let frameIdx = 1 % timeline.frames.length;

          const tick = () => {
            if (stopped || cancelled) return;
            const frame = timeline.frames[frameIdx];
            ctx.clearRect(0, 0, w, h);
            ctx.drawImage(frame.canvas, 0, 0, w, h);
            tex.needsUpdate = true;
            const delayMs = Math.max(20, Math.min(2000, Math.round(frame.durationSec * 1000) || 80));
            frameIdx = (frameIdx + 1) % timeline.frames.length;
            timerId = window.setTimeout(tick, delayMs);
          };

          const firstDelayMs = Math.max(
            20,
            Math.min(2000, Math.round(timeline.frames[0].durationSec * 1000) || 80),
          );
          timerId = window.setTimeout(tick, firstDelayMs);

          onLoad(tex, w, h, () => {
            stopped = true;
            cancelled = true;
            if (timerId !== null) window.clearTimeout(timerId);
          });
        } catch {
          if (!cancelled) {
            loadStaticImageTexture(url, (tex, w, h) => onLoad(tex, w, h), onError);
          }
        }
      };

      void (async () => {
        try {
          const resp = await fetch(url);
          if (!resp.ok) throw new Error('fetch failed');
          const buf = await resp.arrayBuffer();
          if (cancelled) return;
          const bytes = new Uint8Array(buf);
          const isGif =
            bytes.length >= 6 &&
            bytes[0] === 0x47 &&
            bytes[1] === 0x49 &&
            bytes[2] === 0x46;
          const ctype = (resp.headers.get('content-type') || '').toLowerCase();
          const mime = isGif ? 'image/gif' : ctype.includes('webp') ? 'image/webp' : '';
          if (!mime) {
            loadStaticImageTexture(url, (tex, w, h) => onLoad(tex, w, h), onError);
            return;
          }

          if (!DecoderCtor) {
            if (isGif) {
              await startPureTsGifFallback(buf);
            } else {
              loadStaticImageTexture(url, (tex, w, h) => onLoad(tex, w, h), onError);
            }
            return;
          }

          let decoder: InstanceType<WebImageDecoderCtor>;
          try {
            decoder = new DecoderCtor({ data: buf.slice(0), type: mime });
            await decoder.tracks.ready;
          } catch {
            if (isGif && !cancelled) {
              await startPureTsGifFallback(buf);
            } else if (!cancelled) {
              loadStaticImageTexture(url, (tex, w, h) => onLoad(tex, w, h), onError);
            }
            return;
          }

          const frameCount = decoder.tracks.selectedTrack?.frameCount ?? 1;
          if (frameCount <= 1 || cancelled) {
            decoder.close();
            if (!cancelled) {
              loadStaticImageTexture(url, (tex, w, h) => onLoad(tex, w, h), onError);
            }
            return;
          }

          const first = await decoder.decode({ frameIndex: 0 });
          if (cancelled) {
            first.image.close?.();
            decoder.close();
            return;
          }
          const w = first.image.displayWidth || first.image.codedWidth || 320;
          const h = first.image.displayHeight || first.image.codedHeight || 180;
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            first.image.close?.();
            decoder.close();
            loadStaticImageTexture(url, (tex, lw, lh) => onLoad(tex, lw, lh), onError);
            return;
          }
          ctx.drawImage(first.image, 0, 0, w, h);
          const firstDurationMs = Math.max(
            20,
            Math.min(2000, Math.round((first.image.duration ?? 80_000) / 1000) || 80),
          );
          first.image.close?.();

          const tex = new THREE.CanvasTexture(canvas);
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.minFilter = THREE.LinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.generateMipmaps = false;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.needsUpdate = true;

          let stopped = false;
          let timerId: number | null = null;
          let frameIdx = 1 % frameCount;

          const tick = async () => {
            if (stopped || cancelled) return;
            try {
              const decoded = await decoder.decode({ frameIndex: frameIdx });
              if (stopped || cancelled) {
                decoded.image.close?.();
                return;
              }
              ctx.clearRect(0, 0, w, h);
              ctx.drawImage(decoded.image, 0, 0, w, h);
              const delayMs = Math.max(
                20,
                Math.min(2000, Math.round((decoded.image.duration ?? 80_000) / 1000) || 80),
              );
              decoded.image.close?.();
              tex.needsUpdate = true;
              frameIdx = (frameIdx + 1) % frameCount;
              timerId = window.setTimeout(() => void tick(), delayMs);
            } catch {
              frameIdx = 0;
              timerId = window.setTimeout(() => void tick(), 120);
            }
          };

          timerId = window.setTimeout(() => void tick(), firstDurationMs);

          const disposeAnim = () => {
            stopped = true;
            cancelled = true;
            if (timerId !== null) window.clearTimeout(timerId);
            try {
              decoder.close();
            } catch {
              // ignore
            }
          };

          onLoad(tex, w, h, disposeAnim);
        } catch {
          if (!cancelled) {
            loadStaticImageTexture(url, (tex, w, h) => onLoad(tex, w, h), onError);
          }
        }
      })();
    };

    // Shape registry
    const shapeGroup = new THREE.Group();
    scene.add(shapeGroup);
    const records = new Map<string, ShapeRecord>();

    let disposed = false;

    const disposeRecord = (rec: ShapeRecord) => {
      rec.disposed = true;
      rec.loadToken = (rec.loadToken ?? 0) + 1;
      rec.depthToken = (rec.depthToken ?? 0) + 1;
      rec.animatedImageDispose?.();
      rec.animatedImageDispose = undefined;
      shapeGroup.remove(rec.object);
      rec.object.traverse((child) => {
        if ((child as THREE.Mesh).geometry) {
          (child as THREE.Mesh).geometry.dispose();
        }
      });
      rec.material.dispose();
      rec.textures.forEach((t) => t.dispose());
      if (rec.sketchAnimTextures) {
        rec.sketchAnimTextures.forEach((t) => {
          try {
            t?.dispose();
          } catch {
            // ignore
          }
        });
        rec.sketchAnimTextures = undefined;
      }
      if (rec.milkdropTex) {
        rec.milkdropTex.dispose();
        rec.milkdropTex = undefined;
      }
      rec.milkdropEngine = undefined;
      if (rec.videoEl) {
        rec.videoEl.pause();
        rec.videoEl.srcObject = null;
        rec.videoEl.removeAttribute('src');
        rec.videoEl.load();
        if (rec.videoEl.parentNode) {
          rec.videoEl.parentNode.removeChild(rec.videoEl);
        }
      }
      rec.liveStreamRef = null;
    };

    const createShapeRecord = (shape: MappedShape): ShapeRecord => {
      const material = new THREE.ShaderMaterial({
        vertexShader: PROJECTION_EFFECT_VERT,
        fragmentShader: PROJECTION_EFFECT_FRAG,
        transparent: true,
        depthWrite: shape.type === 'cube' || shape.type === 'depth_map' || Boolean(shape.isMask),
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPreset: { value: EFFECT_PRESET_INDEX[shape.effect.preset] },
          uColor: { value: new THREE.Color(shape.effect.color) },
          uSecondaryColor: { value: new THREE.Color(shape.effect.secondaryColor) },
          uSpeed: { value: shape.effect.speed },
          uIntensity: { value: shape.effect.intensity },
          uExposure: { value: 1.0 },
          uIsCircle: { value: shape.type === 'circle' ? 1.0 : 0.0 },
          uIsMask: { value: shape.isMask ? 1.0 : 0.0 },
          uShowBorder: { value: 0.0 },
          uUseMediaTex: { value: 0.0 },
          uMediaTex: { value: whiteTex },
          uUseDepthMap: { value: 0.0 },
          uDepthTex: { value: blackTex },
          uDepthStrength: { value: shape.type === 'depth_map' ? (shape.depthStrength ?? 0.45) : 0.0 },
          uPinTL: { value: new THREE.Vector2(0, 0) },
          uPinTR: { value: new THREE.Vector2(0, 0) },
          uPinBR: { value: new THREE.Vector2(0, 0) },
          uPinBL: { value: new THREE.Vector2(0, 0) },
          uWarpEnabled: { value: 1.0 },
          uMeshWarpEnabled: { value: 0.0 },
          uMeshPts: { value: DEFAULT_MESH_WARP().map((pt) => new THREE.Vector2(pt.x, pt.y)) },
          uEdgeFeather: { value: new THREE.Vector4(0, 0, 0, 0) },
          uBrightness: { value: 1.0 },
          uContrast: { value: 1.0 },
          uSaturation: { value: 1.0 },
          uHueShift: { value: 0.0 },
          uGamma: { value: 1.0 },
          uBlackout: { value: 0.0 },
          uOpacity: { value: 1.0 },
          uMaskInvert: { value: 0.0 },
          uMaskFeather: { value: 0.0 },
          uChromaKey: { value: new THREE.Vector4(0, 1, 0, 0) },
          uChromaParams: { value: new THREE.Vector2(0.28, 0.12) },
          uChromaExtra: { value: new THREE.Vector4(0, 0, 0, 0) },
          uTintColor: { value: new THREE.Vector4(1, 1, 1, 0) },
          uCornerRadius: { value: 0.0 },
          uBendAmount: { value: 0.0 },
          uEdgeCurvesEnabled: { value: 0.0 },
          uEC: { value: Array.from({ length: 8 }, () => new THREE.Vector2(0, 0)) },
          uFlipH: { value: 0.0 },
          uFlipV: { value: 0.0 },
          uMapChecker: { value: 0.0 },
          uMediaFitMode: { value: 0.0 },
          uMediaAspect: { value: 1.0 },
          uShapeAspect: { value: 1.0 },
          uMediaZoom: { value: 1.0 },
          uMediaPan: { value: new THREE.Vector2(0, 0) },
          uAdjDensity: { value: 1.0 },
          uAdjWarp: { value: 0.0 },
          uAdjRainbow: { value: 0.0 },
          uPreFxTile: { value: 0.0 },
          uPreFxSlide: { value: 0.0 },
          uPreFxKaleido: { value: 0.0 },
          uPreFxRotate: { value: 0.0 },
          uPreFxZoom: { value: 0.0 },
          uPreFxBlur: { value: 0.0 },
          uPostFxTile: { value: 0.0 },
          uPostFxSlide: { value: 0.0 },
          uPostFxKaleido: { value: 0.0 },
          uPostFxRotate: { value: 0.0 },
          uPostFxZoom: { value: 0.0 },
          uPostFxBlur: { value: 0.0 },
          uFxBw: { value: 0.0 },
          uFxInvert: { value: 0.0 },
          uFxColorCycle: { value: 0.0 },
          uFxColorAmt: { value: 0.0 },
          uCropRect: { value: new THREE.Vector4(0, 0, 1, 1) },
          uAudioBass: { value: 0.0 },
          uAudioEnergy: { value: 0.0 },
          uAudioActive: { value: 0.0 },
          uAudioIdleFlat: { value: 0.0 },
          uAudioTex: { value: audioTex },
          uIsWireBox: { value: shape.type === 'box' ? 1.0 : 0.0 },
          uIsDepthMesh: { value: shape.type === 'depth_map' ? 1.0 : 0.0 },
          uSelected: { value: 0.0 },
        },
      });

      let object: THREE.Object3D;
      const ownedTextures: THREE.Texture[] = [];

      if (shape.type === 'cube') {
        object = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1, 6, 6, 6), material);
      } else if (shape.type === 'box') {
        object = buildHollowBoxFrame(material);
      } else if (shape.type === 'outline') {
        const pts = shape.outlinePoints && shape.outlinePoints.length >= 3
          ? shape.outlinePoints
          : [{ x: -0.8, y: -0.6 }, { x: 0, y: -1 }, { x: 0.8, y: -0.6 }, { x: 0.8, y: 0.6 }, { x: -0.8, y: 0.6 }];
        const poly = new THREE.Shape();
        poly.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) poly.lineTo(pts[i].x, pts[i].y);
        poly.closePath();
        const geo = new THREE.ExtrudeGeometry(poly, { depth: 0.08, bevelEnabled: false });
        geo.center();
        normalizeShapeGeometryUVs(geo);
        object = new THREE.Mesh(geo, material);
      } else if (shape.type === 'depth_map') {
        const geo = new THREE.PlaneGeometry(1, 1, 48, 48);
        object = new THREE.Mesh(geo, material);
      } else if (shape.type === 'text') {
        const tex = createTextTexture(shape.text ?? 'TEXT', shape.fontSize ?? 96);
        ownedTextures.push(tex);
        material.uniforms.uUseMediaTex.value = 1.0;
        material.uniforms.uMediaTex.value = tex;
        object = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 28, 28), material);
      } else if (shape.type === 'png') {
        const tex = createCleanPngFrameTexture();
        ownedTextures.push(tex);
        material.uniforms.uUseMediaTex.value = 1.0;
        material.uniforms.uMediaTex.value = tex;
        object = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 28, 28), material);
      } else {
        object = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 28, 28), material);
      }

      object.userData.shapeId = shape.id;
      object.traverse((child) => {
        child.userData.shapeId = shape.id;
      });
      shapeGroup.add(object);

      return {
        object,
        material,
        type: shape.type,
        signature: shape.type === 'outline' ? JSON.stringify(shape.outlinePoints ?? []) : shape.type,
        textures: ownedTextures,
        mediaAspect: shape.type === 'text' ? 4.0 : 1.0,
        textSig: shape.type === 'text' ? `${shape.text ?? ''}|${shape.fontSize ?? 96}` : undefined,
      };
    };

    const syncShapes = (timeSec: number) => {
      const { shapes: list, selectedShapeId: selId, projector: proj, outputViewMode: viewMode, isPresenting: presenting } = propsRef.current;
      const liveLv = audioLevelsRef.current;
      const liveSens = propsRef.current.audioSettings.sensitivity;
      const isStreamLive = Boolean(
        propsRef.current.audioSettings.enabled && (liveLv.isActive || liveLv.energy > 0.002),
      );
      if (isStreamLive) {
        const spec = liveLv.spectrum;
        const wave = liveLv.waveform;
        for (let i = 0; i < AUDIO_TEX_W; i++) {
          const sRaw = spec && i < spec.length ? spec[i] : 0;
          const sVal = Math.min(255, Math.max(0, Math.round(sRaw * liveSens)));
          if (sVal >= audioPeakHold[i]) {
            audioPeakHold[i] = sVal;
          } else {
            audioPeakHold[i] = Math.max(sVal, audioPeakHold[i] - 2.6);
          }
          const peakVal = Math.min(255, Math.max(0, Math.round(audioPeakHold[i])));
          const p0 = i * 4;
          audioTexData[p0] = sVal;
          audioTexData[p0 + 1] = peakVal;
          audioTexData[p0 + 2] = sVal;
          audioTexData[p0 + 3] = 255;

          const wRaw = wave && i < wave.length ? wave[i] : 128;
          const wCentered = (wRaw - 128) * Math.min(2.2, Math.max(0.5, liveSens));
          const wVal = Math.min(255, Math.max(0, Math.round(128 + wCentered)));
          const p1 = (AUDIO_TEX_W + i) * 4;
          audioTexData[p1] = wVal;
          audioTexData[p1 + 1] = wVal;
          audioTexData[p1 + 2] = wVal;
          audioTexData[p1 + 3] = 255;
        }
        audioTex.needsUpdate = true;
      }
      const seen = new Set<string>();

      for (const shape of list) {
        seen.add(shape.id);
        let rec = records.get(shape.id);
        const outlineSig = shape.type === 'outline' ? JSON.stringify(shape.outlinePoints ?? []) : shape.type;
        if (!rec || rec.type !== shape.type || rec.signature !== outlineSig) {
          if (rec) disposeRecord(rec);
          rec = createShapeRecord(shape);
          records.set(shape.id, rec);
        }

        // Dynamic text regeneration (including rich text styles & live animations)
        if (shape.type === 'text') {
          const ts = shape.textStyle ?? DEFAULT_TEXT_STYLE;
          const anim = ts.animation ?? 'none';
          const isAnim = anim !== 'none';
          const animBucket = isAnim ? Math.floor(timeSec * 20) : 0;
          const tSig = `${shape.text ?? ''}|${shape.fontSize ?? 96}|${ts.fontFamily}|${ts.bold}|${ts.italic}|${ts.fillMode}|${ts.letterSpacing}|${ts.align}|${anim}|${animBucket}`;
          if (rec.textSig !== tSig) {
            rec.textures.forEach((t) => t.dispose());
            const newTex = createTextTexture(
              shape.text ?? 'LUMENMAP',
              shape.fontSize ?? 96,
              ts,
              isAnim ? timeSec : 0,
            );
            rec.textures = [newTex];
            rec.material.uniforms.uMediaTex.value = newTex;
            rec.material.uniforms.uUseMediaTex.value = 1.0;
            rec.textSig = tSig;
          }
        }

        // Dynamic texture routing strictly driven by active visualSource (with optional playlist cycling)
        const activePlaylist =
          shape.mediaPlaylist?.enabled && shape.mediaPlaylist.items.length >= 2
            ? shape.mediaPlaylist
            : null;
        const playlistItem = activePlaylist
          ? activePlaylist.items[
              Math.floor(timeSec / Math.max(2, activePlaylist.intervalSec)) % activePlaylist.items.length
            ]
          : null;
        const effectiveMediaUrl =
          playlistItem?.kind === 'image' ? playlistItem.url : shape.mediaDataUrl;
        const wantsImageTex =
          Boolean(effectiveMediaUrl) &&
          (playlistItem?.kind === 'image' ||
            shape.visualSource === 'image' ||
            (!shape.visualSource && shape.type === 'png'));
        const wantsSketchTex = Boolean(shape.sketchDataUrl) && shape.visualSource === 'sketch';

        if (wantsImageTex && effectiveMediaUrl) {
          if (effectiveMediaUrl !== rec.mediaUrl || rec.videoUrl || rec.sketchUrl || rec.sketchAnimKey || rec.usingLiveStream) {
            rec.mediaUrl = effectiveMediaUrl;
            rec.videoUrl = undefined;
            rec.sketchUrl = undefined;
            rec.sketchAnimKey = undefined;
            rec.videoAutoplayFallbackMuted = false;
            const targetRec = rec;
            const token = (targetRec.loadToken = (targetRec.loadToken ?? 0) + 1);
            loadSafeImageTexture(
              effectiveMediaUrl,
              (loaded, width, height, disposeAnim) => {
                if (disposed || targetRec.disposed || targetRec.loadToken !== token) {
                  disposeAnim?.();
                  loaded.dispose();
                  return;
                }
                targetRec.animatedImageDispose?.();
                targetRec.animatedImageDispose = disposeAnim;
                if (width > 0 && height > 0) {
                  targetRec.mediaAspect = width / height;
                }
                targetRec.textures.forEach((t) => {
                  try {
                    t.dispose();
                  } catch {
                    // ignore
                  }
                });
                targetRec.textures = [loaded];
                targetRec.material.uniforms.uMediaTex.value = loaded;
                targetRec.material.uniforms.uUseMediaTex.value = 1.0;
              },
              () => {
                if (!disposed && !targetRec.disposed && targetRec.loadToken === token) {
                  targetRec.material.uniforms.uUseMediaTex.value = 0.0;
                }
              },
            );
          } else {
            rec.material.uniforms.uUseMediaTex.value = 1.0;
          }
          rec.usingLiveStream = false;
        } else if (wantsSketchTex && shape.sketchAnimation && shape.sketchAnimation.frames.length > 0) {
          const anim = shape.sketchAnimation;
          const animKey = `${anim.id}_${anim.updatedAt}_${anim.frames.length}`;
          if (animKey !== rec.sketchAnimKey || rec.mediaUrl || rec.videoUrl || rec.usingLiveStream) {
            rec.mediaUrl = undefined;
            rec.videoUrl = undefined;
            rec.videoAutoplayFallbackMuted = false;
            rec.animatedImageDispose?.();
            rec.animatedImageDispose = undefined;
            // Dispose previous sketch animation textures
            if (rec.sketchAnimTextures) {
              rec.sketchAnimTextures.forEach((t) => {
                try {
                  t?.dispose();
                } catch {
                  // ignore
                }
              });
            }
            rec.sketchAnimKey = animKey;
            rec.sketchUrl = anim.frames[0];
            rec.sketchAnimStartTime = clock.getElapsedTime();
            const slots: Array<THREE.Texture | null> = new Array(anim.frames.length).fill(null);
            rec.sketchAnimTextures = slots;
            const targetRec = rec;
            const token = (targetRec.loadToken = (targetRec.loadToken ?? 0) + 1);
            anim.frames.forEach((frameUrl, idx) => {
              loadSafeImageTexture(
                frameUrl,
                (loaded, width, height) => {
                  if (disposed || targetRec.disposed || targetRec.loadToken !== token) {
                    loaded.dispose();
                    return;
                  }
                  if (idx === 0 && width > 0 && height > 0) {
                    targetRec.mediaAspect = width / height;
                  }
                  slots[idx] = loaded;
                  if (idx === 0 || !targetRec.material.uniforms.uMediaTex.value) {
                    targetRec.material.uniforms.uMediaTex.value = loaded;
                  }
                  targetRec.material.uniforms.uUseMediaTex.value = 1.0;
                },
                () => {
                  // ignore failed single frame
                },
              );
            });
          } else {
            rec.material.uniforms.uUseMediaTex.value = 1.0;
          }
          rec.usingLiveStream = false;
        } else if (wantsSketchTex && shape.sketchDataUrl) {
          if (shape.sketchDataUrl !== rec.sketchUrl || rec.mediaUrl || rec.videoUrl || rec.sketchAnimKey || rec.usingLiveStream) {
            rec.mediaUrl = undefined;
            rec.videoUrl = undefined;
            rec.sketchAnimKey = undefined;
            rec.videoAutoplayFallbackMuted = false;
            rec.sketchUrl = shape.sketchDataUrl;
            const targetRec = rec;
            const token = (targetRec.loadToken = (targetRec.loadToken ?? 0) + 1);
            loadSafeImageTexture(
              shape.sketchDataUrl,
              (loaded, width, height) => {
                if (disposed || targetRec.disposed || targetRec.loadToken !== token) {
                  loaded.dispose();
                  return;
                }
                if (width > 0 && height > 0) {
                  targetRec.mediaAspect = width / height;
                }
                targetRec.textures.forEach((t) => {
                  try {
                    t.dispose();
                  } catch {
                    // ignore
                  }
                });
                targetRec.textures = [loaded];
                targetRec.material.uniforms.uMediaTex.value = loaded;
                targetRec.material.uniforms.uUseMediaTex.value = 1.0;
              },
              () => {
                if (!disposed && !targetRec.disposed && targetRec.loadToken === token) {
                  targetRec.material.uniforms.uUseMediaTex.value = 0.0;
                }
              },
            );
          } else {
            rec.material.uniforms.uUseMediaTex.value = 1.0;
          }
          rec.usingLiveStream = false;
        } else if (shape.visualSource === 'video' && shape.videoDataUrl) {
          if (shape.videoDataUrl !== rec.videoUrl || rec.mediaUrl || rec.sketchUrl || rec.sketchAnimKey || rec.usingLiveStream) {
            rec.mediaUrl = undefined;
            rec.sketchUrl = undefined;
            rec.sketchAnimKey = undefined;
            rec.videoUrl = shape.videoDataUrl;
            rec.usingLiveStream = false;
            rec.videoAutoplayFallbackMuted = false;
            rec.loadToken = (rec.loadToken ?? 0) + 1;
            const currentToken = rec.loadToken;
            if (!rec.videoEl) {
              rec.videoEl = document.createElement('video');
              rec.videoEl.loop = true;
              rec.videoEl.playsInline = true;
              rec.videoEl.setAttribute('playsinline', '');
              rec.videoEl.setAttribute('webkit-playsinline', '');
              rec.videoEl.preload = 'auto';
            }
            const isLocalUrl =
              shape.videoDataUrl.startsWith('blob:') || shape.videoDataUrl.startsWith('data:');
            if (isLocalUrl) {
              rec.videoEl.removeAttribute('crossorigin');
            } else {
              rec.videoEl.crossOrigin = 'anonymous';
            }
            rec.videoEl.srcObject = null;
            rec.videoEl.src = shape.videoDataUrl;
            // Start muted so mobile browsers / WebViews allow autoplay reliably
            rec.videoEl.muted = true;
            const targetRec = rec;
            const tryPlay = () => {
              const v = targetRec.videoEl;
              if (!v || disposed || targetRec.disposed || targetRec.loadToken !== currentToken) return;
              if (v.videoWidth > 0 && v.videoHeight > 0) {
                targetRec.mediaAspect = v.videoWidth / v.videoHeight;
              }
              const p = v.play();
              if (p && typeof p.catch === 'function') {
                p.catch(() => {
                  if (!v.muted) {
                    targetRec.videoAutoplayFallbackMuted = true;
                    v.muted = true;
                    v.play().catch(() => {});
                  }
                });
              }
            };
            rec.videoEl.onloadedmetadata = tryPlay;
            rec.videoEl.onloadeddata = tryPlay;
            rec.videoEl.oncanplay = tryPlay;
            rec.videoEl.load();
            tryPlay();
            rec.textures.forEach((t) => {
              try {
                t.dispose();
              } catch {
                // ignore
              }
            });
            const vTex = new THREE.VideoTexture(rec.videoEl);
            vTex.colorSpace = THREE.SRGBColorSpace;
            vTex.minFilter = THREE.LinearFilter;
            vTex.magFilter = THREE.LinearFilter;
            vTex.generateMipmaps = false;
            vTex.wrapS = THREE.ClampToEdgeWrapping;
            vTex.wrapT = THREE.ClampToEdgeWrapping;
            vTex.format = THREE.RGBAFormat;
            rec.textures = [vTex];
            rec.material.uniforms.uMediaTex.value = vTex;
          }
          rec.material.uniforms.uUseMediaTex.value = 1.0;
        } else if (shape.visualSource === 'live_video' && propsRef.current.liveVideoStream) {
          const incomingStream = propsRef.current.liveVideoStream;
          if (!rec.usingLiveStream || rec.liveStreamRef !== incomingStream) {
            rec.mediaUrl = undefined;
            rec.sketchUrl = undefined;
            rec.sketchAnimKey = undefined;
            rec.usingLiveStream = true;
            rec.liveStreamRef = incomingStream;
            rec.videoUrl = undefined;
            rec.videoAutoplayFallbackMuted = false;
            rec.loadToken = (rec.loadToken ?? 0) + 1;
            if (!rec.videoEl) {
              const v = document.createElement('video');
              v.playsInline = true;
              v.muted = true;
              v.defaultMuted = true;
              v.autoplay = true;
              v.setAttribute('playsinline', '');
              v.setAttribute('webkit-playsinline', '');
              v.setAttribute('muted', '');
              v.setAttribute('autoplay', '');
              v.style.width = '1px';
              v.style.height = '1px';
              v.style.opacity = '0.001';
              v.style.pointerEvents = 'none';
              if (liveVideoHostRef.current) {
                liveVideoHostRef.current.appendChild(v);
              }
              rec.videoEl = v;
            } else if (!rec.videoEl.parentNode && liveVideoHostRef.current) {
              liveVideoHostRef.current.appendChild(rec.videoEl);
            }
            rec.videoEl.removeAttribute('src');
            rec.videoEl.srcObject = incomingStream;
            rec.videoEl.muted = true;
            rec.videoEl.playsInline = true;
            rec.videoEl.play().catch(() => {});
            const lTex = new THREE.VideoTexture(rec.videoEl);
            lTex.colorSpace = THREE.SRGBColorSpace;
            lTex.minFilter = THREE.LinearFilter;
            lTex.magFilter = THREE.LinearFilter;
            lTex.generateMipmaps = false;
            lTex.wrapS = THREE.ClampToEdgeWrapping;
            lTex.wrapT = THREE.ClampToEdgeWrapping;
            lTex.format = THREE.RGBAFormat;
            rec.textures.forEach((t) => {
              try {
                t.dispose();
              } catch {
                // ignore
              }
            });
            rec.textures = [lTex];
            rec.material.uniforms.uMediaTex.value = lTex;
          }
          if (rec.videoEl && rec.videoEl.paused) {
            rec.videoEl.play().catch(() => {});
          }
          if (rec.videoEl && rec.videoEl.videoWidth > 0 && rec.videoEl.videoHeight > 0) {
            rec.mediaAspect = rec.videoEl.videoWidth / rec.videoEl.videoHeight;
            const curTex = rec.material.uniforms.uMediaTex.value as THREE.VideoTexture | undefined;
            if (curTex && rec.videoEl.readyState >= 2) {
              curTex.needsUpdate = true;
            }
          }
          rec.material.uniforms.uUseMediaTex.value = 1.0;
        } else if (shape.type === 'png' && !shape.mediaDataUrl && shape.visualSource !== 'shader' && shape.visualSource !== 'solid') {
          rec.material.uniforms.uUseMediaTex.value = 1.0;
          rec.usingLiveStream = false;
          rec.liveStreamRef = null;
        } else if (shape.type !== 'text') {
          rec.mediaUrl = undefined;
          rec.videoUrl = undefined;
          rec.sketchUrl = undefined;
          rec.sketchAnimKey = undefined;
          rec.videoAutoplayFallbackMuted = false;
          rec.material.uniforms.uUseMediaTex.value = 0.0;
          rec.usingLiveStream = false;
          rec.liveStreamRef = null;
        }

        if (rec.videoEl && shape.visualSource !== 'video' && shape.visualSource !== 'live_video') {
          if (!rec.videoEl.paused) rec.videoEl.pause();
          rec.videoUrl = undefined;
        }

        if (rec.videoEl && shape.visualSource === 'video') {
          const vp = shape.videoPlayback ?? DEFAULT_VIDEO_PLAYBACK;
          const baseSpeed = clampFinite(vp.playbackSpeed, 0.25, 3, 1);
          const shouldMute =
            propsRef.current.settings.muteImportedVideos || Boolean(rec.videoAutoplayFallbackMuted);
          rec.videoEl.muted = shouldMute;
          rec.videoEl.loop = vp.loopMode === 'loop';
          const shouldPlay = vp.playing && !vp.freezeFrame && vp.loopMode !== 'reverse';
          if (shouldPlay && rec.videoEl.paused) {
            const playRec = rec;
            const videoEl = rec.videoEl;
            const p = videoEl.play();
            if (p && typeof p.catch === 'function') {
              p.catch(() => {
                if (!videoEl.muted) {
                  playRec.videoAutoplayFallbackMuted = true;
                  videoEl.muted = true;
                  videoEl.play().catch(() => {});
                }
              });
            }
          }
          if (!shouldPlay && !rec.videoEl.paused) rec.videoEl.pause();
          // Smooth software reverse stepping when loopMode === 'reverse'
          if (vp.playing && !vp.freezeFrame && vp.loopMode === 'reverse' && rec.videoEl.readyState >= 2) {
            const nowMs = performance.now();
            const last = rec.lastReverseStepMs ?? nowMs;
            if (nowMs - last >= 45) {
              const dt = ((nowMs - last) / 1000) * baseSpeed;
              rec.lastReverseStepMs = nowMs;
              const durR = rec.videoEl.duration;
              if (Number.isFinite(durR) && durR > 0.2) {
                const startR = Math.max(0, Math.min(durR - 0.05, vp.trimStart * durR));
                const endR = Math.min(durR, Math.max(startR + 0.05, vp.trimEnd * durR));
                let nextT = rec.videoEl.currentTime - dt;
                if (nextT < startR) nextT = endR;
                rec.videoEl.currentTime = nextT;
              }
            }
          }
          if (rec.videoEl.videoWidth > 0 && rec.videoEl.videoHeight > 0) {
            rec.mediaAspect = rec.videoEl.videoWidth / rec.videoEl.videoHeight;
          }
          const activeMediaTex = rec.material.uniforms.uMediaTex.value as THREE.Texture | null;
          if (
            activeMediaTex &&
            activeMediaTex instanceof THREE.VideoTexture &&
            rec.videoEl.readyState >= 2
          ) {
            activeMediaTex.needsUpdate = true;
          }
          const dur = rec.videoEl.duration;
          let adjustedRate = baseSpeed;
          if (Number.isFinite(dur) && dur > 0.2) {
            const end = Math.min(dur, Math.max(0.05, Math.min(1, vp.trimEnd) * dur));
            const start = Math.max(0, Math.min(end - 0.05, Math.max(0, vp.trimStart) * dur));
            const span = Math.max(0.05, end - start);

            const clock =
              (propsRef.current.syncAsReceiver && remoteVideoClockRef?.current?.[shape.id]) ||
              vp.syncClock;

            if (propsRef.current.syncAsReceiver && clock && rec.videoEl.readyState >= 2) {
              const elapsedSec = vp.playing
                ? Math.max(0, (Date.now() - clock.anchorEpochMs) / 1000) * baseSpeed
                : 0;
              const rawPos = clock.anchorTimeSec - start + elapsedSec;
              const expectedTime = vp.playing
                ? start + (((rawPos % span) + span) % span)
                : Math.max(start, Math.min(end, clock.anchorTimeSec));

              let diff = rec.videoEl.currentTime - expectedTime;
              if (Math.abs(diff) > span * 0.5) {
                diff -= Math.sign(diff) * span;
              }
              const nonceChanged =
                typeof clock.syncNonce === 'number' && clock.syncNonce !== rec.lastSyncNonce;
              if (nonceChanged || Math.abs(diff) > 0.35 || (!vp.playing && Math.abs(diff) > 0.06)) {
                rec.videoEl.currentTime = expectedTime;
                rec.lastSyncNonce = clock.syncNonce;
              } else if (vp.playing && Math.abs(diff) > 0.065) {
                adjustedRate = clampFinite(baseSpeed - diff * 0.45, 0.25, 3, baseSpeed);
              }
            } else if (rec.videoEl.currentTime >= end || rec.videoEl.currentTime < start) {
              rec.videoEl.currentTime = start;
            }

            if (!propsRef.current.syncAsReceiver && propsRef.current.onReportVideoClock) {
              propsRef.current.onReportVideoClock(shape.id, rec.videoEl.currentTime);
            }
          }
          if (Math.abs(rec.videoEl.playbackRate - adjustedRate) > 0.005) {
            rec.videoEl.playbackRate = adjustedRate;
          }
        }

        // Dynamic Depth Map grayscale texture load
        if (shape.type === 'depth_map' && shape.depthMapDataUrl !== rec.depthUrl) {
          rec.depthUrl = shape.depthMapDataUrl;
          const targetRec = rec;
          const dToken = (targetRec.depthToken = (targetRec.depthToken ?? 0) + 1);
          if (shape.depthMapDataUrl) {
            texLoader.load(
              shape.depthMapDataUrl,
              (loaded) => {
                if (disposed || targetRec.disposed || targetRec.depthToken !== dToken) {
                  loaded.dispose();
                  return;
                }
                targetRec.textures.push(loaded);
                targetRec.material.uniforms.uDepthTex.value = loaded;
                targetRec.material.uniforms.uUseDepthMap.value = 1.0;
              },
              undefined,
              () => {
                if (!disposed && !targetRec.disposed && targetRec.depthToken === dToken) {
                  targetRec.material.uniforms.uDepthTex.value = blackTex;
                  targetRec.material.uniforms.uUseDepthMap.value = 0.0;
                }
              },
            );
          } else {
            rec.material.uniforms.uDepthTex.value = blackTex;
            rec.material.uniforms.uUseDepthMap.value = 0.0;
          }
        }

        if (!isDraggingGizmo || transformControls.object !== rec.object) {
          rec.object.position.set(shape.position.x, shape.position.y, shape.position.z);
          rec.object.rotation.set(
            THREE.MathUtils.degToRad(shape.rotation.x),
            THREE.MathUtils.degToRad(shape.rotation.y),
            THREE.MathUtils.degToRad(shape.rotation.z),
          );
          rec.object.scale.set(shape.scale.x, shape.scale.y, shape.scale.z);
        }

        const anySolo = list.some((s) => Boolean(s.solo));
        const effectiveVisible = shape.visible && !shape.muted && (!anySolo || Boolean(shape.solo));
        rec.object.visible = effectiveVisible;
        // Mask/Cutout shapes render on top to cleanly punch #000000 holes
        rec.object.renderOrder = shape.isMask ? 900 + shape.layerOrder : shape.layerOrder;

        const targetBlend = shape.isMask
          ? THREE.NormalBlending
          : shape.blendMode === 'additive'
            ? THREE.AdditiveBlending
            : shape.blendMode === 'screen'
              ? THREE.CustomBlending
              : shape.blendMode === 'multiply'
                ? THREE.MultiplyBlending
                : THREE.NormalBlending;
        if (rec.material.blending !== targetBlend) {
          rec.material.blending = targetBlend;
          if (shape.blendMode === 'screen' && !shape.isMask) {
            rec.material.blendSrc = THREE.OneFactor;
            rec.material.blendDst = THREE.OneMinusSrcColorFactor;
          }
          rec.material.needsUpdate = true;
        }

        const audio = propsRef.current.audioSettings;
        const lv = audioLevelsRef.current;
        const bandTarget = shape.audioBand ?? audio.audioBand ?? 'full';
        const bandLevel =
          bandTarget === 'bass'
            ? lv.bass
            : bandTarget === 'mids'
              ? lv.mid
              : bandTarget === 'highs'
                ? lv.treble
                : lv.energy;
        const audioGain = audio.enabled ? Math.min(2.2, bandLevel * audio.sensitivity) : 0;
        const audioMid = audio.enabled
          ? Math.min(1.8, (bandTarget === 'full' ? lv.mid : bandLevel) * audio.sensitivity)
          : 0;
        const playlist = propsRef.current.playlistSettings;
        const isStrobe = Boolean(playlist.strobeActive);
        const strobeMult = Math.max(1, playlist.strobeSpeedMult ?? 2);
        const strobeBeatHz =
          (Math.max(40, Math.min(240, propsRef.current.bpm || 120)) / 60) * strobeMult;
        const strobePhaseOn = !isStrobe || Math.sin(timeSec * Math.PI * 2 * strobeBeatHz) >= 0;
        const effectiveBlackout = Boolean(playlist.masterBlackout) || (isStrobe && !strobePhaseOn);
        const effectiveWhiteout = !playlist.masterBlackout && Boolean(playlist.whiteoutActive) && strobePhaseOn;

        // Keyframe Loop Automation modulation
        const auto = shape.automation ?? DEFAULT_AUTOMATION;
        let autoVal = 0;
        if (auto.enabled) {
          const phase = ((timeSec / Math.max(auto.durationSec, 0.5)) % 1 + 1) % 1;
          let wave01 = 0.5;
          if (auto.wave === 'sine') wave01 = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2);
          else if (auto.wave === 'triangle') wave01 = phase < 0.5 ? phase * 2 : 2 - phase * 2;
          else wave01 = phase < 0.5 ? 1 : 0;
          autoVal = auto.minVal + (auto.maxVal - auto.minVal) * wave01;
        }

        // Text simple animations
        const textAnim = shape.type === 'text' ? (shape.textStyle?.animation ?? 'none') : 'none';
        let textOpacityMul = 1;
        let textScaleMul = 1;
        let marqueeOffset = 0;
        if (textAnim === 'pulse') textScaleMul = 1 + 0.08 * Math.sin(timeSec * 3.0);
        else if (textAnim === 'fade') textOpacityMul = 0.5 + 0.5 * Math.sin(timeSec * 2.0);
        else if (textAnim === 'marquee') marqueeOffset = ((timeSec * 0.9) % 4) - 2;

        if (!isDraggingGizmo || transformControls.object !== rec.object) {
          const scalePulse =
            (audio.enabled && audio.reactScale ? 1 + audioGain * 0.14 : 1) *
            textScaleMul *
            (auto.enabled && auto.target === 'scale' ? autoVal : 1);
          rec.object.position.set(shape.position.x + marqueeOffset, shape.position.y, shape.position.z);
          rec.object.scale.set(
            shape.scale.x * scalePulse,
            shape.scale.y * scalePulse,
            shape.scale.z * scalePulse,
          );
        }

        const u = rec.material.uniforms;
        u.uTime.value = propsRef.current.settings.disableAppAnimations ? 0 : timeSec * playlist.globalSpeed;
        u.uPreset.value = EFFECT_PRESET_INDEX[shape.effect.preset];
        u.uColor.value.set(shape.effect.color);
        u.uSecondaryColor.value.set(shape.effect.secondaryColor);
        u.uSpeed.value = clampFinite(
          (auto.enabled && auto.target === 'speed' ? autoVal : shape.effect.speed) *
            (audio.enabled && audio.reactSpeed ? 1 + audioMid * 1.4 : 1),
          0,
          20,
          1,
        );
        u.uIntensity.value = clampFinite(
          (auto.enabled && auto.target === 'intensity' ? autoVal : shape.effect.intensity) *
            (audio.enabled && audio.reactIntensity ? 0.72 + audioGain * 1.35 : 1),
          0,
          5,
          1,
        );
        const isAudioPreset =
          shape.effect.preset === 'audio_spectrum' ||
          shape.effect.preset === 'audio_waveform' ||
          shape.effect.preset === 'audio_radial' ||
          shape.effect.preset === 'audio_plasma' ||
          shape.effect.preset === 'audio_ribbons' ||
          shape.effect.preset === 'audio_particles' ||
          shape.effect.preset === 'audio_vu_meter' ||
          shape.effect.preset === 'milkdrop';
        u.uAudioBass.value =
          (audio.enabled && audio.reactIntensity) || (isAudioPreset && isStreamLive)
            ? Math.min(1.5, audioGain * 0.75 || bandLevel * liveSens * 0.9)
            : 0.0;
        u.uAudioEnergy.value =
          (audio.enabled && (audio.reactIntensity || audio.reactScale || audio.reactSpeed)) ||
          (isAudioPreset && isStreamLive)
            ? Math.min(1.5, (bandTarget === 'full' ? lv.energy : bandLevel) * audio.sensitivity)
            : 0.0;
        u.uAudioActive.value = isStreamLive ? 1.0 : 0.0;
        u.uAudioIdleFlat.value = audio.idleMode === 'flat' ? 1.0 : 0.0;
        u.uExposure.value = clampFinite(
          proj.exposure * (isStrobe && strobePhaseOn ? 1.55 : 1.0),
          0.05,
          4,
          1,
        );
        u.uIsMask.value = shape.isMask ? 1.0 : 0.0;
        u.uMaskInvert.value = shape.maskInvert ? 1.0 : 0.0;
        u.uMaskFeather.value = clampFinite(shape.maskFeather ?? 0.0, 0, 1, 0);
        u.uOpacity.value = clampFinite(
          (auto.enabled && auto.target === 'opacity' ? autoVal : (shape.opacity ?? 1.0)) *
            textOpacityMul,
          0,
          1,
          1,
        );
        u.uShowBorder.value = 0.0;
        if (
          shape.visualSource === 'sketch' &&
          shape.sketchAnimation &&
          rec.sketchAnimTextures &&
          rec.sketchAnimTextures.length > 0
        ) {
          const anim = shape.sketchAnimation;
          const total = rec.sketchAnimTextures.length;
          if (total === 1 || propsRef.current.settings.disableAppAnimations) {
            const tex0 = rec.sketchAnimTextures[0];
            if (tex0) {
              u.uMediaTex.value = tex0;
              u.uUseMediaTex.value = 1.0;
            }
          } else {
            const fps = Math.max(1, Math.min(30, anim.settings.fps || 12)) * Math.max(0.1, playlist.globalSpeed || 1);
            const dt = Math.max(0, timeSec - (rec.sketchAnimStartTime ?? 0));
            const rawStep = Math.floor(dt * fps);
            let idx = 0;
            if (anim.settings.style === 'ping_pong') {
              const cycle = Math.max(1, (total - 1) * 2);
              const clamped = anim.settings.playOnce ? Math.min(rawStep, cycle) : rawStep;
              const m = clamped % cycle;
              idx = m < total ? m : cycle - m;
            } else {
              idx = anim.settings.playOnce ? Math.min(rawStep, total - 1) : rawStep % total;
            }
            const tex = rec.sketchAnimTextures[idx] ?? rec.sketchAnimTextures[0];
            if (tex) {
              u.uMediaTex.value = tex;
              u.uUseMediaTex.value = 1.0;
            }
          }
        }
        if (shape.visualSource === 'shader' && shape.effect.preset === 'milkdrop') {
          if (!rec.milkdropEngine || !rec.milkdropTex) {
            rec.milkdropEngine = new MilkdropCanvasEngine(320, 240);
            rec.milkdropTex = new THREE.CanvasTexture(rec.milkdropEngine.canvas);
            rec.milkdropTex.colorSpace = THREE.SRGBColorSpace;
            rec.milkdropTex.minFilter = THREE.LinearFilter;
            rec.milkdropTex.magFilter = THREE.LinearFilter;
            rec.milkdropTex.generateMipmaps = false;
            rec.milkdropTex.wrapS = THREE.ClampToEdgeWrapping;
            rec.milkdropTex.wrapT = THREE.ClampToEdgeWrapping;
          }
          if (!propsRef.current.settings.disableAppAnimations) {
            rec.milkdropEngine.render({
              timeSec: timeSec * playlist.globalSpeed,
              bass: isStreamLive ? lv.bass * liveSens : 0,
              mid: isStreamLive ? lv.mid * liveSens : 0,
              treble: isStreamLive ? lv.treble * liveSens : 0,
              energy: isStreamLive ? lv.energy * liveSens : 0,
              isActive: isStreamLive,
              idleFlat: audio.idleMode === 'flat',
              waveform: lv.waveform,
              colorHex: shape.effect.color,
              secondaryHex: shape.effect.secondaryColor,
              preset: getActiveMilkdropPreset(),
            });
            rec.milkdropTex.needsUpdate = true;
          }
          u.uMediaTex.value = rec.milkdropTex;
          u.uUseMediaTex.value = 1.0;
        }
        u.uDepthStrength.value = shape.type === 'depth_map' ? clampFinite(shape.depthStrength ?? 0.45, 0, 3, 0.45) : 0.0;
        u.uPinTL.value.set(shape.cornerWarp.tl.x, shape.cornerWarp.tl.y);
        u.uPinTR.value.set(shape.cornerWarp.tr.x, shape.cornerWarp.tr.y);
        u.uPinBR.value.set(shape.cornerWarp.br.x, shape.cornerWarp.br.y);
        u.uPinBL.value.set(shape.cornerWarp.bl.x, shape.cornerWarp.bl.y);

        // 3x3 curved mesh warp points
        u.uMeshWarpEnabled.value = shape.meshWarpEnabled ? 1.0 : 0.0;
        const pts = shape.meshWarp && shape.meshWarp.length === 9 ? shape.meshWarp : DEFAULT_MESH_WARP();
        const meshArr = u.uMeshPts.value as THREE.Vector2[];
        for (let i = 0; i < 9; i++) {
          meshArr[i].set(pts[i].x, pts[i].y);
        }

        // Per-shape edge feathering, vignette mask & directional opacity gradient
        const ef = shape.edgeFeather ?? DEFAULT_EDGE_FEATHER;
        const vig = clampFinite(((shape.vignette ?? 0) / 100) * 0.42, 0, 0.42, 0);
        let gradTop = 0;
        let gradRight = 0;
        let gradBottom = 0;
        let gradLeft = 0;
        if (shape.opacityGradient?.enabled) {
          const strength = clampFinite(
            Math.max(0, (shape.opacityGradient.startOpacity ?? 1) - (shape.opacityGradient.endOpacity ?? 0)),
            0,
            1,
            0.7,
          ) * 0.45;
          const rad = ((shape.opacityGradient.angle ?? 180) * Math.PI) / 180;
          const dx = Math.sin(rad);
          const dy = Math.cos(rad);
          gradTop = Math.max(0, -dy) * strength;
          gradBottom = Math.max(0, dy) * strength;
          gradRight = Math.max(0, dx) * strength;
          gradLeft = Math.max(0, -dx) * strength;
        }
        u.uEdgeFeather.value.set(
          clampFinite(Math.max(ef.top, vig, gradTop), 0, 0.45, 0),
          clampFinite(Math.max(ef.right, vig, gradRight), 0, 0.45, 0),
          clampFinite(Math.max(ef.bottom, vig, gradBottom), 0, 0.45, 0),
          clampFinite(Math.max(ef.left, vig, gradLeft), 0, 0.45, 0),
        );
        const cg = shape.colorGrade ?? DEFAULT_COLOR_GRADE;
        u.uBrightness.value = clampFinite(cg.brightness, 0, 4, 1);
        u.uContrast.value = clampFinite(cg.contrast, 0.05, 4, 1);
        u.uSaturation.value = clampFinite(cg.saturation, 0, 4, 1);
        u.uHueShift.value = clampFinite(
          ((auto.enabled && auto.target === 'hue' ? autoVal : cg.hue) * Math.PI) / 180,
          -Math.PI * 4,
          Math.PI * 4,
          0,
        );
        u.uGamma.value = clampFinite(cg.gamma, 0.2, 4, 1);
        u.uBlackout.value = effectiveBlackout ? 1.0 : 0.0;
        if (shape.chromaKey?.enabled) {
          const kc = new THREE.Color(shape.chromaKey.color || '#00ff00');
          u.uChromaKey.value.set(kc.r, kc.g, kc.b, 1.0);
          u.uChromaParams.value.set(
            clampFinite(shape.chromaKey.tolerance ?? 0.28, 0.01, 0.9, 0.28),
            clampFinite(shape.chromaKey.softness ?? 0.12, 0.01, 0.5, 0.12),
          );
          u.uChromaExtra.value.set(
            shape.chromaKey.mode === 'luma' ? 1.0 : 0.0,
            clampFinite(shape.chromaKey.despill ?? 0, 0, 1, 0),
            shape.chromaKey.invert ? 1.0 : 0.0,
            0.0,
          );
        } else {
          u.uChromaKey.value.set(0, 1, 0, 0);
          u.uChromaExtra.value.set(0, 0, 0, 0);
        }
        if (effectiveWhiteout) {
          u.uTintColor.value.set(1, 1, 1, 1);
        } else if (shape.colorTint?.enabled && (shape.colorTint.opacity ?? 0) > 0.005) {
          const tc = new THREE.Color(shape.colorTint.color || '#8B7CF6');
          u.uTintColor.value.set(tc.r, tc.g, tc.b, clampFinite(shape.colorTint.opacity, 0, 1, 0.35));
        } else {
          u.uTintColor.value.set(1, 1, 1, 0);
        }
        u.uCornerRadius.value =
          shape.type === 'circle' || shape.type === 'outline'
            ? 0.0
            : clampFinite(shape.cornerRadius ?? 0, 0, 0.49, 0);
        u.uBendAmount.value =
          shape.type === 'outline' ? 0.0 : clampFinite((shape.bendAmount ?? 0) / 100, -1, 1, 0);

        // True per-edge cubic Bezier curves (Coons patch)
        const ec = shape.edgeCurves;
        const hasEc = Boolean(ec && (ec.top || ec.right || ec.bottom || ec.left));
        u.uEdgeCurvesEnabled.value = hasEc && shape.type !== 'outline' ? 1.0 : 0.0;
        const ecArr = u.uEC.value as THREE.Vector2[];
        const top = ec?.top;
        const right = ec?.right;
        const bottom = ec?.bottom;
        const left = ec?.left;
        ecArr[0].set(top?.c1.x ?? 0, top?.c1.y ?? 0);
        ecArr[1].set(top?.c2.x ?? 0, top?.c2.y ?? 0);
        ecArr[2].set(right?.c1.x ?? 0, right?.c1.y ?? 0);
        ecArr[3].set(right?.c2.x ?? 0, right?.c2.y ?? 0);
        ecArr[4].set(bottom?.c1.x ?? 0, bottom?.c1.y ?? 0);
        ecArr[5].set(bottom?.c2.x ?? 0, bottom?.c2.y ?? 0);
        ecArr[6].set(left?.c1.x ?? 0, left?.c1.y ?? 0);
        ecArr[7].set(left?.c2.x ?? 0, left?.c2.y ?? 0);

        u.uFlipH.value = shape.flipH ? 1.0 : 0.0;
        u.uFlipV.value = shape.flipV ? 1.0 : 0.0;
        u.uMapChecker.value =
          !presenting &&
          viewMode === 'editor' &&
          propsRef.current.showMapChecker &&
          !shape.isMask &&
          shape.type !== 'box'
            ? 1.0
            : 0.0;

        // Reactive LFO modulators (4 channels: opacity, hue, zoom, motion)
        let lfoOpacity = 1.0;
        let lfoHue = 0.0;
        let lfoZoom = 0.0;
        let lfoMotion = 1.0;
        const lfos = propsRef.current.lfoChannels ?? [];
        const bpmHz = Math.max(0.2, (propsRef.current.bpm ?? 120) / 60);
        for (const lfo of lfos) {
          if (!lfo.enabled) continue;
          const freq = lfo.syncBpm ? bpmHz * (lfo.rateHz >= 1 ? Math.round(lfo.rateHz) : 0.5) : lfo.rateHz;
          const phase = ((timeSec * freq) % 1 + 1) % 1;
          let wave01 = 0.5;
          if (lfo.wave === 'sine') wave01 = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2);
          else if (lfo.wave === 'triangle') wave01 = phase < 0.5 ? phase * 2 : 2 - phase * 2;
          else if (lfo.wave === 'saw') wave01 = phase;
          else wave01 = phase < 0.5 ? 1 : 0;
          const d = lfo.depth / 100;
          if (lfo.target === 'opacity') lfoOpacity *= 1 - d * (1 - wave01);
          else if (lfo.target === 'hue') lfoHue += (wave01 - 0.5) * d * Math.PI * 2;
          else if (lfo.target === 'zoom') lfoZoom += wave01 * d * 0.65;
          else if (lfo.target === 'motion') lfoMotion *= 0.4 + wave01 * d * 1.8;
        }

        // Play-mode Adjust sliders
        const adj = { ...DEFAULT_VISUAL_ADJUST, ...(shape.visualAdjust ?? {}) };
        const isDirectMedia =
          shape.visualSource === 'solid' ||
          shape.visualSource === 'image' ||
          shape.visualSource === 'video' ||
          shape.visualSource === 'live_video' ||
          shape.visualSource === 'sketch' ||
          shape.effect.preset === 'solid_color';
        u.uOpacity.value = clampFinite(u.uOpacity.value * (adj.opacity / 100) * lfoOpacity, 0, 1, 1);
        u.uHueShift.value = clampFinite(
          u.uHueShift.value + ((adj.color - 50) / 50) * Math.PI + lfoHue,
          -Math.PI * 6,
          Math.PI * 6,
          0,
        );
        if (!isDirectMedia) {
          u.uSpeed.value = clampFinite(u.uSpeed.value * (0.2 + (adj.motion / 100) * 2.2) * lfoMotion, 0, 20, 1);
          u.uContrast.value = clampFinite(u.uContrast.value * (0.65 + (adj.shape / 100) * 1.0), 0.05, 4, 1);
          u.uBrightness.value = clampFinite(u.uBrightness.value * (0.55 + (adj.detail / 100) * 1.15), 0, 4, 1);
          u.uAdjDensity.value = clampFinite(
            adj.density <= 50
              ? 0.5 + (adj.density / 50) * 0.5
              : 1.0 + ((adj.density - 50) / 50) * 1.4,
            0.25,
            3,
            1,
          );
          u.uAdjWarp.value = clampFinite(adj.warp / 100, 0, 2, 0);
          u.uAdjRainbow.value = clampFinite(adj.rainbow / 100, 0, 2, 0);
        } else {
          u.uAdjDensity.value = 1.0;
          u.uAdjWarp.value = 0.0;
          u.uAdjRainbow.value = 0.0;
        }

        // Media framing (Fill=0, Cover=1, Contain=2) & aspect calculation
        const mMode = shape.mediaFitMode ?? 'fill';
        u.uMediaFitMode.value = mMode === 'cover' ? 1.0 : mMode === 'contain' ? 2.0 : 0.0;
        const vidW = rec.videoEl?.videoWidth ?? 0;
        const vidH = rec.videoEl?.videoHeight ?? 0;
        const liveAspect = vidW > 0 && vidH > 0 ? vidW / vidH : rec.mediaAspect;
        u.uMediaAspect.value = liveAspect || 1.0;
        u.uShapeAspect.value = Math.max(shape.scale.x, 0.05) / Math.max(shape.scale.y, 0.05);
        u.uMediaZoom.value = shape.mediaZoom ?? 1.0;
        u.uMediaPan.value.set(shape.mediaPan?.x ?? 0, shape.mediaPan?.y ?? 0);

        // Play-mode Fit/Crop UV rectangle
        const crop = shape.visualCrop;
        if (crop) {
          const minX = Math.max(0, Math.min(0.9, Math.min(crop.tl.x, crop.bl.x)));
          const maxX = Math.max(minX + 0.08, Math.min(1, Math.max(crop.tr.x, crop.br.x)));
          const minY = Math.max(0, Math.min(0.9, Math.min(crop.bl.y, crop.br.y)));
          const maxY = Math.max(minY + 0.08, Math.min(1, Math.max(crop.tl.y, crop.tr.y)));
          u.uCropRect.value.set(minX, minY, maxX, maxY);
        } else {
          u.uCropRect.value.set(0, 0, 1, 1);
        }

        // Stackable Pre-Crop vs Post-Crop Play-mode Effects chain
        let preTile = 0;
        let preSlide = 0;
        let preKaleido = 0;
        let preRotate = 0;
        let preZoom = 0;
        let preBlur = 0;
        let postTile = 0;
        let postSlide = 0;
        let postKaleido = 0;
        let postRotate = 0;
        let postZoom = lfoZoom;
        let postBlur = 0;
        let fxBw = 0;
        let fxInvert = 0;
        let fxColorCycle = 0;
        let fxColorAmt = 0;
        for (const fx of shape.fxStack ?? []) {
          if (!fx.enabled) continue;
          const a = fx.amount / 100;
          const sp = fx.speed / 100;
          const isPost = fx.stage === 'post';
          if (fx.type === 'tile') {
            if (isPost) postTile = Math.max(postTile, a);
            else preTile = Math.max(preTile, a);
          } else if (fx.type === 'slide') {
            const sv = sp === 0 ? 0.35 : sp;
            if (isPost) postSlide += sv;
            else preSlide += sv;
          } else if (fx.type === 'kaleidoscope') {
            if (isPost) postKaleido = Math.max(postKaleido, a);
            else preKaleido = Math.max(preKaleido, a);
          } else if (fx.type === 'rotate') {
            const rv = sp === 0 ? 0.35 : sp;
            if (isPost) postRotate += rv;
            else preRotate += rv;
          } else if (fx.type === 'zoom') {
            if (isPost) postZoom = Math.min(0.95, postZoom + a);
            else preZoom = Math.min(0.95, preZoom + a);
          } else if (fx.type === 'blur') {
            if (isPost) postBlur = Math.max(postBlur, a);
            else preBlur = Math.max(preBlur, a);
          } else if (fx.type === 'bw') {
            fxBw = Math.max(fxBw, a);
          } else if (fx.type === 'invert') {
            fxInvert = Math.max(fxInvert, a);
          } else if (fx.type === 'color_cycle') {
            fxColorCycle += sp === 0 ? 0.45 : sp;
            fxColorAmt = Math.max(fxColorAmt, a);
          } else if (fx.type === 'mirror') {
            const mv = 0.08 + a * 0.24;
            if (isPost) postKaleido = Math.max(postKaleido, mv);
            else preKaleido = Math.max(preKaleido, mv);
          }
        }
        u.uPreFxTile.value = preTile;
        u.uPreFxSlide.value = preSlide;
        u.uPreFxKaleido.value = preKaleido;
        u.uPreFxRotate.value = preRotate;
        u.uPreFxZoom.value = preZoom;
        u.uPreFxBlur.value = preBlur;
        u.uPostFxTile.value = postTile;
        u.uPostFxSlide.value = postSlide;
        u.uPostFxKaleido.value = postKaleido;
        u.uPostFxRotate.value = postRotate;
        u.uPostFxZoom.value = postZoom;
        u.uPostFxBlur.value = postBlur;
        u.uFxBw.value = fxBw;
        u.uFxInvert.value = fxInvert;
        u.uFxColorCycle.value = fxColorCycle;
        u.uFxColorAmt.value = fxColorAmt;

        const selIds = propsRef.current.selectedShapeIds;
        const isSel = shape.id === selId || Boolean(selIds && selIds.includes(shape.id));
        const showSel = !presenting && viewMode !== 'projector' && isSel;
        u.uSelected.value = showSel ? 1.0 : 0.0;
      }

      for (const [id, rec] of records.entries()) {
        if (!seen.has(id)) {
          if (transformControls.object === rec.object) transformControls.detach();
          disposeRecord(rec);
          records.delete(id);
        }
      }
    };

    // Raycasting selection (single click)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (
        isDraggingGizmo ||
        propsRef.current.isPresenting ||
        propsRef.current.outputViewMode === 'projector' ||
        propsRef.current.playlistSettings.showLocked
      ) {
        return;
      }
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;

      const rect = renderer.domElement.getBoundingClientRect();
      const viewMode = propsRef.current.outputViewMode;
      const splitGeom =
        viewMode === 'split'
          ? computeSplitRegions(
              rect.width,
              rect.height,
              propsRef.current.splitPlacement,
              propsRef.current.splitEditorRatio,
              propsRef.current.settings.outputAspectPreset,
            )
          : null;
      const edX = splitGeom ? splitGeom.edScreenX : 0;
      const edY = splitGeom ? splitGeom.edScreenYTop : 0;
      const edW = splitGeom ? splitGeom.edW : rect.width;
      const edH = splitGeom ? splitGeom.edH : rect.height;
      const relX = e.clientX - rect.left;
      const relY = e.clientY - rect.top;
      if (relX < edX || relX > edX + edW || relY < edY || relY > edY + edH) return;

      pointer.x = ((relX - edX) / Math.max(edW, 1)) * 2 - 1;
      pointer.y = -((relY - edY) / Math.max(edH, 1)) * 2 + 1;

      const activeCam = propsRef.current.useOrbitCamera ? orbitCamera : projCamera;
      raycaster.setFromCamera(pointer, activeCam);
      const hits = raycaster.intersectObjects(shapeGroup.children, true);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.shapeId as string | undefined;
        propsRef.current.onSelectShape(hitId ?? null);
      } else {
        propsRef.current.onSelectShape(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Resize handling
    const handleResize = () => {
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      setContainerSize({ w, h });
      renderer.setSize(w, h, false);
      renderTarget.setSize(
        Math.max(2, Math.floor(w * renderer.getPixelRatio())),
        Math.max(2, Math.floor(h * renderer.getPixelRatio())),
      );
      keystoneMaterial.uniforms.uResolution.value.set(w, h);
    };
    handleResize();
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    // Expose PNG snapshot exporter
    onRegisterSnapshot?.(() => {
      try {
        const dataUrl = renderer.domElement.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `lumenmap-snapshot-${Date.now()}.png`;
        a.click();
      } catch {
        // Ignore if tainted
      }
    });

    // Frame pacing loop (software-WebGL safe)
    const clock = new THREE.Clock();
    let timeoutId = 0;
    let rafId = 0;
    let activeLowPower = isSoftwareGl;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        timeoutId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          timeoutId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          timeoutId = window.setTimeout(cb, 80);
        }
      };
      timeoutId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const state = propsRef.current;
      if (state.paused) {
        timeoutId = window.setTimeout(() => {
          if (!disposed) {
            if (isSoftwareGl) {
              tick();
            } else {
              rafId = requestAnimationFrame(tick);
            }
          }
        }, 180);
        return;
      }
      const elapsed = clock.getElapsedTime();

      const fullW = Math.max(container.clientWidth, 1);
      const fullH = Math.max(container.clientHeight, 1);

      const wantLowPower = isSoftwareGl || Boolean(state.settings.lowPowerMode);
      if (wantLowPower !== activeLowPower) {
        activeLowPower = wantLowPower;
        renderer.setPixelRatio(wantLowPower ? 1 : Math.min(window.devicePixelRatio || 1, 2));
        renderTarget.setSize(
          Math.max(2, Math.floor(fullW * renderer.getPixelRatio())),
          Math.max(2, Math.floor(fullH * renderer.getPixelRatio())),
        );
      }

      // Update virtual projector camera (with editor-only zoom/pan when active)
      const p = state.projector;
      const splitGeom =
        state.outputViewMode === 'split'
          ? computeSplitRegions(
              fullW,
              fullH,
              state.splitPlacement,
              state.splitEditorRatio,
              state.settings.outputAspectPreset,
            )
          : null;
      const edW = splitGeom ? splitGeom.edW : fullW;
      const edH = splitGeom ? splitGeom.edH : fullH;

      const applyEditorZoom =
        !state.isPresenting &&
        (state.outputViewMode === 'editor' || state.outputViewMode === 'split') &&
        !state.useOrbitCamera;
      const vz = applyEditorZoom ? state.editorViewZoom : undefined;
      const safeZoom = Math.max(0.25, Math.min(4.0, vz?.zoom ?? 1));
      const panX = vz?.pan?.x ?? 0;
      const panY = vz?.pan?.y ?? 0;

      projCamera.fov = p.fov;
      projCamera.aspect = edW / Math.max(edH, 1);
      projCamera.position.set(p.position.x, p.position.y, p.position.z);
      projCamera.rotation.set(
        THREE.MathUtils.degToRad(p.rotation.x),
        THREE.MathUtils.degToRad(p.rotation.y),
        THREE.MathUtils.degToRad(p.rotation.z),
      );
      projCamera.zoom = safeZoom;
      projCamera.setViewOffset(
        edW,
        edH,
        (-p.lensShift.x * 0.65 * safeZoom - panX) * edW,
        (p.lensShift.y * 0.65 * safeZoom - panY) * edH,
        edW,
        edH,
      );
      projCamera.updateProjectionMatrix();

      orbitCamera.aspect = edW / Math.max(edH, 1);
      orbitCamera.updateProjectionMatrix();
      orbitControls.enabled = state.useOrbitCamera && !state.isPresenting && state.outputViewMode !== 'projector' && !isDraggingGizmo;
      if (orbitControls.enabled) orbitControls.update();

      syncShapes(elapsed);

      // Attach / detach gizmo (hidden while direct on-canvas corner handles are active or showLocked)
      const gizmoActive =
        !state.isPresenting &&
        state.outputViewMode !== 'projector' &&
        !state.directMappingActive &&
        !state.playlistSettings.showLocked &&
        state.selectedShapeId !== null;
      const selRec = state.selectedShapeId ? records.get(state.selectedShapeId) : undefined;
      const selShape = state.shapes.find((s) => s.id === state.selectedShapeId);

      transformControls.camera = state.useOrbitCamera ? orbitCamera : projCamera;
      transformControls.setMode(state.gizmoMode);
      if (gizmoActive && selRec && selShape && !selShape.locked && selShape.visible) {
        if (transformControls.object !== selRec.object) {
          transformControls.attach(selRec.object);
        }
        transformControls.getHelper().visible = true;
      } else {
        transformControls.detach();
        transformControls.getHelper().visible = false;
      }

      // Sync keystone homography matrix + 4-way orientation + edge feather + wall tint + blackout + strobe/whiteout
      const isStrobe = Boolean(state.playlistSettings.strobeActive);
      const strobeMult = Math.max(1, state.playlistSettings.strobeSpeedMult ?? 2);
      const strobeBeatHz = (Math.max(40, Math.min(240, state.bpm || 120)) / 60) * strobeMult;
      const strobePhaseOn = !isStrobe || Math.sin(elapsed * Math.PI * 2 * strobeBeatHz) >= 0;
      const effectiveBlackout = Boolean(state.playlistSettings.masterBlackout) || (isStrobe && !strobePhaseOn);
      const effectiveWhiteout = !state.playlistSettings.masterBlackout && Boolean(state.playlistSettings.whiteoutActive) && strobePhaseOn;

      keystoneMaterial.uniforms.uHomographyInv.value.copy(
        computeInverseHomography(state.keystone.corners),
      );
      keystoneMaterial.uniforms.uEnabled.value = state.keystone.enabled ? 1.0 : 0.0;
      keystoneMaterial.uniforms.uEdgeSoftness.value = state.keystone.edgeSoftness;
      const kef = state.keystone.edgeFeather ?? DEFAULT_EDGE_FEATHER;
      keystoneMaterial.uniforms.uEdgeFeather.value.set(kef.top, kef.right, kef.bottom, kef.left);
      keystoneMaterial.uniforms.uWallTint.value.set(state.keystone.wallTint ?? '#FFFFFF');
      keystoneMaterial.uniforms.uBlackout.value = effectiveBlackout ? 1.0 : 0.0;
      keystoneMaterial.uniforms.uWhiteout.value = effectiveWhiteout ? 1.0 : 0.0;
      keystoneMaterial.uniforms.uShowGrid.value = state.keystone.showTestGrid ? 1.0 : 0.0;
      keystoneMaterial.uniforms.uTestPattern.value =
        TEST_PATTERN_INDEX[state.keystone.testPattern ?? 'none'];
      keystoneMaterial.uniforms.uOverscan.value = state.settings.overscanMargin ?? 0.0;
      keystoneMaterial.uniforms.uOrientation.value = orientationToFloat(
        state.settings.projectorOrientation,
      );
      keystoneMaterial.uniforms.uExposure.value = isStrobe && strobePhaseOn ? 1.55 : 1.0;

      // Render pipeline
      if (state.outputViewMode === 'projector' || state.isPresenting) {
        // Pure #000000 offscreen pass -> warped keystone output honoring outputAspectPreset
        transformControls.getHelper().visible = false;
        projectorHelper.visible = false;
        floorGrid.visible = false;

        const vp = computeFittedViewport(fullW, fullH, state.settings.outputAspectPreset);
        projCamera.aspect = vp.w / Math.max(vp.h, 1);
        projCamera.zoom = 1;
        projCamera.setViewOffset(
          vp.w,
          vp.h,
          -p.lensShift.x * 0.65 * vp.w,
          p.lensShift.y * 0.65 * vp.h,
          vp.w,
          vp.h,
        );
        projCamera.updateProjectionMatrix();
        keystoneMaterial.uniforms.uResolution.value.set(vp.w, vp.h);

        renderer.setRenderTarget(renderTarget);
        renderer.setScissorTest(false);
        renderer.setClearColor(0x000000, 1);
        renderer.clear(true, true, true);
        renderer.render(scene, projCamera);

        renderer.setRenderTarget(null);
        renderer.setViewport(0, 0, fullW, fullH);
        renderer.setScissorTest(false);
        renderer.setClearColor(0x000000, 1);
        renderer.clear(true, true, true);
        renderer.setViewport(vp.x, vp.y, vp.w, vp.h);
        renderer.setScissorTest(true);
        renderer.setScissor(vp.x, vp.y, vp.w, vp.h);
        renderer.render(postScene, postCamera);
        renderer.setScissorTest(false);
      } else if (state.outputViewMode === 'split' && splitGeom) {
        // 1. Render clean projector feed offscreen (NO gizmos, NO grid, NO editor zoom/pan)
        const prevGizmoVis = transformControls.getHelper().visible;
        transformControls.getHelper().visible = false;
        projectorHelper.visible = false;
        floorGrid.visible = false;

        projCamera.aspect = splitGeom.outW / Math.max(splitGeom.outH, 1);
        projCamera.zoom = 1;
        projCamera.setViewOffset(
          splitGeom.outW,
          splitGeom.outH,
          -p.lensShift.x * 0.65 * splitGeom.outW,
          p.lensShift.y * 0.65 * splitGeom.outH,
          splitGeom.outW,
          splitGeom.outH,
        );
        projCamera.updateProjectionMatrix();
        keystoneMaterial.uniforms.uResolution.value.set(splitGeom.outW, splitGeom.outH);

        renderer.setRenderTarget(renderTarget);
        renderer.setScissorTest(false);
        renderer.setClearColor(0x000000, 1);
        renderer.clear(true, true, true);
        renderer.render(scene, projCamera);

        // Restore editor zoom/pan & aspect for Editor Stage viewport
        projCamera.aspect = edW / Math.max(edH, 1);
        projCamera.zoom = safeZoom;
        projCamera.setViewOffset(
          edW,
          edH,
          (-p.lensShift.x * 0.65 * safeZoom - panX) * edW,
          (p.lensShift.y * 0.65 * safeZoom - panY) * edH,
          edW,
          edH,
        );
        projCamera.updateProjectionMatrix();

        // 2. Editor Stage viewport (transparent over background photo/camera)
        renderer.setRenderTarget(null);
        renderer.setScissorTest(true);
        renderer.setViewport(splitGeom.edScreenX, splitGeom.edGlY, edW, edH);
        renderer.setScissor(splitGeom.edScreenX, splitGeom.edGlY, edW, edH);
        renderer.setClearColor(0x000000, 0);
        renderer.clear(true, true, true);

        transformControls.getHelper().visible = prevGizmoVis;
        projectorHelper.visible = state.useOrbitCamera;
        floorGrid.visible = state.useOrbitCamera;
        if (state.useOrbitCamera) projectorHelper.update();
        renderer.render(scene, state.useOrbitCamera ? orbitCamera : projCamera);

        // 3. Warped pure-black Projector Output viewport (Left / Right / Top / Bottom)
        renderer.setViewport(splitGeom.projScreenX, splitGeom.projGlY, splitGeom.projW, splitGeom.projH);
        renderer.setScissor(splitGeom.projScreenX, splitGeom.projGlY, splitGeom.projW, splitGeom.projH);
        renderer.setClearColor(0x000000, 1);
        renderer.clear(true, true, true);

        renderer.setViewport(splitGeom.outX, splitGeom.glOutY, splitGeom.outW, splitGeom.outH);
        renderer.setScissor(splitGeom.outX, splitGeom.glOutY, splitGeom.outW, splitGeom.outH);
        renderer.render(postScene, postCamera);
        renderer.setScissorTest(false);
      } else {
        keystoneMaterial.uniforms.uResolution.value.set(fullW, fullH);
        const hasTestPattern =
          (state.keystone.testPattern && state.keystone.testPattern !== 'none') ||
          state.keystone.showTestGrid;

        if (hasTestPattern) {
          // Offscreen pass: render scene with camera to renderTarget
          renderer.setRenderTarget(renderTarget);
          renderer.setScissorTest(false);
          renderer.setClearColor(0x000000, 1);
          renderer.clear(true, true, true);
          projectorHelper.visible = false;
          floorGrid.visible = false;
          renderer.render(scene, projCamera);

          // Post pass: render keystone & calibration pattern to full canvas
          renderer.setRenderTarget(null);
          renderer.setViewport(0, 0, fullW, fullH);
          renderer.setClearColor(0x000000, 1);
          renderer.clear(true, true, true);
          renderer.render(postScene, postCamera);
        } else {
          // Normal Editor mode: transparent WebGL canvas sitting above Editor-Only background photo/camera
          renderer.setRenderTarget(null);
          renderer.setScissorTest(false);
          renderer.setViewport(0, 0, fullW, fullH);
          renderer.setClearColor(0x000000, 0);
          renderer.clear(true, true, true);

          projectorHelper.visible = state.useOrbitCamera;
          floorGrid.visible = state.useOrbitCamera;
          if (state.useOrbitCamera) projectorHelper.update();
          renderer.render(scene, state.useOrbitCamera ? orbitCamera : projCamera);
        }
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        const cap = clampFinite(state.settings.fpsCap ?? 60, 15, 60, 60);
        if (cap < 60) {
          timeoutId = window.setTimeout(() => {
            if (!disposed) rafId = requestAnimationFrame(tick);
          }, Math.round(1000 / cap));
        } else {
          rafId = requestAnimationFrame(tick);
        }
      }
    };

    if (isSoftwareGl) {
      tick();
    } else {
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      onRegisterSnapshot?.(null);
      cancelAnimationFrame(rafId);
      clearTimeout(timeoutId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      records.forEach((rec) => disposeRecord(rec));
      records.clear();
      whiteTex.dispose();
      blackTex.dispose();
      audioTex.dispose();
      renderTarget.dispose();
      keystoneMaterial.dispose();
      postQuad.geometry.dispose();
      orbitControls.dispose();
      transformControls.dispose();
      renderer.dispose();
    };
  }, []);

  // Dragging logic for the 4-corner keystone pins overlay (with optional Snap Corners & convexity check)
  useEffect(() => {
    if (!draggingPin) return;
    const handleMove = (e: PointerEvent) => {
      const box = overlayRef.current?.getBoundingClientRect();
      if (!box || box.width < 1 || box.height < 1) return;
      let nx = clampFinite((e.clientX - box.left) / box.width, -0.08, 1.08, 0.5);
      let ny = clampFinite((e.clientY - box.top) / box.height, -0.08, 1.08, 0.5);
      const { keystone: curKeystone, settings: curSettings, mappingStyle: curMappingStyle, onKeystoneChange: emitKeystone } =
        propsRef.current;
      if (curSettings.snapCorners && curMappingStyle !== 'freeform') {
        const snapTargets = [0, 0.25, 0.5, 0.75, 1];
        for (const t of snapTargets) {
          if (Math.abs(nx - t) < 0.025) nx = t;
          if (Math.abs(ny - t) < 0.025) ny = t;
        }
        // Also snap to neighboring corner pins
        for (const k of PIN_KEYS) {
          if (k === draggingPin) continue;
          if (Math.abs(nx - curKeystone.corners[k].x) < 0.02) nx = curKeystone.corners[k].x;
          if (Math.abs(ny - curKeystone.corners[k].y) < 0.02) ny = curKeystone.corners[k].y;
        }
      }
      const nextCorners: CornerPins = {
        ...curKeystone.corners,
        [draggingPin]: { x: +nx.toFixed(4), y: +ny.toFixed(4) },
      };
      if (!isConvexQuad([nextCorners.tl, nextCorners.tr, nextCorners.br, nextCorners.bl], 1e-3)) {
        return;
      }
      emitKeystone(nextCorners);
    };
    const handleUp = () => setDraggingPin(null);
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [draggingPin]);

  const showEditorBg =
    !isPresenting &&
    outputViewMode !== 'projector' &&
    background.editorOnlyVisible &&
    background.source !== 'none';

  const bgImageUrl =
    background.source === 'sample'
      ? SAMPLE_WALL_IMAGE_URL
      : background.source === 'photo'
        ? background.photoDataUrl
        : background.source === 'camera' && background.isCameraFrozen
          ? background.frozenFrameDataUrl
          : undefined;

  // Keep Mapping Background <video> reliably bound & playing across Android Chrome / WebView / remounts
  useEffect(() => {
    if (isPresenting || outputViewMode === 'projector') return;
    const el = bgVideoLocalRef.current;
    if (!el) return;
    videoElementRef.current = el;

    if (!cameraStream || background.source !== 'camera') {
      if (el.srcObject) {
        el.srcObject = null;
      }
      return;
    }

    el.muted = true;
    el.defaultMuted = true;
    el.playsInline = true;
    el.autoplay = true;
    el.setAttribute('playsinline', '');
    el.setAttribute('webkit-playsinline', '');
    el.setAttribute('muted', '');
    el.setAttribute('autoplay', '');

    if (el.srcObject !== cameraStream) {
      el.removeAttribute('src');
      el.srcObject = cameraStream;
    }

    const tryPlay = () => {
      el.play().catch(() => {});
    };
    tryPlay();
    el.addEventListener('loadedmetadata', tryPlay);
    el.addEventListener('canplay', tryPlay);
    return () => {
      el.removeEventListener('loadedmetadata', tryPlay);
      el.removeEventListener('canplay', tryPlay);
    };
  }, [background.isCameraFrozen, background.source, cameraStream, isPresenting, outputViewMode, showEditorBg, videoElementRef]);

  const showKeystoneOverlay =
    !isPresenting &&
    editKeystonePins &&
    (outputViewMode === 'projector' || outputViewMode === 'split');

  const corners = keystone.corners;
  const polygonPoints = PIN_KEYS.map(
    (k) => `${corners[k].x * 100},${corners[k].y * 100}`,
  ).join(' ');

  // Dragging logic for interactive on-canvas 3x3 Curved Mesh Pins (projected accurately to 3D stage)
  useEffect(() => {
    if (draggingMeshIdx === null) return;
    meshHistoryRecordedRef.current = false;
    const handleMove = (e: PointerEvent) => {
      const box = mountRef.current?.getBoundingClientRect();
      if (!box || box.width < 1 || box.height < 1) return;
      const {
        selectedShapeId: curSelId,
        shapes: curShapes,
        projector: curProj,
        editorViewZoom: curZoom,
        onUpdateShapeMeshWarp: emitMeshWarp,
      } = propsRef.current;
      if (!curSelId || !emitMeshWarp) return;
      const selShape = curShapes.find((s) => s.id === curSelId);
      if (!selShape) return;
      const basePts =
        selShape.meshWarp && selShape.meshWarp.length === 9
          ? selShape.meshWarp
          : DEFAULT_MESH_WARP();
      const cam = buildProjectorCamera(curProj, box.width, box.height, curZoom);
      const localPt = screenToLocal(
        e.clientX - box.left,
        e.clientY - box.top,
        selShape,
        cam,
        box.width,
        box.height,
      );
      if (!localPt) return;
      const col = draggingMeshIdx % 3;
      const row = Math.floor(draggingMeshIdx / 3);
      const baseX = -0.5 + col / 2;
      const baseY = 0.5 - row / 2;
      const ox = clampFinite(localPt.x - baseX, -0.85, 0.85, 0);
      const oy = clampFinite(localPt.y - baseY, -0.85, 0.85, 0);
      const next = basePts.map((pt, i) =>
        i === draggingMeshIdx
          ? {
              x: +ox.toFixed(3),
              y: +oy.toFixed(3),
            }
          : pt,
      );
      const recordNow = !meshHistoryRecordedRef.current;
      meshHistoryRecordedRef.current = true;
      emitMeshWarp(curSelId, next, recordNow);
    };
    const handleUp = () => {
      meshHistoryRecordedRef.current = false;
      setDraggingMeshIdx(null);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [draggingMeshIdx]);

  const pinHandleDim =
    settings.pinHandleSize === 'lg'
      ? 'h-11 w-11 text-[11px]'
      : settings.pinHandleSize === 'sm'
        ? 'h-7 w-7 text-[9px]'
        : 'h-9 w-9 text-[10px]';
  const pinColor = settings.pinHandleColor ?? '#34D399';

  const selectedShapeObj = shapes.find((s) => s.id === selectedShapeId);
  const showMeshCanvasPins =
    !isPresenting &&
    outputViewMode === 'editor' &&
    studioMode === 'fit' &&
    !useOrbitCamera &&
    Boolean(selectedShapeObj?.meshWarpEnabled) &&
    !selectedShapeObj?.locked;

  const isEditorZoomed =
    !isPresenting &&
    (outputViewMode === 'editor' || outputViewMode === 'split') &&
    !useOrbitCamera &&
    (Math.abs((editorViewZoom?.zoom ?? 1) - 1) > 0.002 ||
      Math.abs(editorViewZoom?.pan.x ?? 0) > 0.002 ||
      Math.abs(editorViewZoom?.pan.y ?? 0) > 0.002);

  const stageFrameStyle: React.CSSProperties | undefined =
    !isPresenting &&
    (outputViewMode === 'editor' || outputViewMode === 'split') &&
    !useOrbitCamera &&
    editorViewZoom
      ? {
          transform: `translate(${editorViewZoom.pan.x * 100}%, ${editorViewZoom.pan.y * 100}%) scale(${editorViewZoom.zoom})`,
          transformOrigin: 'center center',
        }
      : undefined;

  const activeSplitGeom =
    outputViewMode === 'split'
      ? computeSplitRegions(
          containerSize.w,
          containerSize.h,
          resolvedPlacement,
          splitEditorRatio,
          settings.outputAspectPreset,
        )
      : null;

  const activeProjViewport =
    outputViewMode === 'projector'
      ? computeFittedViewport(containerSize.w, containerSize.h, settings.outputAspectPreset)
      : null;

  const meshOverlayCamera = showMeshCanvasPins
    ? buildProjectorCamera(projector, containerSize.w, containerSize.h, editorViewZoom)
    : null;

  return (
    <div
      className={`relative h-full w-full overflow-hidden select-none ${
        isPresenting || outputViewMode === 'projector' ? 'bg-black' : 'bg-[#090810]'
      } ${settings.stageLowGlow && !isPresenting ? 'brightness-90' : ''}`}
    >
      {/* Editor-only reference stage frame (transforms identically with editorViewZoom) */}
      <div
        className={`pointer-events-none absolute overflow-hidden will-change-transform ${
          outputViewMode === 'split' && activeSplitGeom ? '' : 'inset-0'
        } ${
          isEditorZoomed
            ? 'border border-white/25 bg-[#12101d] shadow-[0_0_0_1px_rgba(255,255,255,0.06)]'
            : ''
        }`}
        style={{
          ...stageFrameStyle,
          ...(outputViewMode === 'split' && activeSplitGeom
            ? {
                left: activeSplitGeom.edScreenX,
                top: activeSplitGeom.edScreenYTop,
                width: activeSplitGeom.edW,
                height: activeSplitGeom.edH,
              }
            : {}),
        }}
      >
        {showEditorBg && (
          <div
            className={`pointer-events-none absolute inset-0 overflow-hidden ${
              background.source === 'camera' ? 'bg-transparent' : 'bg-black'
            }`}
            style={{ opacity: background.opacity }}
          >
            {background.source === 'camera' && (
              <video
                ref={(node) => {
                  bgVideoLocalRef.current = node;
                  if (node) {
                    videoElementRef.current = node;
                  }
                }}
                autoPlay
                playsInline
                muted
                className={`h-full w-full ${
                  background.isCameraFrozen ? 'opacity-0' : 'opacity-100'
                } ${background.fitMode === 'contain' ? 'object-contain' : 'object-cover'}`}
                style={{
                  transform: `translate(${(background.panX ?? 0) * 100}%, ${(background.panY ?? 0) * 100}%) scale(${(background.flipX ? -1 : 1) * (background.zoom ?? 1)}, ${(background.flipY ? -1 : 1) * (background.zoom ?? 1)})`,
                }}
              />
            )}
            {bgImageUrl && (
              <img
                src={bgImageUrl}
                alt="Mapping calibration reference surface"
                referrerPolicy="no-referrer"
                className={`h-full w-full ${
                  background.fitMode === 'contain' ? 'object-contain' : 'object-cover'
                }`}
                style={{
                  transform: `translate(${(background.panX ?? 0) * 100}%, ${(background.panY ?? 0) * 100}%) scale(${(background.flipX ? -1 : 1) * (background.zoom ?? 1)}, ${(background.flipY ? -1 : 1) * (background.zoom ?? 1)})`,
                }}
              />
            )}
          </div>
        )}

        {bgKeyChecker && !isPresenting && outputViewMode !== 'projector' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[1]"
            style={{
              backgroundImage:
                'linear-gradient(45deg, #2d293f 25%, transparent 25%), linear-gradient(-45deg, #2d293f 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #2d293f 75%), linear-gradient(-45deg, transparent 75%, #2d293f 75%)',
              backgroundSize: '20px 20px',
              backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
              backgroundColor: '#1d1a29',
            }}
          />
        )}

        {/* Editor mapping grid overlay (Grid Snap style, Snap Grid, direct mapping, or zoomed-out stage view) */}
        {!isPresenting &&
          outputViewMode !== 'projector' &&
          (mappingStyle === 'grid' || settings.snapGridEnabled || isEditorZoomed || directMappingActive) && (
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 z-[5] ${
                mappingStyle === 'grid' || settings.snapGridEnabled ? 'opacity-30' : 'opacity-[0.16]'
              }`}
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(255,255,255,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.2) 1px, transparent 1px)',
                backgroundSize: `${settings.snapGridEnabled ? (settings.snapGridSize ?? 16) : 36}px ${settings.snapGridEnabled ? (settings.snapGridSize ?? 16) : 36}px`,
              }}
            />
          )}
      </div>

      {/* Tiny rendered host for Live Video Input elements so Android Chrome decodes frames for WebGL */}
      <div
        ref={liveVideoHostRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-0 h-px w-px overflow-hidden opacity-[0.001]"
      />

      {/* Keep background video ref mounted smoothly even when temporarily hidden */}
      {!showEditorBg && !isPresenting && outputViewMode !== 'projector' && (
        <video
          ref={(node) => {
            bgVideoLocalRef.current = node;
            if (node) videoElementRef.current = node;
          }}
          autoPlay
          playsInline
          muted
          className="pointer-events-none fixed left-0 top-0 h-px w-px opacity-[0.001]"
        />
      )}

      {/* Precision crosshair overlay while dragging pins */}
      {!isPresenting &&
        settings.showCrosshairOnDrag !== false &&
        (draggingPin !== null || draggingMeshIdx !== null) && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20">
            <div className="absolute inset-x-0 top-1/2 h-px bg-white/25" />
            <div className="absolute inset-y-0 left-1/2 w-px bg-white/25" />
          </div>
        )}

      {/* Isolated WebGL mount container */}
      <div ref={mountRef} className="relative z-10 h-full w-full" />

      {/* Smooth Scene Transition Crossfade Overlay */}
      {sceneFadeOpacity > 0.01 && (
        <div
          aria-hidden="true"
          style={{ opacity: sceneFadeOpacity }}
          className="pointer-events-none absolute inset-0 z-[15] bg-black transition-opacity duration-200"
        />
      )}

      {/* Crisp Blackout Curtain Sweep */}
      {playlistSettings.masterBlackout && (
        <div
          aria-hidden="true"
          className="lumen-blackout-sweep pointer-events-none absolute inset-0 z-[16] bg-black"
        />
      )}

      {/* Whiteout Flash Overlay in Editor Mode */}
      {!playlistSettings.masterBlackout && playlistSettings.whiteoutActive && outputViewMode === 'editor' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[16] bg-white/90"
        />
      )}

      {/* Optional Custom Logo Overlay (only when user uploads one in General Settings) */}
      {settings.customLogoDataUrl && (
        <img
          src={settings.customLogoDataUrl}
          alt="Custom overlay logo"
          style={{ opacity: settings.customLogoOpacity }}
          className={`pointer-events-none absolute z-20 max-h-14 max-w-[140px] object-contain ${
            settings.customLogoCorner === 'tl'
              ? 'left-4 top-4'
              : settings.customLogoCorner === 'tr'
                ? 'right-4 top-4'
                : settings.customLogoCorner === 'bl'
                  ? 'left-4 bottom-4'
                  : 'right-4 bottom-4'
          }`}
        />
      )}

      {/* Layer chips now live inside the collapsible Folder Layer menu in CanvasMappingOverlay */}

      {/* Empty State with 3D Rotating Particle Projector (scoped strictly to the Editor pane in Split Preview) */}
      {!isPresenting && !hideEmptyState && shapes.length === 0 && (() => {
        const isSplit = outputViewMode === 'split' && Boolean(activeSplitGeom);
        const edW = isSplit && activeSplitGeom ? activeSplitGeom.edW : 999;
        const edH = isSplit && activeSplitGeom ? activeSplitGeom.edH : 999;
        const placement = activeSplitGeom?.placement;
        const narrowPane = isSplit && edW < 270;
        const compactEmpty = isSplit && (edW < 340 || edH < 360);
        const dockAtEditorBottom = !isSplit || placement !== 'bottom';
        const dockHiddenNow = bottomDockHidden || (isSplit && autoHideSplitEditorBar);
        const dockOffsetPx = !dockAtEditorBottom
          ? 20
          : dockHiddenNow
            ? 24
            : compactEmpty
              ? 82
              : 94;
        const leftClearPx = isSplit && placement === 'left' ? 18 : 16;
        const rightClearPx = isSplit && placement === 'right' ? 18 : 16;
        const topClearPx = isSplit && placement !== 'top' ? 54 : 56;
        const projectorSize = compactEmpty
          ? Math.max(120, Math.min(184, Math.min(edW - 40, edH - 140)))
          : isSplit
            ? 204
            : 272;
        const showProjector = edH >= 200;
        const showColorPicker = edH >= 260 && edW >= 220;

        return (
          <div
            style={{
              ...(isSplit && activeSplitGeom
                ? {
                    left: activeSplitGeom.edScreenX,
                    top: activeSplitGeom.edScreenYTop,
                    width: activeSplitGeom.edW,
                    height: activeSplitGeom.edH,
                  }
                : {}),
              paddingTop: `${topClearPx}px`,
              paddingBottom: dockAtEditorBottom
                ? `calc(var(--lumen-editor-bar-margin, 12px) + env(safe-area-inset-bottom, 0px) + ${dockOffsetPx}px)`
                : '18px',
              paddingLeft: `${leftClearPx}px`,
              paddingRight: `${rightClearPx}px`,
            }}
            className={`pointer-events-none absolute z-20 flex flex-col items-center justify-center overflow-hidden text-center ${
              isSplit ? '' : 'inset-0'
            }`}
          >
            <div className="flex max-w-full flex-col items-center justify-center">
              {showProjector && editorProjectorEnabled && (
                <ParticleProjectorEmptyState
                  compact={compactEmpty}
                  sizePx={projectorSize}
                  showColorPicker={showColorPicker}
                  showShapePicker={showColorPicker}
                  interactive
                  onHide={showColorPicker ? () => setEditorProjectorEnabled(false) : undefined}
                  className={compactEmpty ? 'mb-2' : 'mb-3'}
                />
              )}

              {showProjector && !editorProjectorEnabled && showColorPicker && (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => setEditorProjectorEnabled(true)}
                  className="pointer-events-auto mb-3 rounded-full border border-white/12 bg-[#14111d]/80 px-3 py-1 text-[11px] font-medium text-zinc-300 shadow-md backdrop-blur-md transition-colors hover:border-[#9d7bfa]/60 hover:text-white active:scale-95"
                >
                  Show 3D Projector
                </button>
              )}

              <h3
                className={`font-bold tracking-tight text-[#F1EFFA] ${
                  compactEmpty ? 'text-sm leading-snug' : 'text-2xl sm:text-[28px]'
                }`}
              >
                {studioMode === 'play' ? 'Add your first visual' : 'Add your first shape'}
              </h3>
              {edH >= 165 && (
                <p
                  className={`mt-1.5 leading-relaxed text-zinc-400 ${
                    narrowPane
                      ? 'max-w-[200px] text-[11px] leading-snug'
                      : compactEmpty
                        ? 'max-w-[240px] text-[11px]'
                        : 'max-w-[300px] text-xs sm:text-[13px]'
                  }`}
                >
                  {narrowPane || edH < 245
                    ? studioMode === 'play'
                      ? 'Tap + or Visuals below'
                      : 'Tap + below to map'
                    : studioMode === 'play'
                      ? 'Visuals play inside your mapped shapes. Start with a shader, video or image.'
                      : 'Tap the purple + button below to map a Square, Circle, Text, PNG, or Depth Surface.'}
                </p>
              )}
            </div>

            {dockAtEditorBottom && !dockHiddenNow && !narrowPane && (
              <div
                aria-hidden="true"
                className="absolute bottom-0 right-0 flex w-10 items-center justify-center text-base font-medium text-[#9d7bfa]/90"
                style={{
                  marginRight: compactEmpty ? '14px' : '24px',
                  marginBottom: `calc(var(--lumen-editor-bar-margin, 12px) + env(safe-area-inset-bottom, 0px) + ${
                    compactEmpty ? 64 : 74
                  }px)`,
                }}
              >
                ↓
              </div>
            )}
          </div>
        );
      })()}

      {/* Split view draggable divider handle & labels */}
      {outputViewMode === 'split' && !isPresenting && !hideSplitDivider && activeSplitGeom && (() => {
        const isHoriz = activeSplitGeom.isHoriz;
        const seamPx = isHoriz
          ? activeSplitGeom.placement === 'right'
            ? activeSplitGeom.edW
            : activeSplitGeom.projW
          : activeSplitGeom.placement === 'top'
            ? activeSplitGeom.projH
            : activeSplitGeom.edH;

        const updateFromPointer = (clientX: number, clientY: number) => {
          if (!onChangeSplitEditorRatio || !mountRef.current) return;
          const rect = mountRef.current.getBoundingClientRect();
          if (isHoriz) {
            const frac = (clientX - rect.left) / Math.max(rect.width, 1);
            const nextEd = activeSplitGeom.placement === 'right' ? frac : 1 - frac;
            onChangeSplitEditorRatio(Math.max(0.25, Math.min(0.75, nextEd)));
          } else {
            const frac = (clientY - rect.top) / Math.max(rect.height, 1);
            const nextEd = activeSplitGeom.placement === 'bottom' ? frac : 1 - frac;
            onChangeSplitEditorRatio(Math.max(0.25, Math.min(0.75, nextEd)));
          }
        };

        const defaultRatio = isHoriz ? 0.5 : 0.62;
        const nudge = (delta: number) => {
          if (!onChangeSplitEditorRatio) return;
          onChangeSplitEditorRatio(Math.max(0.25, Math.min(0.75, activeSplitGeom.editorRatio + delta)));
        };

        return (
          <>
            <div
              role="separator"
              tabIndex={0}
              aria-orientation={isHoriz ? 'vertical' : 'horizontal'}
              aria-label="Resize editor and projector split"
              aria-valuemin={25}
              aria-valuemax={75}
              aria-valuenow={Math.round(activeSplitGeom.editorRatio * 100)}
              title="Drag to resize split (double-click to reset)"
              onDoubleClick={() => onChangeSplitEditorRatio?.(defaultRatio)}
              onKeyDown={(e) => {
                if (isHoriz && e.key === 'ArrowLeft') {
                  e.preventDefault();
                  nudge(activeSplitGeom.placement === 'right' ? -0.04 : 0.04);
                } else if (isHoriz && e.key === 'ArrowRight') {
                  e.preventDefault();
                  nudge(activeSplitGeom.placement === 'right' ? 0.04 : -0.04);
                } else if (!isHoriz && e.key === 'ArrowUp') {
                  e.preventDefault();
                  nudge(activeSplitGeom.placement === 'bottom' ? -0.04 : 0.04);
                } else if (!isHoriz && e.key === 'ArrowDown') {
                  e.preventDefault();
                  nudge(activeSplitGeom.placement === 'bottom' ? 0.04 : -0.04);
                }
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                setDraggingSplitDivider(true);
              }}
              onPointerMove={(e) => {
                if (!draggingSplitDivider) return;
                e.stopPropagation();
                updateFromPointer(e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                if (!draggingSplitDivider) return;
                e.stopPropagation();
                setDraggingSplitDivider(false);
              }}
              onPointerCancel={() => setDraggingSplitDivider(false)}
              style={
                isHoriz
                  ? { left: seamPx, transform: 'translateX(-50%)' }
                  : { top: seamPx, transform: 'translateY(-50%)' }
              }
              className={`group absolute z-[18] flex items-center justify-center touch-none focus:outline-none ${
                isHoriz
                  ? 'inset-y-0 w-7 cursor-col-resize'
                  : 'inset-x-0 h-7 cursor-row-resize'
              }`}
            >
              {/* Crisp divider seam line */}
              <div
                className={`pointer-events-none transition-colors ${
                  isHoriz ? 'h-full w-px' : 'w-full h-px'
                } ${
                  draggingSplitDivider
                    ? 'bg-[#8B7CF6]'
                    : 'bg-white/25 group-hover:bg-[#8B7CF6]/80 group-focus-visible:bg-[#8B7CF6]'
                }`}
              />
              {/* Center grab pill handle */}
              <div
                className={`pointer-events-none absolute flex items-center justify-center rounded-full border shadow-lg backdrop-blur-md transition-colors ${
                  isHoriz ? 'h-12 w-3.5 flex-col gap-1' : 'h-3.5 w-12 flex-row gap-1'
                } ${
                  draggingSplitDivider
                    ? 'border-[#8B7CF6] bg-[#6855D6] text-white'
                    : 'border-white/25 bg-[#1a172a]/95 text-[#d5d0eb] group-hover:border-[#8B7CF6] group-hover:bg-[#2a2542]'
                }`}
              >
                <span className="h-1 w-1 rounded-full bg-current" />
                <span className="h-1 w-1 rounded-full bg-current" />
                <span className="h-1 w-1 rounded-full bg-current" />
              </div>
            </div>

            <div
              style={{
                left: activeSplitGeom.projScreenX + 8,
                top: activeSplitGeom.projScreenYTop + 8,
              }}
              className="pointer-events-none absolute z-[12] rounded border border-[#34D399]/35 bg-black/85 px-2 py-0.5 text-[10px] font-medium text-[#34D399] sm:text-[11px]"
            >
              Projector (#000000)
            </div>
          </>
        );
      })()}

      {/* Active Calibration Pattern Floating Badge */}
      {!isPresenting && ((keystone.testPattern && keystone.testPattern !== 'none') || keystone.showTestGrid) && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-full border border-[#34D399]/60 bg-[#161424]/92 px-3 py-1 shadow-xl backdrop-blur-md">
          <span className="flex h-2 w-2 rounded-full bg-[#34D399] animate-pulse" />
          <span className="text-[11px] font-semibold text-white capitalize">
            {keystone.testPattern && keystone.testPattern !== 'none'
              ? `Pattern: ${keystone.testPattern.replace(/_/g, ' ')}`
              : 'Alignment Grid'}
          </span>
          {onClearTestPattern && (
            <button
              type="button"
              onClick={onClearTestPattern}
              className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-[#F1EFFA] hover:bg-white/20 hover:text-white"
            >
              Clear
            </button>
          )}
        </div>
      )}

      {/* Interactive 4-Corner Keystone Pin Overlay */}
      {showKeystoneOverlay && (
        <div
          ref={overlayRef}
          style={
            outputViewMode === 'split' && activeSplitGeom
              ? {
                  left: activeSplitGeom.outX,
                  top: activeSplitGeom.outYFromTop,
                  width: activeSplitGeom.outW,
                  height: activeSplitGeom.outH,
                }
              : activeProjViewport
                ? {
                    left: activeProjViewport.x,
                    top: containerSize.h - activeProjViewport.y - activeProjViewport.h,
                    width: activeProjViewport.w,
                    height: activeProjViewport.h,
                  }
                : undefined
          }
          className={`pointer-events-none absolute z-30 ${
            (outputViewMode === 'split' && activeSplitGeom) || activeProjViewport ? '' : 'inset-0'
          }`}
        >
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="h-full w-full"
          >
            <polygon
              points={polygonPoints}
              fill="none"
              stroke={pinColor}
              strokeWidth="0.35"
              strokeDasharray="1.5 1"
            />
          </svg>
          {PIN_KEYS.map((key) => {
            const pt: Vec2 = corners[key];
            const splitPinDim =
              outputViewMode === 'split' ? 'h-6 w-6 text-[9px]' : pinHandleDim;
            const handleShape = settings.pinHandleShape ?? 'circle';
            return (
              <button
                key={key}
                type="button"
                aria-label={`Drag ${PIN_LABELS[key]} keystone pin`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDraggingPin(key);
                }}
                style={{
                  left:
                    outputViewMode === 'split'
                      ? `clamp(12px, ${pt.x * 100}%, calc(100% - 12px))`
                      : `${pt.x * 100}%`,
                  top:
                    outputViewMode === 'split'
                      ? `clamp(12px, ${pt.y * 100}%, calc(100% - 12px))`
                      : `${pt.y * 100}%`,
                  transform:
                    handleShape === 'diamond'
                      ? 'translate(-50%, -50%) rotate(45deg)'
                      : 'translate(-50%, -50%)',
                  borderColor: draggingPin === key ? '#FFFFFF' : pinColor,
                  backgroundColor: draggingPin === key ? pinColor : 'rgba(22,20,36,0.9)',
                  color: draggingPin === key ? '#161424' : pinColor,
                }}
                className={`pointer-events-auto absolute flex cursor-grab items-center justify-center border-2 font-mono font-semibold transition-transform active:cursor-grabbing ${
                  handleShape === 'circle' ? 'rounded-full' : 'rounded-md'
                } ${splitPinDim}`}
              >
                {PIN_LABELS[key]}
              </button>
            );
          })}
        </div>
      )}

      {/* Interactive On-Canvas 3x3 Curved Mesh Warp Pins (projected to exact shape local space) */}
      {showMeshCanvasPins && selectedShapeObj && meshOverlayCamera && (() => {
        const pts =
          selectedShapeObj.meshWarp && selectedShapeObj.meshWarp.length === 9
            ? selectedShapeObj.meshWarp
            : DEFAULT_MESH_WARP();
        const screenPts = pts.map((pt, idx) => {
          const col = idx % 3;
          const row = Math.floor(idx / 3);
          const baseX = -0.5 + col / 2;
          const baseY = 0.5 - row / 2;
          return localToScreen(
            { x: baseX + pt.x, y: baseY + pt.y },
            selectedShapeObj,
            meshOverlayCamera,
            containerSize.w,
            containerSize.h,
          );
        });
        const gridEdges: Array<[number, number]> = [
          [0, 1], [1, 2],
          [3, 4], [4, 5],
          [6, 7], [7, 8],
          [0, 3], [3, 6],
          [1, 4], [4, 7],
          [2, 5], [5, 8],
        ];
        return (
          <div className="pointer-events-none absolute inset-0 z-30">
            <svg className="h-full w-full">
              {gridEdges.map(([a, b], i) => (
                <line
                  key={i}
                  x1={screenPts[a].x}
                  y1={screenPts[a].y}
                  x2={screenPts[b].x}
                  y2={screenPts[b].y}
                  stroke="rgba(139,124,246,0.55)"
                  strokeWidth={1.25}
                  strokeDasharray="4 4"
                />
              ))}
            </svg>
            {screenPts.map((sp, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Drag mesh warp point ${idx + 1}`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDraggingMeshIdx(idx);
                }}
                style={{
                  left: sp.x,
                  top: sp.y,
                  transform: 'translate(-50%, -50%)',
                }}
                className={`pointer-events-auto absolute flex h-7 w-7 cursor-grab items-center justify-center rounded-full border-2 font-mono text-[10px] font-bold shadow active:cursor-grabbing ${
                  draggingMeshIdx === idx
                    ? 'border-white bg-[#8B7CF6] text-white scale-110'
                    : 'border-[#8B7CF6] bg-[#161424]/90 text-[#c4b5fd]'
                }`}
              >
                {idx + 1}
              </button>
            ))}
          </div>
        );
      })()}

      {/* Directional timeline wipe transition curtain */}
      {timelineWipe && timelineWipe.progress < 0.999 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[26] bg-black"
          style={{
            transform:
              timelineWipe.dir === 'right'
                ? `translateX(${timelineWipe.progress * 100}%)`
                : `translateX(${-timelineWipe.progress * 100}%)`,
          }}
        />
      )}

      {/* Context-lost fallback */}
      {contextLost && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#161424] p-6 text-center">
          <div className="max-w-sm rounded-xl border border-white/10 bg-[#242136] p-6">
            <h3 className="text-base font-semibold text-white">Graphics context interrupted</h3>
            <p className="mt-2 text-sm text-[#9E99B8]">
              The 3D viewport is paused while WebGL restores. Your project layers remain safely saved.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
