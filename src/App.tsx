import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Columns2, Image as ImageIcon, Minimize2, Monitor, Pause, SlidersHorizontal, X } from 'lucide-react';
import {
  AudioReactiveSettings,
  BackgroundSettings,
  CameraFacingMode,
  CornerPins,
  DEFAULT_COLOR_GRADE,
  DEFAULT_STUDIO_SETTINGS,
  DetectedScreenInfo,
  DiscoveredWirelessDevice,
  EffectPreset,
  EffectPresetPack,
  GizmoMode,
  KeystoneSettings,
  LfoChannel,
  LiveReceiverInfo,
  MappedShape,
  MappingStyle,
  MidiBinding,
  NativeDisplayInfo,
  OutputViewMode,
  ProjectData,
  ProjectorSettings,
  ParametricShapeKind,
  ScenePreset,
  SceneVisualSlot,
  SecondaryDisplayOrientation,
  SecondaryProjectorPosition,
  ShapeType,
  ShowPlaylistSettings,
  SketchAnimationData,
  SplitPreviewRatioPreset,
  StudioMode,
  StudioSettings,
  SyncedAudioFrame,
  TestPatternMode,
  TimelineCue,
  TimelineOverrides,
  TimelineSequence,
  Vec2,
  WirelessScanState,
  WsRelayStatus,
} from './types/studio';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style as StatusBarStyle } from '@capacitor/status-bar';
import { SplashScreen as CapSplashScreen } from '@capacitor/splash-screen';
import {
  getNativeDisplays,
  getPlatformKind,
  isCapacitorNativeApp,
  isDesktopNativeApp,
  isEmbeddedPreviewFrame,
  isNativeDualScreenAvailable,
  isNativeWirelessScanAvailable,
  isValidWsUrl,
  openNativeProjectorOnDisplay,
  openNativeWirelessDisplaySettings,
  sendNativeAudioFrame,
  sendNativeProjectorState,
  setNativeKeepScreenOn,
  startNativeWirelessScan,
  stopNativeWirelessScan,
  subscribeNativeAudioFrames,
  subscribeNativeDisplayChanges,
  subscribeNativeProjectorState,
  subscribeNativeScanResults,
  subscribeNativeScanState,
} from './utils/nativeProjector';
import {
  cacheIncomingMediaBlob,
  cleanupOrphanMedia,
  collectProjectMediaIds,
  convertBlobUrlsToIdbRefsForSync,
  formatBytes,
  getLatestAutosaveSnapshot,
  getMediaStorageStats,
  hydrateProjectMediaRefs,
  isIdbMediaRef,
  offloadProjectMediaToIdb,
  registerMediaFileInIdb,
  resolveMediaBlobForTransfer,
  saveAutosaveSnapshot,
} from './utils/offlineStorage';
import { AudioLevels, useAudioReactive } from './hooks/useAudioReactive';
import { useMidi } from './hooks/useMidi';
import { getRoomSnapshotKey, useProjectorSync } from './hooks/useProjectorSync';
import { applyLayoutSpacingCssVars, loadLayoutSpacing } from './utils/layoutSpacing';
import {
  applyStudioThemeCssVars,
  DEFAULT_MIDI_BINDINGS,
  loadMidiBindings,
  saveMidiBindings,
} from './utils/studioCustomization';
import { createInitialProject, createProjectFromTemplate, createShape, StarterTemplateMeta } from './data/defaultScene';
import {
  buildQuickRigShapes,
  cloneShapesWithFreshIds,
  loadCustomQuickLayouts,
  loadCustomSmartRecipes,
  loadHiddenBuiltInRecipes,
  loadHiddenBuiltInRigs,
  loadPinnedSmartRecipes,
  QUICK_RIG_LAYOUTS,
  QuickLayoutEntry,
  QuickRigId,
  saveCustomQuickLayouts,
  saveCustomSmartRecipes,
  saveHiddenBuiltInRecipes,
  saveHiddenBuiltInRigs,
  savePinnedSmartRecipes,
  SmartReactiveRecipe,
} from './data/livePresets';
import { TopBar } from './components/TopBar';
import { ProjectionStage } from './components/ProjectionStage';
import { AddShapeSheet } from './components/AddShapeSheet';
import { InspectorPanel } from './components/InspectorPanel';
import type { ConnectModalView } from './components/ConnectProjectorModal';
import { HomeScreen, RecentProjectEntry } from './components/HomeScreen';
import { ProjectLibraryModal } from './components/ProjectLibraryModal';
import { SavedProjectsModal } from './components/SavedProjectsModal';
import { SaveProjectModal } from './components/SaveProjectModal';
import { ShowDeckModal } from './components/ShowDeckModal';
import { RemoteControlView } from './components/RemoteControlView';
import { SplashScreen } from './components/SplashScreen';
import { SceneSnapshotEntry, SceneToolsDrawer } from './components/SceneToolsDrawer';
import { buildParametricShapes, PARAMETRIC_SHAPE_CATALOG } from './utils/parametricShapes';

const ConnectProjectorModal = lazy(() =>
  import('./components/ConnectProjectorModal').then((m) => ({ default: m.ConnectProjectorModal })),
);
const SelectVisualModal = lazy(() =>
  import('./components/SelectVisualModal').then((m) => ({ default: m.SelectVisualModal })),
);
const SketchAnimationModal = lazy(() =>
  import('./components/SketchAnimationModal').then((m) => ({ default: m.SketchAnimationModal })),
);
const TransparentPngModal = lazy(() =>
  import('./components/TransparentPngModal').then((m) => ({ default: m.TransparentPngModal })),
);
const GeneralSettingsView = lazy(() =>
  import('./components/GeneralSettingsView').then((m) => ({ default: m.GeneralSettingsView })),
);
import { CanvasMappingOverlay } from './components/CanvasMappingOverlay';
import {
  BoxBuilderOverlay,
  CubeBuilderOverlay,
  OutlineDrawOverlay,
  TextMappingModal,
} from './components/InteractiveBuilders';
import { getShapeVisualBackdrop, PlayModeDock } from './components/PlayModeDock';
import { ReactiveModal } from './components/ReactiveModal';
import { TimelineModal } from './components/TimelineModal';
import { MappingBackgroundDrawer } from './components/MappingBackgroundDrawer';
import { SplitKeystonePack } from './components/SplitKeystonePack';
import {
  DEFAULT_VIEW_ZOOM,
  EditorViewZoom,
  clampFinite,
  isConvexQuad,
} from './utils/stageProjection';
import {
  computeTimelineOverrides,
  createDefaultTimelineSequence,
  getTimelineTotalSec,
} from './utils/timelineEngine';
import {
  applyTimelineOverridesToShape,
  applyVisualSlotToShape,
  createEmptyVisualSlot,
  getActiveFullProjectorShape,
  resolveSceneVisualSlots,
} from './utils/visualSlots';

const STORAGE_KEY = 'lumenmap_studio_project_v2';
const RECENT_PROJECTS_KEY = 'lumenmap_recent_projects_v2';
const LIVE_SYNC_CHANNEL = 'lumenmap_live_sync_v1';
const LIVE_SYNC_STORAGE_KEY = 'lumenmap_live_sync_state_v1';
const IS_PROJECTOR_FEED_MODE =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('projector') === '1';
const IS_REMOTE_CONTROL_MODE =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('remote') === '1';
const RECEIVER_SCREEN_ID = (() => {
  if (typeof window === 'undefined') return 'screen_default';
  const param = new URLSearchParams(window.location.search).get('screenId');
  if (param && param.trim()) return param.trim().slice(0, 48);
  try {
    const existing = sessionStorage.getItem('lumenmap_screen_id');
    if (existing) return existing;
    const gen = `scr_${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem('lumenmap_screen_id', gen);
    return gen;
  } catch {
    return `scr_${Math.random().toString(36).slice(2, 8)}`;
  }
})();
const MAX_HISTORY = 40;
const MAX_RECENT = 24;

export function cleanupVideoElement(videoEl: HTMLVideoElement | null) {
  if (!videoEl) return;
  try {
    videoEl.pause();
    if (videoEl.srcObject) {
      const stream = videoEl.srcObject as MediaStream;
      stream?.getTracks?.().forEach((t) => t.stop());
      videoEl.srcObject = null;
    }
    videoEl.removeAttribute('src');
    videoEl.src = '';
    videoEl.load();
  } catch {
    // Ignore teardown errors
  }
}

interface LiveProjectorSyncPacket {
  project: ProjectData;
  playlistSettings: ShowPlaylistSettings;
  audioSettings: AudioReactiveSettings;
  bpm: number;
  lfoChannels: LfoChannel[];
  sceneFadeOpacity: number;
}

const OMITTED_HEAVY_MEDIA = '__LUMEN_OMITTED_HEAVY__';
const HEAVY_MEDIA_BYTES_THRESHOLD = 65536;

function computeProjectMediaSignature(proj: ProjectData): string {
  const parts: string[] = [];
  const pushStr = (s?: string) => {
    if (s && s.startsWith('data:') && s.length > HEAVY_MEDIA_BYTES_THRESHOLD) {
      parts.push(`${s.length}:${s.slice(0, 32)}:${s.slice(-16)}`);
    } else if (s) {
      parts.push(s.slice(0, 48));
    }
  };
  pushStr(proj.background?.photoDataUrl);
  pushStr(proj.background?.frozenFrameDataUrl);
  for (const sh of proj.shapes ?? []) {
    pushStr(sh.mediaDataUrl);
    pushStr(sh.depthMapDataUrl);
    pushStr(sh.sketchDataUrl);
    pushStr(sh.videoDataUrl);
  }
  return parts.join('|');
}

function stripHeavyMediaForSync(proj: ProjectData, includeHeavy: boolean): ProjectData {
  if (includeHeavy) return proj;
  const stripStr = (s?: string) =>
    s && s.startsWith('data:') && s.length > HEAVY_MEDIA_BYTES_THRESHOLD ? OMITTED_HEAVY_MEDIA : s;
  return {
    ...proj,
    background: {
      ...proj.background,
      photoDataUrl: stripStr(proj.background?.photoDataUrl),
      frozenFrameDataUrl: stripStr(proj.background?.frozenFrameDataUrl),
    },
    shapes: (proj.shapes ?? []).map((sh) => ({
      ...sh,
      mediaDataUrl: stripStr(sh.mediaDataUrl),
      depthMapDataUrl: stripStr(sh.depthMapDataUrl),
      sketchDataUrl: stripStr(sh.sketchDataUrl),
    })),
    scenes: (proj.scenes ?? []).map((sc) => ({
      ...sc,
      shapes: (sc.shapes ?? []).map((sh) => ({
        ...sh,
        mediaDataUrl: stripStr(sh.mediaDataUrl),
        depthMapDataUrl: stripStr(sh.depthMapDataUrl),
        sketchDataUrl: stripStr(sh.sketchDataUrl),
      })),
    })),
  };
}

function mergeOmittedHeavyMedia(incoming: ProjectData, existing: ProjectData): ProjectData {
  const existingShapeMap = new Map((existing.shapes ?? []).map((s) => [s.id, s]));
  const restoreShape = (sh: MappedShape): MappedShape => {
    const prev = existingShapeMap.get(sh.id);
    if (!prev) return sh;
    return {
      ...sh,
      mediaDataUrl: sh.mediaDataUrl === OMITTED_HEAVY_MEDIA ? prev.mediaDataUrl : sh.mediaDataUrl,
      depthMapDataUrl: sh.depthMapDataUrl === OMITTED_HEAVY_MEDIA ? prev.depthMapDataUrl : sh.depthMapDataUrl,
      sketchDataUrl: sh.sketchDataUrl === OMITTED_HEAVY_MEDIA ? prev.sketchDataUrl : sh.sketchDataUrl,
    };
  };
  return {
    ...incoming,
    background: {
      ...incoming.background,
      photoDataUrl:
        incoming.background?.photoDataUrl === OMITTED_HEAVY_MEDIA
          ? existing.background?.photoDataUrl
          : incoming.background?.photoDataUrl,
      frozenFrameDataUrl:
        incoming.background?.frozenFrameDataUrl === OMITTED_HEAVY_MEDIA
          ? existing.background?.frozenFrameDataUrl
          : incoming.background?.frozenFrameDataUrl,
    },
    shapes: (incoming.shapes ?? []).map(restoreShape),
    scenes: (incoming.scenes ?? []).map((sc) => {
      const prevScene = (existing.scenes ?? []).find((ps) => ps.id === sc.id);
      const prevSceneMap = new Map((prevScene?.shapes ?? []).map((s) => [s.id, s]));
      return {
        ...sc,
        shapes: (sc.shapes ?? []).map((sh) => {
          const prev = prevSceneMap.get(sh.id) ?? existingShapeMap.get(sh.id);
          if (!prev) return sh;
          return {
            ...sh,
            mediaDataUrl: sh.mediaDataUrl === OMITTED_HEAVY_MEDIA ? prev.mediaDataUrl : sh.mediaDataUrl,
            depthMapDataUrl: sh.depthMapDataUrl === OMITTED_HEAVY_MEDIA ? prev.depthMapDataUrl : sh.depthMapDataUrl,
            sketchDataUrl: sh.sketchDataUrl === OMITTED_HEAVY_MEDIA ? prev.sketchDataUrl : sh.sketchDataUrl,
          };
        }),
      };
    }),
  };
}

function sanitizeShape(shape: MappedShape): MappedShape {
  const cg = shape.colorGrade ?? DEFAULT_COLOR_GRADE;
  const cw = shape.cornerWarp;
  const safePt = (pt?: Vec2): Vec2 => ({
    x: clampFinite(pt?.x, -2, 2, 0),
    y: clampFinite(pt?.y, -2, 2, 0),
  });
  return {
    ...shape,
    opacity: clampFinite(shape.opacity ?? 1, 0, 1, 1),
    effect: {
      ...shape.effect,
      speed: clampFinite(shape.effect?.speed, 0, 20, 1),
      intensity: clampFinite(shape.effect?.intensity, 0, 5, 1),
    },
    colorGrade: {
      brightness: clampFinite(cg.brightness, 0, 4, 1),
      contrast: clampFinite(cg.contrast, 0.05, 4, 1),
      saturation: clampFinite(cg.saturation, 0, 4, 1),
      hue: clampFinite(cg.hue, -360, 360, 0),
      gamma: clampFinite(cg.gamma, 0.2, 4, 1),
    },
    cornerWarp: {
      tl: safePt(cw?.tl),
      tr: safePt(cw?.tr),
      br: safePt(cw?.br),
      bl: safePt(cw?.bl),
    },
  };
}

function normalizeProject(raw: Partial<ProjectData>): ProjectData {
  const base = createInitialProject();
  const rawShapes = Array.isArray(raw.shapes) ? raw.shapes : base.shapes;
  const shapes = rawShapes.map(sanitizeShape);

  const scenes: ScenePreset[] =
    Array.isArray(raw.scenes) && raw.scenes.length > 0
      ? raw.scenes.map((sc) => ({
          ...sc,
          shapes: Array.isArray(sc.shapes) ? sc.shapes.map(sanitizeShape) : [],
        }))
      : [{ id: 'scene_1', name: 'Scene 1', shapes: shapes.map((s) => ({ ...s })) }];

  const rawProj = raw.projector ?? base.projector;
  const projector: ProjectorSettings = {
    fov: clampFinite(rawProj.fov, 15, 110, base.projector.fov),
    position: {
      x: clampFinite(rawProj.position?.x, -50, 50, base.projector.position.x),
      y: clampFinite(rawProj.position?.y, -50, 50, base.projector.position.y),
      z: clampFinite(rawProj.position?.z, 0.5, 80, base.projector.position.z),
    },
    rotation: {
      x: clampFinite(rawProj.rotation?.x, -180, 180, base.projector.rotation.x),
      y: clampFinite(rawProj.rotation?.y, -180, 180, base.projector.rotation.y),
      z: clampFinite(rawProj.rotation?.z, -180, 180, base.projector.rotation.z),
    },
    lensShift: {
      x: clampFinite(rawProj.lensShift?.x, -1, 1, 0),
      y: clampFinite(rawProj.lensShift?.y, -1, 1, 0),
    },
    exposure: clampFinite(rawProj.exposure, 0.05, 4, base.projector.exposure),
    aspectRatio: clampFinite(rawProj.aspectRatio, 0.5, 4, base.projector.aspectRatio),
  };

  const rawKs = raw.keystone ?? base.keystone;
  const rawC = rawKs.corners ?? base.keystone.corners;
  const candidateCorners: CornerPins = {
    tl: { x: clampFinite(rawC.tl?.x, -0.2, 1.2, 0), y: clampFinite(rawC.tl?.y, -0.2, 1.2, 0) },
    tr: { x: clampFinite(rawC.tr?.x, -0.2, 1.2, 1), y: clampFinite(rawC.tr?.y, -0.2, 1.2, 0) },
    br: { x: clampFinite(rawC.br?.x, -0.2, 1.2, 1), y: clampFinite(rawC.br?.y, -0.2, 1.2, 1) },
    bl: { x: clampFinite(rawC.bl?.x, -0.2, 1.2, 0), y: clampFinite(rawC.bl?.y, -0.2, 1.2, 1) },
  };
  const validCorners = isConvexQuad(
    [candidateCorners.tl, candidateCorners.tr, candidateCorners.br, candidateCorners.bl],
    1e-4,
  )
    ? candidateCorners
    : base.keystone.corners;

  return {
    ...base,
    ...raw,
    id: raw.id || `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    shapes,
    scenes,
    activeSceneId: raw.activeSceneId ?? scenes[0].id,
    mappingStyle: raw.mappingStyle ?? 'corner_pin',
    recentVisuals: Array.isArray(raw.recentVisuals)
      ? raw.recentVisuals
      : ['shape_aware_neon', 'tunnel_vortex', 'synthwave_grid'],
    settings: {
      ...DEFAULT_STUDIO_SETTINGS,
      ...(raw.settings ?? {}),
      keystonePackPos:
        raw.settings?.keystonePackPos &&
        Number.isFinite(raw.settings.keystonePackPos.x) &&
        Number.isFinite(raw.settings.keystonePackPos.y)
          ? {
              x: Math.max(0, Math.min(1, raw.settings.keystonePackPos.x)),
              y: Math.max(0, Math.min(1, raw.settings.keystonePackPos.y)),
            }
          : undefined,
    },
    projector,
    keystone: {
      ...rawKs,
      corners: validCorners,
      edgeSoftness: clampFinite(rawKs.edgeSoftness, 0, 0.45, 0),
    },
    background: raw.background ?? base.background,
  };
}

function loadSavedProject(): ProjectData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return normalizeProject(createInitialProject());
    return normalizeProject(JSON.parse(raw) as Partial<ProjectData>);
  } catch {
    return normalizeProject(createInitialProject());
  }
}

function loadRecentProjects(): RecentProjectEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecentProjectEntry[];
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (entry) =>
          entry &&
          typeof entry.id === 'string' &&
          typeof entry.name === 'string' &&
          entry.data &&
          Array.isArray(entry.data.shapes),
      );
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
}

