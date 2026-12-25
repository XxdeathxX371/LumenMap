import React, { useCallback, useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import { Columns2, Image as ImageIcon, Minimize2, Monitor, X } from 'lucide-react';
import {
  AudioReactiveSettings,
  BackgroundSettings,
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
  ScenePreset,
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
  Vec2,
  WirelessScanState,
  WsRelayStatus,
} from './types/studio';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style as StatusBarStyle } from '@capacitor/status-bar';
import { SplashScreen as CapSplashScreen } from '@capacitor/splash-screen';
import {
  isCapacitorNativeApp,
  isEmbeddedPreviewFrame,
  isNativeDualScreenAvailable,
  isNativeWirelessScanAvailable,
  isValidWsUrl,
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
import { createInitialProject, createProjectFromTemplate, createShape, StarterTemplateMeta } from './data/defaultScene';
import { GODOT_PROJECT_FILES } from './data/godotFiles';
import { TopBar } from './components/TopBar';
import { ProjectionStage } from './components/ProjectionStage';
import { AddShapeSheet } from './components/AddShapeSheet';
import { InspectorPanel } from './components/InspectorPanel';
import { GodotBlueprintView } from './components/GodotBlueprintView';
import { ConnectProjectorModal, ConnectModalView } from './components/ConnectProjectorModal';
import { HomeScreen, RecentProjectEntry } from './components/HomeScreen';
import { SelectVisualModal } from './components/SelectVisualModal';
import { SketchAnimationModal } from './components/SketchAnimationModal';
import { GeneralSettingsView } from './components/GeneralSettingsView';
import { ProjectLibraryModal } from './components/ProjectLibraryModal';
import { SavedProjectsModal } from './components/SavedProjectsModal';
import { ShowDeckModal } from './components/ShowDeckModal';
import { SplashScreen } from './components/SplashScreen';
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
import {
  DEFAULT_VIEW_ZOOM,
  EditorViewZoom,
  clampFinite,
  isConvexQuad,
} from './utils/stageProjection';

const STORAGE_KEY = 'lumenmap_studio_project_v2';
const RECENT_PROJECTS_KEY = 'lumenmap_recent_projects_v2';
const LIVE_SYNC_CHANNEL = 'lumenmap_live_sync_v1';
const LIVE_SYNC_STORAGE_KEY = 'lumenmap_live_sync_state_v1';
const IS_PROJECTOR_FEED_MODE =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('projector') === '1';
const MAX_HISTORY = 40;
const MAX_RECENT = 8;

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
    settings: { ...DEFAULT_STUDIO_SETTINGS, ...(raw.settings ?? {}) },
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
  const [showSplash, setShowSplash] = useState(!IS_PROJECTOR_FEED_MODE);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [visualModalOpen, setVisualModalOpen] = useState(false);
  const [sketchModalOpen, setSketchModalOpen] = useState(false);
  const [savedProjectsOpen, setSavedProjectsOpen] = useState(false);
  const [studioMode, setStudioMode] = useState<StudioMode>('fit');

  const [past, setPast] = useState<ProjectData[]>([]);
  const [future, setFuture] = useState<ProjectData[]>([]);

  const [activeWorkspace, setActiveWorkspace] = useState<'studio' | 'godot'>('studio');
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
    workspace: 'studio' | 'godot';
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
  const [broadcastReceivers, setBroadcastReceivers] = useState<LiveReceiverInfo[]>([]);
  const [wsReceivers, setWsReceivers] = useState<LiveReceiverInfo[]>([]);
  const [wsStatus, setWsStatus] = useState<WsRelayStatus>('disconnected');
  const [wsError, setWsError] = useState<string | null>(null);
  const [wsRoomId, setWsRoomId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const fromUrl = new URLSearchParams(window.location.search).get('room');
      if (fromUrl && /^[a-zA-Z0-9_-]{4,32}$/.test(fromUrl)) return fromUrl;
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
  });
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
  const [exportingZip, setExportingZip] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [showMapChecker, setShowMapChecker] = useState(true);
  const [activeBuilder, setActiveBuilder] = useState<'none' | 'text' | 'outline' | 'cube' | 'box'>('none');
  const [reactiveOpen, setReactiveOpen] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [backgroundDrawerOpen, setBackgroundDrawerOpen] = useState(false);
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
  const lastCornerTapRef = useRef<number>(0);

  // Mapping Background Camera state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Live Video Input stream (played inside mapped shapes!)
  const [liveVideoStream, setLiveVideoStream] = useState<MediaStream | null>(null);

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
  });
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
  const [midiBindings, setMidiBindings] = useState<MidiBinding[]>([
    { id: 'mb_blackout', label: 'Master Blackout', action: 'blackout', key: 'b', midiNote: 60 },
    { id: 'mb_next', label: 'Next Scene', action: 'next_scene', key: 'n', midiNote: 62 },
    { id: 'mb_prev', label: 'Previous Scene', action: 'prev_scene', key: 'p', midiNote: 64 },
    { id: 'mb_play', label: 'Toggle Play / Fit', action: 'toggle_play', key: ' ', midiNote: 65 },
  ]);
  const [tapBpm, setTapBpm] = useState<number | null>(null);
  const tapTimesRef = useRef<number[]>([]);
  const snapshotFnRef = useRef<(() => void) | null>(null);

  const fileLoadInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number>(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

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
  }, [currentScreen, activeWorkspace]);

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

  // Sync UI Accent Theme to root <html> attribute
  useEffect(() => {
    document.documentElement.dataset.accent = settings.accentTheme ?? 'purple';
  }, [settings.accentTheme]);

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
          showToast('Project media too large for browser cache — export JSON to save');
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

  // Subscribe to native Android Capacitor DisplayManager / Presentation hardware events
  useEffect(() => {
    return subscribeNativeDisplayChanges((info) => {
      setNativeDisplay(info);
    });
  }, []);

  // Fetch local LAN IP addresses from the Express server so smart projectors on Wi-Fi can scan the real address
  useEffect(() => {
    if (IS_PROJECTOR_FEED_MODE) return;
    let cancelled = false;
    fetch('/api/network-info')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { port?: number; lanAddresses?: string[] } | null) => {
        if (cancelled || !data) return;
        if (typeof data.port === 'number') setServerPort(data.port);
        if (Array.isArray(data.lanAddresses)) setLanAddresses(data.lanAddresses);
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

  const nativeDualScreenAvailable = isNativeDualScreenAvailable();
  const screenDetectionSupported = typeof window !== 'undefined' && 'getScreenDetails' in window;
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
      if (isCapacitorNativeApp()) return '';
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

  const projectorWindowRef = useRef<Window | null>(null);

  const handleDetectScreens = useCallback(async () => {
    if (typeof window === 'undefined' || !('getScreenDetails' in window)) {
      setScreenDetailsError(
        'This browser does not expose multi-screen detection. Open the projector window manually and drag it onto your HDMI display.',
      );
      showToast('Multi-screen detection is not supported in this browser');
      return;
    }
    setScreenDetailsError(null);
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
      showToast(extCount > 0 ? `Detected ${extCount} extended display${extCount === 1 ? '' : 's'}` : 'Only 1 display detected — set OS to Extend mode');
    } catch {
      setScreenDetailsError(
        'Screen placement permission was denied. Click the lock/settings icon in your browser address bar → Allow "Window management" / "Multi-screen", then tap Detect Displays again.',
      );
      showToast('Screen detection permission was denied');
    }
  }, [showToast]);

  const handleLaunchProjectorWindow = useCallback(async (chosenScreen?: DetectedScreenInfo) => {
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

    const features = targetScreen && typeof targetScreen.left === 'number'
      ? `left=${targetScreen.left},top=${targetScreen.top},width=${targetScreen.width},height=${targetScreen.height},menubar=no,toolbar=no,location=no,status=no`
      : `width=${window.screen.availWidth || 1920},height=${window.screen.availHeight || 1080},menubar=no,toolbar=no,location=no,status=no`;

    const w = window.open(projectorFeedUrl, 'LumenMapProjectorOutput', features);
    if (w) {
      projectorWindowRef.current = w;
      w.focus?.();
      // Do NOT mark connected here — status turns green only after the receiver window sends a live heartbeat!
      showToast('Projector window opened — waiting for live receiver handshake');
    } else {
      showToast('Popup blocked — please allow popups to open the projector window');
    }
  }, [projectorFeedUrl, showToast]);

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

    if (isApk && !nativeStarted) {
      setWirelessScan({
        status: 'unavailable',
        devices: [],
        localNetworkReachable: false,
        scannedAt: Date.now(),
        message:
          'Local discovery bridge is unavailable in this mobile WebView/APK. Use OS Screen Cast, USB-C HDMI, or Room Code relay below.',
      });
      return;
    }

    if (isApk && nativeStarted) {
      setWirelessScan({
        status: 'scanning',
        devices: [],
        localNetworkReachable: true,
        message: 'Scanning Android wireless displays and local mDNS devices…',
      });
      nativeScanTimerRef.current = window.setTimeout(() => {
        nativeScanTimerRef.current = null;
        setWirelessScan((prev) => ({
          ...prev,
          status: 'done',
          scannedAt: Date.now(),
          message:
            prev.devices.length > 0
              ? `Found ${prev.devices.length} real nearby device${prev.devices.length === 1 ? '' : 's'}.`
              : 'No nearby wireless displays responded. Try OS Screen Cast, HDMI, or enter a Relay URL below.',
        }));
      }, 3200);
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
          ? 'Scanning via Android wireless discovery.'
          : 'Local discovery server is unavailable in this environment. Use OS Screen Cast, HDMI, or Room Code relay.';
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      serverMessage = nativeStarted
        ? 'Scanning via Android wireless discovery.'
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
          message: 'Scanning Android wireless displays and local mDNS devices…',
        };
      });
      nativeScanTimerRef.current = window.setTimeout(() => {
        nativeScanTimerRef.current = null;
        setWirelessScan((prev) => ({
          ...prev,
          status: 'done',
          scannedAt: Date.now(),
          message:
            prev.devices.length > 0
              ? `Found ${prev.devices.length} real nearby device${prev.devices.length === 1 ? '' : 's'}.`
              : 'No nearby wireless displays responded.',
        }));
      }, 3200);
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
          ? `Found ${list.length} real nearby device${list.length === 1 ? '' : 's'}.`
          : 'No nearby wireless displays responded.'),
    });
  }, [handleCancelWirelessScan]);

  useEffect(() => {
    const unsub = subscribeNativeScanResults((devices) => {
      setWirelessScan((prev) => {
        const map = new Map<string, DiscoveredWirelessDevice>();
        prev.devices.forEach((d) => map.set(`${d.source}_${d.address ?? d.id}`, d));
        devices.forEach((d) => map.set(`${d.source}_${d.address ?? d.id}`, d));
        const merged = Array.from(map.values());
        return {
          ...prev,
          devices: merged,
          localNetworkReachable: true,
          message:
            merged.length > 0
              ? `Found ${merged.length} real nearby device${merged.length === 1 ? '' : 's'}.`
              : prev.message,
        };
      });
    });
    return () => {
      unsub();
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
    showToast('Disconnected live projector outputs');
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
    if (!/^[a-zA-Z0-9_-]{4,32}$/.test(roomId)) {
      setWsStatus('error');
      setWsError('Room code must be 4–32 letters, numbers, dashes, or underscores.');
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
          showToast('Clip >28 MB is too large for Wi-Fi relay — use USB-C HDMI for full speed');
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
            ws.send(JSON.stringify({ type: 'PROJECTOR_HELLO', name: document.title || 'Projector Display' }));
            ws.send(JSON.stringify({ type: 'REQUEST_SYNC' }));
          } catch {
            // ignore
          }
        }
      };

      ws.onmessage = async (ev) => {
        let msg: {
          type?: string;
          receivers?: Array<{ id: string; name: string; connectedAt: string }>;
          payload?: LiveProjectorSyncPacket;
          frame?: SyncedAudioFrame;
          clocks?: Record<string, { anchorTimeSec: number; anchorEpochMs: number; syncNonce?: number }>;
          mediaRef?: string;
          mimeType?: string;
          chunkIndex?: number;
          totalChunks?: number;
          data?: string;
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
              connectedAt: r.connectedAt,
              transport: 'websocket',
            })),
          );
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
          remoteAudioLevelsRef.current = msg.frame;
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
          showToast('Disconnected by studio controller');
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
        remoteAudioLevelsRef.current = frame;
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
                  else if (parsed.type === 'AUDIO_FRAME' && parsed.frame) remoteAudioLevelsRef.current = parsed.frame;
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
      const msg = ev.data as { type?: string; id?: string; name?: string };
      const id = typeof msg?.id === 'string' && msg.id.length > 0 ? msg.id : null;
      if ((msg?.type === 'PROJECTOR_HELLO' || msg?.type === 'REQUEST_SYNC' || msg?.type === 'PROJECTOR_PONG') && id) {
        const existing = activeMap.get(id);
        activeMap.set(id, {
          lastSeen: Date.now(),
          info: existing?.info ?? {
            id,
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
    if (IS_PROJECTOR_FEED_MODE) return;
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
      const syncProj = convertBlobUrlsToIdbRefsForSync(curPkt.project);
      const mediaSig = computeProjectMediaSignature(syncProj);
      const includeHeavy = mediaSig !== lastSyncedMediaSigRef.current;
      if (includeHeavy) lastSyncedMediaSigRef.current = mediaSig;

      const lightPkt: LiveProjectorSyncPacket = {
        ...curPkt,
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
    if (IS_PROJECTOR_FEED_MODE || !audio.active || !hasConnectedProjector) return;
    const timer = window.setInterval(() => {
      const lv = audio.levelsRef.current;
      const frame: SyncedAudioFrame = {
        bass: +lv.bass.toFixed(4),
        mid: +lv.mid.toFixed(4),
        treble: +lv.treble.toFixed(4),
        energy: +lv.energy.toFixed(4),
        beat: Boolean(lv.beat),
        ts: Date.now(),
      };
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
    }, 33);
    return () => window.clearInterval(timer);
  }, [audio.active, audio.levelsRef, hasConnectedProjector, nativeDisplay?.connected]);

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
      showToast('Cast API not supported here — use Wireless QR or Wired Projector Window');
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
      showToast('Connected to external cast display');
    } catch {
      showToast('No cast display selected — open Wireless QR URL on your projector');
    }
  }, [projectorFeedUrl, showToast]);

  const handleCopyProjectorUrl = useCallback((overrideUrl?: string) => {
    const target = overrideUrl ?? projectorFeedUrl;
    navigator.clipboard?.writeText(target).then(
      () => showToast('Copied Projector Feed URL'),
      () => showToast('Copy URL manually from Connect Projector'),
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
        handleUpdateSettings({ secondaryOrientation: 'auto', secondaryProjectorPosition: 'auto' });
        showToast('Secondary display: Auto');
      } else if (nextOrient === 'landscape') {
        const nextPos: SecondaryProjectorPosition =
          secondaryProjectorPosition === 'left' ? 'left' : 'right';
        handleUpdateSettings({ secondaryOrientation: 'landscape', secondaryProjectorPosition: nextPos });
        showToast(
          nextPos === 'left'
            ? 'Landscape Split: Projector Left · Editor Right'
            : 'Landscape Split: Editor Left · Projector Right',
        );
      } else {
        const nextPos: SecondaryProjectorPosition =
          secondaryProjectorPosition === 'bottom' ? 'bottom' : 'top';
        handleUpdateSettings({ secondaryOrientation: 'portrait', secondaryProjectorPosition: nextPos });
        showToast(
          nextPos === 'bottom'
            ? 'Portrait Split: Editor Top · Projector Bottom'
            : 'Portrait Split: Projector Top · Editor Bottom',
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
      handleUpdateSettings({ secondaryProjectorPosition: pos, secondaryOrientation: nextOrient });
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
      showToast(`Secondary display: ${label}`);
    },
    [handleUpdateSettings, showToast],
  );

  const handleCycleMappingStyle = useCallback(() => {
    const order: MappingStyle[] = ['corner_pin', 'grid', 'freeform'];
    const idx = order.indexOf(mappingStyle);
    const next = order[(idx + 1) % order.length];
    commitProject((prev) => ({ ...prev, mappingStyle: next }), false);
    showToast(
      `Mapping style: ${next === 'corner_pin' ? 'Corner Pin' : next === 'grid' ? 'Grid Snap' : 'Freeform'}`,
    );
  }, [commitProject, mappingStyle, showToast]);

  // Multi-Scene Switcher with smooth crossfade transition
  const handleSelectScene = useCallback(
    (id: string) => {
      if (id === activeSceneId) return;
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
      showToast(`Switched to ${scenes.find((s) => s.id === id)?.name ?? 'Scene'}`);
    },
    [activeSceneId, playlistSettings.crossfadeMs, scenes, settings.disableAppAnimations, showToast],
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
    showToast(`Created ${createdName}`);
  }, [commitProject, showToast]);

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
      showToast('Deleted scene');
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
    showToast('Undid last action');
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
    showToast('Redid action');
  }, [showToast]);

  // Shape CRUD (routes Text, Outline, Cube, and Box to effortless interactive builders)
  const handleAddShape = useCallback(
    (type: ShapeType) => {
      if (type === 'text' || type === 'outline' || type === 'cube' || type === 'box') {
        setActiveWorkspace('studio');
        setStudioMode('fit');
        setActiveBuilder(type);
        return;
      }
      const nextShape = createShape(type, project.shapes.length);
      commitProject((prev) => ({
        ...prev,
        shapes: [...prev.shapes, nextShape],
      }));
      setSelectedShapeId(nextShape.id);
      setActiveWorkspace('studio');
      setShowMapChecker(true);
      showToast(`Added ${nextShape.name} — drag corners to map`);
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
      showToast(`Added "${textValue}" — drag corners to align`);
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
        showToast(`Applied ${preset.replace(/_/g, ' ')} to all shapes`);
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
      showToast(`Applied ${preset.replace(/_/g, ' ')}`);
    },
    [commitProject, ensureTargetShape, handleUpdateShape, project.shapes, pushRecentVisual, settings.autoAssignNewVisuals, showToast],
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
      showToast('Applied solid color');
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
      showToast(`Loaded image: ${fileName}`);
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
      showToast(`Playing video: ${fileName}`);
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
      showToast('Applied neon sketch');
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
      showToast(`Saved "${sketch.name}" (${sketch.frames.length}f) to ${sceneName}`);
    },
    [activeSceneId, ensureTargetShape, handleUpdateShape, project.shapes, scenes, showToast],
  );

  const handleToggleLiveVideoInput = useCallback(async () => {
    if (liveVideoStream) {
      liveVideoStream.getTracks().forEach((t) => t.stop());
      setLiveVideoStream(null);
      showToast('Stopped live video input');
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraPermissionError('Camera capture is unavailable on this device or browser.');
      showToast('Camera/capture device unavailable');
      return;
    }
    setCameraPermissionError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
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
      showToast('Live video input active');
    } catch {
      setCameraPermissionError(
        'Camera access was blocked. Allow Camera in your browser site settings, then tap Live Video Input again.',
      );
      showToast('Camera permission denied');
    }
  }, [ensureTargetShape, handleUpdateShape, liveVideoStream, project.shapes, showToast]);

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
          showToast(`Tap delete again to remove "${target.name}"`);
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
      showToast(`Deleted "${target.name}" — Ctrl+Z to undo`);
    },
    [commitProject, project.shapes, selectedShapeId, settings.confirmBeforeDelete, showToast],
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
          ? `Deleted "${targets[0].name}" — Ctrl+Z to undo`
          : `Deleted ${targets.length} shapes — Ctrl+Z to undo`,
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
    showToast('Reset 4-corner keystone warp');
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
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      cleanupVideoElement(videoRef.current);
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('No camera API available on this device — use Load Photo instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      handleUpdateBackground({
        source: 'camera',
        editorOnlyVisible: true,
        isCameraFrozen: false,
      });
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setCameraError('Camera permission denied or no camera found. Use Load Photo fallback.');
    }
  }, [handleUpdateBackground]);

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
    showToast('Camera frame frozen as reference');
  }, [handleUpdateBackground, showToast]);

  const resumeCamera = useCallback(() => {
    handleUpdateBackground({ isCameraFrozen: false });
    if (videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [handleUpdateBackground]);

  useEffect(() => () => {
    stopCamera();
    liveVideoStream?.getTracks().forEach((t) => t.stop());
  }, [liveVideoStream, stopCamera]);

  useEffect(() => () => {
    for (const url of managedBlobUrlsRef.current) {
      try { URL.revokeObjectURL(url); } catch {}
    }
    managedBlobUrlsRef.current.clear();
  }, []);

  // Save / Load JSON
  const handleSaveJson = useCallback(() => {
    recordRecentProject(project);
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lumenmap-scene.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Saved lumenmap-scene.json');
  }, [project, recordRecentProject, showToast]);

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
          setActiveWorkspace('studio');
          setCurrentScreen('editor');
          showToast(`Loaded ${file.name}`);
        } catch {
          showToast('Could not parse project JSON file');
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
    setActiveWorkspace('studio');
    setCurrentScreen('editor');
    showToast('Created new project — tap + to add a shape');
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
      setActiveWorkspace('studio');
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
        showToast('Tap Home again to exit the live editor');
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
        showToast('Add a second scene first to copy shapes across scenes');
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
      showToast(`Copied "${target.name}" to ${nextScene.name}`);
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
    showToast('Auto-snapped starter frame corners — fine tune pins as needed');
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
      const bpm = Math.max(40, Math.min(220, Math.round(60000 / avgMs)));
      setTapBpm(bpm);
      setPlaylistSettings((prev) => ({ ...prev, globalSpeed: +(bpm / 120).toFixed(2) }));
      showToast(`Tempo: ${bpm} BPM`);
    }
  }, [showToast]);

  const handleRestoreAutoSave = useCallback(() => {
    void (async () => {
      try {
        const idbSnap = await getLatestAutosaveSnapshot();
        if (idbSnap) {
          setProject(normalizeProject(idbSnap.data));
          setLastAutoSaveAt(idbSnap.savedAt);
          showToast(`Restored auto-save from ${new Date(idbSnap.savedAt).toLocaleTimeString()}`);
          return;
        }
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) {
          showToast('No auto-save snapshot found');
          return;
        }
        setProject(normalizeProject(JSON.parse(raw) as Partial<ProjectData>));
        showToast('Restored latest auto-save snapshot');
      } catch {
        showToast('Could not restore snapshot');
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
        showToast(`Cleaned ${result.removedCount} unused item${result.removedCount === 1 ? '' : 's'} (${formatBytes(result.freedBytes)})`);
      } else {
        showToast('All cached media is in use');
      }
    })();
  }, [project, recentProjects, showToast]);

  const handleMidiTrigger = useCallback(
    (binding: MidiBinding) => {
      if (binding.action === 'blackout') {
        setPlaylistSettings((p) => ({ ...p, masterBlackout: !p.masterBlackout }));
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
    [activeSceneId, handleSelectScene, scenes],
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
      setActiveWorkspace('studio');
      setCurrentScreen('editor');
      showToast(`Loaded template: ${tplProject.name}`);
    },
    [showToast, stopCamera, stopLiveVideoIfActive],
  );

  const handleRenameRecentProject = useCallback((id: string, newName: string) => {
    setRecentProjects((prev) =>
      prev.map((p) => (p.id === id ? { ...p, name: newName, data: { ...p.data, name: newName } } : p)),
    );
  }, []);

  const handleDuplicateRecentProject = useCallback(
    (entry: RecentProjectEntry) => {
      const copyId = `${entry.id}_copy_${Date.now()}`;
      const copy: RecentProjectEntry = {
        ...entry,
        id: copyId,
        name: `${entry.name} (Copy)`,
        updatedAt: new Date().toISOString(),
        data: { ...entry.data, id: copyId, name: `${entry.name} (Copy)` },
      };
      setRecentProjects((prev) => [copy, ...prev]);
      showToast('Project duplicated');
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
    showToast('Exported project backup archive');
  }, [recentProjects, showToast]);

  const handleImportArchive = useCallback(
    (entries: RecentProjectEntry[]) => {
      setRecentProjects((prev) => [...entries, ...prev].slice(0, 24));
      showToast(`Imported ${entries.length} project(s)`);
    },
    [showToast],
  );

  // Export Godot 4.7 project ZIP
  const handleExportGodotZip = useCallback(async () => {
    setExportingZip(true);
    try {
      const zip = new JSZip();
      for (const file of GODOT_PROJECT_FILES) {
        zip.file(file.path, file.content);
      }
      zip.file('user_scene.json', JSON.stringify(project, null, 2));
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'LumenMap_Godot47_Project.zip';
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Downloaded LumenMap_Godot47_Project.zip');
    } catch {
      showToast('ZIP export failed — please retry');
    } finally {
      setExportingZip(false);
    }
  }, [project, showToast]);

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
    showToast('Cleared scene — tap + to add a shape');
  }, [settings.undoLimit, showToast, stopCamera, stopLiveVideoIfActive]);

  const handleToggleToolMode = useCallback(() => {
    setToolMode((prev) => {
      const next = prev === 'move' ? 'warp' : 'move';
      if (next === 'warp') {
        setEditKeystonePins(true);
        if (outputViewMode === 'editor') setOutputViewMode('split');
        showToast('Warp mode: drag the 4 corner pins onto your wall');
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
      setActiveWorkspace(ret.workspace);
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
      setActiveWorkspace('studio');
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
            showToast('Fullscreen blocked — filled window (Esc or Exit to leave)');
          });
      } else {
        wasFullscreenRef.current = false;
        setFullscreenFailed(true);
        setIsFullscreenActive(false);
        showToast('Fullscreen unavailable — filled window (Esc or Exit to leave)');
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

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (currentScreen === 'editor' && selectedShapeId && activeWorkspace === 'studio' && !isPresenting) {
          e.preventDefault();
          handleDeleteShape(selectedShapeId);
        }
      } else if (e.key.toLowerCase() === 'f') {
        if (currentScreen === 'editor') { e.preventDefault(); togglePresent(); }
      } else if (e.key.toLowerCase() === (settings.blackoutHotkey ?? 'b').toLowerCase()) {
        if (currentScreen === 'editor') {
          e.preventDefault();
          setPlaylistSettings((prev) => {
            const next = !prev.masterBlackout;
            showToast(next ? 'Master Blackout ON' : 'Output resumed');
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
  }, [activeWorkspace, connectModalOpen, currentScreen, handleDeleteShape, handleRedo, handleSelectScene, handleUndo, isPresenting, libraryOpen, outputViewMode, scenes, selectedShapeId, settings.blackoutHotkey, settingsOpen, showDeckOpen, showToast, studioMode, togglePresent, visualModalOpen]);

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
        showToast('Press Back again to exit LumenMap');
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
      remoteAudioLevelsRef.current = frame as AudioLevels;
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

    const effectiveSyncStatus =
      wsStatus === 'connected' || projectorSync.status === 'connected'
        ? 'Connected'
        : wsStatus === 'connecting' || projectorSync.status === 'connecting'
          ? 'Connecting'
          : wsStatus === 'error' || projectorSync.status === 'offline'
            ? 'Offline'
            : 'Idle';
    const showWaitingOverlay = !projectorSync.hasState && project.shapes.length === 0;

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
          shapes={project.shapes}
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
          playlistSettings={playlistSettings}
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
            className="absolute inset-0 z-40 flex items-center justify-center bg-[#0d0b15]/95 p-6 text-center backdrop-blur-sm"
          >
            <div className="w-full max-w-sm space-y-4 rounded-2xl border border-white/10 bg-[#161424] p-6 shadow-2xl">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[#9d7bfa]/40 bg-[#9d7bfa]/15 text-[#9d7bfa]">
                <Monitor className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-white">Waiting for room state</h2>
                <p className="text-xs leading-relaxed text-zinc-400">
                  Open LumenMap on your studio controller to start streaming mapped shapes to this projector.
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
          projectorConnected={projectorConnected}
          wiredConnected={wiredConnected}
          wirelessConnected={wirelessConnected}
          connectedSummary={connectedSummary}
          onDisconnectProjector={handleDisconnectProjector}
          recentProjects={recentProjects}
          onNewProject={handleNewProject}
          onOpenRecentProject={handleOpenRecentProject}
          onDeleteRecentProject={handleDeleteRecentProject}
          onImportProjectJson={() => fileLoadInputRef.current?.click()}
          onOpenConnectProjector={handleOpenConnectModal}
          onOpenGodotBlueprint={() => {
            setActiveWorkspace('godot');
            setCurrentScreen('editor');
          }}
          onExportGodotZip={handleExportGodotZip}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenLibrary={() => setLibraryOpen(true)}
          onResumeProject={() => setSavedProjectsOpen(true)}
        />
      ) : (
        <>
          {!isPresenting && (
            <TopBar
              activeWorkspace={activeWorkspace}
              onChangeWorkspace={setActiveWorkspace}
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
              onExportGodotZip={handleExportGodotZip}
              onResetScene={handleResetScene}
              onGoHome={handleGoHome}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenLibrary={() => setLibraryOpen(true)}
              onOpenShowDeck={() => setShowDeckOpen(true)}
              onOpenReactive={() => setReactiveOpen(true)}
              onOpenTimeline={() => setTimelineOpen(true)}
              onOpenMappingBackground={() => {
                setActiveWorkspace('studio');
                setStudioMode('fit');
                setBackgroundDrawerOpen(true);
              }}
              onAnyMenuOpenChange={setTopMenuOpen}
            />
          )}

          <main className="relative flex min-h-0 flex-1 overflow-hidden">
            {activeWorkspace === 'godot' && !isPresenting ? (
              <GodotBlueprintView
                project={project}
                onExportZip={handleExportGodotZip}
                exporting={exportingZip}
              />
            ) : (
              <div className="relative flex min-w-0 flex-1 overflow-hidden">
                <div
                  ref={stageBoxRef}
                  className="relative min-w-0 flex-1 overflow-hidden overscroll-none touch-none"
                >
                  {(() => {
                    const directMappingActive =
                      !isPresenting &&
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
                    const anyEditorOverlayOpen =
                      topMenuOpen ||
                      addSheetOpen ||
                      backgroundDrawerOpen ||
                      activeBuilder !== 'none' ||
                      settingsOpen ||
                      mobileInspectorOpen ||
                      visualModalOpen ||
                      sketchModalOpen ||
                      savedProjectsOpen ||
                      connectModalOpen ||
                      libraryOpen ||
                      showDeckOpen ||
                      reactiveOpen ||
                      timelineOpen;

                    const splitPillStyle: React.CSSProperties | undefined =
                      outputViewMode === 'split'
                        ? splitPlacement === 'right'
                          ? { right: 0, width: projPct, bottom: 'calc(max(0.875rem, env(safe-area-inset-bottom, 0px) + 0.5rem) + 52px)' }
                          : splitPlacement === 'left'
                            ? { left: 0, width: projPct, bottom: 'calc(max(0.875rem, env(safe-area-inset-bottom, 0px) + 0.5rem) + 52px)' }
                            : splitPlacement === 'top'
                              ? { left: 0, right: 0, top: projPct, transform: 'translateY(calc(-100% - 46px))' }
                              : { left: 0, right: 0, bottom: 'calc(max(0.875rem, env(safe-area-inset-bottom, 0px) + 0.5rem) + 52px)' }
                        : undefined;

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
                          shapes={project.shapes}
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
                          audioLevelsRef={audio.levelsRef}
                          audioSettings={audioSettings}
                          playlistSettings={playlistSettings}
                          sceneFadeOpacity={sceneFadeOpacity}
                          showMapChecker={showMapChecker && studioMode === 'fit'}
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
                            showToast('Calibration pattern cleared');
                          }}
                          onUpdateShapeMeshWarp={handleUpdateShapeMeshWarp}
                          onRegisterSnapshot={(fn) => {
                            snapshotFnRef.current = fn;
                          }}
                          onReportVideoClock={(shapeId, timeSec) => {
                            controllerVideoClocksRef.current[shapeId] = timeSec;
                          }}
                          videoElementRef={videoRef}
                        />
                        </div>

                        {/* Secondary Display quick controls (hidden by default; toggle in Settings → Show Keystone Controls) */}
                        {!isPresenting && outputViewMode === 'split' && Boolean(settings.showKeystoneControls) && !anyEditorOverlayOpen && (
                          <div
                            onPointerDown={(e) => e.stopPropagation()}
                            style={splitPillStyle}
                            className="pointer-events-none absolute z-[22] flex justify-center px-1.5"
                          >
                            <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-2xl border border-white/15 bg-[#1a172a]/92 p-1 shadow-xl backdrop-blur-md">
                              <div className="flex items-center rounded-full bg-white/[0.06] p-0.5">
                                {(
                                  [
                                    { id: 'landscape', label: 'Land' },
                                    { id: 'portrait', label: 'Port' },
                                  ] as const
                                ).map((opt) => {
                                  const active =
                                    opt.id === 'landscape'
                                      ? splitLayout === 'horizontal'
                                      : splitLayout === 'vertical';
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      onClick={() => handleSetSecondaryOrientation(opt.id)}
                                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                        active
                                          ? 'bg-[#8B7CF6] text-white'
                                          : 'text-[#9E99B8] hover:text-white'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  );
                                })}
                              </div>
                              <div className="flex items-center rounded-full bg-white/[0.06] p-0.5">
                                {(
                                  [
                                    { id: 'left', label: 'L' },
                                    { id: 'right', label: 'R' },
                                    { id: 'top', label: 'T' },
                                    { id: 'bottom', label: 'B' },
                                  ] as const
                                ).map((pos) => {
                                  const active = splitPlacement === pos.id;
                                  return (
                                    <button
                                      key={pos.id}
                                      type="button"
                                      title={`Projector on ${pos.id}`}
                                      onClick={() => handleSetSecondaryPosition(pos.id)}
                                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                                        active
                                          ? 'bg-[#34D399] text-[#161424]'
                                          : 'text-[#9E99B8] hover:text-white'
                                      }`}
                                    >
                                      {pos.label}
                                    </button>
                                  );
                                })}
                              </div>
                              <button
                                type="button"
                                onClick={() => setEditKeystonePins((v) => !v)}
                                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                  editKeystonePins
                                    ? 'bg-[#34D399] text-[#161424]'
                                    : 'text-[#d5d0eb] hover:bg-white/10 hover:text-white'
                                }`}
                              >
                                {editKeystonePins ? 'Done' : 'Keystone'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOutputViewMode('editor');
                                  setEditKeystonePins(false);
                                  setToolMode('move');
                                }}
                                aria-label="Exit Secondary Display"
                                className="flex h-6 items-center gap-1 rounded-full bg-white/10 px-2 text-[10px] font-semibold text-white hover:bg-white/20"
                              >
                                <X className="h-3 w-3" />
                                <span>Exit</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Compact Split Preview Quick Controls (scoped strictly inside the Output pane) */}
                        {!isPresenting && outputViewMode === 'split' && !anyEditorOverlayOpen && (
                          <div
                            onPointerDown={(e) => e.stopPropagation()}
                            style={
                              splitPlacement === 'left'
                                ? { left: 0, width: projPct, bottom: 'max(8px, env(safe-area-inset-bottom, 0px))' }
                                : splitPlacement === 'right'
                                  ? { right: 0, width: projPct, bottom: 'max(8px, env(safe-area-inset-bottom, 0px))' }
                                  : splitPlacement === 'top'
                                    ? { left: 0, right: 0, top: projPct, transform: 'translateY(calc(-100% - 6px))' }
                                    : { left: 0, right: 0, bottom: 'max(8px, env(safe-area-inset-bottom, 0px))' }
                            }
                            className="pointer-events-none absolute z-[21] flex justify-center overflow-hidden px-1.5"
                          >
                            <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-xl border border-white/10 bg-[#14111d]/88 p-1 shadow-lg backdrop-blur-md">
                              <button
                                type="button"
                                onClick={() => {
                                  const next = splitLayout === 'horizontal' ? 'stacked' : 'side_by_side';
                                  handleUpdateSettings({
                                    splitPreviewOrientation: next,
                                    secondaryProjectorPosition: next === 'stacked' ? 'top' : 'left',
                                    secondaryOrientation: next === 'stacked' ? 'portrait' : 'landscape',
                                  });
                                }}
                                title="Toggle Side-by-Side / Stacked"
                                className="rounded-lg bg-white/[0.06] px-2 py-1 text-[10px] font-semibold text-[#d5d0eb] hover:bg-white/15 hover:text-white"
                              >
                                {splitLayout === 'horizontal' ? 'Out | Ed' : 'Stacked'}
                              </button>
                              <div className="flex items-center rounded-lg bg-white/[0.06] p-0.5">
                                {(['50/50', '40/60', '60/40'] as const).map((r) => (
                                  <button
                                    key={r}
                                    type="button"
                                    onClick={() => handleUpdateSettings({ splitPreviewRatio: r })}
                                    className={`rounded-md px-1.5 py-0.5 font-mono text-[9px] font-semibold transition-colors ${
                                      splitPreviewRatioPreset === r
                                        ? 'bg-[#8B7CF6] text-white'
                                        : 'text-[#9E99B8] hover:text-white'
                                    }`}
                                  >
                                    {r}
                                  </button>
                                ))}
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateSettings({
                                    splitPreviewEditorBar:
                                      splitPreviewEditorBar === 'auto_hide' ? 'compact_dock' : 'auto_hide',
                                  })
                                }
                                title="Toggle Editor Bar in Split Mode"
                                className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition-colors ${
                                  splitPreviewEditorBar === 'auto_hide'
                                    ? 'bg-[#34D399]/20 text-[#34D399]'
                                    : 'bg-white/[0.06] text-[#d5d0eb] hover:text-white'
                                }`}
                              >
                                {splitPreviewEditorBar === 'auto_hide' ? 'Bar: Hide' : 'Bar: Dock'}
                              </button>
                            </div>
                          </div>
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
                            onOpenInspector={() => setMobileInspectorOpen(true)}
                            hideBottomDock={backgroundDrawerOpen}
                            isSplitMode={outputViewMode === 'split'}
                            autoHideDock={outputViewMode === 'split' && splitPreviewEditorBar === 'auto_hide'}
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
                                  style={{ bottom: `calc(${playDockHeightVh}vh + 80px)` }}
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
                              style={{ bottom: `calc(${playDockHeightVh}vh + 92px)` }}
                              className="pointer-events-auto absolute right-3 z-30 flex flex-col gap-1.5 rounded-2xl border border-white/10 bg-[#161424]/85 p-1 backdrop-blur-md"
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
                                    className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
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
                              handleConfirmMultipleShapes(faces, 'Split cube into 3 mapped faces')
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
                              handleConfirmMultipleShapes(faces, 'Split box into 5 mapped wall faces')
                            }
                          />
                        )}

                        {!isPresenting && (
                          <AddShapeSheet
                            studioMode={studioMode}
                            isOpen={addSheetOpen}
                            onToggleAddSheet={() => setAddSheetOpen((v) => !v)}
                            onAddShape={handleAddShape}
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
                              showToast(next ? 'Alignment test grid active' : 'Test grid cleared');
                            }}
                            testPattern={project.keystone.testPattern ?? 'none'}
                            onChangeTestPattern={(pat: TestPatternMode) => {
                              handleUpdateKeystone({ testPattern: pat, showTestGrid: pat === 'grid' });
                              showToast(pat === 'none' ? 'Calibration pattern cleared' : `Calibration pattern: ${pat.replace(/_/g, ' ')}`);
                            }}
                          />
                        )}

                        <MappingBackgroundDrawer
                          isOpen={!isPresenting && backgroundDrawerOpen && outputViewMode !== 'projector'}
                          onClose={() => setBackgroundDrawerOpen(false)}
                          background={project.background}
                          cameraActive={cameraActive}
                          cameraError={cameraError}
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

                {/* Desktop Dockable Right Inspector Panel */}
                {!isPresenting && !isTouchLayout && (
                  <div className="hidden h-full lg:flex">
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
                    />
                  </div>
                )}

                {/* Mobile / Drawer Inspector (with Panel Size slider + edge drag handle) */}
                {!isPresenting && mobileInspectorOpen && (
                  <div
                    className="fixed inset-0 z-[55] flex justify-end bg-black/35"
                    onClick={() => setMobileInspectorOpen(false)}
                  >
                    <div
                      onClick={(e) => e.stopPropagation()}
                      style={
                        {
                          '--insp-panel-w': `${inspectorSizePct}vw`,
                          '--insp-panel-w-sm': `${Math.round(220 + ((inspectorSizePct - 44) / 52) * 240)}px`,
                        } as React.CSSProperties
                      }
                      className="relative flex h-full w-[var(--insp-panel-w)] max-w-[96vw] flex-col border-l border-white/10 bg-[#1a172a] shadow-2xl transition-[width] duration-150 ease-out sm:w-[var(--insp-panel-w-sm)]"
                    >
                      <div
                        role="separator"
                        aria-orientation="vertical"
                        aria-label="Drag left edge to resize Studio Inspector"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const startX = e.clientX;
                          const startPct = inspectorSizePct;
                          const vw = Math.max(window.innerWidth, 320);
                          const onMove = (ev: PointerEvent) => {
                            const deltaPct = ((startX - ev.clientX) / vw) * 100;
                            setInspectorSizePct(Math.max(44, Math.min(96, Math.round(startPct + deltaPct))));
                          };
                          const onUp = () => {
                            window.removeEventListener('pointermove', onMove);
                            window.removeEventListener('pointerup', onUp);
                          };
                          window.addEventListener('pointermove', onMove);
                          window.addEventListener('pointerup', onUp);
                        }}
                        className="absolute -left-2.5 inset-y-0 z-10 flex w-5 cursor-ew-resize touch-none items-center justify-center"
                      >
                        <div className="h-14 w-1.5 rounded-full bg-white/25 hover:bg-[#8B7CF6]" />
                      </div>
                      <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-3 py-2">
                        <span className="text-xs font-semibold text-white">Studio Inspector</span>
                        <button
                          type="button"
                          onClick={() => setMobileInspectorOpen(false)}
                          aria-label="Close inspector"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/5 hover:text-white"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="shrink-0 border-b border-white/[0.06] bg-[#161424]/70 px-3 py-2">
                        <label className="flex items-center gap-2 text-xs">
                          <span className="shrink-0 text-[11px] font-medium text-[#d5d0eb]">Panel Size</span>
                          <input
                            type="range"
                            min={44}
                            max={96}
                            step={1}
                            value={inspectorSizePct}
                            onChange={(e) => setInspectorSizePct(Number(e.target.value))}
                            aria-label="Studio Inspector side panel size"
                            className="studio-slider flex-1"
                          />
                          <span className="w-8 text-right font-mono text-[10px] tabular-nums text-white">
                            {inspectorSizePct}%
                          </span>
                        </label>
                      </div>
                      <div className="min-h-0 flex-1">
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
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </main>
        </>
      )}

      {/* Full Select Visual Picker */}
      <SelectVisualModal
        isOpen={visualModalOpen}
        onClose={() => setVisualModalOpen(false)}
        activePreset={selectedShape?.effect.preset}
        recentVisuals={recentVisuals}
        targetShapeName={selectedShape?.name ?? null}
        onApplyPreset={handleApplyVisualPreset}
        onApplySolidColor={handleApplySolidColor}
        onImportImage={handleImportImageVisual}
        onImportVideo={handleImportVideoVisual}
        onApplySketch={handleApplySketchVisual}
        onOpenSketchAnimation={() => setSketchModalOpen(true)}
        onToggleLiveVideoInput={handleToggleLiveVideoInput}
        liveVideoActive={Boolean(liveVideoStream)}
      />

      {/* Sketch Animation Feature Modal */}
      <SketchAnimationModal
        isOpen={sketchModalOpen}
        onClose={() => setSketchModalOpen(false)}
        shapes={project.shapes}
        activeShapeId={selectedShapeId}
        activeSceneName={scenes.find((sc) => sc.id === activeSceneId)?.name ?? 'Scene 1'}
        onSaveSketch={handleSaveSketchAnimation}
      />

      {/* Full General Settings Screen */}
      {settingsOpen && (
        <GeneralSettingsView
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onBack={() => setSettingsOpen(false)}
          isTouchLayout={isTouchLayout}
          onToggleTouchLayout={() => {
            setIsTouchLayout((v) => !v);
            setMobileInspectorOpen(false);
            showToast(!isTouchLayout ? 'Android touch layout enabled' : 'Desktop layout enabled');
          }}
          onImportProjectJson={() => fileLoadInputRef.current?.click()}
          onExportGodotZip={handleExportGodotZip}
          onRestoreAutoSave={handleRestoreAutoSave}
          lastAutoSaveAt={lastAutoSaveAt}
          mediaStorageLabel={mediaStorageLabel}
          onCleanupUnusedMedia={handleCleanupUnusedMedia}
        />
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

      {/* Live Show Deck, MIDI Mapping & Throw Calculator */}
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
            showToast('Saved stage snapshot PNG');
          }
        }}
        onTapTempo={handleTapTempo}
        tapBpm={tapBpm}
        midiBindings={midiBindings}
        midiSupported={midi.supported}
        midiConnectedCount={midi.connectedCount}
        lastMidiNote={midi.lastNote}
        onUpdateMidiBinding={(id, patch) =>
          setMidiBindings((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)))
        }
      />

      {/* Connect Projector Modal */}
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
          setActiveWorkspace('studio');
          setCurrentScreen('editor');
          setStudioMode('fit');
          setOutputViewMode('split');
          setEditKeystonePins(false);
          setToolMode('move');
          showToast('Split preview active (local window only)');
        }}
        onStartBlackoutMode={() => {
          blackoutReturnRef.current = {
            screen: currentScreen,
            workspace: activeWorkspace,
            outputViewMode,
          };
          setActiveWorkspace('studio');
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
        wirelessScanSupported={wirelessScanSupported}
        audioSyncActive={audio.active && audioSettings.enabled}
        videoSyncActive={project.shapes.some((s) => s.visualSource === 'video')}
      />

      {/* Offline Awareness Banner */}
      {!isOnline && !IS_PROJECTOR_FEED_MODE && !isPresenting && (
        <div className="fixed top-3 left-1/2 z-[60] flex max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-full border border-amber-400/45 bg-[#242136] px-4 py-1.5 text-xs font-medium text-amber-200 shadow-xl">
          <span>Offline — local editing works, wireless sync paused</span>
        </div>
      )}

      {/* Persistent Camera Permission Recovery Card */}
      {cameraPermissionError && !isPresenting && (
        <div className="fixed bottom-24 left-1/2 z-[55] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-start justify-between gap-3 rounded-2xl border border-amber-400/40 bg-[#242136] p-3.5 text-xs text-amber-100 shadow-2xl">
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

      {/* Undo Toast for Reversible Recent-Project Removal */}
      {undoToast && !isPresenting && (
        <div className="fixed bottom-24 left-1/2 z-[60] flex max-w-[92vw] -translate-x-1/2 items-center gap-3 rounded-full border border-[#8B7CF6]/50 bg-[#242136] px-4 py-2 text-xs text-white shadow-2xl">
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

      {toast && !undoToast && !cameraPermissionError && !isPresenting && (
        <div className="pointer-events-none fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full border border-[#34D399]/40 bg-[#242136] px-4 py-2 text-xs font-medium text-white shadow-xl">
          {toast}
        </div>
      )}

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
            handleConfirmMultipleShapes([newShape], 'Created outline — drag points to refine')
          }
        />
      )}

      <ReactiveModal
        isOpen={reactiveOpen}
        onClose={() => setReactiveOpen(false)}
        bpm={tapBpm ?? bpm}
        onChangeBpm={setBpm}
        onTapTempo={handleTapTempo}
        audioActive={audio.active}
        audioError={audio.error}
        audioLevelsRef={audio.levelsRef}
        audioSettings={audioSettings}
        onStartMic={audio.startMic}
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
        cues={timelineCues}
        onChangeCues={setTimelineCues}
      />

      {showSplash && (
        <SplashScreen
          disableAnimations={project.settings?.disableAppAnimations}
          onFinish={() => setShowSplash(false)}
        />
      )}
    </div>
  );
}