function createFreshBlankProject(): ProjectData {
  const base = createInitialProject();
  return {
    ...base,
    id: `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: `Project ${new Date().toLocaleDateString()}`,
    updatedAt: new Date().toISOString(),
    shapes: [],
    scenes: [{ id: 'scene_1', name: 'Scene 1', shapes: [] }],
    activeSceneId: 'scene_1',
  };
}

export default function App() {
  const [project, setProject] = useState<ProjectData>(() => loadSavedProject());
  const [recentProjects, setRecentProjects] = useState<RecentProjectEntry[]>(() =>
    loadRecentProjects(),
  );
  const [currentScreen, setCurrentScreen] = useState<'home' | 'editor'>(() => {
    try {
      const saved = loadSavedProject();
      if (saved.settings?.startupBehavior === 'home') return 'home';
      return 'editor';
    } catch {
      return 'editor';
    }
  });
  const [showSplash, setShowSplash] = useState(!IS_PROJECTOR_FEED_MODE && !IS_REMOTE_CONTROL_MODE);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [visualModalOpen, setVisualModalOpen] = useState(false);
  const [sketchModalOpen, setSketchModalOpen] = useState(false);
  const [savedProjectsOpen, setSavedProjectsOpen] = useState(false);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [studioMode, setStudioMode] = useState<StudioMode>('fit');

  const [past, setPast] = useState<ProjectData[]>([]);
  const [future, setFuture] = useState<ProjectData[]>([]);

  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [multiSelectedIds, setMultiSelectedIds] = useState<string[]>([]);
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate');
  const [toolMode, setToolMode] = useState<'move' | 'warp'>('move');
  const [outputViewMode, setOutputViewMode] = useState<OutputViewMode>('editor');
  const [splitRatios, setSplitRatios] = useState<{ horiz: number; vert: number }>({
    horiz: 0.5,
    vert: 0.62,
  });
  const [isPresenting, setIsPresenting] = useState(false);
  const blackoutReturnRef = useRef<{
    screen: 'home' | 'editor';
    outputViewMode: OutputViewMode;
  } | null>(null);
  const [editKeystonePins, setEditKeystonePins] = useState(false);
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [connectModalView, setConnectModalView] = useState<ConnectModalView>('overview');
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [topMenuOpen, setTopMenuOpen] = useState(false);
  const [isTouchLayout, setIsTouchLayout] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [inspectorSizePct, setInspectorSizePct] = useState(78);
  const [inspectorSheetHeightVh, setInspectorSheetHeightVh] = useState(75);
  const [isDraggingInspectorSheet, setIsDraggingInspectorSheet] = useState(false);
  const handleInspectorSheetResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    setIsDraggingInspectorSheet(true);
    const startY = e.clientY;
    const startHeight = inspectorSheetHeightVh;
    let latestVh = startHeight;
    const onMove = (ev: PointerEvent) => {
      const deltaY = startY - ev.clientY;
      const vhDelta = (deltaY / Math.max(window.innerHeight, 400)) * 100;
      const nextVh = startHeight + vhDelta;
      latestVh = nextVh;
      setInspectorSheetHeightVh(Math.round(Math.max(18, Math.min(92, nextVh))));
    };
    const onUp = () => {
      setIsDraggingInspectorSheet(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (latestVh < 25) {
        setInspectorSheetHeightVh(65);
        setMobileInspectorOpen(false);
      } else {
        const stops = [40, 65, 88];
        let best = Math.round(Math.max(28, Math.min(92, latestVh)));
        for (const s of stops) {
          if (Math.abs(latestVh - s) <= 6) {
            best = s;
            break;
          }
        }
        setInspectorSheetHeightVh(best);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };
  const [broadcastReceivers, setBroadcastReceivers] = useState<LiveReceiverInfo[]>([]);
  const [wsReceivers, setWsReceivers] = useState<LiveReceiverInfo[]>([]);
  const [wsStatus, setWsStatus] = useState<WsRelayStatus>('disconnected');
  const [wsError, setWsError] = useState<string | null>(null);
  const [wsRoomId, setWsRoomId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const fromUrl = new URLSearchParams(window.location.search).get('room');
      if (fromUrl && /^[a-zA-Z0-9_-]{6,32}$/.test(fromUrl)) return fromUrl;
    }
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    let id = '';
    for (let i = 0; i < 6; i++) {
      id += chars[Math.floor(Math.random() * chars.length)];
    }
    return id;
  });
  const [wsServerUrl, setWsServerUrl] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const fromUrl = new URLSearchParams(window.location.search).get('server');
    if (fromUrl && isValidWsUrl(fromUrl)) return fromUrl;
    try {
      const saved = localStorage.getItem('lumenmap_ws_relay_url_v1');
      if (saved && isValidWsUrl(saved)) return saved;
    } catch {
      // ignore storage read error
    }
    const envRelay = (import.meta.env.VITE_RELAY_URL ?? '').trim();
    if (envRelay && isValidWsUrl(envRelay)) return envRelay;
    return '';
  });
  const remoteAudioLevelsRef = useRef<AudioLevels>({
    bass: 0,
    mid: 0,
    treble: 0,
    energy: 0,
    beat: false,
    isActive: false,
    spectrum: new Uint8Array(64),
    waveform: new Uint8Array(64).fill(128),
  });
  const applyRemoteAudioFrame = useCallback((frame: SyncedAudioFrame) => {
    const specRaw = frame.spectrum;
    const waveRaw = frame.waveform;
    const prev = remoteAudioLevelsRef.current;
    const nextSpec = Array.isArray(specRaw) ? Uint8Array.from(specRaw) : prev.spectrum;
    const nextWave = Array.isArray(waveRaw) ? Uint8Array.from(waveRaw) : prev.waveform;
    remoteAudioLevelsRef.current = {
      bass: frame.bass,
      mid: frame.mid,
      treble: frame.treble,
      energy: frame.energy,
      beat: Boolean(frame.beat),
      isActive: frame.isActive ?? frame.energy > 0.002,
      spectrum: nextSpec,
      waveform: nextWave,
    };
  }, []);
  const remoteVideoClocksRef = useRef<
    Record<string, { anchorTimeSec: number; anchorEpochMs: number; syncNonce?: number }>
  >({});
  const controllerVideoClocksRef = useRef<Record<string, number>>({});
  const requestedMediaRefsRef = useRef<Set<string>>(new Set());
  const incomingMediaChunksRef = useRef<
    Map<string, { mimeType: string; totalChunks: number; parts: Array<string | null> }>
  >(new Map());
  const [mediaSyncVersion, setMediaSyncVersion] = useState(0);
  const [detectedScreens, setDetectedScreens] = useState<DetectedScreenInfo[]>([]);
  const [nativeDisplay, setNativeDisplay] = useState<NativeDisplayInfo | null>(null);
  const [lanAddresses, setLanAddresses] = useState<string[]>([]);
  const [serverPort, setServerPort] = useState<number>(3000);
  const [networkLoopbackOnly, setNetworkLoopbackOnly] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [screenDetailsError, setScreenDetailsError] = useState<string | null>(null);
  const [cameraPermissionError, setCameraPermissionError] = useState<string | null>(null);
  const [undoToast, setUndoToast] = useState<{ message: string; onUndo: () => void } | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const [wsReconnectInfo, setWsReconnectInfo] = useState<{
    attempting: boolean;
    attempt: number;
    nextRetrySec: number;
  } | null>(null);
  const wsManualCloseRef = useRef(false);
  const wsReconnectTimerRef = useRef<number | null>(null);
  const wsCountdownTimerRef = useRef<number | null>(null);
  const wsLastTargetRef = useRef<{ serverUrl: string; roomId: string } | null>(null);
  const wsAttemptRef = useRef(0);
  const [wirelessScan, setWirelessScan] = useState<WirelessScanState>({
    status: 'idle',
    devices: [],
  });
  const scanAbortRef = useRef<AbortController | null>(null);
  const nativeScanTimerRef = useRef<number | null>(null);
  const [presentationActive, setPresentationActive] = useState(false);
  const [projectorFullscreen, setProjectorFullscreen] = useState(false);
  const [fullscreenFailed, setFullscreenFailed] = useState(false);
  const [isFullscreenActive, setIsFullscreenActive] = useState(false);
  const [remoteDisconnected, setRemoteDisconnected] = useState(false);
  const presentationConnRef = useRef<{
    send?: (data: string) => void;
    close?: () => void;
    terminate?: () => void;
    addEventListener?: (t: string, cb: (ev?: unknown) => void) => void;
  } | null>(null);
  const syncChannelRef = useRef<BroadcastChannel | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const [toast, setToast] = useState<{ message: string; onUndo?: () => void } | null>(null);
  const toastDurationRef = useRef<number>(2200);
  const [showMapChecker, setShowMapChecker] = useState(true);
  const [bgKeyChecker, setBgKeyChecker] = useState(false);
  const [activeBuilder, setActiveBuilder] = useState<'none' | 'text' | 'outline' | 'cube' | 'box'>('none');
  const [pngRemoverState, setPngRemoverState] = useState<{
    mode: 'create' | 'edit';
    shapeId?: string;
    initialImageUrl?: string;
    initialFileName?: string;
  } | null>(null);
  const [reactiveOpen, setReactiveOpen] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [sceneToolsOpen, setSceneToolsOpen] = useState(false);
  const [compareSnapshotId, setCompareSnapshotId] = useState<string | null>(null);
  const [sceneSnapshots, setSceneSnapshots] = useState<SceneSnapshotEntry[]>(() => {
    try {
      const raw = window.localStorage.getItem('lumenmap_scene_snapshots');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const saveSnapshotsToStorage = useCallback((next: SceneSnapshotEntry[]) => {
    setSceneSnapshots(next);
    try {
      window.localStorage.setItem('lumenmap_scene_snapshots', JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  }, []);
  const [backgroundDrawerOpen, setBackgroundDrawerOpen] = useState(false);
  const [bottomDockHidden, setBottomDockHidden] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('lumenmap_bottom_dock_hidden') === '1';
    } catch {
      return false;
    }
  });
  const handleToggleBottomDockHidden = useCallback(() => {
    setBottomDockHidden((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('lumenmap_bottom_dock_hidden', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);
  const [beatSyncInterval, setBeatSyncInterval] = useState<number>(() => {
    try {
      const raw = window.localStorage.getItem('lumenmap_beat_sync_interval');
      if (raw === null) return 1;
      const parsed = Number(raw);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 1;
    } catch {
      return 1;
    }
  });
  const [queuedSceneId, setQueuedSceneId] = useState<string | null>(null);
  const [customQuickLayouts, setCustomQuickLayouts] = useState<QuickLayoutEntry[]>(() =>
    loadCustomQuickLayouts(),
  );
  const [hiddenBuiltInRigs, setHiddenBuiltInRigs] = useState<string[]>(() =>
    loadHiddenBuiltInRigs(),
  );
  const handleSaveCustomQuickLayouts = useCallback((next: QuickLayoutEntry[]) => {
    setCustomQuickLayouts(next);
    saveCustomQuickLayouts(next);
  }, []);
  const handleSaveHiddenBuiltInRigs = useCallback((next: string[]) => {
    setHiddenBuiltInRigs(next);
    saveHiddenBuiltInRigs(next);
  }, []);
  const [customSmartRecipes, setCustomSmartRecipes] = useState<SmartReactiveRecipe[]>(() =>
    loadCustomSmartRecipes(),
  );
  const [hiddenBuiltInRecipes, setHiddenBuiltInRecipes] = useState<string[]>(() =>
    loadHiddenBuiltInRecipes(),
  );
  const [pinnedSmartRecipes, setPinnedSmartRecipes] = useState<string[]>(() =>
    loadPinnedSmartRecipes(),
  );
  const handleSaveCustomSmartRecipes = useCallback((next: SmartReactiveRecipe[]) => {
    setCustomSmartRecipes(next);
    saveCustomSmartRecipes(next);
  }, []);
  const handleSaveHiddenBuiltInRecipes = useCallback((next: string[]) => {
    setHiddenBuiltInRecipes(next);
    saveHiddenBuiltInRecipes(next);
  }, []);
  const handleSavePinnedSmartRecipes = useCallback((next: string[]) => {
    setPinnedSmartRecipes(next);
    savePinnedSmartRecipes(next);
  }, []);
  const beatTimerRef = useRef<number>(0);
  useEffect(() => {
    return () => {
      window.clearTimeout(beatTimerRef.current);
    };
  }, []);
  const [playPreviewLayout, setPlayPreviewLayout] = useState<'stage' | 'visual' | 'split'>('stage');
  const [playDockHeightVh, setPlayDockHeightVh] = useState(34);
  const [editorViewZoom, setEditorViewZoom] = useState<EditorViewZoom>(DEFAULT_VIEW_ZOOM);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const [stageBoxSize, setStageBoxSize] = useState({ w: 800, h: 600 });
  const [bpm, setBpm] = useState(120);
  const [lfoChannels, setLfoChannels] = useState<LfoChannel[]>([
    { id: 'lfo_1', name: 'LFO 1', enabled: false, wave: 'sine', syncBpm: true, rateHz: 1, depth: 50, target: 'opacity' },
    { id: 'lfo_2', name: 'LFO 2', enabled: false, wave: 'triangle', syncBpm: false, rateHz: 0.6, depth: 45, target: 'hue' },
    { id: 'lfo_3', name: 'LFO 3', enabled: false, wave: 'sine', syncBpm: true, rateHz: 2, depth: 35, target: 'zoom' },
    { id: 'lfo_4', name: 'LFO 4', enabled: false, wave: 'saw', syncBpm: false, rateHz: 0.8, depth: 40, target: 'motion' },
  ]);
  const [timelineCues, setTimelineCues] = useState<TimelineCue[]>([]);
  const [timelineSequence, setTimelineSequence] = useState<TimelineSequence>(() =>
    createDefaultTimelineSequence(120),
  );
  const [timelinePlaying, setTimelinePlaying] = useState(false);
  const [timelinePlayhead, setTimelinePlayhead] = useState(0);
  const [timelineAudioUrl, setTimelineAudioUrl] = useState<string | null>(null);
  const timelineAudioElRef = useRef<HTMLAudioElement | null>(null);
  const timelineFadeBlackRef = useRef<number>(0);
  const renderedFullProjectorForSyncRef = useRef<MappedShape | null>(null);
  const [activeVisualSlotId, setActiveVisualSlotId] = useState<string | null>(null);
  const lastCornerTapRef = useRef<number>(0);

  // Mapping Background Camera state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraFacingMode, setCameraFacingMode] = useState<CameraFacingMode>('environment');

  // Live Video Input stream (played inside mapped shapes!)
  const [liveVideoStream, setLiveVideoStream] = useState<MediaStream | null>(null);
  const liveVideoStreamRef = useRef<MediaStream | null>(null);
  useEffect(() => {
    liveVideoStreamRef.current = liveVideoStream;
  }, [liveVideoStream]);

  // Audio-Reactive Beat Sync
  const audio = useAudioReactive();
  const [audioSettings, setAudioSettings] = useState<AudioReactiveSettings>({
    enabled: false,
    source: 'mic',
    sensitivity: 1.4,
    reactIntensity: true,
    reactSpeed: true,
    reactScale: false,
  });

  // Live Show Playlist & Scene Transitions
  const [playlistSettings, setPlaylistSettings] = useState<ShowPlaylistSettings>({
    autoAdvance: false,
    intervalSec: 12,
    crossfadeMs: 500,
    masterBlackout: false,
    globalSpeed: 1.0,
    strobeActive: false,
    strobeSpeedMult: 2,
    whiteoutActive: false,
    showLocked: false,
    countdownTargetAt: null,
    projectorRoutes: {},
    stageHealthVisible: false,
    cueNotes: {},
  });
  const [stageFps, setStageFps] = useState(60);
  const remoteActionHandlerRef = useRef<(msg: Record<string, unknown>) => void>(() => {});
  const [sceneFadeOpacity, setSceneFadeOpacity] = useState(0);
  const fadeTimerRef = useRef<number>(0);

  // New modals & studio tools
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [showDeckOpen, setShowDeckOpen] = useState(false);
  const [lastAutoSaveAt, setLastAutoSaveAt] = useState<string | null>(() => {
    try {
      const m = localStorage.getItem('lumenmap_autosave_meta_v2');
      return m ? (JSON.parse(m) as { savedAt?: string }).savedAt ?? null : null;
    } catch {
      return null;
    }
  });
  const [mediaStorageLabel, setMediaStorageLabel] = useState<string | null>(null);
  const lastBackExitRef = useRef<number>(0);
  const [effectPacks, setEffectPacks] = useState<EffectPresetPack[]>(() => {
    try {
      const raw = localStorage.getItem('lumenmap_effect_packs_v1');
      return raw ? (JSON.parse(raw) as EffectPresetPack[]) : [];
    } catch {
      return [];
    }
  });
  const [midiBindings, setMidiBindings] = useState<MidiBinding[]>(() => loadMidiBindings());
  useEffect(() => {
    saveMidiBindings(midiBindings);
  }, [midiBindings]);
  const [tapBpm, setTapBpm] = useState<number | null>(null);
  const tapTimesRef = useRef<number[]>([]);
  const snapshotFnRef = useRef<(() => void) | null>(null);

  const fileLoadInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number>(0);

  const showToast = useCallback((msg: string, opts?: { onUndo?: () => void }) => {
    setToast({ message: msg, onUndo: opts?.onUndo });
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), toastDurationRef.current);
  }, []);

  const handleChangeBeatSyncInterval = useCallback((beats: number) => {
    setBeatSyncInterval(beats);
    try {
      window.localStorage.setItem('lumenmap_beat_sync_interval', String(beats));
    } catch {
      // Ignore storage errors
    }
    if (beats === 0) {
      window.clearTimeout(beatTimerRef.current);
      setQueuedSceneId(null);
    }
    showToast(beats === 0 ? 'Beat sync off' : `Sync ${beats === 0.5 ? '½' : beats} beat`);
  }, [showToast]);

  useEffect(() => {
    const el = stageBoxRef.current;
    if (!el) return;
    const update = () => {
      setStageBoxSize({ w: Math.max(el.clientWidth, 1), h: Math.max(el.clientHeight, 1) });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [currentScreen]);

  const settings: StudioSettings = {
    ...DEFAULT_STUDIO_SETTINGS,
    ...(project.settings ?? {}),
  };
  const secondaryOrientation: SecondaryDisplayOrientation =
    settings.secondaryOrientation ?? 'auto';
  const secondaryProjectorPosition: SecondaryProjectorPosition =
    settings.secondaryProjectorPosition ?? 'auto';
  const splitPreviewOrientation = settings.splitPreviewOrientation;
  const splitPreviewRatioPreset: SplitPreviewRatioPreset = settings.splitPreviewRatio ?? '50/50';
  const splitPreviewEditorBar = settings.splitPreviewEditorBar ?? 'compact_dock';
  const splitPlacement: 'top' | 'bottom' | 'left' | 'right' =
    splitPreviewOrientation === 'stacked'
      ? secondaryProjectorPosition === 'bottom'
        ? 'bottom'
        : 'top'
      : splitPreviewOrientation === 'side_by_side'
        ? secondaryProjectorPosition === 'right'
          ? 'right'
          : 'left'
        : secondaryProjectorPosition !== 'auto'
          ? secondaryProjectorPosition
          : secondaryOrientation === 'landscape'
            ? 'right'
            : secondaryOrientation === 'portrait'
              ? 'top'
              : stageBoxSize.w < stageBoxSize.h
                ? 'top'
                : 'left';
  const splitLayout: 'vertical' | 'horizontal' =
    splitPlacement === 'top' || splitPlacement === 'bottom' ? 'vertical' : 'horizontal';
  const activeSplitEditorRatio = splitLayout === 'horizontal' ? splitRatios.horiz : splitRatios.vert;
  useEffect(() => {
    const edShare =
      splitPreviewRatioPreset === '40/60'
        ? 0.6
        : splitPreviewRatioPreset === '60/40'
          ? 0.4
          : 0.5;
    setSplitRatios({ horiz: edShare, vert: edShare });
  }, [splitPreviewRatioPreset]);
  const handleChangeSplitEditorRatio = useCallback(
    (ratio: number) => {
      const clamped = Math.max(0.25, Math.min(0.75, ratio));
      setSplitRatios((prev) =>
        splitLayout === 'horizontal' ? { ...prev, horiz: clamped } : { ...prev, vert: clamped },
      );
    },
    [splitLayout],
  );
  const scenes: ScenePreset[] =
    project.scenes && project.scenes.length > 0
      ? project.scenes
      : [{ id: 'scene_1', name: 'Scene 1', shapes: project.shapes }];
  const activeSceneId = project.activeSceneId ?? scenes[0].id;
  const mappingStyle: MappingStyle = project.mappingStyle ?? 'corner_pin';
  const recentVisuals: EffectPreset[] = project.recentVisuals ?? [];

  toastDurationRef.current = settings.toastDurationMs ?? 2200;

  // Sync UI Accent Theme, Custom Palette, Font, Scale & Layout flags to <html>
  useEffect(() => {
    applyStudioThemeCssVars({
      ...DEFAULT_STUDIO_SETTINGS,
      accentTheme: settings.accentTheme,
      customTheme: settings.customTheme,
      uiFont: settings.uiFont,
      uiScale: settings.uiScale,
      stageXlDensity: settings.stageXlDensity,
      leftHandedMode: settings.leftHandedMode,
      oneHandedMode: settings.oneHandedMode,
    });
  }, [
    settings.accentTheme,
    settings.customTheme,
    settings.uiFont,
    settings.uiScale,
    settings.stageXlDensity,
    settings.leftHandedMode,
    settings.oneHandedMode,
  ]);

  // Apply persisted customizable layout spacing CSS variables on mount
  useEffect(() => {
    applyLayoutSpacingCssVars(loadLayoutSpacing());
  }, []);

  // Debounced localStorage persistence (offloading >256KB blobs to IndexedDB)
  const quotaWarnedRef = useRef(false);
  const projectRef = useRef(project);
  projectRef.current = project;
  const pastRef = useRef<ProjectData[]>(past);
  pastRef.current = past;
  const futureRef = useRef<ProjectData[]>(future);
  futureRef.current = future;
  const recentProjectsRef = useRef(recentProjects);
  recentProjectsRef.current = recentProjects;
  const managedBlobUrlsRef = useRef<Set<string>>(new Set());
  const failedIdbRefsRef = useRef<Set<string>>(new Set());

  const persistProjectNow = useCallback(
    (data: ProjectData) => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        quotaWarnedRef.current = false;
      } catch {
        if (!quotaWarnedRef.current) {
          quotaWarnedRef.current = true;
          showToast('Media too large — export JSON');
        }
      }
    },
    [showToast],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void offloadProjectMediaToIdb(project)
        .then((compact) => {
          persistProjectNow(compact);
        })
        .catch(() => {
          persistProjectNow(project);
        });
    }, 550);
    return () => window.clearTimeout(timer);
  }, [project, persistProjectNow]);

  useEffect(() => {
    const flush = () => {
      void offloadProjectMediaToIdb(projectRef.current).catch(() => null);
      persistProjectNow(projectRef.current);
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
    };
  }, [persistProjectNow]);

  // Safely sweep & revoke image/video blob URLs when absent across active, undo/redo, and recent projects
  useEffect(() => {
    const collectActiveBlobs = (list: ProjectData[]): Set<string> => {
      const active = new Set<string>();
      for (const proj of list) {
        for (const sh of proj.shapes ?? []) {
          if (sh.videoDataUrl?.startsWith('blob:')) active.add(sh.videoDataUrl);
          if (sh.mediaDataUrl?.startsWith('blob:')) active.add(sh.mediaDataUrl);
        }
        for (const sc of proj.scenes ?? []) {
          for (const sh of sc.shapes ?? []) {
            if (sh.videoDataUrl?.startsWith('blob:')) active.add(sh.videoDataUrl);
            if (sh.mediaDataUrl?.startsWith('blob:')) active.add(sh.mediaDataUrl);
          }
        }
      }
      return active;
    };
    for (const sh of project.shapes ?? []) {
      if (sh.videoDataUrl?.startsWith('blob:')) managedBlobUrlsRef.current.add(sh.videoDataUrl);
      if (sh.mediaDataUrl?.startsWith('blob:')) managedBlobUrlsRef.current.add(sh.mediaDataUrl);
    }
    const timer = window.setTimeout(() => {
      const active = collectActiveBlobs([
        projectRef.current,
        ...pastRef.current,
        ...futureRef.current,
        ...recentProjectsRef.current.map((r) => r.data),
      ]);
      for (const url of Array.from(managedBlobUrlsRef.current)) {
        if (!active.has(url)) {
          try {
            URL.revokeObjectURL(url);
          } catch {}
          managedBlobUrlsRef.current.delete(url);
        }
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [project, past, future, recentProjects]);

  useEffect(() => {
    const managed = managedBlobUrlsRef.current;
    return () => {
      managed.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {}
      });
      managed.clear();
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(recentProjects));
    } catch {
      // Ignore quota errors
    }
  }, [recentProjects]);

  // Auto-Save & Crash Recovery snapshot (stable interval unaffected by 60fps drags)
  useEffect(() => {
    if (settings.autoSaveEnabled === false) return;
    const intervalMs = Math.max(10, settings.autoSaveIntervalSec ?? 60) * 1000;
    const timer = window.setInterval(() => {
      void (async () => {
        try {
          const compactProject = await offloadProjectMediaToIdb(projectRef.current);
          const snap = await saveAutosaveSnapshot(compactProject);
          const savedAt = snap?.savedAt ?? new Date().toISOString();
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(compactProject));
            localStorage.setItem(
              'lumenmap_autosave_meta_v2',
              JSON.stringify({ savedAt, name: compactProject.name }),
            );
          } catch {
            // Even if localStorage is full, the IndexedDB snapshot succeeded above
          }
          setLastAutoSaveAt(savedAt);
        } catch {
          // Ignore quota errors
        }
      })();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [settings.autoSaveEnabled, settings.autoSaveIntervalSec]);

  // Keep Screen Awake (Native Android FLAG_KEEP_SCREEN_ON + Web Wake Lock fallback)
  useEffect(() => {
    const keepAwake = settings.keepScreenAwake !== false;
    setNativeKeepScreenOn(keepAwake);
    if (!keepAwake || !('wakeLock' in navigator)) return;
    let sentinel: { release?: () => Promise<void> } | null = null;
    (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } })
      .wakeLock?.request('screen')
      .then((s) => {
        sentinel = s;
      })
      .catch(() => {});
    return () => {
      sentinel?.release?.().catch(() => {});
    };
  }, [settings.keepScreenAwake, isPresenting]);

  // Refresh IndexedDB offline media storage usage whenever Settings opens
  useEffect(() => {
    if (!settingsOpen) return;
    let active = true;
    void getMediaStorageStats().then(({ count, totalBytes }) => {
      if (!active) return;
      setMediaStorageLabel(
        count === 0
          ? 'No large media stored offline yet'
          : `${count} cached item${count === 1 ? '' : 's'} · ${formatBytes(totalBytes)} on device`,
      );
    });
    return () => {
      active = false;
    };
  }, [settingsOpen]);

  // Capacitor native boot: dark status bar + smooth splash dismiss
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    void StatusBar.setStyle({ style: StatusBarStyle.Dark }).catch(() => {});
    void StatusBar.setBackgroundColor({ color: '#161424' }).catch(() => {});
    void StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
    void CapSplashScreen.hide({ fadeOutDuration: 250 }).catch(() => {});
  }, []);

  // Automatically hydrate unresolved IndexedDB (`idb:`) media refs into playable object URLs
  const unresolvedIdbKey = Array.from(collectProjectMediaIds([project]))
    .filter((id) => !failedIdbRefsRef.current.has(id))
    .sort()
    .join('|');

  useEffect(() => {
    if (!unresolvedIdbKey) return;
    let active = true;
    const targetProject = projectRef.current;
    void hydrateProjectMediaRefs(targetProject).then((res) => {
      if (!active) return;
      const remainingMissing = collectProjectMediaIds([res.project]);
      for (const id of remainingMissing) {
        failedIdbRefsRef.current.add(id);
      }
      if (res.changed) {
        projectRef.current = res.project;
        setProject(res.project);
      }
    });
    return () => {
      active = false;
    };
  }, [unresolvedIdbKey]);

  // Persist user-saved effect preset packs
  useEffect(() => {
    try {
      localStorage.setItem('lumenmap_effect_packs_v1', JSON.stringify(effectPacks));
    } catch {
      // ignore quota
    }
  }, [effectPacks]);

  // Clear any legacy forced connection flag from older builds on startup
  useEffect(() => {
    try {
      localStorage.removeItem('lumenmap_connected_projector');
    } catch {
      // ignore
    }
  }, []);

  // Subscribe to native Android Capacitor & Windows Electron display hotplug events
  useEffect(() => {
    const initialDisplays = getNativeDisplays();
    if (initialDisplays && initialDisplays.length > 0) {
      setDetectedScreens(initialDisplays);
    }
    return subscribeNativeDisplayChanges((info) => {
      setNativeDisplay(info);
      if (Array.isArray(info.displays) && info.displays.length > 0) {
        setDetectedScreens(info.displays);
      }
    });
  }, []);

  // Fetch local LAN IP addresses from the Express / Electron server so smart projectors on Wi-Fi can scan the real address
  useEffect(() => {
    if (IS_PROJECTOR_FEED_MODE) return;
    let cancelled = false;
    fetch('/api/network-info')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { port?: number; lanAddresses?: string[]; loopbackOnly?: boolean } | null) => {
        if (cancelled || !data) return;
        if (typeof data.port === 'number') setServerPort(data.port);
        if (Array.isArray(data.lanAddresses)) setLanAddresses(data.lanAddresses);
        setNetworkLoopbackOnly(Boolean(data.loopbackOnly));
      })
      .catch(() => {
        // Standalone static / Capacitor APK builds have no local Express server
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const recordRecentProject = useCallback((proj: ProjectData, customName?: string) => {
    const entryName = (customName ?? proj.name).trim() || 'Untitled Project';
    const id =
      proj.id ||
      `proj_${entryName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'item'}_${Date.now().toString(36)}`;
    const normalizedProj: ProjectData = proj.id ? proj : { ...proj, id };
    const entry: RecentProjectEntry = {
      id,
      name: entryName,
      updatedAt: new Date().toISOString(),
      shapeCount: normalizedProj.shapes.length,
      data: normalizedProj,
    };
    setRecentProjects((prev) => [entry, ...prev.filter((p) => p.id !== id)].slice(0, MAX_RECENT));
  }, []);

  const isDesktopApp = isDesktopNativeApp();
  const platformKind = getPlatformKind();
  const nativeDualScreenAvailable = isNativeDualScreenAvailable();
  const screenDetectionSupported =
    nativeDualScreenAvailable || (typeof window !== 'undefined' && 'getScreenDetails' in window);
  const wiredConnected = broadcastReceivers.length > 0 || Boolean(nativeDisplay?.connected);
  const wirelessConnected = wsReceivers.length > 0 || presentationActive;
  const projectorConnected = wiredConnected || wirelessConnected;

  const liveReceivers: LiveReceiverInfo[] = [
    ...(nativeDisplay?.connected
      ? [{
          id: String(nativeDisplay.displayId ?? 'hdmi'),
          name: nativeDisplay.name || 'HDMI Projector',
          transport: 'native' as const,
          connectedAt: new Date().toISOString(),
        }]
      : []),
    ...broadcastReceivers,
    ...wsReceivers,
    ...(presentationActive
      ? [{
          id: 'presentation_cast',
          name: 'Cast Display',
          transport: 'presentation' as const,
          connectedAt: new Date().toISOString(),
        }]
      : []),
  ];

  const connectedSummary = (() => {
    if (!projectorConnected) return null;
    if (nativeDisplay?.connected) return nativeDisplay.name || 'HDMI Display';
    if (wsReceivers.length > 0) return `${wsReceivers.length} wireless receiver${wsReceivers.length === 1 ? '' : 's'}`;
    if (broadcastReceivers.length > 0) return `${broadcastReceivers.length} projector window${broadcastReceivers.length === 1 ? '' : 's'}`;
    if (presentationActive) return 'Cast Display';
    return 'Live receiver';
  })();

  const handleOpenConnectModal = useCallback((view: ConnectModalView = 'overview') => {
    setConnectModalView(view);
    setConnectModalOpen(true);
  }, []);

  const projectorFeedUrl = (() => {
    if (typeof window === 'undefined') return '';
    try {
      if (isValidWsUrl(wsServerUrl)) {
        const wsParsed = new URL(wsServerUrl);
        const httpProto = wsParsed.protocol === 'wss:' ? 'https:' : 'http:';
        const relayFeed = new URL(`${httpProto}//${wsParsed.host}/`);
        relayFeed.searchParams.set('projector', '1');
        relayFeed.searchParams.set('room', wsRoomId);
        relayFeed.searchParams.set('server', wsServerUrl);
        return relayFeed.toString();
      }
      if (isCapacitorNativeApp() || isDesktopNativeApp() || networkLoopbackOnly) return '';
      const u = new URL(window.location.href);
      u.search = '';
      u.hash = '';
      u.searchParams.set('projector', '1');
      u.searchParams.set('room', wsRoomId);
      return u.toString();
    } catch {
      return '';
    }
  })();

  const remoteControlUrl = (() => {
    if (typeof window === 'undefined') return '';
    try {
      if (isValidWsUrl(wsServerUrl)) {
        const wsParsed = new URL(wsServerUrl);
        const isLocal = wsParsed.hostname === 'localhost' || wsParsed.hostname === '127.0.0.1';
        const host = isLocal && lanAddresses[0]
          ? `${lanAddresses[0]}:${wsParsed.port || serverPort || '3000'}`
          : wsParsed.host;
        const httpProto = wsParsed.protocol === 'wss:' ? 'https:' : 'http:';
        const remote = new URL(`${httpProto}//${host}/`);
        remote.searchParams.set('remote', '1');
        remote.searchParams.set('room', wsRoomId);
        if (!isLocal) remote.searchParams.set('server', wsServerUrl);
        return remote.toString();
      }
      if (isCapacitorNativeApp() || isDesktopNativeApp() || networkLoopbackOnly) return '';
      const u = new URL(window.location.href);
      u.search = '';
      u.hash = '';
      if ((u.hostname === 'localhost' || u.hostname === '127.0.0.1') && lanAddresses[0]) {
        u.hostname = lanAddresses[0];
        if (serverPort) u.port = String(serverPort);
      }
      u.searchParams.set('remote', '1');
      u.searchParams.set('room', wsRoomId);
      return u.toString();
    } catch {
      return '';
    }
  })();

  const projectorWindowRef = useRef<Window | null>(null);

  const handleDetectScreens = useCallback(async () => {
    setScreenDetailsError(null);
    const nativeList = getNativeDisplays();
    if (nativeList !== null) {
      setDetectedScreens(nativeList);
      if (nativeList.length === 0) {
        setScreenDetailsError('No displays reported by the operating system. Check cable connections and try again.');
        showToast('No displays found');
        return;
      }
      const extCount = nativeList.filter((s) => !s.isPrimary).length;
      showToast(
        extCount > 0
          ? `${extCount} external display${extCount === 1 ? '' : 's'} found`
          : `${nativeList.length} display found`,
      );
      return;
    }

    if (typeof window === 'undefined' || !('getScreenDetails' in window)) {
      setScreenDetailsError(
        'This browser does not expose multi-screen detection. Open the projector window manually and drag it onto your HDMI display.',
      );
      showToast('Multi-screen unsupported');
      return;
    }
    try {
      const details = await (window as unknown as {
        getScreenDetails: () => Promise<{
          screens: Array<{ left: number; top: number; width: number; height: number; label?: string }>;
          currentScreen: unknown;
        }>;
      }).getScreenDetails();
      const mapped: DetectedScreenInfo[] = details.screens.map((s, idx) => ({
        id: `screen_${idx}_${s.left}_${s.top}`,
        label: s.label || `Display ${idx + 1}`,
        left: s.left,
        top: s.top,
        width: s.width,
        height: s.height,
        isPrimary: s === details.currentScreen,
      }));
      setDetectedScreens(mapped);
      const extCount = mapped.filter((s) => !s.isPrimary).length;
      showToast(extCount > 0 ? `${extCount} external display${extCount === 1 ? '' : 's'} found` : '1 display found');
    } catch {
      setScreenDetailsError(
        'Screen placement permission was denied. Click the lock/settings icon in your browser address bar → Allow "Window management" / "Multi-screen", then tap Detect Displays again.',
      );
      showToast('Permission denied');
    }
  }, [showToast]);

  const handleLaunchProjectorWindow = useCallback(async (chosenScreen?: DetectedScreenInfo) => {
    if (chosenScreen?.isNative && typeof chosenScreen.displayId === 'number') {
      const ok = openNativeProjectorOnDisplay(chosenScreen.displayId);
      if (ok) {
        setScreenDetailsError(null);
        showToast(`Projecting to ${chosenScreen.label}`);
      } else {
        setScreenDetailsError(
          `Could not open projector output on ${chosenScreen.label}. Make sure the display is still connected and set to Extend mode.`,
        );
        showToast('Display unavailable');
      }
      return;
    }

    if (nativeDualScreenAvailable && !chosenScreen) {
      const nativeList = getNativeDisplays();
      if (nativeList && nativeList.length > 0) {
        setDetectedScreens(nativeList);
        const external = nativeList.find((s) => !s.isPrimary);
        if (external && typeof external.displayId === 'number') {
          const ok = openNativeProjectorOnDisplay(external.displayId);
          if (ok) {
            setScreenDetailsError(null);
            showToast(`Projecting to ${external.label}`);
          } else {
            setScreenDetailsError(`Could not open projector output on ${external.label}.`);
            showToast('Display unavailable');
          }
          return;
        }
        setScreenDetailsError('No external display detected. Connect an HDMI/USB-C projector and set display mode to Extend.');
        showToast('No external display');
        return;
      }
    }

    let targetScreen: { left?: number; top?: number; width?: number; height?: number } | null = chosenScreen ?? null;
    if (!targetScreen && typeof window !== 'undefined' && 'getScreenDetails' in window) {
      try {
        const details = await (window as unknown as {
          getScreenDetails: () => Promise<{
            screens: Array<{ left: number; top: number; width: number; height: number; label?: string }>;
            currentScreen: unknown;
          }>;
        }).getScreenDetails();
        const mapped: DetectedScreenInfo[] = details.screens.map((s, idx) => ({
          id: `screen_${idx}_${s.left}_${s.top}`,
          label: s.label || `Display ${idx + 1}`,
          left: s.left,
          top: s.top,
          width: s.width,
          height: s.height,
          isPrimary: s === details.currentScreen,
        }));
        setDetectedScreens(mapped);
        targetScreen = mapped.find((s) => !s.isPrimary) ?? null;
      } catch {
        // User dismissed prompt; still allow opening window manually
      }
    }

    const fallbackLocalFeed =
      !isCapacitorNativeApp() && !isDesktopNativeApp()
        ? (() => {
            try {
              const u = new URL(window.location.href);
              u.search = '';
              u.hash = '';
              u.searchParams.set('projector', '1');
              u.searchParams.set('room', wsRoomId);
              return u.toString();
            } catch {
              return '';
            }
          })()
        : '';
    const launchUrl = projectorFeedUrl || fallbackLocalFeed;
    if (!launchUrl) {
      setScreenDetailsError('No external display bridge or shareable projector URL available yet.');
      showToast('No display available');
      return;
    }

    const features = targetScreen && typeof targetScreen.left === 'number'
      ? `left=${targetScreen.left},top=${targetScreen.top},width=${targetScreen.width},height=${targetScreen.height},menubar=no,toolbar=no,location=no,status=no`
      : `width=${window.screen.availWidth || 1920},height=${window.screen.availHeight || 1080},menubar=no,toolbar=no,location=no,status=no`;

    const w = window.open(launchUrl, 'LumenMapProjectorOutput', features);
    if (w) {
      projectorWindowRef.current = w;
      w.focus?.();
      // Do NOT mark connected here — status turns green only after the receiver window sends a live heartbeat!
      showToast('Projector opened');
    } else {
      showToast('Popup blocked');
    }
  }, [nativeDualScreenAvailable, projectorFeedUrl, showToast, wsRoomId]);

  const handleCancelWirelessScan = useCallback(() => {
    if (scanAbortRef.current) {
      scanAbortRef.current.abort();
      scanAbortRef.current = null;
    }
    if (nativeScanTimerRef.current !== null) {
      window.clearTimeout(nativeScanTimerRef.current);
      nativeScanTimerRef.current = null;
    }
    stopNativeWirelessScan();
    setWirelessScan((prev) => ({
      ...prev,
      status: prev.devices.length > 0 ? 'done' : 'idle',
      message: prev.devices.length > 0 ? prev.message : 'Scan cancelled.',
    }));
  }, []);

  const handleScanWirelessProjectors = useCallback(async () => {
    handleCancelWirelessScan();
    setWirelessScan({
      status: 'scanning',
      devices: [],
      message: 'Probing local network and nearby wireless displays…',
    });

    const mergedDevices = new Map<string, DiscoveredWirelessDevice>();
    const pushDevices = (items: DiscoveredWirelessDevice[]) => {
      items.forEach((d) => {
        const key = `${d.source}_${d.address ?? d.id}`;
        mergedDevices.set(key, d);
      });
    };

    const nativeStarted = startNativeWirelessScan();
    const isApk = isCapacitorNativeApp();
    const isDesk = isDesktopNativeApp();

    if ((isApk || isDesk) && !nativeStarted) {
      setWirelessScan({
        status: 'unavailable',
        devices: [],
        localNetworkReachable: false,
        scannedAt: Date.now(),
        message: isDesk
          ? 'Desktop discovery bridge is unavailable. Use Windows Cast (Win + K), HDMI, or Room Code relay below.'
          : 'Local discovery bridge is unavailable in this mobile WebView/APK. Use OS Screen Cast, USB-C HDMI, or Room Code relay below.',
      });
      return;
    }

    const startSafetyWatchdog = () => {
      if (nativeScanTimerRef.current !== null) window.clearTimeout(nativeScanTimerRef.current);
      nativeScanTimerRef.current = window.setTimeout(() => {
        nativeScanTimerRef.current = null;
        stopNativeWirelessScan();
        setWirelessScan((prev) => {
          if (prev.status !== 'scanning') return prev;
          return {
            ...prev,
            status: 'done',
            scannedAt: Date.now(),
            message:
              prev.devices.length > 0
                ? `Found ${prev.devices.length} nearby device${prev.devices.length === 1 ? '' : 's'}.`
                : 'No wireless displays responded before the scan timeout. Check Wi-Fi and firewall rules, or use OS Cast / HDMI.',
          };
        });
      }, 12000);
    };

    if ((isApk || isDesk) && nativeStarted) {
      setWirelessScan({
        status: 'scanning',
        devices: [],
        localNetworkReachable: true,
        message: isDesk
          ? 'Scanning local Wi-Fi (SSDP/DIAL & mDNS)…'
          : 'Scanning Android wireless displays and local mDNS devices…',
      });
      startSafetyWatchdog();
      return;
    }

    const controller = new AbortController();
    scanAbortRef.current = controller;
    const hardTimeoutId = window.setTimeout(() => {
      if (scanAbortRef.current === controller) {
        controller.abort();
        scanAbortRef.current = null;
        setWirelessScan({
          status: 'unavailable',
          devices: [],
          localNetworkReachable: false,
          scannedAt: Date.now(),
          message:
            'Discovery timed out. Use OS Screen Cast, USB-C HDMI, or enter a reachable Relay URL below.',
        });
      }
    }, 4500);

    let serverMessage = '';
    let localNetworkReachable: boolean | undefined;

    try {
      const resp = await fetch('/api/discover', {
        method: 'POST',
        signal: controller.signal,
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          devices?: DiscoveredWirelessDevice[];
          localNetworkReachable?: boolean;
          message?: string;
        };
        if (Array.isArray(data.devices)) {
          pushDevices(data.devices);
        }
        localNetworkReachable = data.localNetworkReachable;
        serverMessage = data.message || '';
      } else {
        serverMessage = nativeStarted
          ? 'Scanning via native wireless discovery.'
          : 'Local discovery server is unavailable in this environment. Use OS Screen Cast, HDMI, or Room Code relay.';
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      serverMessage = nativeStarted
        ? 'Scanning via native wireless discovery.'
        : 'Could not reach local discovery server. Use OS Screen Cast, HDMI, or enter a Relay URL below.';
    } finally {
      window.clearTimeout(hardTimeoutId);
      if (scanAbortRef.current === controller) scanAbortRef.current = null;
    }

    if (nativeStarted) {
      setWirelessScan((prev) => {
        pushDevices(prev.devices);
        const list = Array.from(mergedDevices.values());
        return {
          status: 'scanning',
          devices: list,
          localNetworkReachable: true,
          message: 'Scanning nearby wireless displays and local mDNS devices…',
        };
      });
      startSafetyWatchdog();
      return;
    }

    const list = Array.from(mergedDevices.values());
    setWirelessScan({
      status: list.length > 0 || localNetworkReachable !== undefined ? 'done' : 'unavailable',
      devices: list,
      localNetworkReachable,
      scannedAt: Date.now(),
      message:
        serverMessage ||
        (list.length > 0
          ? `Found ${list.length} nearby device${list.length === 1 ? '' : 's'}.`
          : 'No nearby wireless displays responded.'),
    });
  }, [handleCancelWirelessScan]);

  useEffect(() => {
    const unsubResults = subscribeNativeScanResults((devices) => {
      setWirelessScan((prev) => {
        const map = new Map<string, DiscoveredWirelessDevice>();
        devices.forEach((d) => map.set(`${d.source}_${d.address ?? d.id}`, d));
        const merged = Array.from(map.values());
        return {
          ...prev,
          devices: merged,
          localNetworkReachable: true,
          message:
            merged.length > 0
              ? `Found ${merged.length} nearby device${merged.length === 1 ? '' : 's'}.`
              : prev.message,
        };
      });
    });

    const unsubState = subscribeNativeScanState((state) => {
      if (state.status !== 'scanning' && nativeScanTimerRef.current !== null) {
        window.clearTimeout(nativeScanTimerRef.current);
        nativeScanTimerRef.current = null;
      }
      setWirelessScan((prev) => ({
        ...prev,
        status: state.status,
        scannedAt: state.status === 'scanning' ? prev.scannedAt : Date.now(),
        localNetworkReachable: state.localNetworkReachable ?? prev.localNetworkReachable,
        message: state.message ?? prev.message,
      }));
    });

    return () => {
      unsubResults();
      unsubState();
      if (scanAbortRef.current) scanAbortRef.current.abort();
      if (nativeScanTimerRef.current !== null) window.clearTimeout(nativeScanTimerRef.current);
      stopNativeWirelessScan();
    };
  }, []);

  const clearWsReconnectTimers = useCallback(() => {
    if (wsReconnectTimerRef.current !== null) {
      window.clearTimeout(wsReconnectTimerRef.current);
      wsReconnectTimerRef.current = null;
    }
    if (wsCountdownTimerRef.current !== null) {
      window.clearInterval(wsCountdownTimerRef.current);
      wsCountdownTimerRef.current = null;
    }
    setWsReconnectInfo(null);
  }, []);

  const handleDisconnectWsRelay = useCallback(() => {
    wsManualCloseRef.current = true;
    wsAttemptRef.current = 0;
    clearWsReconnectTimers();
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: 'DISCONNECT_RECEIVERS' }));
      } catch {
        // ignore
      }
    }
    if (ws) {
      try {
        ws.close(1000, 'Closed by user');
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    setWsReceivers([]);
    setWsStatus('disconnected');
    setWsError(null);
  }, [clearWsReconnectTimers]);

  const handleDisconnectProjector = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({ type: 'DISCONNECT_RECEIVERS' }));
      } catch {
        // ignore
      }
    }
    if (projectorWindowRef.current && !projectorWindowRef.current.closed) {
      try {
        projectorWindowRef.current.close();
      } catch {
        // ignore
      }
    }
    projectorWindowRef.current = null;
    if (syncChannelRef.current) {
      try {
        syncChannelRef.current.postMessage({ type: 'CONTROLLER_DISCONNECT' });
      } catch {
        // ignore
      }
    }
    setBroadcastReceivers([]);
    setWsReceivers([]);
    setPresentationActive(false);
    if (presentationConnRef.current?.terminate) {
      try { presentationConnRef.current.terminate(); } catch { /* ignore */ }
    }
    presentationConnRef.current = null;
    if (window.LumenMapAndroidBridge?.dismissProjector) {
      try { window.LumenMapAndroidBridge.dismissProjector(); } catch { /* ignore */ }
    }
    if (window.LumenMapDesktopBridge?.dismissProjector) {
      try { window.LumenMapDesktopBridge.dismissProjector(); } catch { /* ignore */ }
    }
    showToast('Disconnected');
  }, [showToast]);

  const handleRegenerateRoomId = useCallback(() => {
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    let id = '';
    for (let i = 0; i < 6; i++) {
      id += chars[Math.floor(Math.random() * chars.length)];
    }
    setWsRoomId(id);
    setWsReceivers([]);
  }, []);

  const connectWsRelay = useCallback((serverUrl: string, roomId: string) => {
    if (!isValidWsUrl(serverUrl)) {
      setWsStatus('error');
      setWsError('Enter a valid ws:// or wss:// WebSocket URL.');
      return;
    }
    if (!/^[a-zA-Z0-9_-]{6,32}$/.test(roomId)) {
      setWsStatus('error');
      setWsError('Room code must be 6–32 letters, numbers, dashes, or underscores.');
      return;
    }

    wsManualCloseRef.current = false;
    clearWsReconnectTimers();
    wsLastTargetRef.current = { serverUrl, roomId };

    if (wsRef.current) {
      try { wsRef.current.close(1000, 'Reconnecting'); } catch { /* ignore */ }
      wsRef.current = null;
    }

    setWsServerUrl(serverUrl);
    setWsRoomId(roomId);
    try {
      if (!IS_PROJECTOR_FEED_MODE) {
        localStorage.setItem('lumenmap_ws_relay_url_v1', serverUrl);
      }
    } catch {
      // ignore storage write error
    }
    setWsStatus('connecting');
    setWsError(null);

    const sendMediaChunks = async (ws: WebSocket, mediaRef: string) => {
      try {
        const resolved = await resolveMediaBlobForTransfer(mediaRef);
        if (!resolved || ws.readyState !== WebSocket.OPEN) return;
        const MAX_WIRELESS_MEDIA_BYTES = 28 * 1024 * 1024;
        if (resolved.blob.size > MAX_WIRELESS_MEDIA_BYTES) {
          showToast('Clip too large for Wi-Fi');
          return;
        }
        const buf = new Uint8Array(await resolved.blob.arrayBuffer());
        const CHUNK_BYTES = 48 * 1024;
        const totalChunks = Math.max(1, Math.ceil(buf.length / CHUNK_BYTES));
        for (let i = 0; i < totalChunks; i++) {
          if (ws.readyState !== WebSocket.OPEN) return;
          const slice = buf.subarray(i * CHUNK_BYTES, Math.min(buf.length, (i + 1) * CHUNK_BYTES));
          let bin = '';
          for (let j = 0; j < slice.length; j++) {
            bin += String.fromCharCode(slice[j]);
          }
          ws.send(
            JSON.stringify({
              type: 'MEDIA_CHUNK',
              mediaRef,
              mimeType: resolved.mimeType,
              chunkIndex: i,
              totalChunks,
              data: btoa(bin),
            }),
          );
          if (i % 4 === 3) {
            await new Promise((r) => window.setTimeout(r, 8));
          }
        }
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'MEDIA_COMPLETE',
              mediaRef,
              mimeType: resolved.mimeType,
              totalChunks,
            }),
          );
        }
      } catch {
        // ignore aborted wireless transfer
      }
    };

    try {
      const target = new URL(serverUrl);
      target.searchParams.set('room', roomId);
      target.searchParams.set('role', IS_PROJECTOR_FEED_MODE ? 'receiver' : 'controller');
      target.searchParams.set('name', IS_PROJECTOR_FEED_MODE ? 'Projector Display' : 'LumenMap Controller');

      const ws = new WebSocket(target.toString());
      wsRef.current = ws;

      ws.onopen = () => {
        if (wsRef.current !== ws) return;
        wsAttemptRef.current = 0;
        clearWsReconnectTimers();
        setWsStatus('connected');
        setWsError(null);
        if (!IS_PROJECTOR_FEED_MODE && syncPacketRef.current) {
          try {
            const syncProj = convertBlobUrlsToIdbRefsForSync(syncPacketRef.current.project);
            ws.send(
              JSON.stringify({
                type: 'STATE_UPDATE',
                payload: { ...syncPacketRef.current, project: syncProj },
              }),
            );
          } catch {
            // ignore
          }
        }
        if (IS_PROJECTOR_FEED_MODE) {
          try {
            ws.send(
              JSON.stringify({
                type: 'PROJECTOR_HELLO',
                name: document.title || 'Projector Display',
                screenId: RECEIVER_SCREEN_ID,
              }),
            );
            ws.send(JSON.stringify({ type: 'REQUEST_SYNC' }));
          } catch {
            // ignore
          }
        }
      };

      ws.onmessage = async (ev) => {
        let msg: {
          type?: string;
          action?: string;
          receivers?: Array<{ id: string; name: string; screenId?: string; connectedAt: string }>;
          payload?: LiveProjectorSyncPacket;
          frame?: SyncedAudioFrame;
          clocks?: Record<string, { anchorTimeSec: number; anchorEpochMs: number; syncNonce?: number }>;
          mediaRef?: string;
          mimeType?: string;
          chunkIndex?: number;
          totalChunks?: number;
          data?: string;
          [key: string]: unknown;
        };
        try {
          msg = JSON.parse(String(ev.data)) as typeof msg;
        } catch {
          return;
        }

        if (msg.type === 'ROOM_STATUS' && Array.isArray(msg.receivers)) {
          setWsReceivers(
            msg.receivers.map((r) => ({
              id: r.id,
              name: r.name,
              screenId: r.screenId,
              connectedAt: r.connectedAt,
              transport: 'websocket',
            })),
          );
        } else if (msg.type === 'REMOTE_ACTION' && !IS_PROJECTOR_FEED_MODE && !IS_REMOTE_CONTROL_MODE) {
          remoteActionHandlerRef.current(msg);
        } else if (msg.type === 'SYNC_REQUESTED' && !IS_PROJECTOR_FEED_MODE && syncPacketRef.current) {
          try {
            const syncProj = convertBlobUrlsToIdbRefsForSync(syncPacketRef.current.project);
            ws.send(
              JSON.stringify({
                type: 'STATE_UPDATE',
                payload: { ...syncPacketRef.current, project: syncProj },
              }),
            );
          } catch {
            // ignore
          }
        } else if (msg.type === 'MEDIA_REQUEST' && !IS_PROJECTOR_FEED_MODE && typeof msg.mediaRef === 'string') {
          void sendMediaChunks(ws, msg.mediaRef);
        } else if (msg.type === 'AUDIO_FRAME' && IS_PROJECTOR_FEED_MODE && msg.frame) {
          applyRemoteAudioFrame(msg.frame);
        } else if (msg.type === 'VIDEO_SYNC_CLOCK' && IS_PROJECTOR_FEED_MODE && msg.clocks) {
          remoteVideoClocksRef.current = { ...remoteVideoClocksRef.current, ...msg.clocks };
        } else if (
          msg.type === 'MEDIA_CHUNK' &&
          IS_PROJECTOR_FEED_MODE &&
          typeof msg.mediaRef === 'string' &&
          typeof msg.chunkIndex === 'number' &&
          typeof msg.totalChunks === 'number' &&
          typeof msg.data === 'string'
        ) {
          let entry = incomingMediaChunksRef.current.get(msg.mediaRef);
          if (!entry || entry.totalChunks !== msg.totalChunks) {
            entry = {
              mimeType: msg.mimeType || 'application/octet-stream',
              totalChunks: msg.totalChunks,
              parts: Array<string | null>(msg.totalChunks).fill(null),
            };
            incomingMediaChunksRef.current.set(msg.mediaRef, entry);
          }
          if (msg.chunkIndex >= 0 && msg.chunkIndex < entry.totalChunks) {
            entry.parts[msg.chunkIndex] = msg.data;
          }
        } else if (
          msg.type === 'MEDIA_COMPLETE' &&
          IS_PROJECTOR_FEED_MODE &&
          typeof msg.mediaRef === 'string'
        ) {
          const entry = incomingMediaChunksRef.current.get(msg.mediaRef);
          incomingMediaChunksRef.current.delete(msg.mediaRef);
          if (entry && entry.parts.every((p) => typeof p === 'string')) {
            try {
              const byteChunks: BlobPart[] = entry.parts.map((b64) => {
                const bin = atob(b64 as string);
                const arr = new Uint8Array(bin.length);
                for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
                return arr.buffer as ArrayBuffer;
              });
              const blob = new Blob(byteChunks, { type: entry.mimeType });
              const kind = entry.mimeType.startsWith('video/') ? 'video' : 'image';
              await cacheIncomingMediaBlob(msg.mediaRef, kind, blob);
              const { project: hydrated, changed } = await hydrateProjectMediaRefs(projectRef.current);
              if (changed) {
                projectRef.current = hydrated;
                setProject(hydrated);
              }
            } catch {
              // ignore corrupt remote media transfer
            }
          }
        } else if (msg.type === 'STATE_UPDATE' && IS_PROJECTOR_FEED_MODE && msg.payload) {
          setRemoteDisconnected(false);
          const pkt = msg.payload;
          if (pkt.project) {
            const merged = mergeOmittedHeavyMedia(normalizeProject(pkt.project), projectRef.current);
            const { project: hydrated } = await hydrateProjectMediaRefs(merged);
            projectRef.current = hydrated;
            setProject(hydrated);

            const missingRefs = new Set<string>();
            const checkRef = (s?: string) => {
              if (s && isIdbMediaRef(s) && !requestedMediaRefsRef.current.has(s)) {
                missingRefs.add(s);
              }
            };
            checkRef(hydrated.background?.photoDataUrl);
            checkRef(hydrated.background?.frozenFrameDataUrl);
            for (const sh of hydrated.shapes ?? []) {
              checkRef(sh.mediaDataUrl);
              checkRef(sh.depthMapDataUrl);
              checkRef(sh.videoDataUrl);
              checkRef(sh.sketchDataUrl);
            }
            missingRefs.forEach((ref) => {
              requestedMediaRefsRef.current.add(ref);
              try {
                ws.send(JSON.stringify({ type: 'MEDIA_REQUEST', mediaRef: ref }));
              } catch {
                // ignore
              }
            });
          }
          if (pkt.playlistSettings) setPlaylistSettings(pkt.playlistSettings);
          if (pkt.audioSettings) setAudioSettings(pkt.audioSettings);
          if (typeof pkt.bpm === 'number') setBpm(pkt.bpm);
          if (Array.isArray(pkt.lfoChannels)) setLfoChannels(pkt.lfoChannels);
          if (typeof pkt.sceneFadeOpacity === 'number') setSceneFadeOpacity(pkt.sceneFadeOpacity);
        } else if (msg.type === 'DISCONNECTED_BY_CONTROLLER' && IS_PROJECTOR_FEED_MODE) {
          wsManualCloseRef.current = true;
          clearWsReconnectTimers();
          setRemoteDisconnected(true);
          showToast('Disconnected');
        }
      };

      ws.onerror = () => {
        if (wsRef.current !== ws) return;
        setWsStatus('error');
        setWsError('Could not reach the WebSocket relay server.');
      };

      ws.onclose = () => {
        if (wsRef.current !== ws) return;
        wsRef.current = null;
        setWsReceivers([]);
        setWsStatus((prev) => (prev === 'error' ? 'error' : 'disconnected'));

        if (!wsManualCloseRef.current && wsLastTargetRef.current && wsAttemptRef.current < 5) {
          const nextAttempt = wsAttemptRef.current + 1;
          wsAttemptRef.current = nextAttempt;
          const delaySec = Math.min(16, 2 * nextAttempt);
          let remaining = delaySec;
          setWsReconnectInfo({ attempting: true, attempt: nextAttempt, nextRetrySec: remaining });
          wsCountdownTimerRef.current = window.setInterval(() => {
            remaining = Math.max(0, remaining - 1);
            setWsReconnectInfo({ attempting: true, attempt: nextAttempt, nextRetrySec: remaining });
          }, 1000);
          wsReconnectTimerRef.current = window.setTimeout(() => {
            if (wsCountdownTimerRef.current !== null) {
              window.clearInterval(wsCountdownTimerRef.current);
              wsCountdownTimerRef.current = null;
            }
            const last = wsLastTargetRef.current;
            if (!wsManualCloseRef.current && last) {
              connectWsRelay(last.serverUrl, last.roomId);
            }
          }, delaySec * 1000);
        }
      };
    } catch {
      setWsStatus('error');
      setWsError('Failed to open WebSocket connection.');
    }
  }, [clearWsReconnectTimers, showToast]);

  // Global online/offline awareness
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Clean up WebSocket on unmount; receiver connects only when a valid relay URL is configured
  useEffect(() => {
    if (IS_PROJECTOR_FEED_MODE) {
      const params = new URLSearchParams(window.location.search);
      const room = params.get('room');
      const customServer = params.get('server') || (import.meta.env.VITE_RELAY_URL ?? '').trim();
      if (room && /^[a-zA-Z0-9_-]{4,32}$/.test(room) && customServer && isValidWsUrl(customServer)) {
        connectWsRelay(customServer, room);
      }
    }
    return () => {
      wsManualCloseRef.current = true;
      clearWsReconnectTimers();
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
      if (wsRef.current) {
        try { wsRef.current.close(1000, 'Unmount'); } catch { /* ignore */ }
        wsRef.current = null;
      }
    };
  }, [clearWsReconnectTimers, connectWsRelay]);

  // Screen Wake Lock while presenting or streaming to a live projector
  useEffect(() => {
    let wakeLockSentinel: { release?: () => Promise<void> } | null = null;
    const requestWakeLock = async () => {
      try {
        if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
          wakeLockSentinel = await (navigator as unknown as {
            wakeLock: { request: (t: string) => Promise<{ release?: () => Promise<void> }> };
          }).wakeLock.request('screen');
        }
      } catch {
        // ignore
      }
    };
    if (IS_PROJECTOR_FEED_MODE || isPresenting || projectorConnected) {
      requestWakeLock();
    }
    return () => {
      if (wakeLockSentinel?.release) {
        wakeLockSentinel.release().catch(() => {});
      }
    };
  }, [isPresenting, projectorConnected]);

  const presentationSupported =
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    !isCapacitorNativeApp() &&
    typeof (window as unknown as { PresentationRequest?: unknown }).PresentationRequest === 'function' &&
    'presentation' in navigator;

  const wirelessScanSupported = isNativeWirelessScanAvailable() || !isCapacitorNativeApp();

  // Live Multi-Window / External Projector Sync (BroadcastChannel heartbeat + localStorage + Presentation API + Native Android Bridge)
  const syncPacketRef = useRef<LiveProjectorSyncPacket | null>(null);
  syncPacketRef.current = {
    project,
    playlistSettings,
    audioSettings,
    bpm,
    lfoChannels,
    sceneFadeOpacity,
  };

  useEffect(() => {
    const applyPacket = (pkt: LiveProjectorSyncPacket) => {
      setRemoteDisconnected(false);
      if (pkt.project) {
        const merged = mergeOmittedHeavyMedia(normalizeProject(pkt.project), projectRef.current);
        projectRef.current = merged;
        setProject(merged);
        void hydrateProjectMediaRefs(merged).then(({ project: hydrated, changed }) => {
          if (changed) {
            projectRef.current = hydrated;
            setProject(hydrated);
          }
        });
      }
      if (pkt.playlistSettings) setPlaylistSettings(pkt.playlistSettings);
      if (pkt.audioSettings) setAudioSettings(pkt.audioSettings);
      if (typeof pkt.bpm === 'number') setBpm(pkt.bpm);
      if (Array.isArray(pkt.lfoChannels)) setLfoChannels(pkt.lfoChannels);
      if (typeof pkt.sceneFadeOpacity === 'number') setSceneFadeOpacity(pkt.sceneFadeOpacity);
    };

    if (IS_PROJECTOR_FEED_MODE) {
      const unsubscribeNativeState = subscribeNativeProjectorState((rawJson) => {
        try {
          applyPacket(JSON.parse(rawJson) as LiveProjectorSyncPacket);
        } catch {
          // ignore malformed native payload
        }
      });
      const unsubscribeNativeAudio = subscribeNativeAudioFrames((frame) => {
        applyRemoteAudioFrame(frame);
      });

      const presNav = navigator as unknown as {
        presentation?: {
          receiver?: {
            connectionList?: Promise<{
              connections: Array<{ addEventListener?: (t: string, cb: (ev: { data?: string }) => void) => void }>;
              addEventListener?: (t: string, cb: (ev: { connection?: { addEventListener?: (t: string, cb: (ev: { data?: string }) => void) => void } }) => void) => void;
            }>;
          };
        };
      };
      presNav.presentation?.receiver?.connectionList
        ?.then((list) => {
          const hookConn = (conn: { addEventListener?: (t: string, cb: (ev: { data?: string }) => void) => void }) => {
            conn.addEventListener?.('message', (ev) => {
              try {
                if (typeof ev.data === 'string') {
                  const parsed = JSON.parse(ev.data) as {
                    type?: string;
                    payload?: LiveProjectorSyncPacket;
                    frame?: SyncedAudioFrame;
                    clocks?: Record<string, { anchorTimeSec: number; anchorEpochMs: number; syncNonce?: number }>;
                  };
                  if (parsed.type === 'STATE_UPDATE' && parsed.payload) applyPacket(parsed.payload);
                  else if (parsed.type === 'AUDIO_FRAME' && parsed.frame) applyRemoteAudioFrame(parsed.frame);
                  else if (parsed.type === 'VIDEO_SYNC_CLOCK' && parsed.clocks) {
                    remoteVideoClocksRef.current = { ...remoteVideoClocksRef.current, ...parsed.clocks };
                  }
                }
              } catch {
                // ignore
              }
            });
          };
          list.connections.forEach(hookConn);
          list.addEventListener?.('connectionavailable', (ev) => {
            if (ev.connection) hookConn(ev.connection);
          });
        })
        .catch(() => {});

      return () => {
        unsubscribeNativeState();
        unsubscribeNativeAudio();
      };
    }

    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(LIVE_SYNC_CHANNEL);
    syncChannelRef.current = ch;
    const activeMap = new Map<string, { info: LiveReceiverInfo; lastSeen: number }>();

    const flushReceivers = () => {
      setBroadcastReceivers(Array.from(activeMap.values()).map((entry) => entry.info));
    };

    ch.onmessage = (ev) => {
      const msg = ev.data as { type?: string; id?: string; name?: string; [key: string]: unknown };
      if (msg?.type === 'REMOTE_ACTION' && !IS_PROJECTOR_FEED_MODE && !IS_REMOTE_CONTROL_MODE) {
        remoteActionHandlerRef.current(msg);
        return;
      }
      const id = typeof msg?.id === 'string' && msg.id.length > 0 ? msg.id : null;
      if ((msg?.type === 'PROJECTOR_HELLO' || msg?.type === 'REQUEST_SYNC' || msg?.type === 'PROJECTOR_PONG') && id) {
        const existing = activeMap.get(id);
        activeMap.set(id, {
          lastSeen: Date.now(),
          info: existing?.info ?? {
            id,
            screenId: id,
            name: typeof msg.name === 'string' && msg.name.trim() ? msg.name.trim().slice(0, 64) : 'Projector Window',
            transport: 'broadcast',
            connectedAt: new Date().toISOString(),
          },
        });
        flushReceivers();
        if ((msg.type === 'PROJECTOR_HELLO' || msg.type === 'REQUEST_SYNC') && syncPacketRef.current) {
          try {
            ch.postMessage({ type: 'STATE_UPDATE', payload: syncPacketRef.current });
          } catch {
            // ignore
          }
        }
      } else if (msg?.type === 'PROJECTOR_BYE' && id) {
        if (activeMap.delete(id)) flushReceivers();
      }
    };

    // Prune stale receivers automatically if a tab/window crashes without firing beforeunload
    const pruneTimer = window.setInterval(() => {
      const now = Date.now();
      let changed = false;
      activeMap.forEach((entry, key) => {
        if (now - entry.lastSeen > 9000) {
          activeMap.delete(key);
          changed = true;
        }
      });
      if (changed) flushReceivers();
    }, 3000);

    return () => {
      window.clearInterval(pruneTimer);
      ch.close();
      syncChannelRef.current = null;
    };
  }, []);

  // Throttled, media-light live projector broadcast (~40 Hz trailing edge during drags)
  const lastSyncSentAtRef = useRef<number>(0);
  const syncThrottleTimerRef = useRef<number>(0);
  const syncStorageTimerRef = useRef<number>(0);
  const lastSyncedMediaSigRef = useRef<string>('');

  useEffect(() => {
    if (IS_PROJECTOR_FEED_MODE || IS_REMOTE_CONTROL_MODE) return;
    const rawPkt: LiveProjectorSyncPacket = {
      project,
      playlistSettings,
      audioSettings,
      bpm,
      lfoChannels,
      sceneFadeOpacity,
    };

    const dispatchSync = () => {
      const curPkt = syncPacketRef.current ?? rawPkt;
      const syncProjBase = convertBlobUrlsToIdbRefsForSync(curPkt.project);
      const syncProj =
        renderedFullProjectorForSyncRef.current
          ? {
              ...syncProjBase,
              shapes: [renderedFullProjectorForSyncRef.current, ...syncProjBase.shapes],
            }
          : syncProjBase;
      const mediaSig = computeProjectMediaSignature(syncProj);
      const includeHeavy = mediaSig !== lastSyncedMediaSigRef.current;
      if (includeHeavy) lastSyncedMediaSigRef.current = mediaSig;

      const lightPkt: LiveProjectorSyncPacket = {
        ...curPkt,
        sceneFadeOpacity: Math.max(curPkt.sceneFadeOpacity, timelineFadeBlackRef.current),
        project: stripHeavyMediaForSync(syncProj, includeHeavy),
      };

      lastSyncSentAtRef.current = performance.now();
      try {
        syncChannelRef.current?.postMessage({ type: 'STATE_UPDATE', payload: lightPkt });
      } catch {
        // ignore clone errors
      }
      try {
        if (presentationConnRef.current?.send) {
          presentationConnRef.current.send(JSON.stringify({ type: 'STATE_UPDATE', payload: lightPkt }));
        }
      } catch {
        // ignore closed presentation socket
      }
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(JSON.stringify({ type: 'STATE_UPDATE', payload: lightPkt }));
        } catch {
          // ignore closed WebSocket
        }
      }
      if (nativeDisplay?.connected) {
        sendNativeProjectorState(lightPkt);
      }
    };

    const SYNC_THROTTLE_MS = 25;
    const elapsed = performance.now() - lastSyncSentAtRef.current;
    window.clearTimeout(syncThrottleTimerRef.current);
    if (elapsed >= SYNC_THROTTLE_MS) {
      dispatchSync();
    } else {
      syncThrottleTimerRef.current = window.setTimeout(dispatchSync, SYNC_THROTTLE_MS - elapsed);
    }

    window.clearTimeout(syncStorageTimerRef.current);
    syncStorageTimerRef.current = window.setTimeout(() => {
      try {
        const curPkt = syncPacketRef.current ?? rawPkt;
        const syncProj = convertBlobUrlsToIdbRefsForSync(curPkt.project);
        const lightStoragePkt: LiveProjectorSyncPacket = {
          ...curPkt,
          project: stripHeavyMediaForSync(syncProj, false),
        };
        localStorage.setItem(LIVE_SYNC_STORAGE_KEY, JSON.stringify(lightStoragePkt));
        if (wsRoomId) {
          localStorage.setItem(getRoomSnapshotKey(wsRoomId), JSON.stringify(lightStoragePkt));
        }
      } catch {
        // ignore storage quota overflow
      }
    }, 150);

    return () => {
      window.clearTimeout(syncThrottleTimerRef.current);
      window.clearTimeout(syncStorageTimerRef.current);
    };
  }, [audioSettings, bpm, lfoChannels, mediaSyncVersion, nativeDisplay?.connected, playlistSettings, project, sceneFadeOpacity, wsRoomId]);

  // 30 Hz live Audio Envelope & periodic Video Timecode Clock sync to external projectors
  const hasConnectedProjector =
    Boolean(nativeDisplay?.connected) ||
    broadcastReceivers.length > 0 ||
    wsReceivers.length > 0 ||
    presentationActive;

  useEffect(() => {
    if (IS_PROJECTOR_FEED_MODE || !hasConnectedProjector) return;

    const broadcastAudioFrame = (frame: SyncedAudioFrame) => {
      if (nativeDisplay?.connected) {
        sendNativeAudioFrame(frame);
      }
      try {
        syncChannelRef.current?.postMessage({ type: 'AUDIO_FRAME', frame });
      } catch {
        // ignore
      }
      try {
        if (presentationConnRef.current?.send) {
          presentationConnRef.current.send(JSON.stringify({ type: 'AUDIO_FRAME', frame }));
        }
      } catch {
        // ignore
      }
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(JSON.stringify({ type: 'AUDIO_FRAME', frame }));
        } catch {
          // ignore
        }
      }
    };

    if (!audio.active || !audioSettings.enabled) {
      broadcastAudioFrame({
        bass: 0,
        mid: 0,
        treble: 0,
        energy: 0,
        beat: false,
        isActive: false,
        ts: Date.now(),
      });
      return;
    }

    const timer = window.setInterval(() => {
      const lv = audio.levelsRef.current;
      const frame: SyncedAudioFrame = {
        bass: +lv.bass.toFixed(4),
        mid: +lv.mid.toFixed(4),
        treble: +lv.treble.toFixed(4),
        energy: +lv.energy.toFixed(4),
        beat: Boolean(lv.beat),
        isActive: Boolean(lv.isActive),
        spectrum: lv.spectrum ? Array.from(lv.spectrum) : undefined,
        waveform: lv.waveform ? Array.from(lv.waveform) : undefined,
        ts: Date.now(),
      };
      broadcastAudioFrame(frame);
    }, 33);
    return () => window.clearInterval(timer);
  }, [
    audio.active,
    audio.levelsRef,
    audioSettings.enabled,
    hasConnectedProjector,
    nativeDisplay?.connected,
  ]);

  useEffect(() => {
    if (IS_PROJECTOR_FEED_MODE || !hasConnectedProjector) return;
    const hasVideoShapes = project.shapes.some((s) => s.visualSource === 'video' && s.videoDataUrl);
    if (!hasVideoShapes) return;

    const timer = window.setInterval(() => {
      const now = Date.now();
      const clocks: Record<string, { anchorTimeSec: number; anchorEpochMs: number }> = {};
      let count = 0;
      for (const sh of projectRef.current.shapes) {
        if (sh.visualSource === 'video') {
          const t = controllerVideoClocksRef.current[sh.id];
          if (typeof t === 'number' && Number.isFinite(t)) {
            clocks[sh.id] = { anchorTimeSec: t, anchorEpochMs: now };
            count += 1;
          }
        }
      }
      if (count === 0) return;
      try {
        syncChannelRef.current?.postMessage({ type: 'VIDEO_SYNC_CLOCK', clocks });
      } catch {
        // ignore
      }
      try {
        if (presentationConnRef.current?.send) {
          presentationConnRef.current.send(JSON.stringify({ type: 'VIDEO_SYNC_CLOCK', clocks }));
        }
      } catch {
        // ignore
      }
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(JSON.stringify({ type: 'VIDEO_SYNC_CLOCK', clocks }));
        } catch {
          // ignore
        }
      }
    }, 1400);
    return () => window.clearInterval(timer);
  }, [hasConnectedProjector, project.shapes]);

  useEffect(() => {
    if (!IS_PROJECTOR_FEED_MODE) return;
    const onFs = () => setProjectorFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const handleStartPresentationCast = useCallback(async () => {
    const PresReq = (window as unknown as {
      PresentationRequest?: new (urls: string[]) => {
        start: () => Promise<{
          send?: (data: string) => void;
          close?: () => void;
          terminate?: () => void;
          addEventListener?: (t: string, cb: (ev?: unknown) => void) => void;
        }>;
      };
    }).PresentationRequest;
    if (!PresReq) {
      showToast('Cast unsupported');
      return;
    }
    if (presentationConnRef.current) {
      try {
        presentationConnRef.current.terminate?.();
        presentationConnRef.current.close?.();
      } catch {
        // ignore
      }
      presentationConnRef.current = null;
    }
    if (!projectorFeedUrl) {
      showToast('Configure a relay URL first');
      return;
    }
    try {
      const req = new PresReq([projectorFeedUrl]);
      const conn = await req.start();
      presentationConnRef.current = conn;
      setPresentationActive(true);
      const sendNow = () => {
        if (syncPacketRef.current && conn.send) {
          try {
            conn.send(JSON.stringify({ type: 'STATE_UPDATE', payload: syncPacketRef.current }));
          } catch {
            // ignore
          }
        }
      };
      conn.addEventListener?.('connect', sendNow);
      conn.addEventListener?.('close', () => {
        setPresentationActive(false);
        if (presentationConnRef.current === conn) presentationConnRef.current = null;
      });
      conn.addEventListener?.('terminate', () => {
        setPresentationActive(false);
        if (presentationConnRef.current === conn) presentationConnRef.current = null;
      });
      sendNow();
      showToast('Cast connected');
    } catch {
      showToast('No cast selected');
    }
  }, [projectorFeedUrl, showToast]);

  const handleCopyProjectorUrl = useCallback((overrideUrl?: string) => {
    const target = overrideUrl ?? projectorFeedUrl;
    navigator.clipboard?.writeText(target).then(
      () => showToast('Link copied'),
      () => showToast('Copy failed'),
    );
  }, [projectorFeedUrl, showToast]);

  const commitProject = useCallback(
    (updater: (prev: ProjectData) => ProjectData, recordHistory = true) => {
      const prev = projectRef.current;
      const updated = updater(prev);
      const curSceneId = updated.activeSceneId ?? updated.scenes?.[0]?.id ?? 'scene_1';
      const syncedScenes = (updated.scenes ?? [{ id: curSceneId, name: 'Scene 1', shapes: updated.shapes }]).map(
        (sc) => (sc.id === curSceneId ? { ...sc, shapes: updated.shapes } : sc),
      );
      const next: ProjectData = {
        ...updated,
        scenes: syncedScenes,
        updatedAt: new Date().toISOString(),
      };
      projectRef.current = next;
      setProject(next);
      if (recordHistory) {
        const histLimit = clampFinite(next.settings?.undoLimit ?? MAX_HISTORY, 5, 100, MAX_HISTORY);
        const nextPast = [...pastRef.current.slice(-histLimit + 1), prev];
        pastRef.current = nextPast;
        futureRef.current = [];
        setPast(nextPast);
        setFuture([]);
      }
    },
    [],
  );

  const handleUpdateSettings = useCallback(
    (patch: Partial<StudioSettings>) => {
      commitProject((prev) => {
        const nextSettings = { ...DEFAULT_STUDIO_SETTINGS, ...(prev.settings ?? {}), ...patch };
        let nextProjector = prev.projector;
        if (patch.outputAspectPreset) {
          const preset = patch.outputAspectPreset;
          const ar =
            preset === '16:9'
              ? 16 / 9
              : preset === '16:10'
                ? 1.6
                : preset === '4:3'
                  ? 4 / 3
                  : preset === 'native'
                    ? +(window.innerWidth / Math.max(window.innerHeight, 1)).toFixed(3)
                    : prev.projector.aspectRatio;
          nextProjector = { ...prev.projector, aspectRatio: +ar.toFixed(3) };
        }
        return {
          ...prev,
          projector: nextProjector,
          settings: nextSettings,
        };
      }, false);
    },
    [commitProject],
  );

  const handleSetSecondaryOrientation = useCallback(
    (nextOrient: SecondaryDisplayOrientation) => {
      if (nextOrient === 'auto') {
        handleUpdateSettings({
          secondaryOrientation: 'auto',
          secondaryProjectorPosition: 'auto',
          splitPreviewOrientation: undefined,
        });
        showToast('Display: Auto');
      } else if (nextOrient === 'landscape') {
        const nextPos: SecondaryProjectorPosition =
          secondaryProjectorPosition === 'left' ? 'left' : 'right';
        handleUpdateSettings({
          secondaryOrientation: 'landscape',
          secondaryProjectorPosition: nextPos,
          splitPreviewOrientation: 'side_by_side',
        });
        showToast(
          nextPos === 'left'
            ? 'Projector Left'
            : 'Projector Right',
        );
      } else {
        const nextPos: SecondaryProjectorPosition =
          secondaryProjectorPosition === 'bottom' ? 'bottom' : 'top';
        handleUpdateSettings({
          secondaryOrientation: 'portrait',
          secondaryProjectorPosition: nextPos,
          splitPreviewOrientation: 'stacked',
        });
        showToast(
          nextPos === 'bottom'
            ? 'Projector Bottom'
            : 'Projector Top',
        );
      }
    },
    [handleUpdateSettings, secondaryProjectorPosition, showToast],
  );

  const handleSetSecondaryPosition = useCallback(
    (pos: SecondaryProjectorPosition) => {
      const nextOrient: SecondaryDisplayOrientation =
        pos === 'left' || pos === 'right'
          ? 'landscape'
          : pos === 'top' || pos === 'bottom'
            ? 'portrait'
            : 'auto';
      const nextSplitOrient =
        pos === 'left' || pos === 'right'
          ? 'side_by_side'
          : pos === 'top' || pos === 'bottom'
            ? 'stacked'
            : undefined;
      handleUpdateSettings({
        secondaryProjectorPosition: pos,
        secondaryOrientation: nextOrient,
        splitPreviewOrientation: nextSplitOrient,
      });
      const label =
        pos === 'right'
          ? 'Editor Left · Projector Right'
          : pos === 'left'
            ? 'Projector Left · Editor Right'
            : pos === 'top'
              ? 'Projector Top · Editor Bottom'
              : pos === 'bottom'
                ? 'Editor Top · Projector Bottom'
                : 'Auto';
      showToast(`Display: ${label}`);
    },
    [handleUpdateSettings, showToast],
  );

  const handleCycleMappingStyle = useCallback(() => {
    const order: MappingStyle[] = ['corner_pin', 'grid', 'freeform'];
    const idx = order.indexOf(mappingStyle);
    const next = order[(idx + 1) % order.length];
    commitProject((prev) => ({ ...prev, mappingStyle: next }), false);
    showToast(next === 'corner_pin' ? 'Corner Pin' : next === 'grid' ? 'Grid Snap' : 'Freeform');
  }, [commitProject, mappingStyle, showToast]);

  // Multi-Scene Switcher with smooth crossfade & optional beat-synced cue quantization
  const executeSceneSwitch = useCallback(
    (id: string) => {
      const doSwitch = () => {
        const prev = projectRef.current;
        const target = (prev.scenes ?? []).find((s) => s.id === id);
        if (target) {
          const next: ProjectData = {
            ...prev,
            activeSceneId: id,
            shapes: target.shapes.map((s) => ({ ...s })),
          };
          projectRef.current = next;
          setProject(next);
        }
        setSelectedShapeId(null);
        setMultiSelectedIds([]);
      };
      const fadeMs = playlistSettings.crossfadeMs;
      if (fadeMs > 50 && !settings.disableAppAnimations) {
        window.clearTimeout(fadeTimerRef.current);
        setSceneFadeOpacity(1);
        fadeTimerRef.current = window.setTimeout(() => {
          doSwitch();
          setSceneFadeOpacity(0);
        }, Math.round(fadeMs * 0.45));
      } else {
        doSwitch();
      }
      showToast(scenes.find((s) => s.id === id)?.name ?? 'Scene');
    },
    [playlistSettings.crossfadeMs, scenes, settings.disableAppAnimations, showToast],
  );

  const handleSelectScene = useCallback(
    (id: string) => {
      if (id === activeSceneId) {
        if (queuedSceneId) {
          window.clearTimeout(beatTimerRef.current);
          setQueuedSceneId(null);
          showToast('Queue canceled');
        }
        return;
      }
      if (beatSyncInterval > 0 && scenes.length > 1 && !settings.disableAppAnimations) {
        if (queuedSceneId === id) {
          window.clearTimeout(beatTimerRef.current);
          setQueuedSceneId(null);
          showToast('Queue canceled');
          return;
        }
        window.clearTimeout(beatTimerRef.current);
        const beatMs = (60 / Math.max(40, Math.min(240, bpm))) * 1000;
        const intervalMs = beatMs * beatSyncInterval;
        const waitMs = Math.max(60, Math.round(intervalMs - (Date.now() % intervalMs)));
        setQueuedSceneId(id);
        showToast('Queued');
        beatTimerRef.current = window.setTimeout(() => {
          setQueuedSceneId(null);
          executeSceneSwitch(id);
        }, waitMs);
        return;
      }
      executeSceneSwitch(id);
    },
    [activeSceneId, beatSyncInterval, bpm, executeSceneSwitch, queuedSceneId, scenes.length, settings.disableAppAnimations, showToast],
  );

  // Auto-Advance Show Playlist Loop
  useEffect(() => {
    if (!playlistSettings.autoAdvance || scenes.length < 2) return;
    const timer = window.setInterval(() => {
      const idx = scenes.findIndex((s) => s.id === activeSceneId);
      const nextScene = scenes[(idx + 1) % scenes.length];
      if (nextScene) handleSelectScene(nextScene.id);
    }, Math.max(3, playlistSettings.intervalSec) * 1000);
    return () => window.clearInterval(timer);
  }, [activeSceneId, handleSelectScene, playlistSettings.autoAdvance, playlistSettings.intervalSec, scenes]);

  const handleAddScene = useCallback(() => {
    let createdName = 'Scene';
    commitProject((prev) => {
      const curList = prev.scenes ?? [{ id: 'scene_1', name: 'Scene 1', shapes: prev.shapes }];
      const usedNames = new Set(curList.map((s) => s.name));
      let nextIdx = curList.length + 1;
      while (usedNames.has(`Scene ${nextIdx}`)) nextIdx++;
      createdName = `Scene ${nextIdx}`;
      const newId = `scene_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const clonedShapes = prev.shapes.map((s) => ({ ...s }));
      return {
        ...prev,
        activeSceneId: newId,
        shapes: clonedShapes,
        scenes: [...curList, { id: newId, name: createdName, shapes: clonedShapes }],
      };
    }, true);
    setSelectedShapeId(null);
    setMultiSelectedIds([]);
    showToast(`Added ${createdName}`);
  }, [commitProject, showToast]);

  // --- Independent Play-Mode Visual Slots (Video 1: Full Projector + multi-shape + All/Clear) ---
  const activeSceneObj = useMemo(
    () => scenes.find((s) => s.id === activeSceneId) ?? scenes[0] ?? null,
    [activeSceneId, scenes],
  );

  const activeSceneVisualSlots = useMemo(
    () => resolveSceneVisualSlots(project.shapes, activeSceneObj?.visualSlots),
    [activeSceneObj?.visualSlots, project.shapes],
  );

  useEffect(() => {
    if (activeSceneVisualSlots.length === 0) {
      if (activeVisualSlotId !== null) setActiveVisualSlotId(null);
      return;
    }
    if (!activeVisualSlotId || !activeSceneVisualSlots.some((s) => s.id === activeVisualSlotId)) {
      setActiveVisualSlotId(activeSceneVisualSlots[0].id);
    }
  }, [activeSceneVisualSlots, activeVisualSlotId]);

  const updateActiveSceneVisualSlots = useCallback(
    (updater: (slots: SceneVisualSlot[], shapes: MappedShape[]) => SceneVisualSlot[], recordHistory = true) => {
      commitProject((prev) => {
        const curScenes = prev.scenes ?? [{ id: prev.activeSceneId ?? 'scene_1', name: 'Scene 1', shapes: prev.shapes }];
        const targetSceneId = prev.activeSceneId ?? curScenes[0].id;
        const targetScene = curScenes.find((sc) => sc.id === targetSceneId) ?? curScenes[0];
        const baseSlots = resolveSceneVisualSlots(prev.shapes, targetScene.visualSlots);
        const nextSlots = updater(baseSlots, prev.shapes).map((sl, idx) => ({ ...sl, order: idx }));

        // Project assigned visual slots onto shapes cleanly (highest order wins per shape)
        let nextShapes = prev.shapes;
        const sortedActive = [...nextSlots].filter((s) => !s.hidden).sort((a, b) => a.order - b.order);
        const assignedMap = new Map<string, SceneVisualSlot>();
        for (const sl of sortedActive) {
          for (const sid of sl.shapeIds) assignedMap.set(sid, sl);
        }
        nextShapes = prev.shapes.map((sh) => {
          const slot = assignedMap.get(sh.id);
          if (!slot) return sh;
          return applyVisualSlotToShape(sh, slot);
        });

        const nextScenes = curScenes.map((sc) =>
          sc.id === targetScene.id ? { ...sc, shapes: nextShapes, visualSlots: nextSlots } : sc,
        );
        return {
          ...prev,
          shapes: nextShapes,
          scenes: nextScenes,
        };
      }, recordHistory);
    },
    [commitProject],
  );

  const handleAddVisualSlot = useCallback(() => {
    const newSlot = createEmptyVisualSlot(
      activeSceneVisualSlots.length,
      'tunnel_vortex',
      '#8B7CF6',
      '#22D3EE',
      `Visual ${activeSceneVisualSlots.length + 1}`,
    );
    updateActiveSceneVisualSlots((slots) => [...slots, newSlot], true);
    setActiveVisualSlotId(newSlot.id);
    setVisualModalOpen(true);
  }, [activeSceneVisualSlots.length, updateActiveSceneVisualSlots]);

  const handleToggleVisualSlotFullProjector = useCallback(
    (slotId: string) => {
      updateActiveSceneVisualSlots(
        (slots) =>
          slots.map((sl) =>
            sl.id === slotId ? { ...sl, fullProjector: !sl.fullProjector } : sl,
          ),
        true,
      );
    },
    [updateActiveSceneVisualSlots],
  );

  const handleToggleVisualSlotShape = useCallback(
    (slotId: string, shapeId: string) => {
      updateActiveSceneVisualSlots(
        (slots) =>
          slots.map((sl) => {
            if (sl.id !== slotId) return sl;
            const has = sl.shapeIds.includes(shapeId);
            return {
              ...sl,
              shapeIds: has
                ? sl.shapeIds.filter((id) => id !== shapeId)
                : [...sl.shapeIds, shapeId],
            };
          }),
        true,
      );
    },
    [updateActiveSceneVisualSlots],
  );

  const handleAssignVisualSlotAll = useCallback(
    (slotId: string) => {
      updateActiveSceneVisualSlots(
        (slots, shapes) =>
          slots.map((sl) =>
            sl.id === slotId ? { ...sl, shapeIds: shapes.map((s) => s.id) } : sl,
          ),
        true,
      );
    },
    [updateActiveSceneVisualSlots],
  );

  const handleClearVisualSlot = useCallback(
    (slotId: string) => {
      updateActiveSceneVisualSlots(
        (slots) =>
          slots.map((sl) =>
            sl.id === slotId ? { ...sl, fullProjector: false, shapeIds: [] } : sl,
          ),
        true,
      );
    },
    [updateActiveSceneVisualSlots],
  );

  const handleDuplicateVisualSlot = useCallback(
    (slotId: string) => {
      let clonedId: string | null = null;
      updateActiveSceneVisualSlots((slots) => {
        const src = slots.find((s) => s.id === slotId);
        if (!src) return slots;
        const clone: SceneVisualSlot = {
          ...src,
          id: `vslot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: `${src.name} Copy`,
          shapeIds: [],
          fullProjector: false,
        };
        clonedId = clone.id;
        return [...slots, clone];
      }, true);
      if (clonedId) setActiveVisualSlotId(clonedId);
    },
    [updateActiveSceneVisualSlots],
  );

  const handleDeleteVisualSlot = useCallback(
    (slotId: string) => {
      updateActiveSceneVisualSlots(
        (slots) => slots.filter((s) => s.id !== slotId),
        true,
      );
    },
    [updateActiveSceneVisualSlots],
  );

  const handleToggleVisualSlotHidden = useCallback(
    (slotId: string) => {
      updateActiveSceneVisualSlots(
        (slots) => slots.map((s) => (s.id === slotId ? { ...s, hidden: !s.hidden } : s)),
        true,
      );
    },
    [updateActiveSceneVisualSlots],
  );

  const handleReorderVisualSlot = useCallback(
    (slotId: string, dir: 'up' | 'down') => {
      updateActiveSceneVisualSlots((slots) => {
        const idx = slots.findIndex((s) => s.id === slotId);
        if (idx < 0) return slots;
        const target = dir === 'up' ? idx + 1 : idx - 1;
        if (target < 0 || target >= slots.length) return slots;
        const next = [...slots];
        const [item] = next.splice(idx, 1);
        next.splice(target, 0, item);
        return next;
      }, true);
    },
    [updateActiveSceneVisualSlots],
  );

  // --- Pro Multi-Track Timeline Playback, Audio Sync & Live Overrides ---
  useEffect(() => {
    if (project.timelineSequence && project.timelineSequence.cues.length > 0 && timelineSequence.cues.length === 0) {
      setTimelineSequence(project.timelineSequence);
      setTimelineCues(project.timelineSequence.cues);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  useEffect(() => {
    if (!timelinePlaying) return;
    let rafId = 0;
    let last = performance.now();
    const total = getTimelineTotalSec(timelineSequence);
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      setTimelinePlayhead((prev) => {
        const next = prev + dt;
        const loopEnd = timelineSequence.loopEndSec ?? total;
        const loopStart = timelineSequence.loopStartSec ?? 0;
        if (next >= loopEnd) {
          if (timelineSequence.loopEnabled) return loopStart;
          setTimelinePlaying(false);
          return loopEnd;
        }
        return next;
      });
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [timelinePlaying, timelineSequence]);

  const timelineOverrides = useMemo<TimelineOverrides | null>(() => {
    if (!timelinePlaying && !timelineOpen) return null;
    if (timelineSequence.cues.length === 0) return null;
    return computeTimelineOverrides(timelineSequence, timelinePlayhead, activeSceneId);
  }, [activeSceneId, timelineOpen, timelinePlaying, timelinePlayhead, timelineSequence]);

  // Switch active scene automatically during Timeline playback
  useEffect(() => {
    if (!timelinePlaying || !timelineOverrides) return;
    if (timelineOverrides.activeSceneId && timelineOverrides.activeSceneId !== activeSceneId) {
      const targetExists = scenes.some((s) => s.id === timelineOverrides.activeSceneId);
      if (targetExists) executeSceneSwitch(timelineOverrides.activeSceneId);
    }
  }, [activeSceneId, executeSceneSwitch, scenes, timelineOverrides, timelinePlaying]);

  // Keep optional Timeline Audio Track synced to playhead
  useEffect(() => {
    const el = timelineAudioElRef.current;
    const track = timelineSequence.audioTrack;
    if (!el || !track) return;
    el.volume = Math.max(0, Math.min(1, track.volume));
    el.muted = Boolean(track.muted);
    const localSec = timelinePlayhead - track.offsetSec;
    if (timelinePlaying && localSec >= 0 && localSec < track.durationSec) {
      if (Math.abs(el.currentTime - localSec) > 0.25) {
        try { el.currentTime = localSec; } catch { /* ignore */ }
      }
      if (el.paused) {
        el.play().catch(() => {});
      }
    } else if (!el.paused) {
      el.pause();
    }
  }, [timelinePlaying, timelinePlayhead, timelineSequence.audioTrack]);

  // Compute full-projector backdrop & final non-destructive rendered shapes
  const fullProjectorBgShape = useMemo(
    () => getActiveFullProjectorShape(activeSceneObj?.visualSlots),
    [activeSceneObj?.visualSlots],
  );

  const activeCompareSnapshot = useMemo(
    () =>
      compareSnapshotId
        ? sceneSnapshots.find((s) => s.id === compareSnapshotId) ?? null
        : null,
    [compareSnapshotId, sceneSnapshots],
  );

  const renderedStageShapes = useMemo(() => {
    const base = activeCompareSnapshot ? activeCompareSnapshot.shapes : project.shapes;
    const withBg = fullProjectorBgShape ? [fullProjectorBgShape, ...base] : base;
    if (!timelineOverrides) return withBg;
    return withBg.map((sh) => applyTimelineOverridesToShape(sh, timelineOverrides));
  }, [activeCompareSnapshot, fullProjectorBgShape, project.shapes, timelineOverrides]);

  const effectiveSceneFadeOpacity = Math.max(
    sceneFadeOpacity,
    timelineOverrides?.fadeBlack ?? 0,
  );
  timelineFadeBlackRef.current = timelineOverrides?.fadeBlack ?? 0;
  renderedFullProjectorForSyncRef.current = fullProjectorBgShape
    ? applyTimelineOverridesToShape(fullProjectorBgShape, timelineOverrides)
    : null;

  const handleDeleteScene = useCallback(
    (id: string) => {
      const curList = projectRef.current.scenes ?? [];
      if (curList.length <= 1) return;
      const wasActive = projectRef.current.activeSceneId === id;
      commitProject((prev) => {
        const prevList = prev.scenes ?? [];
        if (prevList.length <= 1) return prev;
        const remaining = prevList.filter((s) => s.id !== id);
        if (remaining.length === 0) return prev;
        const nextActive = remaining[0];
        return {
          ...prev,
          scenes: remaining,
          activeSceneId: prev.activeSceneId === id ? nextActive.id : prev.activeSceneId,
          shapes: prev.activeSceneId === id ? nextActive.shapes.map((s) => ({ ...s })) : prev.shapes,
        };
      }, true);
      if (wasActive) {
        setSelectedShapeId(null);
        setMultiSelectedIds([]);
      }
      showToast('Scene deleted');
    },
    [commitProject, showToast],
  );

  const handleUndo = useCallback(() => {
    const p = pastRef.current;
    if (p.length === 0) return;
    const previous = p[p.length - 1];
    const current = projectRef.current;
    const histLimit = clampFinite(current.settings?.undoLimit ?? MAX_HISTORY, 5, 100, MAX_HISTORY);
    const nextPast = p.slice(0, -1);
    const nextFuture = [current, ...futureRef.current.slice(0, histLimit - 1)];
    pastRef.current = nextPast;
    futureRef.current = nextFuture;
    projectRef.current = previous;
    setPast(nextPast);
    setFuture(nextFuture);
    setProject(previous);
    showToast('Undone');
  }, [showToast]);

  const handleRedo = useCallback(() => {
    const f = futureRef.current;
    if (f.length === 0) return;
    const next = f[0];
    const current = projectRef.current;
    const histLimit = clampFinite(current.settings?.undoLimit ?? MAX_HISTORY, 5, 100, MAX_HISTORY);
    const nextPast = [...pastRef.current.slice(-histLimit + 1), current];
    const nextFuture = f.slice(1);
    pastRef.current = nextPast;
    futureRef.current = nextFuture;
    projectRef.current = next;
    setPast(nextPast);
    setFuture(nextFuture);
    setProject(next);
    showToast('Redone');
  }, [showToast]);

  const handleJumpToPast = useCallback(
    (index: number) => {
      const p = pastRef.current;
      if (index < 0 || index >= p.length) return;
      const target = p[index];
      const current = projectRef.current;
      const nextPast = p.slice(0, index);
      const nextFuture = [...p.slice(index + 1).reverse(), current, ...futureRef.current];
      pastRef.current = nextPast;
      futureRef.current = nextFuture;
      projectRef.current = target;
      setPast(nextPast);
      setFuture(nextFuture);
      setProject(target);
      showToast('Restored step');
    },
    [showToast],
  );

  const handleJumpToFuture = useCallback(
    (index: number) => {
      const f = futureRef.current;
      if (index < 0 || index >= f.length) return;
      const target = f[index];
      const current = projectRef.current;
      const nextPast = [...pastRef.current, current, ...f.slice(0, index)];
      const nextFuture = f.slice(index + 1);
      pastRef.current = nextPast;
      futureRef.current = nextFuture;
      projectRef.current = target;
      setPast(nextPast);
      setFuture(nextFuture);
      setProject(target);
      showToast('Jumped ahead');
    },
    [showToast],
  );

  const handleSaveSceneSnapshot = useCallback(
    (name: string) => {
      const entry: SceneSnapshotEntry = {
        id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        createdAt: new Date().toISOString(),
        bgColor: '#0d0b17',
        shapes: cloneShapesWithFreshIds(projectRef.current.shapes, Date.now()),
      };
      saveSnapshotsToStorage([entry, ...sceneSnapshots].slice(0, 24));
      showToast('Snapshot saved');
    },
    [saveSnapshotsToStorage, sceneSnapshots, showToast],
  );

  const handleRestoreSceneSnapshot = useCallback(
    (entry: SceneSnapshotEntry) => {
      const fresh = cloneShapesWithFreshIds(entry.shapes, Date.now());
      commitProject((prev) => ({ ...prev, shapes: fresh }), true);
      setCompareSnapshotId(null);
      setSelectedShapeId(null);
      setMultiSelectedIds([]);
      setSceneToolsOpen(false);
      showToast('Snapshot loaded');
    },
    [commitProject, showToast],
  );

  const handleDeleteSceneSnapshot = useCallback(
    (id: string) => {
      if (compareSnapshotId === id) setCompareSnapshotId(null);
      saveSnapshotsToStorage(sceneSnapshots.filter((s) => s.id !== id));
      showToast('Deleted');
    },
    [compareSnapshotId, saveSnapshotsToStorage, sceneSnapshots, showToast],
  );

  // Shape CRUD (routes Text, Outline, Cube, and Box to effortless interactive builders)
  const handleAddShape = useCallback(
    (type: ShapeType) => {
      if (type === 'text' || type === 'outline' || type === 'cube' || type === 'box') {
        setStudioMode('fit');
        setActiveBuilder(type);
        return;
      }
      if (type === 'png') {
        setStudioMode('fit');
        setPngRemoverState({ mode: 'create' });
        return;
      }
      const nextShape = createShape(type, project.shapes.length);
      commitProject((prev) => ({
        ...prev,
        shapes: [...prev.shapes, nextShape],
      }));
      setSelectedShapeId(nextShape.id);
      setShowMapChecker(true);
      showToast(`Added ${nextShape.name}`);
    },
    [commitProject, project.shapes.length, showToast],
  );

  const handleConfirmTextShape = useCallback(
    (textValue: string, fontFamily: string) => {
      const nextShape = createShape('text', project.shapes.length);
      nextShape.text = textValue;
      nextShape.textStyle = {
        fontFamily,
        bold: true,
        italic: false,
        fillMode: 'fill',
        letterSpacing: 0,
        align: 'center',
        animation: 'none',
      };
      commitProject((prev) => ({ ...prev, shapes: [...prev.shapes, nextShape] }));
      setSelectedShapeId(nextShape.id);
      setActiveBuilder('none');
      showToast(`Added "${textValue}"`);
    },
    [commitProject, project.shapes.length, showToast],
  );

  const handleConfirmMultipleShapes = useCallback(
    (newShapes: MappedShape[], label: string) => {
      if (newShapes.length === 0) {
        setActiveBuilder('none');
        return;
      }
      commitProject((prev) => ({
        ...prev,
        shapes: [...prev.shapes, ...newShapes],
      }));
      setSelectedShapeId(newShapes[newShapes.length - 1].id);
      setActiveBuilder('none');
      setShowMapChecker(true);
      showToast(label);
    },
    [commitProject, showToast],
  );

  const handleAddQuickRig = useCallback(
    (rigId: QuickRigId) => {
      const rigShapes = buildQuickRigShapes(rigId, project.shapes.length);
      if (rigShapes.length === 0) return;
      const meta = QUICK_RIG_LAYOUTS.find((r) => r.id === rigId);
      commitProject((prev) => ({
        ...prev,
        shapes: [...prev.shapes, ...rigShapes],
      }));
      setSelectedShapeId(rigShapes[rigShapes.length - 1].id);
      setShowMapChecker(true);
      showToast(`Added ${meta?.label ?? 'Layout'}`);
    },
    [commitProject, project.shapes.length, showToast],
  );

  const handleAddParametricShape = useCallback(
    (kind: ParametricShapeKind) => {
      const created = buildParametricShapes(kind, project.shapes.length);
      if (created.length === 0) return;
      const meta = PARAMETRIC_SHAPE_CATALOG.find((item) => item.kind === kind);
      commitProject(
        (prev) => ({ ...prev, shapes: [...prev.shapes, ...created] }),
        true,
      );
      setSelectedShapeId(created[0].id);
      setShowMapChecker(true);
      showToast(`Added ${meta?.label ?? 'Shape'}`);
    },
    [commitProject, project.shapes.length, showToast],
  );

  const handleApplyQuickLayout = useCallback(
    (entry: QuickLayoutEntry) => {
      const freshShapes = cloneShapesWithFreshIds(entry.shapes, Date.now());
      if (freshShapes.length === 0) return;
      commitProject((prev) => ({
        ...prev,
        shapes: [...prev.shapes, ...freshShapes],
      }));
      setSelectedShapeId(freshShapes[freshShapes.length - 1].id);
      setShowMapChecker(true);
      showToast(`Added ${entry.label}`);
    },
    [commitProject, showToast],
  );

  const handleUpdateShape = useCallback(
    (id: string, patch: Partial<MappedShape>, recordHistory = false) => {
      const stampedPatch: Partial<MappedShape> = patch.videoPlayback
        ? {
            ...patch,
            videoPlayback: {
              ...patch.videoPlayback,
              syncClock: patch.videoPlayback.syncClock ?? {
                anchorTimeSec: controllerVideoClocksRef.current[id] ?? 0,
                anchorEpochMs: Date.now(),
                syncNonce: Date.now(),
              },
            },
          }
        : patch;
      commitProject(
        (prev) => ({
          ...prev,
          shapes: prev.shapes.map((s) => (s.id === id ? { ...s, ...stampedPatch } : s)),
        }),
        recordHistory,
      );
    },
    [commitProject],
  );

  const handleConfirmTransparentPng = useCallback(
    (objectUrl: string, fileName: string, file: File) => {
      if (objectUrl.startsWith('blob:')) managedBlobUrlsRef.current.add(objectUrl);
      void registerMediaFileInIdb(objectUrl, 'image', file).then((ref) => {
        if (ref) setMediaSyncVersion((v) => v + 1);
      });
      setShowMapChecker(false);

      if (pngRemoverState?.mode === 'edit' && pngRemoverState.shapeId) {
        handleUpdateShape(
          pngRemoverState.shapeId,
          {
            isMask: false,
            visualSource: 'image',
            mediaDataUrl: objectUrl,
            mediaFileName: fileName,
            videoDataUrl: undefined,
            videoFileName: undefined,
            sketchDataUrl: undefined,
            sketchAnimation: undefined,
            mediaFitMode: 'fill',
            mediaZoom: 1,
            mediaPan: { x: 0, y: 0 },
            visualFitMode: 'fit',
            visualCrop: undefined,
          },
          true,
        );
        showToast(`Updated ${fileName}`);
      } else {
        const nextShape = createShape('png', project.shapes.length);
        nextShape.isMask = false;
        nextShape.visualSource = 'image';
        nextShape.mediaDataUrl = objectUrl;
        nextShape.mediaFileName = fileName;
        nextShape.blendMode = 'normal';
        nextShape.opacity = 1;
        nextShape.mediaFitMode = 'fill';
        nextShape.visualFitMode = 'fit';
        commitProject((prev) => ({
          ...prev,
          shapes: [...prev.shapes, nextShape],
        }));
        setSelectedShapeId(nextShape.id);
        showToast(`Added ${fileName}`);
      }
      setPngRemoverState(null);
    },
    [commitProject, handleUpdateShape, pngRemoverState, project.shapes.length, showToast],
  );

  const handleBatchUpdateShapes = useCallback(
    (ids: string[], patch: Partial<MappedShape>, recordHistory = true) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      commitProject(
        (prev) => ({
          ...prev,
          shapes: prev.shapes.map((s) => (idSet.has(s.id) ? { ...s, ...patch } : s)),
        }),
        recordHistory,
      );
    },
    [commitProject],
  );

  const handleTransformShapes = useCallback(
    (updates: Array<{ id: string; patch: Partial<MappedShape> }>, recordHistory = false) => {
      if (updates.length === 0) return;
      const patchMap = new Map(updates.map((u) => [u.id, u.patch]));
      commitProject(
        (prev) => ({
          ...prev,
          shapes: prev.shapes.map((s) => {
            const p = patchMap.get(s.id);
            return p ? { ...s, ...p } : s;
          }),
        }),
        recordHistory,
      );
    },
    [commitProject],
  );

  const ensureTargetShape = useCallback((): string => {
    if (selectedShapeId && project.shapes.some((s) => s.id === selectedShapeId)) {
      return selectedShapeId;
    }
    if (project.shapes.length > 0) {
      const firstId = project.shapes[0].id;
      setSelectedShapeId(firstId);
      return firstId;
    }
    const created = createShape('square', 0);
    commitProject((prev) => ({ ...prev, shapes: [created] }), true);
    setSelectedShapeId(created.id);
    return created.id;
  }, [commitProject, project.shapes, selectedShapeId]);

  const pushRecentVisual = useCallback(
    (preset: EffectPreset) => {
      commitProject(
        (prev) => ({
          ...prev,
          recentVisuals: [preset, ...(prev.recentVisuals ?? []).filter((p) => p !== preset)].slice(0, 6),
        }),
        false,
      );
    },
    [commitProject],
  );

  // Select Visual actions (supports Auto-assign New Visuals to all shapes!)
  const handleApplyVisualPreset = useCallback(
    (preset: EffectPreset, color?: string, secondaryColor?: string) => {
      if (settings.autoAssignNewVisuals && project.shapes.length > 0) {
        commitProject(
          (prev) => ({
            ...prev,
            shapes: prev.shapes.map((s) => ({
              ...s,
              isMask: false,
              visualSource: 'shader',
              mediaDataUrl: undefined,
              videoDataUrl: undefined,
              sketchDataUrl: undefined,
              effect: {
                ...s.effect,
                preset,
                color: color ?? s.effect.color,
                secondaryColor: secondaryColor ?? s.effect.secondaryColor,
              },
            })),
          }),
          true,
        );
        pushRecentVisual(preset);
        showToast(`Applied to all`);
        return;
      }
      const activeSlotObj =
        studioMode === 'play' && activeSceneVisualSlots.length > 0
          ? activeSceneVisualSlots.find((s) => s.id === activeVisualSlotId) ??
            activeSceneVisualSlots[0]
          : null;
      if (activeSlotObj) {
        updateActiveSceneVisualSlots((slots) =>
          slots.map((sl) =>
            sl.id === activeSlotObj.id
              ? {
                  ...sl,
                  visualSource: 'shader',
                  mediaDataUrl: undefined,
                  videoDataUrl: undefined,
                  sketchDataUrl: undefined,
                  effect: {
                    ...sl.effect,
                    preset,
                    color: color ?? sl.effect.color,
                    secondaryColor: secondaryColor ?? sl.effect.secondaryColor,
                  },
                }
              : sl,
          ),
        );
        pushRecentVisual(preset);
        showToast(`Applied to ${activeSlotObj.name}`);
        return;
      }
      const id = ensureTargetShape();
      const target = project.shapes.find((s) => s.id === id);
      handleUpdateShape(
        id,
        {
          isMask: false,
          visualSource: 'shader',
          mediaDataUrl: undefined,
          videoDataUrl: undefined,
          sketchDataUrl: undefined,
          effect: {
            ...(target?.effect ?? {
              preset,
              color: color ?? '#34D399',
              secondaryColor: secondaryColor ?? '#8B7CF6',
              speed: 1,
              intensity: 1.25,
            }),
            preset,
            color: color ?? target?.effect.color ?? '#34D399',
            secondaryColor: secondaryColor ?? target?.effect.secondaryColor ?? '#8B7CF6',
          },
        },
        true,
      );
      pushRecentVisual(preset);
      const isAudioPreset =
        preset === 'audio_spectrum' ||
        preset === 'audio_waveform' ||
        preset === 'audio_radial' ||
        preset === 'audio_plasma' ||
        preset === 'audio_ribbons' ||
        preset === 'audio_particles' ||
        preset === 'audio_vu_meter' ||
        preset === 'milkdrop';
      if (isAudioPreset && !audio.active) {
        showToast(`Applied ${preset.replace(/_/g, ' ')}`);
      } else {
        showToast(`Applied ${preset.replace(/_/g, ' ')}`);
      }
    },
    [
      activeSceneVisualSlots,
      activeVisualSlotId,
      audio.active,
      commitProject,
      ensureTargetShape,
      handleUpdateShape,
      project.shapes,
      pushRecentVisual,
      settings.autoAssignNewVisuals,
      showToast,
      studioMode,
      updateActiveSceneVisualSlots,
    ],
  );

  const handleApplySmartRecipe = useCallback(
    (recipe: SmartReactiveRecipe) => {
      if (settings.autoAssignNewVisuals && project.shapes.length > 0) {
        commitProject(
          (prev) => ({
            ...prev,
            shapes: prev.shapes.map((s) => ({
              ...s,
              isMask: false,
              visualSource: 'shader',
              mediaDataUrl: undefined,
              videoDataUrl: undefined,
              sketchDataUrl: undefined,
              effect: {
                ...s.effect,
                preset: recipe.preset,
                color: recipe.color,
                secondaryColor: recipe.secondaryColor,
                speed: recipe.speed,
                intensity: recipe.intensity,
              },
              ...(recipe.audioBand ? { audioBand: recipe.audioBand } : {}),
            })),
          }),
          true,
        );
      } else {
        const id = ensureTargetShape();
        handleUpdateShape(
          id,
          {
            isMask: false,
            visualSource: 'shader',
            mediaDataUrl: undefined,
            videoDataUrl: undefined,
            sketchDataUrl: undefined,
            effect: {
              preset: recipe.preset,
              color: recipe.color,
              secondaryColor: recipe.secondaryColor,
              speed: recipe.speed,
              intensity: recipe.intensity,
            },
            ...(recipe.audioBand ? { audioBand: recipe.audioBand } : {}),
          },
          true,
        );
      }
      setAudioSettings((prev) => ({ ...prev, ...recipe.audioPatch }));
      pushRecentVisual(recipe.preset);
      showToast(`Applied ${recipe.name}`);
    },
    [commitProject, ensureTargetShape, handleUpdateShape, project.shapes.length, pushRecentVisual, settings.autoAssignNewVisuals, showToast],
  );

  const handleApplySolidColor = useCallback(
    (color: string) => {
      const id = ensureTargetShape();
      const target = project.shapes.find((s) => s.id === id);
      handleUpdateShape(
        id,
        {
          isMask: false,
          visualSource: 'solid',
          mediaDataUrl: undefined,
          videoDataUrl: undefined,
          sketchDataUrl: undefined,
          effect: {
            ...(target?.effect ?? { preset: 'solid_color', color, secondaryColor: '#8B7CF6', speed: 0, intensity: 1 }),
            preset: 'solid_color',
            color,
          },
        },
        true,
      );
      pushRecentVisual('solid_color');
      showToast('Color applied');
    },
    [ensureTargetShape, handleUpdateShape, project.shapes, pushRecentVisual, showToast],
  );

  const handleImportImageVisual = useCallback(
    (dataUrl: string, fileName: string, file?: File) => {
      const id = ensureTargetShape();
      if (dataUrl.startsWith('blob:')) managedBlobUrlsRef.current.add(dataUrl);
      if (file) {
        void registerMediaFileInIdb(dataUrl, 'image', file).then((ref) => {
          if (ref) setMediaSyncVersion((v) => v + 1);
        });
      }
      setShowMapChecker(false);
      handleUpdateShape(
        id,
        {
          isMask: false,
          visualSource: 'image',
          mediaDataUrl: dataUrl,
          mediaFileName: fileName,
          videoDataUrl: undefined,
          videoFileName: undefined,
          sketchDataUrl: undefined,
          sketchAnimation: undefined,
          mediaFitMode: 'fill',
          mediaZoom: 1,
          mediaPan: { x: 0, y: 0 },
          visualFitMode: 'fit',
          visualCrop: undefined,
          effect: {
            ...(project.shapes.find((s) => s.id === id)?.effect ?? {
              preset: 'solid_color',
              color: '#FFFFFF',
              secondaryColor: '#34D399',
              speed: 1,
              intensity: 1.0,
            }),
            preset: 'solid_color',
          },
        },
        true,
      );
      showToast(`Image loaded`);
    },
    [ensureTargetShape, handleUpdateShape, project.shapes, showToast],
  );

  const handleImportVideoVisual = useCallback(
    (objectUrl: string, fileName: string, file?: File) => {
      const id = ensureTargetShape();
      if (objectUrl.startsWith('blob:')) managedBlobUrlsRef.current.add(objectUrl);
      if (file) {
        void registerMediaFileInIdb(objectUrl, 'video', file).then((ref) => {
          if (ref) setMediaSyncVersion((v) => v + 1);
        });
      }
      controllerVideoClocksRef.current[id] = 0;
      setShowMapChecker(false);
      handleUpdateShape(
        id,
        {
          isMask: false,
          visualSource: 'video',
          videoDataUrl: objectUrl,
          videoFileName: fileName,
          mediaDataUrl: undefined,
          mediaFileName: undefined,
          sketchDataUrl: undefined,
          sketchAnimation: undefined,
          mediaFitMode: 'fill',
          mediaZoom: 1,
          mediaPan: { x: 0, y: 0 },
          visualFitMode: 'fit',
          visualCrop: undefined,
          videoPlayback: {
            playing: true,
            loopMode: 'loop',
            playbackSpeed: 1,
            trimStart: 0,
            trimEnd: 1,
            syncClock: {
              anchorTimeSec: 0,
              anchorEpochMs: Date.now(),
              syncNonce: Date.now(),
            },
          },
          effect: {
            ...(project.shapes.find((s) => s.id === id)?.effect ?? {
              preset: 'solid_color',
              color: '#FFFFFF',
              secondaryColor: '#34D399',
              speed: 1,
              intensity: 1.0,
            }),
            preset: 'solid_color',
          },
        },
        true,
      );
      showToast(`Video playing`);
    },
    [ensureTargetShape, handleUpdateShape, project.shapes, showToast],
  );

  const handleApplySketchVisual = useCallback(
    (dataUrl: string) => {
      const id = ensureTargetShape();
      setShowMapChecker(false);
      handleUpdateShape(
        id,
        {
          isMask: false,
          visualSource: 'sketch',
          mediaDataUrl: undefined,
          mediaFileName: undefined,
          videoDataUrl: undefined,
          videoFileName: undefined,
          sketchDataUrl: dataUrl,
          sketchAnimation: undefined,
          effect: {
            ...(project.shapes.find((s) => s.id === id)?.effect ?? {
              preset: 'shape_aware_neon',
              color: '#FFFFFF',
              secondaryColor: '#34D399',
              speed: 1.0,
              intensity: 1.25,
            }),
            preset: 'solid_glow',
          },
        },
        true,
      );
      showToast('Sketch applied');
    },
    [ensureTargetShape, handleUpdateShape, project.shapes, showToast],
  );

  const handleSaveSketchAnimation = useCallback(
    (sketch: SketchAnimationData) => {
      const requestedId =
        sketch.targetShapeId && project.shapes.some((s) => s.id === sketch.targetShapeId)
          ? sketch.targetShapeId
          : null;
      const targetId = requestedId ?? ensureTargetShape();
      setSelectedShapeId(targetId);
      setShowMapChecker(false);
      handleUpdateShape(
        targetId,
        {
          isMask: false,
          visualSource: 'sketch',
          mediaDataUrl: undefined,
          mediaFileName: undefined,
          videoDataUrl: undefined,
          videoFileName: undefined,
          sketchDataUrl: sketch.frames[0],
          sketchAnimation: sketch,
          effect: {
            ...(project.shapes.find((s) => s.id === targetId)?.effect ?? {
              preset: 'solid_glow',
              color: '#FFFFFF',
              secondaryColor: '#22C55E',
              speed: 1.0,
              intensity: 1.25,
            }),
            preset: 'solid_glow',
          },
        },
        true,
      );
      const sceneName = scenes.find((sc) => sc.id === activeSceneId)?.name ?? 'Scene 1';
      showToast(`Saved "${sketch.name}"`);
    },
    [activeSceneId, ensureTargetShape, handleUpdateShape, project.shapes, scenes, showToast],
  );

  const openCameraStream = useCallback(async (facing: CameraFacingMode): Promise<MediaStream> => {
    const baseVideo: MediaTrackConstraints = {
      width: { ideal: 1280 },
      height: { ideal: 720 },
    };
    // 1. Standard ideal facingMode request (works smoothly on most phones & laptops)
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: { ...baseVideo, facingMode: { ideal: facing } },
        audio: false,
      });
    } catch {
      // continue to device-label fallback
    }
    // 2. Match explicit videoinput device by label if multiple cameras exist
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter((d) => d.kind === 'videoinput');
      const pattern = facing === 'environment' ? /back|rear|environment|world|wide/i : /front|user|selfie|facetime/i;
      const matched = cams.find((c) => pattern.test(c.label));
      if (matched?.deviceId) {
        return await navigator.mediaDevices.getUserMedia({
          video: { ...baseVideo, deviceId: { exact: matched.deviceId } },
          audio: false,
        });
      }
    } catch {
      // continue to plain fallback
    }
    // 3. Minimal facingMode / generic video fallback
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing },
        audio: false,
      });
    } catch {
      return await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    }
  }, []);

  const handleToggleLiveVideoInput = useCallback(
    async (overrideFacing?: CameraFacingMode, forceRestart = false) => {
      const targetFacing = overrideFacing ?? cameraFacingMode;
      if (liveVideoStream && !forceRestart) {
        if (streamRef.current !== liveVideoStream) {
          liveVideoStream.getTracks().forEach((t) => t.stop());
        }
        setLiveVideoStream(null);
        showToast('Live video off');
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraPermissionError('Camera capture is unavailable on this device or browser.');
        showToast('Camera unavailable');
        return;
      }
      setCameraPermissionError(null);
      if (overrideFacing) {
        setCameraFacingMode(overrideFacing);
      }
      const prevStream = liveVideoStream;
      if (prevStream && streamRef.current !== prevStream) {
        prevStream.getTracks().forEach((t) => t.stop());
      }
      let stream: MediaStream;
      try {
        stream = await openCameraStream(targetFacing);
      } catch {
        // Android hardware may lock camera when Mapping Background is already streaming it
        if (streamRef.current && streamRef.current.active) {
          stream = streamRef.current;
        } else {
          setCameraPermissionError(
            'Camera access was blocked. Allow Camera in your browser site settings, then tap Live Video Input again.',
          );
          showToast('Camera denied');
          return;
        }
      }
      setLiveVideoStream(stream);
      const id = ensureTargetShape();
      handleUpdateShape(
        id,
        {
          isMask: false,
          visualSource: 'live_video',
          effect: {
            ...(project.shapes.find((s) => s.id === id)?.effect ?? {
              preset: 'solid_color',
              color: '#FFFFFF',
              secondaryColor: '#34D399',
              speed: 1,
              intensity: 1.0,
            }),
            preset: 'solid_color',
          },
        },
        true,
      );
      showToast(`${targetFacing === 'user' ? 'Front' : 'Rear'} camera on`);
    },
    [cameraFacingMode, ensureTargetShape, handleUpdateShape, liveVideoStream, openCameraStream, project.shapes, showToast],
  );

  const handleTransformCommit = useCallback(
    (
      id: string,
      position: { x: number; y: number; z: number },
      rotation: { x: number; y: number; z: number },
      scale: { x: number; y: number; z: number },
    ) => {
      commitProject(
        (prev) => ({
          ...prev,
          shapes: prev.shapes.map((s) => (s.id === id ? { ...s, position, rotation, scale } : s)),
        }),
        true,
      );
    },
    [commitProject],
  );

  const handleDuplicateShape = useCallback(
    (id: string) => {
      const target = project.shapes.find((s) => s.id === id);
      if (!target) return;
      const copy: MappedShape = {
        ...target,
        id: `shape_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: `${target.name} Copy`,
        layerOrder: project.shapes.length,
        position: {
          x: +(target.position.x + 0.4).toFixed(2),
          y: +(target.position.y - 0.15).toFixed(2),
          z: target.position.z,
        },
        effect: { ...target.effect },
        cornerWarp: {
          tl: { ...target.cornerWarp.tl },
          tr: { ...target.cornerWarp.tr },
          br: { ...target.cornerWarp.br },
          bl: { ...target.cornerWarp.bl },
        },
      };
      commitProject((prev) => ({ ...prev, shapes: [...prev.shapes, copy] }), true);
      setSelectedShapeId(copy.id);
      showToast(`Duplicated ${target.name}`);
    },
    [commitProject, project.shapes, showToast],
  );

  const lastDeleteGuardRef = useRef<{ id: string; at: number } | null>(null);
  const handleDeleteShape = useCallback(
    (id: string) => {
      const target = project.shapes.find((s) => s.id === id);
      if (!target) return;
      if (settings.confirmBeforeDelete) {
        const now = Date.now();
        if (!lastDeleteGuardRef.current || lastDeleteGuardRef.current.id !== id || now - lastDeleteGuardRef.current.at > 3000) {
          lastDeleteGuardRef.current = { id, at: now };
          showToast('Tap again to delete');
          return;
        }
        lastDeleteGuardRef.current = null;
      }
      commitProject(
        (prev) => ({
          ...prev,
          shapes: prev.shapes.filter((s) => s.id !== id).map((s, idx) => ({ ...s, layerOrder: idx })),
        }),
        true,
      );
      if (selectedShapeId === id) setSelectedShapeId(null);
      setMultiSelectedIds((prev) => prev.filter((item) => item !== id));
      showToast(`Deleted "${target.name}"`, {
        onUndo: settings.toastShowUndo !== false ? handleUndo : undefined,
      });
    },
    [commitProject, handleUndo, project.shapes, selectedShapeId, settings.confirmBeforeDelete, settings.toastShowUndo, showToast],
  );

  const handleBatchDuplicateShapes = useCallback(
    (ids: string[]): string[] => {
      if (ids.length === 0) return [];
      const idSet = new Set(ids);
      const targets = project.shapes.filter((s) => idSet.has(s.id));
      if (targets.length === 0) return [];
      const stamp = Date.now();
      const clones: MappedShape[] = targets.map((target, idx) => ({
        ...target,
        id: `shape_${stamp}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        name: `${target.name} Copy`,
        layerOrder: project.shapes.length + idx,
        position: {
          x: +(target.position.x + 0.35).toFixed(3),
          y: +(target.position.y - 0.18).toFixed(3),
          z: target.position.z,
        },
        rotation: { ...target.rotation },
        scale: { ...target.scale },
        effect: { ...target.effect },
        cornerWarp: {
          tl: { ...target.cornerWarp.tl },
          tr: { ...target.cornerWarp.tr },
          br: { ...target.cornerWarp.br },
          bl: { ...target.cornerWarp.bl },
        },
        outlinePoints: target.outlinePoints ? target.outlinePoints.map((p) => ({ ...p })) : undefined,
        edgeCurves: target.edgeCurves
          ? {
              ...(target.edgeCurves.top ? { top: { c1: { ...target.edgeCurves.top.c1 }, c2: { ...target.edgeCurves.top.c2 } } } : {}),
              ...(target.edgeCurves.right ? { right: { c1: { ...target.edgeCurves.right.c1 }, c2: { ...target.edgeCurves.right.c2 } } } : {}),
              ...(target.edgeCurves.bottom ? { bottom: { c1: { ...target.edgeCurves.bottom.c1 }, c2: { ...target.edgeCurves.bottom.c2 } } } : {}),
              ...(target.edgeCurves.left ? { left: { c1: { ...target.edgeCurves.left.c1 }, c2: { ...target.edgeCurves.left.c2 } } } : {}),
            }
          : undefined,
        meshWarp: target.meshWarp ? target.meshWarp.map((p) => ({ ...p })) : undefined,
        visualAdjust: target.visualAdjust ? { ...target.visualAdjust } : undefined,
        visualCrop: target.visualCrop
          ? {
              tl: { ...target.visualCrop.tl },
              tr: { ...target.visualCrop.tr },
              br: { ...target.visualCrop.br },
              bl: { ...target.visualCrop.bl },
            }
          : undefined,
        fxStack: target.fxStack ? target.fxStack.map((fx) => ({ ...fx })) : undefined,
        colorGrade: target.colorGrade ? { ...target.colorGrade } : undefined,
      }));
      commitProject((prev) => ({
        ...prev,
        shapes: [...prev.shapes, ...clones].map((s, idx) => ({ ...s, layerOrder: idx })),
      }), true);
      const cloneIds = clones.map((c) => c.id);
      if (cloneIds.length > 0) setSelectedShapeId(cloneIds[0]);
      showToast(
        clones.length === 1
          ? `Duplicated "${targets[0].name}"`
          : `Duplicated ${clones.length} shapes`,
      );
      return cloneIds;
    },
    [commitProject, project.shapes, showToast],
  );

  const handleBatchDeleteShapes = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const targets = project.shapes.filter((s) => idSet.has(s.id));
      if (targets.length === 0) return;
      commitProject(
        (prev) => ({
          ...prev,
          shapes: prev.shapes.filter((s) => !idSet.has(s.id)).map((s, idx) => ({ ...s, layerOrder: idx })),
        }),
        true,
      );
      if (selectedShapeId && idSet.has(selectedShapeId)) {
        setSelectedShapeId(null);
      }
      setMultiSelectedIds([]);
      showToast(
        targets.length === 1
          ? `Deleted "${targets[0].name}"`
          : `Deleted ${targets.length} shapes`,
      );
    },
    [commitProject, project.shapes, selectedShapeId, showToast],
  );

  const handleReorderShape = useCallback(
    (id: string, direction: 'up' | 'down') => {
      commitProject((prev) => {
        const sorted = [...prev.shapes].sort((a, b) => a.layerOrder - b.layerOrder);
        const idx = sorted.findIndex((s) => s.id === id);
        if (idx === -1) return prev;
        const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (swapIdx < 0 || swapIdx >= sorted.length) return prev;
        [sorted[idx], sorted[swapIdx]] = [sorted[swapIdx], sorted[idx]];
        return {
          ...prev,
          shapes: sorted.map((s, i) => ({ ...s, layerOrder: i })),
        };
      }, true);
    },
    [commitProject],
  );

  // Projector / Keystone / Background updates
  const handleUpdateProjector = useCallback(
    (patch: Partial<ProjectorSettings>) => {
      commitProject((prev) => ({ ...prev, projector: { ...prev.projector, ...patch } }), false);
    },
    [commitProject],
  );

  const handleUpdateKeystone = useCallback(
    (patch: Partial<KeystoneSettings>) => {
      commitProject((prev) => ({ ...prev, keystone: { ...prev.keystone, ...patch } }), false);
    },
    [commitProject],
  );

  const handleKeystoneCorners = useCallback(
    (corners: CornerPins) => {
      commitProject((prev) => ({ ...prev, keystone: { ...prev.keystone, corners } }), false);
    },
    [commitProject],
  );

  const handleResetKeystone = useCallback(() => {
    commitProject(
      (prev) => ({
        ...prev,
        keystone: {
          ...prev.keystone,
          corners: {
            tl: { x: 0, y: 0 },
            tr: { x: 1, y: 0 },
            br: { x: 1, y: 1 },
            bl: { x: 0, y: 1 },
          },
          edgeSoftness: 0,
        },
      }),
      true,
    );
    showToast('Warp reset');
  }, [commitProject, showToast]);

  const handleUpdateBackground = useCallback(
    (patch: Partial<BackgroundSettings>) => {
      commitProject((prev) => ({ ...prev, background: { ...prev.background, ...patch } }), false);
    },
    [commitProject],
  );

  // Mapping Background Camera
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      if (streamRef.current !== liveVideoStreamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      streamRef.current = null;
    }
    setCameraStream(null);
    if (videoRef.current) {
      cleanupVideoElement(videoRef.current);
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(
    async (overrideFacing?: CameraFacingMode) => {
      const targetFacing = overrideFacing ?? project.background.cameraFacingMode ?? cameraFacingMode;
      setCameraError(null);
      setCameraFacingMode(targetFacing);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('No camera API available on this device — use Load Photo instead.');
        return;
      }
      // Stop any existing background camera stream first so Android releases hardware cleanly
      if (streamRef.current && streamRef.current !== liveVideoStream) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      let stream: MediaStream | null = null;
      try {
        stream = await openCameraStream(targetFacing);
      } catch {
        // Reuse live video input stream if Android hardware only allows one open camera
        if (liveVideoStream && liveVideoStream.active) {
          stream = liveVideoStream;
        } else {
          setCameraError('Camera denied or no camera found. Use Load Photo fallback.');
          return;
        }
      }
      if (stream) {
        streamRef.current = stream;
        setCameraStream(stream);
        setCameraActive(true);
        handleUpdateBackground({
          source: 'camera',
          editorOnlyVisible: true,
          isCameraFrozen: false,
          cameraFacingMode: targetFacing,
        });
        showToast(`${targetFacing === 'user' ? 'Front' : 'Rear'} camera on`);
      }
    },
    [cameraFacingMode, handleUpdateBackground, liveVideoStream, openCameraStream, project.background.cameraFacingMode, showToast],
  );

  const handleChangeCameraFacingMode = useCallback(
    (nextFacing: CameraFacingMode) => {
      setCameraFacingMode(nextFacing);
      handleUpdateBackground({ cameraFacingMode: nextFacing });
      if (cameraActive && liveVideoStream) {
        // Release both then reopen cleanly on the selected lens
        const oldBg = streamRef.current;
        const oldLive = liveVideoStream;
        streamRef.current = null;
        oldBg?.getTracks().forEach((t) => t.stop());
        if (oldLive !== oldBg) oldLive.getTracks().forEach((t) => t.stop());
        setCameraStream(null);
        setLiveVideoStream(null);
        void openCameraStream(nextFacing)
          .then((stream) => {
            streamRef.current = stream;
            setCameraStream(stream);
            setLiveVideoStream(stream);
            setCameraActive(true);
            handleUpdateBackground({
              source: 'camera',
              editorOnlyVisible: true,
              isCameraFrozen: false,
              cameraFacingMode: nextFacing,
            });
            showToast(`${nextFacing === 'user' ? 'Front' : 'Rear'} camera`);
          })
          .catch(() => {
            setCameraActive(false);
            setCameraError('Could not switch camera on this device.');
          });
        return;
      }
      if (cameraActive) {
        void startCamera(nextFacing);
      } else if (liveVideoStream) {
        void handleToggleLiveVideoInput(nextFacing, true);
      }
    },
    [cameraActive, handleToggleLiveVideoInput, handleUpdateBackground, liveVideoStream, openCameraStream, showToast, startCamera],
  );

  const freezeCamera = useCallback(() => {
    const vid = videoRef.current;
    if (!vid || vid.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = vid.videoWidth;
    canvas.height = vid.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
    handleUpdateBackground({ frozenFrameDataUrl: canvas.toDataURL('image/jpeg', 0.88), isCameraFrozen: true });
    showToast('Frame frozen');
  }, [handleUpdateBackground, showToast]);

  const resumeCamera = useCallback(() => {
    handleUpdateBackground({ isCameraFrozen: false });
    if (videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [handleUpdateBackground]);

  useEffect(() => () => {
    const bgStream = streamRef.current;
    const liveStream = liveVideoStreamRef.current;
    streamRef.current = null;
    liveVideoStreamRef.current = null;
    bgStream?.getTracks().forEach((t) => t.stop());
    if (liveStream && liveStream !== bgStream) {
      liveStream.getTracks().forEach((t) => t.stop());
    }
    if (videoRef.current) {
      cleanupVideoElement(videoRef.current);
    }
  }, []);

  useEffect(() => () => {
    for (const url of managedBlobUrlsRef.current) {
      try { URL.revokeObjectURL(url); } catch {}
    }
    managedBlobUrlsRef.current.clear();
  }, []);

  // Save / Save As / Rename / Delete / Export JSON
  const downloadProjectFile = useCallback((proj: ProjectData, customName?: string) => {
    const base = (customName ?? proj.name ?? 'lumenmap-scene')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'lumenmap-scene';
    const blob = new Blob([JSON.stringify(proj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${base}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Exported ${base}.json`);
  }, [showToast]);

  const handleExportProjectJson = useCallback(
    (name?: string) => {
      downloadProjectFile(project, name);
    },
    [downloadProjectFile, project],
  );

  const handleExportRecentProject = useCallback(
    (entry: RecentProjectEntry) => {
      downloadProjectFile(entry.data, entry.name);
    },
    [downloadProjectFile],
  );

  const handleSaveCurrentProject = useCallback(
    (rawName: string) => {
      const name = rawName.trim() || 'Untitled Project';
      const nowIso = new Date().toISOString();
      const id =
        project.id ||
        `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const updated: ProjectData = { ...project, id, name, updatedAt: nowIso };
      projectRef.current = updated;
      setProject(updated);
      recordRecentProject(updated, name);
      showToast(`Saved "${name}"`);
    },
    [project, recordRecentProject, showToast],
  );

  const handleSaveAsProject = useCallback(
    (rawName: string) => {
      const name = rawName.trim() || 'Untitled Project';
      const nowIso = new Date().toISOString();
      const newId = `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const copy: ProjectData = {
        ...(JSON.parse(JSON.stringify(project)) as ProjectData),
        id: newId,
        name,
        updatedAt: nowIso,
      };
      projectRef.current = copy;
      setProject(copy);
      recordRecentProject(copy, name);
      showToast(`Saved as "${name}"`);
    },
    [project, recordRecentProject, showToast],
  );

  const handleRenameCurrentProject = useCallback(
    (rawName: string) => {
      const name = rawName.trim() || 'Untitled Project';
      const nowIso = new Date().toISOString();
      const updated: ProjectData = { ...project, name, updatedAt: nowIso };
      projectRef.current = updated;
      setProject(updated);
      setRecentProjects((prev) =>
        prev.map((p) =>
          p.id === updated.id
            ? { ...p, name, updatedAt: nowIso, data: { ...p.data, name, updatedAt: nowIso } }
            : p,
        ),
      );
      showToast(`Renamed to "${name}"`);
    },
    [project, showToast],
  );

  const handleSaveJson = useCallback(() => {
    setSaveModalOpen(true);
  }, []);

  const stopLiveVideoIfActive = useCallback(() => {
    if (liveVideoStream) {
      liveVideoStream.getTracks().forEach((t) => t.stop());
      setLiveVideoStream(null);
    }
  }, [liveVideoStream]);

  const handleLoadJsonFile = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          stopLiveVideoIfActive();
          const parsed = normalizeProject(JSON.parse(String(reader.result)) as Partial<ProjectData>);
          const histLimit = clampFinite(settings.undoLimit ?? MAX_HISTORY, 5, 100, MAX_HISTORY);
          const nextPast = [...pastRef.current.slice(-histLimit + 1), projectRef.current];
          pastRef.current = nextPast;
          futureRef.current = [];
          projectRef.current = parsed;
          setPast(nextPast);
          setFuture([]);
          setProject(parsed);
          recordRecentProject(parsed, file.name.replace(/\.json$/i, ''));
          setSelectedShapeId(null);
          setMultiSelectedIds([]);
          setEditKeystonePins(false);
          setToolMode('move');
          setCurrentScreen('editor');
          showToast(`Loaded ${file.name}`);
        } catch {
          showToast('Invalid JSON');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    },
    [recordRecentProject, settings.undoLimit, showToast, stopLiveVideoIfActive],
  );

  const handleNewProject = useCallback(() => {
    stopCamera();
    stopLiveVideoIfActive();
    const fresh = createFreshBlankProject();
    pastRef.current = [];
    futureRef.current = [];
    projectRef.current = fresh;
    setPast([]);
    setFuture([]);
    setProject(fresh);
    setSelectedShapeId(null);
    setMultiSelectedIds([]);
    setToolMode('move');
    setEditKeystonePins(false);
    setOutputViewMode('editor');
    setIsPresenting(false);
    setStudioMode('fit');
    setCurrentScreen('editor');
    showToast('New project');
  }, [showToast, stopCamera, stopLiveVideoIfActive]);

  const handleOpenRecentProject = useCallback(
    (entry: RecentProjectEntry) => {
      stopCamera();
      stopLiveVideoIfActive();
      const normalized = normalizeProject(entry.data);
      pastRef.current = [];
      futureRef.current = [];
      projectRef.current = normalized;
      setPast([]);
      setFuture([]);
      setProject(normalized);
      setSelectedShapeId(null);
      setMultiSelectedIds([]);
      setToolMode('move');
      setEditKeystonePins(false);
      setOutputViewMode('editor');
      setIsPresenting(false);
      setStudioMode('fit');
      setCurrentScreen('editor');
      showToast(`Opened ${entry.name}`);
    },
    [showToast, stopCamera, stopLiveVideoIfActive],
  );

  const handleDeleteRecentProject = useCallback(
    (id: string) => {
      setRecentProjects((prev) => {
        const removed = prev.find((item) => item.id === id);
        if (removed) {
          if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
          setUndoToast({
            message: `Removed "${removed.name}"`,
            onUndo: () => {
              setRecentProjects((curr) =>
                curr.some((p) => p.id === removed.id) ? curr : [removed, ...curr].slice(0, MAX_RECENT),
              );
              setUndoToast(null);
            },
          });
          undoTimerRef.current = window.setTimeout(() => {
            undoTimerRef.current = null;
            setUndoToast(null);
          }, 5000);
        }
        return prev.filter((item) => item.id !== id);
      });
    },
    [],
  );

  const lastExitGuardRef = useRef<number>(0);
  const handleGoHome = useCallback(() => {
    if (settings.confirmBeforeExit) {
      const now = Date.now();
      if (now - lastExitGuardRef.current > 3000) {
        lastExitGuardRef.current = now;
        showToast('Tap again to exit');
        return;
      }
      lastExitGuardRef.current = 0;
    }
    stopCamera();
    setIsPresenting(false);
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    setOutputViewMode('editor');
    setEditKeystonePins(false);
    setToolMode('move');
    setSelectedShapeId(null);
    setCurrentScreen('home');
  }, [settings.confirmBeforeExit, stopCamera]);

  const handleCopyShapeToNextScene = useCallback(
    (shapeId: string) => {
      const target = project.shapes.find((s) => s.id === shapeId);
      if (!target || scenes.length < 2) {
        showToast('Add another scene first');
        return;
      }
      const curIdx = scenes.findIndex((sc) => sc.id === activeSceneId);
      const nextScene = scenes[(curIdx + 1) % scenes.length];
      const clone: MappedShape = {
        ...JSON.parse(JSON.stringify(target)),
        id: `shape_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      };
      commitProject((prev) => ({
        ...prev,
        scenes: (prev.scenes ?? scenes).map((sc) =>
          sc.id === nextScene.id ? { ...sc, shapes: [...sc.shapes, clone] } : sc,
        ),
      }));
      showToast(`Copied to ${nextScene.name}`);
    },
    [activeSceneId, commitProject, project.shapes, scenes, showToast],
  );

  const handleAutoDetectCorners = useCallback(() => {
    commitProject((prev) => ({
      ...prev,
      keystone: {
        ...prev.keystone,
        enabled: true,
        corners: {
          tl: { x: 0.08, y: 0.08 },
          tr: { x: 0.92, y: 0.08 },
          br: { x: 0.92, y: 0.92 },
          bl: { x: 0.08, y: 0.92 },
        },
      },
    }));
    setEditKeystonePins(true);
    if (outputViewMode === 'editor') setOutputViewMode('split');
    showToast('Frame snapped');
  }, [commitProject, outputViewMode, showToast]);

  const handleUpdateShapeMeshWarp = useCallback(
    (id: string, pts: Vec2[], recordHistory = false) => {
      commitProject(
        (prev) => ({
          ...prev,
          shapes: prev.shapes.map((s) => (s.id === id ? { ...s, meshWarp: pts } : s)),
        }),
        recordHistory,
      );
    },
    [commitProject],
  );

  const handleSaveEffectPack = useCallback(
    (name: string, shape: MappedShape) => {
      const pack: EffectPresetPack = {
        id: `pack_${Date.now()}`,
        name: name.slice(0, 28),
        effect: { ...shape.effect },
        colorGrade: { ...(shape.colorGrade ?? DEFAULT_COLOR_GRADE) },
      };
      setEffectPacks((prev) => [pack, ...prev].slice(0, 12));
      showToast(`Saved look "${pack.name}"`);
    },
    [showToast],
  );

  const handleApplyEffectPack = useCallback(
    (pack: EffectPresetPack) => {
      const id = ensureTargetShape();
      handleUpdateShape(id, { effect: { ...pack.effect }, colorGrade: { ...pack.colorGrade } }, true);
      showToast(`Applied look "${pack.name}"`);
    },
    [ensureTargetShape, handleUpdateShape, showToast],
  );

  const handleTapTempo = useCallback(() => {
    const now = performance.now();
    const list = tapTimesRef.current.filter((t) => now - t < 2500);
    list.push(now);
    tapTimesRef.current = list;
    if (list.length >= 2) {
      const diffs = list.slice(1).map((t, i) => t - list[i]);
      const avgMs = diffs.reduce((a, b) => a + b, 0) / diffs.length;
      const nextBpm = Math.max(40, Math.min(220, Math.round(60000 / avgMs)));
      setTapBpm(nextBpm);
      setBpm(nextBpm);
      setPlaylistSettings((prev) => ({ ...prev, globalSpeed: +(nextBpm / 120).toFixed(2) }));
      showToast(`${nextBpm} BPM`);
    }
  }, [showToast]);

  const handlePanicReset = useCallback(() => {
    setPlaylistSettings((prev) => {
      const clearedRoutes: Record<string, { sceneId: string; blackout?: boolean }> = {};
      if (prev.projectorRoutes) {
        Object.entries(prev.projectorRoutes).forEach(([k, v]) => {
          clearedRoutes[k] = { ...v, blackout: false };
        });
      }
      return {
        ...prev,
        masterBlackout: false,
        strobeActive: false,
        whiteoutActive: false,
        globalSpeed: 1.0,
        countdownTargetAt: null,
        projectorRoutes: clearedRoutes,
      };
    });
    if (projectRef.current.shapes.some((s) => s.solo || s.muted)) {
      commitProject(
        (prev) => ({
          ...prev,
          shapes: prev.shapes.map((s) => ({ ...s, solo: false, muted: false })),
        }),
        true,
      );
    }
    showToast('Panic reset');
  }, [commitProject, showToast]);

  // Auto-BPM sync from live audio detector
  useEffect(() => {
    if (IS_PROJECTOR_FEED_MODE || IS_REMOTE_CONTROL_MODE) return;
    if (audioSettings.autoBpmSync && audio.detectedBpm && audio.detectedBpm !== bpm) {
      setBpm(audio.detectedBpm);
    }
  }, [audio.detectedBpm, audioSettings.autoBpmSync, bpm]);

  // Auto-Blackout countdown scheduler
  useEffect(() => {
    if (IS_PROJECTOR_FEED_MODE || IS_REMOTE_CONTROL_MODE) return;
    const targetAt = playlistSettings.countdownTargetAt;
    if (!targetAt) return;
    const timer = window.setInterval(() => {
      if (Date.now() >= targetAt) {
        setPlaylistSettings((prev) => ({
          ...prev,
          masterBlackout: true,
          countdownTargetAt: null,
        }));
        showToast('Auto blackout');
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [playlistSettings.countdownTargetAt, showToast]);

  // Opt-in Stage Health Mini-Strip FPS counter
  useEffect(() => {
    if (
      IS_PROJECTOR_FEED_MODE ||
      IS_REMOTE_CONTROL_MODE ||
      isPresenting ||
      !playlistSettings.stageHealthVisible
    ) {
      return;
    }
    let rafId = 0;
    let frames = 0;
    let lastSample = performance.now();
    const tick = (now: number) => {
      frames += 1;
      if (now - lastSample >= 700) {
        setStageFps(Math.max(1, Math.round((frames * 1000) / (now - lastSample))));
        frames = 0;
        lastSample = now;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPresenting, playlistSettings.stageHealthVisible]);

  // Wire live REMOTE_ACTION handler (QR Phone Remote over WebSocket or BroadcastChannel)
  remoteActionHandlerRef.current = (msg) => {
    const action = typeof msg.action === 'string' ? msg.action : '';
    if (action === 'REQUEST_STATE') {
      const payload = {
        type: 'REMOTE_ACTION',
        action: 'REMOTE_STATE',
        state: {
          scenes: scenes.map((s) => ({
            id: s.id,
            name: s.name,
            cueNote: playlistSettings.cueNotes?.[s.id],
          })),
          activeSceneId,
          bpm: tapBpm ?? bpm,
          playlistSettings,
        },
      };
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(JSON.stringify(payload));
        } catch {
          // ignore
        }
      }
      try {
        syncChannelRef.current?.postMessage(payload);
      } catch {
        // ignore
      }
      return;
    }
    if (action === 'SELECT_SCENE' && typeof msg.sceneId === 'string') {
      handleSelectScene(msg.sceneId);
    } else if (action === 'STROBE_SET') {
      setPlaylistSettings((p) => ({ ...p, strobeActive: Boolean(msg.value) }));
    } else if (action === 'WHITEOUT_SET') {
      setPlaylistSettings((p) => ({ ...p, whiteoutActive: Boolean(msg.value) }));
    } else if (action === 'TOGGLE_BLACKOUT') {
      setPlaylistSettings((p) => ({ ...p, masterBlackout: !p.masterBlackout }));
    } else if (action === 'TOGGLE_LOCK') {
      setPlaylistSettings((p) => ({ ...p, showLocked: !p.showLocked }));
    } else if (action === 'TAP_TEMPO') {
      handleTapTempo();
    } else if (action === 'SET_SPEED' && typeof msg.value === 'number') {
      setPlaylistSettings((p) => ({
        ...p,
        globalSpeed: clampFinite(msg.value as number, 0, 3, 1),
      }));
    } else if (action === 'PANIC_RESET') {
      handlePanicReset();
    }
  };

  const handleRestoreAutoSave = useCallback(() => {
    void (async () => {
      try {
        const idbSnap = await getLatestAutosaveSnapshot();
        if (idbSnap) {
          setProject(normalizeProject(idbSnap.data));
          setLastAutoSaveAt(idbSnap.savedAt);
          showToast('Auto-save restored');
          return;
        }
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) {
          showToast('No auto-save');
          return;
        }
        setProject(normalizeProject(JSON.parse(raw) as Partial<ProjectData>));
        showToast('Auto-save restored');
      } catch {
        showToast('Restore failed');
      }
    })();
  }, [showToast]);

  const handleCleanupUnusedMedia = useCallback(() => {
    void (async () => {
      const referencedIds = collectProjectMediaIds([
        project,
        ...recentProjects.map((r) => r.data),
      ]);
      const result = await cleanupOrphanMedia(referencedIds);
      const nextStats = await getMediaStorageStats();
      setMediaStorageLabel(
        nextStats.count === 0
          ? 'No large media stored offline yet'
          : `${nextStats.count} cached item${nextStats.count === 1 ? '' : 's'} · ${formatBytes(nextStats.totalBytes)} on device`,
      );
      if (result.removedCount > 0) {
        showToast(`Cleaned ${result.removedCount} item${result.removedCount === 1 ? '' : 's'}`);
      } else {
        showToast('No unused media');
      }
    })();
  }, [project, recentProjects, showToast]);

  const handleMidiTrigger = useCallback(
    (binding: MidiBinding) => {
      if (binding.action === 'blackout') {
        setPlaylistSettings((p) => {
          const next = !p.masterBlackout;
          showToast(next ? 'Blackout on' : 'Blackout off');
          return { ...p, masterBlackout: next };
        });
      } else if (binding.action === 'strobe') {
        setPlaylistSettings((p) => {
          const next = !p.strobeActive;
          showToast(next ? 'Strobe on' : 'Strobe off');
          return { ...p, strobeActive: next };
        });
      } else if (binding.action === 'whiteout') {
        setPlaylistSettings((p) => {
          const next = !p.whiteoutActive;
          showToast(next ? 'Whiteout on' : 'Whiteout off');
          return { ...p, whiteoutActive: next };
        });
      } else if (binding.action === 'show_lock') {
        setPlaylistSettings((p) => {
          const next = !p.showLocked;
          showToast(next ? 'Stage locked' : 'Stage unlocked');
          return { ...p, showLocked: next };
        });
      } else if (binding.action === 'panic') {
        handlePanicReset();
      } else if (binding.action === 'tap_tempo') {
        handleTapTempo();
      } else if (binding.action === 'snapshot') {
        if (snapshotFnRef.current) {
          snapshotFnRef.current();
          showToast('Snapshot saved');
        }
      } else if (binding.action === 'speed_up') {
        setPlaylistSettings((p) => ({
          ...p,
          globalSpeed: Math.min(3, +((p.globalSpeed ?? 1) + 0.2).toFixed(2)),
        }));
      } else if (binding.action === 'speed_down') {
        setPlaylistSettings((p) => ({
          ...p,
          globalSpeed: Math.max(0.2, +((p.globalSpeed ?? 1) - 0.2).toFixed(2)),
        }));
      } else if (binding.action === 'undo') {
        handleUndo();
      } else if (binding.action === 'redo') {
        handleRedo();
      } else if (binding.action === 'next_scene' && scenes.length > 0) {
        const idx = scenes.findIndex((s) => s.id === activeSceneId);
        handleSelectScene(scenes[(idx + 1) % scenes.length].id);
      } else if (binding.action === 'prev_scene' && scenes.length > 0) {
        const idx = scenes.findIndex((s) => s.id === activeSceneId);
        handleSelectScene(scenes[(idx - 1 + scenes.length) % scenes.length].id);
      } else if (binding.action === 'toggle_play') {
        setStudioMode((m) => (m === 'fit' ? 'play' : 'fit'));
      }
    },
    [activeSceneId, handlePanicReset, handleRedo, handleSelectScene, handleTapTempo, handleUndo, scenes, showToast],
  );

  const midi = useMidi({ bindings: midiBindings, onTrigger: handleMidiTrigger });

  const handleCreateFromTemplate = useCallback(
    (templateId: StarterTemplateMeta['id']) => {
      stopCamera();
      stopLiveVideoIfActive();
      const tplProject = normalizeProject(createProjectFromTemplate(templateId));
      pastRef.current = [];
      futureRef.current = [];
      projectRef.current = tplProject;
      setPast([]);
      setFuture([]);
      setProject(tplProject);
      setSelectedShapeId(tplProject.shapes[0]?.id ?? null);
      setMultiSelectedIds([]);
      setEditKeystonePins(false);
      setToolMode('move');
      setOutputViewMode('editor');
      setIsPresenting(false);
      setCurrentScreen('editor');
      showToast(`Loaded ${tplProject.name}`);
    },
    [showToast, stopCamera, stopLiveVideoIfActive],
  );

  const handleRenameRecentProject = useCallback((id: string, newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const nowIso = new Date().toISOString();
    setRecentProjects((prev) =>
      prev.map((p) =>
        p.id === id
          ? { ...p, name: trimmed, updatedAt: nowIso, data: { ...p.data, name: trimmed, updatedAt: nowIso } }
          : p,
      ),
    );
    if (projectRef.current.id === id) {
      const synced: ProjectData = { ...projectRef.current, name: trimmed, updatedAt: nowIso };
      projectRef.current = synced;
      setProject(synced);
    }
    showToast(`Renamed to "${trimmed}"`);
  }, [showToast]);

  const handleDuplicateRecentProject = useCallback(
    (entry: RecentProjectEntry) => {
      const copyId = `${entry.id}_copy_${Date.now()}`;
      const copyName = `${entry.name} (Copy)`;
      const nowIso = new Date().toISOString();
      const copy: RecentProjectEntry = {
        ...entry,
        id: copyId,
        name: copyName,
        updatedAt: nowIso,
        data: {
          ...(JSON.parse(JSON.stringify(entry.data)) as ProjectData),
          id: copyId,
          name: copyName,
          updatedAt: nowIso,
        },
      };
      setRecentProjects((prev) => [copy, ...prev].slice(0, MAX_RECENT));
      showToast(`Duplicated "${entry.name}"`);
    },
    [showToast],
  );

  const handleExportArchive = useCallback(() => {
    const blob = new Blob([JSON.stringify({ projects: recentProjects }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lumenmap-projects-backup.json';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Backup exported');
  }, [recentProjects, showToast]);

  const handleImportArchive = useCallback(
    (entries: RecentProjectEntry[]) => {
      setRecentProjects((prev) => [...entries, ...prev].slice(0, 24));
      showToast(`Imported ${entries.length} project(s)`);
    },
    [showToast],
  );


  const handleResetScene = useCallback(() => {
    stopCamera();
    stopLiveVideoIfActive();
    const fresh = normalizeProject(createInitialProject());
    const histLimit = clampFinite(settings.undoLimit ?? MAX_HISTORY, 5, 100, MAX_HISTORY);
    const nextPast = [...pastRef.current.slice(-histLimit + 1), projectRef.current];
    pastRef.current = nextPast;
    futureRef.current = [];
    projectRef.current = fresh;
    setPast(nextPast);
    setFuture([]);
    setProject(fresh);
    setSelectedShapeId(null);
    setMultiSelectedIds([]);
    setToolMode('move');
    setEditKeystonePins(false);
    showToast('Scene cleared');
  }, [settings.undoLimit, showToast, stopCamera, stopLiveVideoIfActive]);

  const handleToggleToolMode = useCallback(() => {
    setToolMode((prev) => {
      const next = prev === 'move' ? 'warp' : 'move';
      if (next === 'warp') {
        setEditKeystonePins(true);
        if (outputViewMode === 'editor') setOutputViewMode('split');
        showToast('Warp mode');
      } else {
        setEditKeystonePins(false);
      }
      return next;
    });
  }, [outputViewMode, showToast]);

  const wasFullscreenRef = useRef(false);

  const exitPresentation = useCallback(() => {
    wasFullscreenRef.current = false;
    setIsPresenting(false);
    setFullscreenFailed(false);
    setIsFullscreenActive(false);
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    const ret = blackoutReturnRef.current;
    if (ret) {
      blackoutReturnRef.current = null;
      setCurrentScreen(ret.screen);
      setOutputViewMode(ret.outputViewMode);
    }
  }, []);

  const handleCornerDoubleTap = useCallback(() => {
    if (settings.doubleTapExit === false) return;
    const now = Date.now();
    if (now - lastCornerTapRef.current < 360) {
      lastCornerTapRef.current = 0;
      exitPresentation();
    } else {
      lastCornerTapRef.current = now;
    }
  }, [exitPresentation, settings.doubleTapExit]);

  const togglePresent = useCallback(() => {
    if (isPresenting) {
      exitPresentation();
    } else {
      setIsPresenting(true);
      setFullscreenFailed(false);
      setConnectModalOpen(false);
      const reqFs = document.documentElement.requestFullscreen;
      if (typeof reqFs === 'function') {
        Promise.resolve(reqFs.call(document.documentElement))
          .then(() => {
            wasFullscreenRef.current = true;
            setIsFullscreenActive(true);
          })
          .catch(() => {
            wasFullscreenRef.current = false;
            setFullscreenFailed(true);
            setIsFullscreenActive(false);
            showToast('Windowed fullscreen');
          });
      } else {
        wasFullscreenRef.current = false;
        setFullscreenFailed(true);
        setIsFullscreenActive(false);
        showToast('Windowed fullscreen');
      }
    }
  }, [exitPresentation, isPresenting, showToast]);

  // Keep Mirror Blackout return flow in sync when the browser consumes Escape to exit fullscreen
  useEffect(() => {
    if (IS_PROJECTOR_FEED_MODE) return;
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreenActive(active);
      if (active) {
        wasFullscreenRef.current = true;
      } else if (wasFullscreenRef.current && isPresenting) {
        exitPresentation();
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [exitPresentation, isPresenting]);

  // Windows shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA';
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (!inInput) { e.preventDefault(); handleUndo(); }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        if (!inInput) { e.preventDefault(); handleRedo(); }
        return;
      }
      if (!inInput && (e.ctrlKey || e.metaKey) && currentScreen === 'editor' && studioMode === 'fit' && outputViewMode === 'editor') {
        if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          setEditorViewZoom((prev) => ({
            ...prev,
            zoom: Math.min(3.0, +(prev.zoom + 0.2).toFixed(3)),
          }));
          return;
        }
        if (e.key === '-' || e.key === '_') {
          e.preventDefault();
          setEditorViewZoom((prev) => ({
            ...prev,
            zoom: Math.max(0.35, +(prev.zoom - 0.2).toFixed(3)),
          }));
          return;
        }
        if (e.key === '0') {
          e.preventDefault();
          setEditorViewZoom(DEFAULT_VIEW_ZOOM);
          return;
        }
      }
      if (inInput) return;

      const pressedLower = e.key.toLowerCase();
      if (!e.ctrlKey && !e.metaKey && !e.altKey && currentScreen === 'editor') {
        const matchedBinding = midiBindings.find(
          (b) => b.key && b.key.toLowerCase() === pressedLower,
        );
        if (matchedBinding) {
          e.preventDefault();
          handleMidiTrigger(matchedBinding);
          return;
        }
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (currentScreen === 'editor' && selectedShapeId && !isPresenting) {
          e.preventDefault();
          handleDeleteShape(selectedShapeId);
        }
      } else if (pressedLower === 'f') {
        if (currentScreen === 'editor') { e.preventDefault(); togglePresent(); }
      } else if (pressedLower === (settings.blackoutHotkey ?? 'b').toLowerCase()) {
        if (currentScreen === 'editor') {
          e.preventDefault();
          setPlaylistSettings((prev) => {
            const next = !prev.masterBlackout;
            showToast(next ? 'Blackout on' : 'Blackout off');
            return { ...prev, masterBlackout: next };
          });
        }
      } else if (/^[1-9]$/.test(e.key) && currentScreen === 'editor') {
        const idx = parseInt(e.key, 10) - 1;
        if (scenes[idx]) handleSelectScene(scenes[idx].id);
      } else if (e.key === 'Escape') {
        if (visualModalOpen) setVisualModalOpen(false);
        else if (libraryOpen) setLibraryOpen(false);
        else if (showDeckOpen) setShowDeckOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (connectModalOpen) setConnectModalOpen(false);
        else if (isPresenting) togglePresent();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [connectModalOpen, currentScreen, handleDeleteShape, handleMidiTrigger, handleRedo, handleSelectScene, handleUndo, isPresenting, libraryOpen, midiBindings, outputViewMode, scenes, selectedShapeId, settings.blackoutHotkey, settingsOpen, showDeckOpen, showToast, studioMode, togglePresent, visualModalOpen]);

  // Android hardware Back button & background/resume lifecycle handling (Capacitor)
  const androidBackHandlerRef = useRef<() => void>(() => {});
  androidBackHandlerRef.current = () => {
    if (savedProjectsOpen) setSavedProjectsOpen(false);
    else if (visualModalOpen) setVisualModalOpen(false);
    else if (libraryOpen) setLibraryOpen(false);
    else if (showDeckOpen) setShowDeckOpen(false);
    else if (settingsOpen) setSettingsOpen(false);
    else if (connectModalOpen) setConnectModalOpen(false);
    else if (addSheetOpen) setAddSheetOpen(false);
    else if (activeBuilder !== 'none') setActiveBuilder('none');
    else if (isPresenting) exitPresentation();
    else if (outputViewMode === 'split') {
      setOutputViewMode('editor');
      setEditKeystonePins(false);
      setToolMode('move');
    } else if (currentScreen === 'editor') {
      handleGoHome();
    } else {
      const now = Date.now();
      if (now - lastBackExitRef.current < 2200) {
        void CapApp.exitApp().catch(() => {});
      } else {
        lastBackExitRef.current = now;
        showToast('Press back to exit');
      }
    }
  };

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let disposed = false;
    let backHandle: { remove: () => Promise<void> } | null = null;
    let stateHandle: { remove: () => Promise<void> } | null = null;

    void CapApp.addListener('backButton', () => {
      androidBackHandlerRef.current();
    }).then((h) => {
      if (disposed) void h.remove();
      else backHandle = h;
    });

    void CapApp.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) {
        void offloadProjectMediaToIdb(project).then((compact) => saveAutosaveSnapshot(compact));
        if (!isPresenting) stopCamera();
      } else {
        setNativeKeepScreenOn(settings.keepScreenAwake !== false);
      }
    }).then((h) => {
      if (disposed) void h.remove();
      else stateHandle = h;
    });

    return () => {
      disposed = true;
      void backHandle?.remove();
      void stateHandle?.remove();
    };
  }, [isPresenting, project, settings.keepScreenAwake, stopCamera]);

  const selectedShape = project.shapes.find((s) => s.id === selectedShapeId) ?? null;

  const applyReceiverSyncPacket = useCallback((pkt: LiveProjectorSyncPacket) => {
    setRemoteDisconnected(false);
    if (pkt.project) {
      const merged = mergeOmittedHeavyMedia(normalizeProject(pkt.project), projectRef.current);
      projectRef.current = merged;
      setProject(merged);
      void hydrateProjectMediaRefs(merged).then(({ project: hydrated, changed }) => {
        if (changed) {
          projectRef.current = hydrated;
          setProject(hydrated);
        }
      });
    }
    if (pkt.playlistSettings) setPlaylistSettings(pkt.playlistSettings);
    if (pkt.audioSettings) setAudioSettings(pkt.audioSettings);
    if (typeof pkt.bpm === 'number') setBpm(pkt.bpm);
    if (Array.isArray(pkt.lfoChannels)) setLfoChannels(pkt.lfoChannels);
    if (typeof pkt.sceneFadeOpacity === 'number') setSceneFadeOpacity(pkt.sceneFadeOpacity);
  }, []);

  const projectorSync = useProjectorSync<LiveProjectorSyncPacket>(wsRoomId, {
    enabled: IS_PROJECTOR_FEED_MODE,
    relayUrl: wsServerUrl,
    enableWebSocket: false,
    onPacket: applyReceiverSyncPacket,
    onAudioFrame: (frame) => {
      if (frame && typeof frame === 'object') {
        applyRemoteAudioFrame(frame as SyncedAudioFrame);
      }
    },
    onVideoClock: (clocks) => {
      remoteVideoClocksRef.current = { ...remoteVideoClocksRef.current, ...clocks };
    },
    onRemoteDisconnect: () => {
      setRemoteDisconnected(true);
      try {
        window.close();
      } catch {
        // ignore
      }
    },
  });

  if (IS_REMOTE_CONTROL_MODE) {
    return <RemoteControlView roomId={wsRoomId} serverUrl={wsServerUrl} />;
  }

  if (IS_PROJECTOR_FEED_MODE) {
    if (remoteDisconnected) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-black p-6 text-center text-white">
          <div className="max-w-sm rounded-2xl border border-white/15 bg-[#161424] p-6 shadow-2xl">
            <h2 className="text-base font-semibold text-white">Disconnected by Studio Controller</h2>
            <p className="mt-2 text-xs leading-relaxed text-[#9E99B8]">
              This projector output feed was stopped by the studio host. You can close this window or wait for the studio to reconnect.
            </p>
            <button
              type="button"
              onClick={() => {
                try {
                  window.close();
                } catch {
                  // ignore
                }
              }}
              className="mt-4 rounded-xl bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
            >
              Close Window
            </button>
          </div>
        </div>
      );
    }

    const receiverRoute = playlistSettings.projectorRoutes?.[RECEIVER_SCREEN_ID];
    const routedScene =
      receiverRoute?.sceneId && receiverRoute.sceneId !== 'follow'
        ? (project.scenes ?? []).find((sc) => sc.id === receiverRoute.sceneId)
        : undefined;
    const receiverShapes = routedScene ? routedScene.shapes : project.shapes;
    const receiverPlaylist = receiverRoute?.blackout
      ? { ...playlistSettings, masterBlackout: true }
      : playlistSettings;

    const effectiveSyncStatus =
      wsStatus === 'connected' || projectorSync.status === 'connected'
        ? 'Connected'
        : wsStatus === 'connecting' || projectorSync.status === 'connecting'
          ? 'Connecting'
          : wsStatus === 'error' || projectorSync.status === 'offline'
            ? 'Offline'
            : 'Idle';
    const showWaitingOverlay = !projectorSync.hasState && receiverShapes.length === 0;

    return (
      <div
        onClick={() => {
          if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen?.().catch(() => {});
          }
        }}
        className="relative h-screen w-screen overflow-hidden bg-black"
      >
        <ProjectionStage
          shapes={receiverShapes}
          selectedShapeId={null}
          projector={project.projector}
          keystone={project.keystone}
          background={project.background}
          settings={settings}
          mappingStyle={mappingStyle}
          studioMode="play"
          gizmoMode="translate"
          useOrbitCamera={false}
          outputViewMode="projector"
          isPresenting
          editKeystonePins={false}
          liveVideoStream={liveVideoStream}
          audioLevelsRef={remoteAudioLevelsRef}
          audioSettings={audioSettings}
          playlistSettings={receiverPlaylist}
          sceneFadeOpacity={sceneFadeOpacity}
          lfoChannels={lfoChannels}
          bpm={bpm}
          syncAsReceiver
          remoteVideoClockRef={remoteVideoClocksRef}
          onSelectShape={() => {}}
          onTransformCommit={() => {}}
          onKeystoneChange={() => {}}
          videoElementRef={videoRef}
        />

        {showWaitingOverlay && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ backgroundColor: settings.standbyScreen?.bgColor || '#0d0b15' }}
            className="absolute inset-0 z-40 flex items-center justify-center p-6 text-center backdrop-blur-sm"
          >
            <div className="w-full max-w-sm space-y-4 rounded-2xl border border-white/10 bg-[#161424]/90 p-6 shadow-2xl">
              <div
                style={{
                  borderColor: `${settings.standbyScreen?.accentColor || '#9d7bfa'}66`,
                  backgroundColor: `${settings.standbyScreen?.accentColor || '#9d7bfa'}26`,
                  color: settings.standbyScreen?.accentColor || '#9d7bfa',
                }}
                className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border"
              >
                <Monitor className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-white">
                  {settings.standbyScreen?.title || 'Waiting for room state'}
                </h2>
                <p className="text-xs leading-relaxed text-zinc-400">
                  {settings.standbyScreen?.subtitle ||
                    'Open LumenMap on your studio controller to start streaming mapped shapes to this projector.'}
                </p>
              </div>

              <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#14111d] p-3 text-left text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-400">Room Code</span>
                  <span className="font-mono font-semibold text-white">{wsRoomId}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-400">Status</span>
                  <span
                    className={`font-semibold ${
                      effectiveSyncStatus === 'Connected'
                        ? 'text-[#34D399]'
                        : effectiveSyncStatus === 'Connecting'
                          ? 'text-amber-300'
                          : effectiveSyncStatus === 'Offline'
                            ? 'text-rose-300'
                            : 'text-zinc-300'
                    }`}
                  >
                    {effectiveSyncStatus}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-400">Relay</span>
                  <span className="truncate font-mono text-[11px] text-zinc-300">
                    {wsServerUrl ? wsServerUrl : 'No relay configured'}
                  </span>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    projectorSync.retry();
                    if (wsServerUrl && isValidWsUrl(wsServerUrl)) {
                      connectWsRelay(wsServerUrl, wsRoomId);
                    }
                  }}
                  className="flex-1 rounded-xl bg-[#9d7bfa] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#8c67f8]"
                >
                  Retry Sync
                </button>
                <button
                  type="button"
                  onClick={() => {
                    window.location.href = window.location.pathname;
                  }}
                  className="rounded-xl border border-white/15 bg-[#242136] px-4 py-2.5 text-xs font-semibold text-zinc-200 hover:bg-[#2f2b46]"
                >
                  Editor
                </button>
              </div>
            </div>
          </div>
        )}

        {!projectorFullscreen && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              document.documentElement.requestFullscreen?.().catch(() => {});
            }}
            className="absolute right-4 top-4 z-50 rounded-full border border-white/15 bg-black/75 px-3.5 py-1.5 text-[11px] font-medium text-white/80 backdrop-blur-sm transition-opacity hover:border-[#34D399]/60 hover:text-white"
          >
            Tap for Fullscreen Projector (#000000)
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={`flex h-screen w-screen flex-col overflow-hidden bg-[#161424] text-[#F1EFFA] ${settings.disableAppAnimations ? '[&_*]:!transition-none' : ''}`}>
      <input
        ref={fileLoadInputRef}
        type="file"
        accept="application/json,.json"
        onChange={handleLoadJsonFile}
        className="hidden"
      />

      {currentScreen === 'home' ? (
        <HomeScreen
          settings={settings}
          projectorConnected={projectorConnected}
          wiredConnected={wiredConnected}
          wirelessConnected={wirelessConnected}
          connectedSummary={connectedSummary}
          onDisconnectProjector={handleDisconnectProjector}
          recentProjects={recentProjects}
          onNewProject={handleNewProject}
          onOpenRecentProject={handleOpenRecentProject}
          onRenameRecentProject={handleRenameRecentProject}
          onDuplicateRecentProject={handleDuplicateRecentProject}
          onExportRecentProject={handleExportRecentProject}
          onDeleteRecentProject={handleDeleteRecentProject}
          onImportProjectJson={() => fileLoadInputRef.current?.click()}
          onOpenConnectProjector={handleOpenConnectModal}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenLibrary={() => setLibraryOpen(true)}
          onResumeProject={() => setSavedProjectsOpen(true)}
        />
      ) : (
        <>
          {!isPresenting && (
            <TopBar
              studioMode={studioMode}
              onToggleStudioMode={() => {
                setStudioMode((prev) => (prev === 'fit' ? 'play' : 'fit'));
                setAddSheetOpen(false);
              }}
              outputViewMode={outputViewMode}
              projectorConnected={projectorConnected}
              scenes={scenes}
              activeSceneId={activeSceneId}
              onSelectScene={handleSelectScene}
              onAddScene={handleAddScene}
              onDeleteScene={handleDeleteScene}
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              mappingStyle={mappingStyle}
              onCycleMappingStyle={handleCycleMappingStyle}
              canUndo={past.length > 0}
              canRedo={future.length > 0}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onOpenConnectProjector={() => handleOpenConnectModal('overview')}
              onSaveJson={handleSaveJson}
              onLoadJson={() => fileLoadInputRef.current?.click()}
              onResetScene={handleResetScene}
              onGoHome={handleGoHome}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenLibrary={() => setLibraryOpen(true)}
              onOpenShowDeck={() => setShowDeckOpen(true)}
              onOpenReactive={() => setReactiveOpen(true)}
              onOpenTimeline={() => setTimelineOpen(true)}
              onOpenSceneTools={() => setSceneToolsOpen(true)}
              audioReactiveEnabled={audioSettings.enabled}
              audioLevelsRef={audio.levelsRef}
              beatSyncInterval={beatSyncInterval}
              onChangeBeatSyncInterval={handleChangeBeatSyncInterval}
              queuedSceneId={queuedSceneId}
              onToggleAudioReactive={() => {
                const nextEnabled = !audioSettings.enabled;
                setAudioSettings((prev) => ({ ...prev, enabled: nextEnabled }));
                showToast(nextEnabled ? 'Reactive on' : 'Reactive off');
              }}
              onOpenMappingBackground={() => {
                setStudioMode('fit');
                setBackgroundDrawerOpen(true);
              }}
              onToggleSplitPreview={() => {
                setCurrentScreen('editor');
                if (outputViewMode === 'split') {
                  setOutputViewMode('editor');
                  showToast('Split off');
                } else {
                  setOutputViewMode('split');
                  setEditKeystonePins(false);
                  setToolMode('move');
                  showToast('Split on');
                }
              }}
              onAnyMenuOpenChange={setTopMenuOpen}
            />
          )}

          <main className="relative flex min-h-0 flex-1 overflow-hidden">
            <div
              className={`relative flex min-w-0 flex-1 overflow-hidden ${
                settings.leftHandedMode && !settings.inspectorFloating ? 'lg:flex-row-reverse' : ''
              }`}
            >
                <div
                  ref={stageBoxRef}
                  className="relative min-w-0 flex-1 overflow-hidden overscroll-none touch-none"
                >
                  {(() => {
                    const directMappingActive =
                      !isPresenting &&
                      !playlistSettings.showLocked &&
                      (outputViewMode === 'editor' || outputViewMode === 'split') &&
                      studioMode === 'fit' &&
                      !editKeystonePins &&
                      toolMode !== 'warp' &&
                      activeBuilder === 'none';

                    const edPct = `${activeSplitEditorRatio * 100}%`;
                    const projPct = `${(1 - activeSplitEditorRatio) * 100}%`;
                    const splitBoundsClass =
                      outputViewMode === 'split'
                        ? splitPlacement === 'right'
                          ? 'inset-y-0 left-0'
                          : splitPlacement === 'left'
                            ? 'inset-y-0 right-0'
                            : splitPlacement === 'top'
                              ? 'inset-x-0 bottom-0'
                              : 'inset-x-0 top-0'
                        : 'inset-0';
                    const splitBoundsStyle: React.CSSProperties | undefined =
                      outputViewMode === 'split'
                        ? splitPlacement === 'right' || splitPlacement === 'left'
                          ? { width: edPct }
                          : { height: edPct }
                        : undefined;
                    const anyBlockingModalOpen =
                      settingsOpen ||
                      visualModalOpen ||
                      sketchModalOpen ||
                      savedProjectsOpen ||
                      saveModalOpen ||
                      connectModalOpen ||
                      libraryOpen ||
                      showDeckOpen ||
                      reactiveOpen ||
                      timelineOpen ||
                      sceneToolsOpen;
                    const anyEditorOverlayOpen =
                      topMenuOpen ||
                      addSheetOpen ||
                      backgroundDrawerOpen ||
                      activeBuilder !== 'none' ||
                      mobileInspectorOpen ||
                      anyBlockingModalOpen;

                    return (
                      <>
                        <div
                          style={
                            !isPresenting && studioMode === 'play' && outputViewMode === 'editor'
                              ? { height: `calc(100% - ${playDockHeightVh}vh - 80px)` }
                              : undefined
                          }
                          className={`relative transition-all duration-150 ${
                            !isPresenting && studioMode === 'play' && outputViewMode === 'editor'
                              ? ''
                              : 'h-full'
                          } ${
                            !isPresenting &&
                            studioMode === 'play' &&
                            outputViewMode === 'editor' &&
                            playPreviewLayout === 'split'
                              ? 'w-1/2'
                              : 'w-full'
                          }`}
                        >
                        <ProjectionStage
                          shapes={renderedStageShapes}
                          selectedShapeId={
                            toolMode === 'warp' || studioMode === 'play' || activeBuilder !== 'none'
                              ? null
                              : selectedShapeId
                          }
                          selectedShapeIds={
                            toolMode === 'warp' || studioMode === 'play' || activeBuilder !== 'none'
                              ? []
                              : multiSelectedIds
                          }
                          projector={project.projector}
                          keystone={project.keystone}
                          background={project.background}
                          settings={settings}
                          mappingStyle={mappingStyle}
                          studioMode={studioMode}
                          gizmoMode={gizmoMode}
                          useOrbitCamera={false}
                          outputViewMode={outputViewMode}
                          isPresenting={isPresenting}
                          editKeystonePins={editKeystonePins}
                          liveVideoStream={liveVideoStream}
                          cameraStream={cameraStream}
                          audioLevelsRef={audio.levelsRef}
                          audioSettings={audioSettings}
                          playlistSettings={playlistSettings}
                          sceneFadeOpacity={effectiveSceneFadeOpacity}
                          showMapChecker={showMapChecker && studioMode === 'fit'}
                          bgKeyChecker={bgKeyChecker && studioMode === 'fit'}
                          timelineWipe={
                            timelineOverrides?.wipeDir
                              ? {
                                  dir: timelineOverrides.wipeDir,
                                  progress: timelineOverrides.wipeProgress ?? 1,
                                }
                              : null
                          }
                          directMappingActive={directMappingActive}
                          hideEmptyState={activeBuilder !== 'none'}
                          lfoChannels={lfoChannels}
                          bpm={bpm}
                          splitLayout={splitLayout}
                          splitPlacement={splitPlacement}
                          splitEditorRatio={activeSplitEditorRatio}
                          onChangeSplitEditorRatio={handleChangeSplitEditorRatio}
                          secondaryOrientation={secondaryOrientation}
                          hideSplitDivider={anyEditorOverlayOpen}
                          autoHideSplitEditorBar={outputViewMode === 'split' && splitPreviewEditorBar === 'auto_hide'}
                          bottomDockHidden={bottomDockHidden}
                          editorViewZoom={
                            !isPresenting &&
                            studioMode === 'fit' &&
                            (outputViewMode === 'editor' || outputViewMode === 'split')
                              ? editorViewZoom
                              : undefined
                          }
                          onSelectShape={(id) => {
                            setSelectedShapeId(id);
                            if (id && toolMode === 'warp') setToolMode('move');
                          }}
                          onTransformCommit={handleTransformCommit}
                          onKeystoneChange={handleKeystoneCorners}
                          onClearTestPattern={() => {
                            handleUpdateKeystone({ testPattern: 'none', showTestGrid: false });
                            showToast('Pattern cleared');
                          }}
                          onUpdateShapeMeshWarp={handleUpdateShapeMeshWarp}
                          onRegisterSnapshot={(fn) => {
                            snapshotFnRef.current = fn;
                          }}
                          onReportVideoClock={(shapeId, timeSec) => {
                            controllerVideoClocksRef.current[shapeId] = timeSec;
                          }}
                          paused={anyBlockingModalOpen}
                          videoElementRef={videoRef}
                        />
                        </div>

                        {/* Draggable Keystone pack controls (hideable & freely draggable anywhere inside the projector screen) */}
                        {!isPresenting && outputViewMode === 'split' && !anyEditorOverlayOpen && (
                          <SplitKeystonePack
                            stageSize={stageBoxSize}
                            splitPlacement={splitPlacement}
                            splitEditorRatio={activeSplitEditorRatio}
                            outputAspectPreset={settings.outputAspectPreset}
                            splitLayout={splitLayout}
                            editKeystonePins={editKeystonePins}
                            showKeystoneControls={Boolean(settings.showKeystoneControls)}
                            keystonePackPos={settings.keystonePackPos}
                            onSetSecondaryOrientation={handleSetSecondaryOrientation}
                            onSetSecondaryPosition={handleSetSecondaryPosition}
                            onToggleKeystonePins={() => setEditKeystonePins((v) => !v)}
                            onHideKeystonePack={() => handleUpdateSettings({ showKeystoneControls: false })}
                            onShowKeystonePack={() => handleUpdateSettings({ showKeystoneControls: true })}
                            onExitSplit={() => {
                              setOutputViewMode('editor');
                              setEditKeystonePins(false);
                              setToolMode('move');
                            }}
                            onChangeKeystonePackPos={(pos) => handleUpdateSettings({ keystonePackPos: pos })}
                            editorBottomClearance={directMappingActive ? 156 : 16}
                          />
                        )}

                        {directMappingActive && (
                          <CanvasMappingOverlay
                            shapes={project.shapes}
                            selectedShapeId={selectedShapeId}
                            projector={project.projector}
                            settings={settings}
                            mappingStyle={mappingStyle}
                            showMapChecker={showMapChecker}
                            onToggleMapChecker={() => setShowMapChecker((v) => !v)}
                            viewZoom={editorViewZoom}
                            onChangeViewZoom={setEditorViewZoom}
                            canUndo={past.length > 0}
                            canRedo={future.length > 0}
                            onUndo={handleUndo}
                            onRedo={handleRedo}
                            onSelectShape={setSelectedShapeId}
                            onSelectedIdsChange={setMultiSelectedIds}
                            onUpdateShape={handleUpdateShape}
                            onBatchUpdateShapes={handleBatchUpdateShapes}
                            onTransformShapes={handleTransformShapes}
                            onReorderShape={handleReorderShape}
                            onDuplicateShape={handleDuplicateShape}
                            onDeleteShape={handleDeleteShape}
                            onBatchDuplicateShapes={handleBatchDuplicateShapes}
                            onBatchDeleteShapes={handleBatchDeleteShapes}
                            onOpenAddSheet={() => setAddSheetOpen(true)}
                            onOpenSelectVisual={() => setVisualModalOpen(true)}
                            onOpenBgRemover={(sh) =>
                              setPngRemoverState({
                                mode: 'edit',
                                shapeId: sh.id,
                                initialImageUrl:
                                  (sh.visualSource === 'image' || sh.type === 'png') && sh.mediaDataUrl
                                    ? sh.mediaDataUrl
                                    : undefined,
                                initialFileName:
                                  (sh.visualSource === 'image' || sh.type === 'png') && sh.mediaDataUrl
                                    ? sh.mediaFileName
                                    : undefined,
                              })
                            }
                            bgKeyChecker={bgKeyChecker}
                            onToggleBgKeyChecker={() => setBgKeyChecker((v) => !v)}
                            onOpenInspector={() => setMobileInspectorOpen(true)}
                            hideBottomDock={backgroundDrawerOpen}
                            isSplitMode={outputViewMode === 'split'}
                            autoHideDock={outputViewMode === 'split' && splitPreviewEditorBar === 'auto_hide'}
                            bottomDockHidden={bottomDockHidden}
                            onToggleBottomDockHidden={handleToggleBottomDockHidden}
                            boundsClassName={splitBoundsClass}
                            boundsStyle={splitBoundsStyle}
                          />
                        )}

                        {!isPresenting && studioMode === 'play' && outputViewMode === 'editor' && (
                          <>
                            {/* Flat Visual Preview Overlay (Visual Only or Split Right Half) */}
                            {playPreviewLayout !== 'stage' && (() => {
                              const activePlayShape =
                                project.shapes.find((s) => s.id === selectedShapeId) ??
                                project.shapes[0] ??
                                null;
                              const backdrop = activePlayShape
                                ? getShapeVisualBackdrop(activePlayShape)
                                : null;
                              const c = activePlayShape?.visualCrop;
                              const cMinX = c ? Math.min(c.tl.x, c.bl.x) : 0;
                              const cMaxX = c ? Math.max(c.tr.x, c.br.x) : 1;
                              const cMinY = c ? Math.min(c.bl.y, c.br.y) : 0;
                              const cMaxY = c ? Math.max(c.tl.y, c.tr.y) : 1;
                              const isCropped = cMinX > 0.01 || cMaxX < 0.99 || cMinY > 0.01 || cMaxY < 0.99;

                              return (
                                <div
                                  style={{ bottom: 'var(--lumen-play-dock-h, 148px)' }}
                                  className={`pointer-events-none absolute top-0 z-20 flex items-center justify-center overflow-hidden bg-[#090810] ${
                                    playPreviewLayout === 'split'
                                      ? 'right-0 w-1/2 border-l border-white/15'
                                      : 'inset-x-0'
                                  }`}
                                >
                                  {backdrop ? (
                                    <div className="relative h-full w-full overflow-hidden">
                                      <div
                                        className="absolute inset-0"
                                        style={{
                                          background: backdrop.imageUrl || backdrop.videoUrl ? undefined : backdrop.background,
                                          filter: backdrop.filter,
                                          opacity: backdrop.opacity,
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
                                            muted={settings.muteImportedVideos}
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
                                      {isCropped && (
                                        <div
                                          style={{
                                            left: `${cMinX * 100}%`,
                                            top: `${(1 - cMaxY) * 100}%`,
                                            width: `${Math.max(5, (cMaxX - cMinX) * 100)}%`,
                                            height: `${Math.max(5, (cMaxY - cMinY) * 100)}%`,
                                            boxShadow: '0 0 0 9999px rgba(9, 8, 16, 0.65)',
                                          }}
                                          className="absolute border-2 border-white/90"
                                        />
                                      )}
                                      <span className="absolute left-2.5 top-2.5 rounded-md bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white/90">
                                        {playPreviewLayout === 'split' ? 'Visual' : activePlayShape?.name ?? 'Visual'}
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="px-4 text-center text-xs text-[#9E99B8]">
                                      No active visual
                                    </div>
                                  )}
                                </div>
                              );
                            })()}

                            {/* Split Stage label */}
                            {playPreviewLayout === 'split' && (
                              <span className="pointer-events-none absolute left-2.5 top-2.5 z-20 rounded-md bg-black/65 px-2 py-0.5 text-[10px] font-medium text-[#34D399]">
                                Stage
                              </span>
                            )}

                            {/* 3 Stacked Floating Preview Layout Buttons */}
                            <div
                              style={{ bottom: 'calc(var(--lumen-play-dock-h, 148px) + 12px)' }}
                              className={`pointer-events-auto absolute z-30 flex flex-col gap-1.5 rounded-2xl border border-white/10 bg-[#161424]/85 p-1 backdrop-blur-md ${
                                settings.leftHandedMode ? 'left-3' : 'right-3'
                              }`}
                            >
                              {(
                                [
                                  { id: 'stage' as const, label: 'Stage output only', Icon: Monitor },
                                  { id: 'visual' as const, label: 'Visual source only', Icon: ImageIcon },
                                  { id: 'split' as const, label: 'Split stage and visual', Icon: Columns2 },
                                ] as const
                              ).map(({ id, label, Icon }) => {
                                const active = playPreviewLayout === id;
                                return (
                                  <button
                                    key={id}
                                    type="button"
                                    title={label}
                                    aria-label={label}
                                    onClick={() => setPlayPreviewLayout(id)}
                                    className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                                      active
                                        ? 'bg-[#8B7CF6] text-white shadow'
                                        : 'text-[#9E99B8] hover:bg-white/10 hover:text-white'
                                    }`}
                                  >
                                    <Icon className="h-4 w-4" />
                                  </button>
                                );
                              })}
                            </div>

                            <PlayModeDock
                              shapes={project.shapes}
                              selectedShapeId={selectedShapeId}
                              dockHeightVh={playDockHeightVh}
                              onChangeDockHeightVh={setPlayDockHeightVh}
                              onSelectShape={setSelectedShapeId}
                              onUpdateShape={handleUpdateShape}
                              onApplyAdjustToAll={(patch) =>
                                commitProject(
                                  (prev) => ({
                                    ...prev,
                                    shapes: prev.shapes.map((s) => ({ ...s, ...patch })),
                                  }),
                                  false,
                                )
                              }
                              onDuplicateShape={handleDuplicateShape}
                              onDeleteShape={handleDeleteShape}
                              onReorderShape={handleReorderShape}
                              onOpenSelectVisual={() => setVisualModalOpen(true)}
                              visualSlots={activeSceneVisualSlots}
                              activeVisualSlotId={activeVisualSlotId}
                              onSelectVisualSlot={(slotId) => {
                                setActiveVisualSlotId(slotId);
                                const slot = activeSceneVisualSlots.find((s) => s.id === slotId);
                                if (slot && slot.shapeIds.length > 0) {
                                  setSelectedShapeId(slot.shapeIds[0]);
                                }
                              }}
                              onAddVisualSlot={handleAddVisualSlot}
                              onToggleVisualSlotFullProjector={handleToggleVisualSlotFullProjector}
                              onToggleVisualSlotShape={handleToggleVisualSlotShape}
                              onAssignVisualSlotAll={handleAssignVisualSlotAll}
                              onClearVisualSlot={handleClearVisualSlot}
                              onDuplicateVisualSlot={handleDuplicateVisualSlot}
                              onDeleteVisualSlot={handleDeleteVisualSlot}
                              onToggleVisualSlotHidden={handleToggleVisualSlotHidden}
                              onReorderVisualSlot={handleReorderVisualSlot}
                            />
                          </>
                        )}

                        {!isPresenting && activeBuilder === 'cube' && (
                          <CubeBuilderOverlay
                            projector={project.projector}
                            shapeCount={project.shapes.length}
                            viewZoom={editorViewZoom}
                            mappingStyle={mappingStyle}
                            snapGridEnabled={settings.snapGridEnabled}
                            snapGridSize={settings.snapGridSize ?? 16}
                            onCycleMappingStyle={handleCycleMappingStyle}
                            onCancel={() => setActiveBuilder('none')}
                            onConfirm={(faces) =>
                              handleConfirmMultipleShapes(faces, 'Added cube')
                            }
                          />
                        )}

                        {!isPresenting && activeBuilder === 'box' && (
                          <BoxBuilderOverlay
                            projector={project.projector}
                            shapeCount={project.shapes.length}
                            viewZoom={editorViewZoom}
                            mappingStyle={mappingStyle}
                            snapGridEnabled={settings.snapGridEnabled}
                            snapGridSize={settings.snapGridSize ?? 16}
                            onCycleMappingStyle={handleCycleMappingStyle}
                            onCancel={() => setActiveBuilder('none')}
                            onConfirm={(faces) =>
                              handleConfirmMultipleShapes(faces, 'Added box')
                            }
                          />
                        )}

                        {!isPresenting && (
                          <AddShapeSheet
                            studioMode={studioMode}
                            isOpen={addSheetOpen}
                            onToggleAddSheet={() => setAddSheetOpen((v) => !v)}
                            onAddShape={handleAddShape}
                            onAddParametricShape={handleAddParametricShape}
                            onAddQuickRig={handleAddQuickRig}
                            currentShapes={project.shapes}
                            selectedShapes={project.shapes.filter(
                              (s) => s.id === selectedShapeId || multiSelectedIds.includes(s.id),
                            )}
                            customQuickLayouts={customQuickLayouts}
                            hiddenBuiltInRigs={hiddenBuiltInRigs}
                            onSaveCustomQuickLayouts={handleSaveCustomQuickLayouts}
                            onSaveHiddenBuiltInRigs={handleSaveHiddenBuiltInRigs}
                            onApplyQuickLayout={handleApplyQuickLayout}
                            onNotify={showToast}
                            onOpenMappingBackground={() => {
                              setBackgroundDrawerOpen(true);
                            }}
                            onOpenSelectVisual={() => setVisualModalOpen(true)}
                            toolMode={toolMode}
                            onToggleToolMode={handleToggleToolMode}
                            gizmoMode={gizmoMode}
                            onChangeGizmoMode={setGizmoMode}
                            hasSelectedShape={selectedShapeId !== null}
                            onOpenInspector={() => setMobileInspectorOpen(true)}
                            hideDock={directMappingActive || studioMode === 'play' || activeBuilder !== 'none' || backgroundDrawerOpen}
                            showTestGrid={project.keystone.showTestGrid}
                            onToggleTestGrid={() => {
                              const next = !project.keystone.showTestGrid;
                              handleUpdateKeystone({ showTestGrid: next, testPattern: next ? 'grid' : 'none' });
                              showToast(next ? 'Grid on' : 'Grid off');
                            }}
                            testPattern={project.keystone.testPattern ?? 'none'}
                            onChangeTestPattern={(pat: TestPatternMode) => {
                              handleUpdateKeystone({ testPattern: pat, showTestGrid: pat === 'grid' });
                              showToast(pat === 'none' ? 'Pattern cleared' : `Pattern: ${pat.replace(/_/g, ' ')}`);
                            }}
                            leftHandedMode={Boolean(settings.leftHandedMode)}
                            oneHandedMode={Boolean(settings.oneHandedMode)}
                            visualsLabel={settings.buttonLabels?.visuals}
                            addShapeLabel={settings.buttonLabels?.addShape}
                          />
                        )}

                        <MappingBackgroundDrawer
                          isOpen={!isPresenting && backgroundDrawerOpen && outputViewMode !== 'projector'}
                          onClose={() => setBackgroundDrawerOpen(false)}
                          background={project.background}
                          cameraActive={cameraActive}
                          cameraError={cameraError}
                          cameraFacingMode={cameraFacingMode}
                          onChangeCameraFacingMode={handleChangeCameraFacingMode}
                          onUpdateBackground={handleUpdateBackground}
                          onStartCamera={startCamera}
                          onStopCamera={stopCamera}
                          onFreezeCamera={freezeCamera}
                          onResumeCamera={resumeCamera}
                        />
                      </>
                    );
                  })()}

                  {isPresenting && (
                    <>
                      <div onClick={handleCornerDoubleTap} aria-hidden="true" className="absolute left-0 top-0 z-50 h-20 w-20 cursor-pointer" />
                      <div onClick={handleCornerDoubleTap} aria-hidden="true" className="absolute bottom-0 left-0 z-50 h-20 w-20 cursor-pointer" />
                      <div onClick={handleCornerDoubleTap} aria-hidden="true" className="absolute bottom-0 right-0 z-50 h-20 w-20 cursor-pointer" />
                      <button
                        type="button"
                        onClick={togglePresent}
                        className={`absolute right-4 top-4 z-50 flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#161424]/80 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm transition-opacity hover:opacity-100 hover:bg-[#242136] ${
                          fullscreenFailed || !isFullscreenActive ? 'opacity-85 shadow-lg' : 'opacity-25'
                        }`}
                      >
                        <Minimize2 className="h-3.5 w-3.5" />
                        Exit (Esc)
                      </button>
                    </>
                  )}
                </div>

                {/* Desktop Dockable or Floating Draggable & Resizable Inspector Panel */}
                {!isPresenting && !isTouchLayout && (() => {
                  const isFloating = Boolean(settings.inspectorFloating);
                  const pos = settings.floatingInspectorPos ?? { x: 24, y: 72 };
                  const rawSize = settings.floatingInspectorSize ?? { w: 340, h: 520 };
                  const measuredHeader =
                    typeof document !== 'undefined'
                      ? parseInt(getComputedStyle(document.documentElement).getPropertyValue('--lumen-header-h') || '58', 10) || 58
                      : 58;
                  const minY = measuredHeader + 8;
                  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
                  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
                  const effW = Math.min(rawSize.w, Math.max(270, vw - 32));
                  const effH = Math.min(rawSize.h, Math.max(280, vh - minY - 16));
                  const maxX = Math.max(12, vw - effW - 12);
                  const maxY = Math.max(minY, vh - effH - 12);
                  const clampedX = Math.max(12, Math.min(maxX, pos.x));
                  const clampedY = Math.max(minY, Math.min(maxY, pos.y));
                  const size = { w: effW, h: effH };

                  const startFloatingDrag = (e: React.PointerEvent<HTMLDivElement>) => {
                    if ((e.target as HTMLElement).closest('button')) return;
                    e.preventDefault();
                    const startX = e.clientX;
                    const startY = e.clientY;
                    const origX = clampedX;
                    const origY = clampedY;
                    const onMove = (ev: PointerEvent) => {
                      const nextX = Math.max(12, Math.min(maxX, origX + (ev.clientX - startX)));
                      const nextY = Math.max(minY, Math.min(maxY, origY + (ev.clientY - startY)));
                      handleUpdateSettings({ floatingInspectorPos: { x: Math.round(nextX), y: Math.round(nextY) } });
                    };
                    const onUp = () => {
                      window.removeEventListener('pointermove', onMove);
                      window.removeEventListener('pointerup', onUp);
                    };
                    window.addEventListener('pointermove', onMove);
                    window.addEventListener('pointerup', onUp);
                  };

                  const startFloatingResize = (e: React.PointerEvent<HTMLDivElement>) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const startX = e.clientX;
                    const startY = e.clientY;
                    const origW = size.w;
                    const origH = size.h;
                    const onMove = (ev: PointerEvent) => {
                      const maxW = Math.max(270, Math.min(540, vw - clampedX - 12));
                      const maxH = Math.max(280, vh - clampedY - 12);
                      const nextW = Math.max(270, Math.min(maxW, origW + (ev.clientX - startX)));
                      const nextH = Math.max(280, Math.min(maxH, origH + (ev.clientY - startY)));
                      handleUpdateSettings({ floatingInspectorSize: { w: Math.round(nextW), h: Math.round(nextH) } });
                    };
                    const onUp = () => {
                      window.removeEventListener('pointermove', onMove);
                      window.removeEventListener('pointerup', onUp);
                    };
                    window.addEventListener('pointermove', onMove);
                    window.addEventListener('pointerup', onUp);
                  };

                  return (
                    <div
                      style={
                        isFloating
                          ? {
                              left: clampedX,
                              top: clampedY,
                              width: size.w,
                              height: size.h,
                            }
                          : undefined
                      }
                      className={
                        isFloating
                          ? 'fixed z-[56] hidden overflow-hidden rounded-2xl border border-white/15 bg-[#161424]/95 shadow-2xl backdrop-blur-md lg:flex'
                          : 'hidden h-full lg:flex'
                      }
                    >
                      <InspectorPanel
                        shapes={project.shapes}
                        selectedShapeId={selectedShapeId}
                        searchQuery=""
                        projector={project.projector}
                        keystone={project.keystone}
                        background={project.background}
                        editKeystonePins={editKeystonePins}
                        cameraActive={cameraActive}
                        cameraError={cameraError}
                        cameraFacingMode={cameraFacingMode}
                        onChangeCameraFacingMode={handleChangeCameraFacingMode}
                        enableMaskMode={settings.enableMaskMode}
                        onOpenSelectVisual={() => setVisualModalOpen(true)}
                        onSelectShape={setSelectedShapeId}
                        onUpdateShape={handleUpdateShape}
                        onDuplicateShape={handleDuplicateShape}
                        onDeleteShape={handleDeleteShape}
                        onReorderShape={handleReorderShape}
                        onUpdateProjector={handleUpdateProjector}
                        onUpdateKeystone={handleUpdateKeystone}
                        onResetKeystone={handleResetKeystone}
                        onToggleEditKeystonePins={() => setEditKeystonePins((v) => !v)}
                        onUpdateBackground={handleUpdateBackground}
                        onStartCamera={startCamera}
                        onStopCamera={stopCamera}
                        onFreezeCamera={freezeCamera}
                        onResumeCamera={resumeCamera}
                        audioSettings={audioSettings}
                        audioActive={audio.active}
                        audioSource={audio.source}
                        audioFileName={audio.fileName}
                        audioError={audio.error}
                        onUpdateAudioSettings={(patch) =>
                          setAudioSettings((prev) => ({ ...prev, ...patch }))
                        }
                        onStartAudioMic={audio.startMic}
                        onStartAudioFile={audio.startFile}
                        onStopAudio={audio.stop}
                        playlistSettings={playlistSettings}
                        onUpdatePlaylistSettings={(patch) =>
                          setPlaylistSettings((prev) => ({ ...prev, ...patch }))
                        }
                        onCopyShapeToNextScene={handleCopyShapeToNextScene}
                        onAutoDetectCorners={handleAutoDetectCorners}
                        effectPacks={effectPacks}
                        onSaveEffectPack={handleSaveEffectPack}
                        onApplyEffectPack={handleApplyEffectPack}
                        panelSizePct={inspectorSizePct}
                        onChangePanelSizePct={setInspectorSizePct}
                        isFloating={isFloating}
                        dockLeft={Boolean(settings.leftHandedMode) && !isFloating}
                        onDragHeaderStart={startFloatingDrag}
                        onToggleFloating={() =>
                          handleUpdateSettings({ inspectorFloating: !isFloating })
                        }
                        onOpenBgRemover={(sh) =>
                          setPngRemoverState({
                            mode: 'edit',
                            shapeId: sh.id,
                            initialImageUrl: sh.mediaDataUrl,
                            initialFileName: sh.mediaFileName,
                          })
                        }
                      />
                      {isFloating && (
                        <div
                          onPointerDown={startFloatingResize}
                          title="Drag to resize inspector"
                          className="absolute bottom-0 right-0 z-20 h-4 w-4 cursor-nwse-resize rounded-tl-md bg-white/10 hover:bg-[#8B7CF6]/70"
                        />
                      )}
                    </div>
                  );
                })()}

                {/* Mobile / Bottom Sheet Inspector ("More" menu from bottom dock) */}
                {!isPresenting && mobileInspectorOpen && (
                  <div
                    className="fixed inset-0 z-[65] flex flex-col justify-end bg-black/45 touch-manipulation"
                    role="dialog"
                    aria-modal="true"
                    onPointerDown={(e) => {
                      (e.currentTarget as HTMLDivElement).dataset.bd = e.target === e.currentTarget ? '1' : '0';
                    }}
                    onClick={(e) => {
                      if (e.target === e.currentTarget && (e.currentTarget as HTMLDivElement).dataset.bd === '1') {
                        setMobileInspectorOpen(false);
                      }
                      (e.currentTarget as HTMLDivElement).dataset.bd = '0';
                    }}
                  >
                    <div
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        height: `${inspectorSheetHeightVh}vh`,
                        maxHeight: 'calc(100dvh - env(safe-area-inset-top, 0px) - 12px)',
                      }}
                      className={`flex w-full flex-col rounded-t-3xl border-t border-white/15 bg-[#161424] pb-[env(safe-area-inset-bottom)] text-[#F1EFFA] shadow-2xl ${
                        isDraggingInspectorSheet ? '' : 'transition-[height] duration-150 ease-out'
                      }`}
                    >
                      {/* Top drag handle for swipe up / swipe down sizing (identical to Add Shape) */}
                      <div
                        tabIndex={0}
                        onPointerDown={handleInspectorSheetResizeStart}
                        role="separator"
                        aria-orientation="horizontal"
                        aria-valuemin={35}
                        aria-valuemax={92}
                        aria-valuenow={inspectorSheetHeightVh}
                        aria-label="Drag up or down to resize Inspector panel"
                        className="flex shrink-0 cursor-ns-resize touch-none justify-center pt-2.5 pb-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B7CF6]"
                      >
                        <div className="h-1.5 w-11 rounded-full bg-white/30 transition-colors hover:bg-[#8B7CF6]" />
                      </div>

                      {/* Header */}
                      <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <SlidersHorizontal className="h-4 w-4 text-[#34D399]" />
                          <h3 className="text-base font-semibold text-white">
                            {selectedShape ? `${selectedShape.name} — Inspector` : 'Studio Inspector'}
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setMobileInspectorOpen(false)}
                          aria-label="Close inspector"
                          className="flex h-10 w-10 items-center justify-center rounded-xl text-[#9E99B8] touch-manipulation hover:bg-white/5 hover:text-white active:bg-white/10"
                        >
                          <X className="h-5 w-5" />
                        </button>
                      </div>

                      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                        <InspectorPanel
                          isMobileDrawer
                          shapes={project.shapes}
                          selectedShapeId={selectedShapeId}
                          searchQuery=""
                          projector={project.projector}
                          keystone={project.keystone}
                          background={project.background}
                          editKeystonePins={editKeystonePins}
                          cameraActive={cameraActive}
                          cameraError={cameraError}
                          cameraFacingMode={cameraFacingMode}
                          onChangeCameraFacingMode={handleChangeCameraFacingMode}
                          enableMaskMode={settings.enableMaskMode}
                          onOpenSelectVisual={() => {
                            setMobileInspectorOpen(false);
                            setVisualModalOpen(true);
                          }}
                          onSelectShape={setSelectedShapeId}
                          onUpdateShape={handleUpdateShape}
                          onDuplicateShape={handleDuplicateShape}
                          onDeleteShape={handleDeleteShape}
                          onReorderShape={handleReorderShape}
                          onUpdateProjector={handleUpdateProjector}
                          onUpdateKeystone={handleUpdateKeystone}
                          onResetKeystone={handleResetKeystone}
                          onToggleEditKeystonePins={() => setEditKeystonePins((v) => !v)}
                          onUpdateBackground={handleUpdateBackground}
                          onStartCamera={startCamera}
                          onStopCamera={stopCamera}
                          onFreezeCamera={freezeCamera}
                          onResumeCamera={resumeCamera}
                          audioSettings={audioSettings}
                          audioActive={audio.active}
                          audioSource={audio.source}
                          audioFileName={audio.fileName}
                          audioError={audio.error}
                          onUpdateAudioSettings={(patch) =>
                            setAudioSettings((prev) => ({ ...prev, ...patch }))
                          }
                          onStartAudioMic={audio.startMic}
                          onStartAudioFile={audio.startFile}
                          onStopAudio={audio.stop}
                          playlistSettings={playlistSettings}
                          onUpdatePlaylistSettings={(patch) =>
                            setPlaylistSettings((prev) => ({ ...prev, ...patch }))
                          }
                          onCopyShapeToNextScene={handleCopyShapeToNextScene}
                          onAutoDetectCorners={handleAutoDetectCorners}
                          effectPacks={effectPacks}
                          onSaveEffectPack={handleSaveEffectPack}
                          onApplyEffectPack={handleApplyEffectPack}
                          onOpenBgRemover={(sh) => {
                            setMobileInspectorOpen(false);
                            setPngRemoverState({
                              mode: 'edit',
                              shapeId: sh.id,
                              initialImageUrl: sh.mediaDataUrl,
                              initialFileName: sh.mediaFileName,
                            });
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
          </main>
        </>
      )}

      {/* Full Select Visual Picker */}
      {visualModalOpen && (
        <Suspense fallback={null}>
          <SelectVisualModal
            isOpen={visualModalOpen}
            onClose={() => setVisualModalOpen(false)}
            activePreset={selectedShape?.effect.preset}
            recentVisuals={recentVisuals}
            targetShapeName={selectedShape?.name ?? null}
            onApplyPreset={handleApplyVisualPreset}
            onApplySmartRecipe={handleApplySmartRecipe}
            currentEffect={selectedShape?.effect ?? null}
            currentAudioSettings={audioSettings}
            customSmartRecipes={customSmartRecipes}
            hiddenBuiltInRecipes={hiddenBuiltInRecipes}
            pinnedSmartRecipes={pinnedSmartRecipes}
            onSaveCustomSmartRecipes={handleSaveCustomSmartRecipes}
            onSaveHiddenBuiltInRecipes={handleSaveHiddenBuiltInRecipes}
            onSavePinnedSmartRecipes={handleSavePinnedSmartRecipes}
            onNotify={showToast}
            onApplySolidColor={handleApplySolidColor}
            onImportImage={handleImportImageVisual}
            onImportVideo={handleImportVideoVisual}
            onApplySketch={handleApplySketchVisual}
            onOpenSketchAnimation={() => setSketchModalOpen(true)}
            onToggleLiveVideoInput={handleToggleLiveVideoInput}
            liveVideoActive={Boolean(liveVideoStream)}
            cameraFacingMode={cameraFacingMode}
            onChangeCameraFacingMode={handleChangeCameraFacingMode}
            audioActive={audio.active}
            onStartMic={() => {
              setAudioSettings((prev) => ({ ...prev, enabled: true }));
              void audio.startMic();
            }}
            onStartAudioFile={(file) => {
              setAudioSettings((prev) => ({ ...prev, enabled: true }));
              void audio.startFile(file);
            }}
            onOpenReactive={() => setReactiveOpen(true)}
          />
        </Suspense>
      )}

      {/* Sketch Animation Feature Modal */}
      {sketchModalOpen && (
        <Suspense fallback={null}>
          <SketchAnimationModal
            isOpen={sketchModalOpen}
            onClose={() => setSketchModalOpen(false)}
            shapes={project.shapes}
            activeShapeId={selectedShapeId}
            activeSceneName={scenes.find((sc) => sc.id === activeSceneId)?.name ?? 'Scene 1'}
            onSaveSketch={handleSaveSketchAnimation}
          />
        </Suspense>
      )}

      {/* Transparent PNG Auto & Manual Background Remover Modal */}
      {Boolean(pngRemoverState) && (
        <Suspense fallback={null}>
          <TransparentPngModal
            isOpen={Boolean(pngRemoverState)}
            mode={pngRemoverState?.mode ?? 'create'}
            initialImageUrl={pngRemoverState?.initialImageUrl}
            initialFileName={pngRemoverState?.initialFileName}
            onCancel={() => setPngRemoverState(null)}
            onConfirm={handleConfirmTransparentPng}
          />
        </Suspense>
      )}

      {/* Full General Settings Screen */}
      {settingsOpen && (
        <Suspense fallback={null}>
          <GeneralSettingsView
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onBack={() => setSettingsOpen(false)}
            isTouchLayout={isTouchLayout}
            onToggleTouchLayout={() => {
              setIsTouchLayout((v) => !v);
              setMobileInspectorOpen(false);
              showToast(!isTouchLayout ? 'Touch layout' : 'Desktop layout');
            }}
            onImportProjectJson={() => fileLoadInputRef.current?.click()}
            onRestoreAutoSave={handleRestoreAutoSave}
            lastAutoSaveAt={lastAutoSaveAt}
            mediaStorageLabel={mediaStorageLabel}
            onCleanupUnusedMedia={handleCleanupUnusedMedia}
            audioReactiveEnabled={audioSettings.enabled}
            onToggleAudioReactive={() => {
              const nextEnabled = !audioSettings.enabled;
              setAudioSettings((prev) => ({ ...prev, enabled: nextEnabled }));
              showToast(nextEnabled ? 'Reactive on' : 'Reactive off');
            }}
            onNotify={showToast}
            onReloadFromBackup={() => {
              const reloadedProj = loadSavedProject();
              projectRef.current = reloadedProj;
              setProject(reloadedProj);
              setRecentProjects(loadRecentProjects());
              setMidiBindings(loadMidiBindings());
              setCustomQuickLayouts(loadCustomQuickLayouts());
              setHiddenBuiltInRigs(loadHiddenBuiltInRigs());
              setCustomSmartRecipes(loadCustomSmartRecipes());
              setHiddenBuiltInRecipes(loadHiddenBuiltInRecipes());
              setPinnedSmartRecipes(loadPinnedSmartRecipes());
              try {
                const rawPacks = localStorage.getItem('lumenmap_effect_packs_v1');
                if (rawPacks) setEffectPacks(JSON.parse(rawPacks) as EffectPresetPack[]);
              } catch {
                // ignore
              }
              try {
                const rawSnaps = localStorage.getItem('lumenmap_scene_snapshots');
                if (rawSnaps) setSceneSnapshots(JSON.parse(rawSnaps) as SceneSnapshotEntry[]);
              } catch {
                // ignore
              }
              applyLayoutSpacingCssVars(loadLayoutSpacing());
              applyStudioThemeCssVars({
                ...DEFAULT_STUDIO_SETTINGS,
                ...(reloadedProj.settings ?? {}),
              });
            }}
          />
        </Suspense>
      )}

      {/* Project Library & Starter Templates Modal */}
      <ProjectLibraryModal
        isOpen={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        projects={recentProjects}
        onOpenProject={handleOpenRecentProject}
        onCreateFromTemplate={handleCreateFromTemplate}
        onRenameProject={handleRenameRecentProject}
        onDuplicateProject={handleDuplicateRecentProject}
        onDeleteProject={handleDeleteRecentProject}
        onExportArchive={handleExportArchive}
        onImportArchive={handleImportArchive}
      />

      {/* Saved Projects Modal (triggered by Home "Open Project" button) */}
      <SavedProjectsModal
        isOpen={savedProjectsOpen}
        onClose={() => setSavedProjectsOpen(false)}
        projects={recentProjects}
        onOpenProject={handleOpenRecentProject}
        onCreateProject={handleNewProject}
        onRenameProject={handleRenameRecentProject}
        onDuplicateProject={handleDuplicateRecentProject}
        onDeleteProject={handleDeleteRecentProject}
        onExportArchive={handleExportArchive}
        onImportArchive={handleImportArchive}
      />

      {/* In-App Save Project Confirm Modal (Save / Save As / Rename / Delete / Optional JSON Export) */}
      <SaveProjectModal
        isOpen={saveModalOpen}
        onClose={() => setSaveModalOpen(false)}
        project={project}
        isSavedInRecents={recentProjects.some((p) => p.id === project.id)}
        onSave={handleSaveCurrentProject}
        onSaveAs={handleSaveAsProject}
        onRename={handleRenameCurrentProject}
        onDelete={() => {
          if (project.id) handleDeleteRecentProject(project.id);
        }}
        onExportJson={handleExportProjectJson}
        onOpenSavedProjects={() => setSavedProjectsOpen(true)}
      />

      {/* Live Show Deck, Routing, QR Remote, MIDI & Throw Calculator */}
      <ShowDeckModal
        isOpen={showDeckOpen}
        onClose={() => setShowDeckOpen(false)}
        scenes={scenes}
        activeSceneId={activeSceneId}
        onSelectScene={handleSelectScene}
        playlistSettings={playlistSettings}
        onUpdatePlaylist={(patch) =>
          setPlaylistSettings((prev) => ({ ...prev, ...patch }))
        }
        studioMode={studioMode}
        onToggleStudioMode={() =>
          setStudioMode((prev) => (prev === 'fit' ? 'play' : 'fit'))
        }
        onTakeSnapshot={() => {
          if (snapshotFnRef.current) {
            snapshotFnRef.current();
            showToast('Snapshot saved');
          }
        }}
        onTapTempo={handleTapTempo}
        tapBpm={tapBpm}
        bpm={bpm}
        onChangeBpm={setBpm}
        detectedBpm={audio.detectedBpm}
        autoBpmSync={Boolean(audioSettings.autoBpmSync)}
        onToggleAutoBpmSync={() =>
          setAudioSettings((prev) => ({ ...prev, autoBpmSync: !prev.autoBpmSync }))
        }
        onPanicReset={handlePanicReset}
        liveReceivers={liveReceivers}
        remoteControlUrl={remoteControlUrl}
        wsRoomId={wsRoomId}
        onNotify={showToast}
        midiBindings={midiBindings}
        midiSupported={midi.supported}
        midiConnectedCount={midi.connectedCount}
        lastMidiNote={midi.lastNote}
        onUpdateMidiBinding={(id, patch) =>
          setMidiBindings((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)))
        }
        onResetMidiBindings={() => {
          setMidiBindings(DEFAULT_MIDI_BINDINGS);
          showToast('Shortcuts reset');
        }}
      />

      {/* Connect Projector Modal */}
      {connectModalOpen && (
        <Suspense fallback={null}>
          <ConnectProjectorModal
            isOpen={connectModalOpen}
            onClose={() => setConnectModalOpen(false)}
            outputViewMode={outputViewMode}
            secondaryOrientation={secondaryOrientation}
            secondaryProjectorPosition={splitPlacement}
            onChangeSecondaryOrientation={handleSetSecondaryOrientation}
            onChangeSecondaryProjectorPosition={handleSetSecondaryPosition}
            onLaunchProjectorWindow={handleLaunchProjectorWindow}
            onOpenSecondaryWindow={() => {
              setCurrentScreen('editor');
              setStudioMode('fit');
              setOutputViewMode('split');
              setEditKeystonePins(false);
              setToolMode('move');
              showToast('Split on');
            }}
            onStartBlackoutMode={() => {
              blackoutReturnRef.current = {
                screen: currentScreen,
                outputViewMode,
              };
              setCurrentScreen('editor');
              setOutputViewMode('projector');
              setConnectModalOpen(false);
              setIsPresenting(true);
              document.documentElement.requestFullscreen?.().catch(() => {});
            }}
        onResetOutputToEditor={() => {
          setOutputViewMode('editor');
          setEditKeystonePins(false);
          setToolMode('move');
        }}
        projectorFeedUrl={projectorFeedUrl}
        lanAddresses={lanAddresses}
        serverPort={serverPort}
        liveReceivers={liveReceivers}
        detectedScreens={detectedScreens}
        onDetectScreens={handleDetectScreens}
        screenDetectionSupported={screenDetectionSupported}
        nativeDisplay={nativeDisplay}
        nativeDualScreenAvailable={nativeDualScreenAvailable}
        presentationSupported={presentationSupported}
        presentationConnected={presentationActive}
        onStartPresentationCast={handleStartPresentationCast}
        onCopyProjectorUrl={handleCopyProjectorUrl}
        initialView={connectModalView}
        projectorConnected={projectorConnected}
        wiredConnected={wiredConnected}
        wirelessConnected={wirelessConnected}
        onDisconnectProjector={handleDisconnectProjector}
        wsRoomId={wsRoomId}
        wsServerUrl={wsServerUrl}
        wsStatus={wsStatus}
        wsError={wsError}
        onConnectWsRelay={connectWsRelay}
        onDisconnectWsRelay={handleDisconnectWsRelay}
        onRegenerateRoomId={handleRegenerateRoomId}
        wirelessScan={wirelessScan}
        onScanWirelessProjectors={handleScanWirelessProjectors}
        onCancelWirelessScan={handleCancelWirelessScan}
        nativeWirelessScanAvailable={isNativeWirelessScanAvailable()}
        onOpenNativeDisplaySettings={openNativeWirelessDisplaySettings}
        isEmbeddedPreview={isEmbeddedPreviewFrame()}
        screenDetailsError={screenDetailsError}
        onDismissScreenDetailsError={() => setScreenDetailsError(null)}
        wsReconnectInfo={wsReconnectInfo}
        isNativeApk={isCapacitorNativeApp()}
        isDesktopApp={isDesktopApp}
        platformKind={platformKind}
        networkLoopbackOnly={networkLoopbackOnly}
        wirelessScanSupported={wirelessScanSupported}
        audioSyncActive={audio.active && audioSettings.enabled}
        videoSyncActive={project.shapes.some((s) => s.visualSource === 'video')}
      />
        </Suspense>
      )}

      {/* Coordinated Top & Bottom HUD Notifications (zero collision with TopBar, Canvas HUD row, or Active Bottom Docks) */}
      {(() => {
        const hudMappingBarActive =
          !isPresenting &&
          !playlistSettings.showLocked &&
          (outputViewMode === 'editor' || outputViewMode === 'split') &&
          studioMode === 'fit' &&
          !editKeystonePins &&
          toolMode !== 'warp' &&
          activeBuilder === 'none';
        const topAnchorExpr =
          currentScreen === 'editor'
            ? hudMappingBarActive
              ? 'calc(var(--lumen-header-h, 56px) + 60px)'
              : 'calc(var(--lumen-header-h, 56px) + 8px)'
            : 'calc(env(safe-area-inset-top, 0px) + 12px)';
        const bottomAnchorExpr =
          currentScreen === 'editor'
            ? studioMode === 'play'
              ? 'calc(var(--lumen-play-dock-h, 148px) + 12px)'
              : 'calc(max(var(--lumen-editor-bottom-h, 76px), 76px) + 12px)'
            : 'calc(env(safe-area-inset-bottom, 0px) + 16px)';

        const pos = settings.toastPosition ?? 'bottom';
        const isTopToast = pos === 'top' || pos === 'top-left' || pos === 'top-right';
        const showStandardToast = Boolean(toast && !undoToast && !cameraPermissionError && !isPresenting);
        const showOfflineBanner = Boolean(!isOnline && !IS_PROJECTOR_FEED_MODE && !isPresenting);
        const showCompareBadge = Boolean(compareSnapshotId && !sceneToolsOpen && !isPresenting);
        const showStageHealth = Boolean(
          playlistSettings.stageHealthVisible && !isPresenting && currentScreen === 'editor',
        );

        const renderToastPill = () =>
          showStandardToast && toast ? (
            <div className="pointer-events-auto flex max-w-[88vw] items-center gap-2.5 rounded-full border border-[#34D399]/40 bg-[#242136]/95 px-3.5 py-1.5 text-xs font-medium text-white shadow-xl backdrop-blur-md">
              <span className="truncate">{toast.message}</span>
              {toast.onUndo && settings.toastShowUndo !== false && (
                <button
                  type="button"
                  onClick={() => {
                    const fn = toast.onUndo;
                    setToast(null);
                    fn?.();
                  }}
                  className="shrink-0 rounded-full bg-[#8B7CF6] px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-[#7A6AE6]"
                >
                  Undo
                </button>
              )}
            </div>
          ) : null;

        return (
          <>
            {/* Top Ordered Notification & Telemetry Stack */}
            {(showOfflineBanner || showCompareBadge || showStageHealth || (showStandardToast && isTopToast)) && (
              <div
                style={{ top: topAnchorExpr }}
                className="pointer-events-none fixed inset-x-3 z-[58] flex flex-col gap-1.5"
              >
                {showOfflineBanner && (
                  <div className="flex justify-center">
                    <div className="pointer-events-auto flex max-w-[92vw] items-center gap-2 rounded-full border border-amber-400/45 bg-[#242136] px-4 py-1.5 text-xs font-medium text-amber-200 shadow-xl">
                      <span>Offline — local editing works, wireless sync paused</span>
                    </div>
                  </div>
                )}

                {showCompareBadge && (
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={() => setCompareSnapshotId(null)}
                      className="pointer-events-auto rounded-full border border-[#34D399]/60 bg-[#161424]/95 px-4 py-1.5 text-xs font-semibold text-[#a7f3d0] shadow-xl backdrop-blur-sm hover:bg-[#34D399]/20"
                    >
                      A/B Snapshot Preview · Tap to exit
                    </button>
                  </div>
                )}

                {(showStageHealth || (showStandardToast && isTopToast)) && (
                  <div
                    className={`flex flex-wrap items-start gap-2 ${
                      pos === 'top-left'
                        ? 'justify-start'
                        : pos === 'top-right'
                          ? 'justify-between'
                          : 'justify-between'
                    }`}
                  >
                    {showStageHealth && (
                      <div
                        className={`pointer-events-auto flex items-center gap-2 rounded-xl border border-white/15 bg-[#161424]/92 px-3 py-1.5 font-mono text-[11px] text-[#F1EFFA] shadow-xl backdrop-blur-md ${
                          settings.leftHandedMode ? 'order-last ml-auto' : ''
                        }`}
                      >
                        <span className="text-[#34D399]">{stageFps} FPS</span>
                        <span className="text-white/25">·</span>
                        <span>{tapBpm ?? bpm} BPM</span>
                        <span className="text-white/25">·</span>
                        <span>{liveReceivers.length} Out</span>
                        {playlistSettings.showLocked && (
                          <>
                            <span className="text-white/25">·</span>
                            <button
                              type="button"
                              onClick={() => setPlaylistSettings((p) => ({ ...p, showLocked: false }))}
                              className="font-sans text-[10px] font-semibold text-amber-300 hover:text-amber-200"
                            >
                              Locked
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={handlePanicReset}
                          className="ml-1 rounded-md border border-rose-400/40 bg-rose-500/15 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-rose-200 hover:bg-rose-500/25"
                        >
                          Reset
                        </button>
                      </div>
                    )}

                    {showStandardToast && isTopToast && (
                      <div
                        className={`flex ${
                          pos === 'top-right'
                            ? 'ml-auto justify-end'
                            : pos === 'top-left'
                              ? 'justify-start'
                              : 'flex-1 justify-center'
                        }`}
                      >
                        {renderToastPill()}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Bottom Coordinated Notification Dock */}
            {((cameraPermissionError && !isPresenting) ||
              (undoToast && !isPresenting) ||
              (showStandardToast && !isTopToast)) && (
              <div
                style={{ bottom: bottomAnchorExpr }}
                className={`pointer-events-none fixed inset-x-3 z-[62] flex flex-col gap-2 ${
                  pos === 'bottom-left' && !cameraPermissionError && !undoToast
                    ? 'items-start'
                    : pos === 'bottom-right' && !cameraPermissionError && !undoToast
                      ? 'items-end'
                      : 'items-center'
                }`}
              >
                {cameraPermissionError && !isPresenting && (
                  <div className="pointer-events-auto flex w-full max-w-md items-start justify-between gap-3 rounded-2xl border border-amber-400/40 bg-[#242136] p-3.5 text-xs text-amber-100 shadow-2xl">
                    <span className="leading-relaxed">{cameraPermissionError}</span>
                    <button
                      type="button"
                      onClick={() => setCameraPermissionError(null)}
                      aria-label="Dismiss camera permission notice"
                      className="shrink-0 rounded-lg p-1.5 hover:bg-white/10"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {undoToast && !isPresenting && (
                  <div className="pointer-events-auto flex max-w-[92vw] items-center gap-3 rounded-full border border-[#8B7CF6]/50 bg-[#242136] px-4 py-2 text-xs text-white shadow-2xl">
                    <span className="truncate">{undoToast.message}</span>
                    <button
                      type="button"
                      onClick={undoToast.onUndo}
                      className="shrink-0 rounded-full bg-[#6855D6] px-3 py-1 font-semibold text-white hover:bg-[#5B48C4]"
                    >
                      Undo
                    </button>
                  </div>
                )}

                {showStandardToast && !isTopToast && renderToastPill()}
              </div>
            )}
          </>
        );
      })()}

      {activeBuilder === 'text' && (
        <TextMappingModal
          isOpen
          onCancel={() => setActiveBuilder('none')}
          onConfirm={handleConfirmTextShape}
        />
      )}

      {activeBuilder === 'outline' && (
        <OutlineDrawOverlay
          projector={project.projector}
          shapeCount={project.shapes.length}
          viewZoom={editorViewZoom}
          mappingStyle={mappingStyle}
          snapGridEnabled={settings.snapGridEnabled}
          snapGridSize={settings.snapGridSize ?? 16}
          onCycleMappingStyle={handleCycleMappingStyle}
          onCancel={() => setActiveBuilder('none')}
          onComplete={(newShape) =>
            handleConfirmMultipleShapes([newShape], 'Added outline')
          }
        />
      )}

      <ReactiveModal
        isOpen={reactiveOpen}
        onClose={() => setReactiveOpen(false)}
        bpm={tapBpm ?? bpm}
        detectedBpm={audio.detectedBpm}
        onChangeBpm={setBpm}
        onTapTempo={handleTapTempo}
        audioActive={audio.active}
        audioSource={audio.source}
        audioFileName={audio.fileName}
        audioError={audio.error}
        audioLevelsRef={audio.levelsRef}
        audioSettings={audioSettings}
        onStartMic={audio.startMic}
        onStartAudioFile={audio.startFile}
        onStartSystemAudio={audio.startSystemAudio}
        onStopAudio={audio.stop}
        onUpdateAudioSettings={(patch) => setAudioSettings((prev) => ({ ...prev, ...patch }))}
        midiSupported={midi.supported}
        midiConnectedCount={midi.connectedCount}
        lastMidiNote={midi.lastNote}
        midiBindings={midiBindings}
        onUpdateMidiBinding={(id, patch) =>
          setMidiBindings((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)))
        }
        lfoChannels={lfoChannels}
        onUpdateLfo={(id, patch) =>
          setLfoChannels((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)))
        }
      />

      <TimelineModal
        isOpen={timelineOpen}
        onClose={() => setTimelineOpen(false)}
        scenes={scenes}
        activeSceneId={activeSceneId}
        onSelectScene={handleSelectScene}
        onAddScene={handleAddScene}
        sequence={timelineSequence}
        onChangeSequence={(nextSeq) => {
          setTimelineSequence(nextSeq);
          setTimelineCues(nextSeq.cues);
          setBpm(nextSeq.bpm);
          commitProject(
            (prev) => ({ ...prev, timelineSequence: nextSeq }),
            false,
          );
        }}
        playing={timelinePlaying}
        onTogglePlaying={(next) =>
          setTimelinePlaying((prev) => (typeof next === 'boolean' ? next : !prev))
        }
        playhead={timelinePlayhead}
        onSeekPlayhead={(sec) => {
          setTimelinePlayhead(sec);
          const hit = timelineSequence.cues.find(
            (c) => sec >= c.startSec && sec < c.startSec + c.durationSec,
          );
          if (hit && hit.sceneId !== activeSceneId) handleSelectScene(hit.sceneId);
        }}
        overrides={timelineOverrides}
        audioUrl={timelineAudioUrl}
        onAudioFileSelected={(file) => {
          const url = URL.createObjectURL(file);
          setTimelineAudioUrl((prev) => {
            if (prev && prev.startsWith('blob:')) {
              try { URL.revokeObjectURL(prev); } catch { /* ignore */ }
            }
            return url;
          });
        }}
      />

      {/* Hidden synced audio playback element for Timeline Audio Track */}
      {timelineAudioUrl && (
        <audio
          ref={timelineAudioElRef}
          src={timelineAudioUrl}
          muted={Boolean(timelineSequence.audioTrack?.muted)}
          className="hidden"
        />
      )}

      {/* Compact floating mini-transport while Timeline runs live outside the modal */}
      {timelinePlaying && !timelineOpen && !isPresenting && (
        <div className="pointer-events-auto fixed left-1/2 top-16 z-[60] flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/15 bg-[#19152a]/92 px-3 py-1.5 text-xs text-white shadow-xl backdrop-blur-md">
          <button
            type="button"
            onClick={() => setTimelinePlaying(false)}
            aria-label="Pause timeline"
            className="flex h-6 w-6 items-center justify-center rounded-full bg-[#8B7CF6] text-white hover:bg-[#7A68F0]"
          >
            <Pause className="h-3 w-3" />
          </button>
          <span className="max-w-[110px] truncate font-medium">
            {scenes.find((s) => s.id === activeSceneId)?.name ?? 'Timeline'}
          </span>
          <span className="font-mono text-[11px] text-[#34D399] tabular-nums">
            {`${Math.floor(timelinePlayhead / 60)}:${String(Math.floor(timelinePlayhead % 60)).padStart(2, '0')}`}
          </span>
          <button
            type="button"
            onClick={() => setTimelineOpen(true)}
            className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-[#d5d0eb] hover:bg-white/20 hover:text-white"
          >
            Timeline
          </button>
        </div>
      )}

      <SceneToolsDrawer
        isOpen={sceneToolsOpen}
        onClose={() => setSceneToolsOpen(false)}
        snapshots={sceneSnapshots}
        compareSnapshotId={compareSnapshotId}
        onSaveSnapshot={handleSaveSceneSnapshot}
        onRestoreSnapshot={handleRestoreSceneSnapshot}
        onDeleteSnapshot={handleDeleteSceneSnapshot}
        onToggleCompareSnapshot={setCompareSnapshotId}
        pastStates={past}
        futureStates={future}
        currentShapeCount={project.shapes.length}
        onJumpToPast={handleJumpToPast}
        onJumpToFuture={handleJumpToFuture}
      />

      {/* Snapshot A/B Preview & Stage Health Strip are rendered in the coordinated Top HUD Stack above */}

      {showSplash && (
        <SplashScreen
          disableAnimations={project.settings?.disableAppAnimations}
          customTitle={settings.customAppTitle}
          customSubtitle={settings.customAppSubtitle}
          skipSplash={Boolean(settings.skipSplash)}
          onFinish={() => setShowSplash(false)}
        />
      )}
    </div>
  );
}
