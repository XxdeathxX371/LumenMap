export type ShapeType =
  | 'square'
  | 'circle'
  | 'text'
  | 'outline'
  | 'cube'
  | 'box'
  | 'png'
  | 'depth_map';

export type EffectPreset =
  | 'solid_color'
  | 'solid_glow'
  | 'rainbow_pulse'
  | 'spotlight_sweep'
  | 'wireframe_trace'
  | 'geometric_shimmer'
  | 'tunnel_vortex'
  | 'liquid_blobs'
  | 'synthwave_grid'
  | 'pixel_matrix'
  | 'contour_waves'
  | 'shape_aware_neon'
  | 'audio_spectrum'
  | 'audio_waveform'
  | 'audio_radial'
  | 'audio_plasma'
  | 'audio_ribbons'
  | 'audio_particles'
  | 'audio_vu_meter'
  | 'milkdrop';

export type VisualSourceType =
  | 'shader'
  | 'solid'
  | 'sketch'
  | 'video'
  | 'image'
  | 'live_video';

export type VisualCategory =
  | 'All'
  | 'Abstract'
  | 'Tunnel'
  | 'Blobs'
  | 'Neon'
  | 'Synthwave'
  | 'Geometric'
  | 'Pixel'
  | 'Psychedelic'
  | 'Contours'
  | 'Static'
  | 'Shape Aware'
  | 'Draw'
  | 'VJ Loops'
  | '3D'
  | 'Audio Reactive';

export type BlendModeType = 'normal' | 'additive' | 'screen' | 'multiply';

export type GizmoMode = 'translate' | 'rotate' | 'scale';

export type OutputViewMode = 'editor' | 'split' | 'projector';

export type StudioMode = 'fit' | 'play';

export type MappingStyle = 'corner_pin' | 'grid' | 'freeform';

export type ProjectorOrientation = 0 | 90 | 180 | 270;

export type TestPatternMode =
  | 'none'
  | 'grid'
  | 'crosshair'
  | 'color_bars'
  | 'checkerboard'
  | 'focus_rings';

export type AccentTheme = 'purple' | 'cyan' | 'emerald' | 'amber' | 'custom';
export type PinHandleSize = 'sm' | 'md' | 'lg';
export type PinHandleShape = 'circle' | 'square' | 'diamond';
export type UiFontFamily =
  | 'plus_jakarta'
  | 'inter'
  | 'space_grotesk'
  | 'outfit'
  | 'jetbrains_mono'
  | 'syne'
  | 'system';
export type UiScaleOption = 0.9 | 1 | 1.1 | 1.25;
export type ToastPosition =
  | 'top'
  | 'bottom'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

export interface CustomThemeColors {
  primary: string;
  secondary: string;
  bg: string;
  card: string;
}

export interface CustomSwatch {
  id: string;
  name: string;
  hex: string;
  pinned?: boolean;
}

export interface HomeCustomization {
  title?: string;
  subtitle?: string;
  heroBgTint?: string;
  showQuickStart?: boolean;
  showDocs?: boolean;
  showLibrary?: boolean;
}

export interface StandbyScreenSettings {
  title?: string;
  subtitle?: string;
  bgColor?: string;
  accentColor?: string;
}

export interface ButtonLabelsMap {
  fit?: string;
  play?: string;
  library?: string;
  showDeck?: string;
  reactive?: string;
  addShape?: string;
  visuals?: string;
}

export interface WorkspaceProfile {
  id: string;
  name: string;
  createdAt: string;
  accentTheme: AccentTheme;
  customTheme?: CustomThemeColors;
  uiFont?: UiFontFamily;
  uiScale?: UiScaleOption;
  stageXlDensity?: boolean;
  inspectorFloating?: boolean;
  leftHandedMode?: boolean;
  oneHandedMode?: boolean;
  buttonLabels?: ButtonLabelsMap;
  layoutSpacing?: {
    newProjectMargin: number;
    openProjectMargin: number;
    editorBarMargin: number;
    editorBarGap: number;
  };
}
export type StartupBehavior = 'home' | 'last_project';
export type OutputAspectPreset = 'native' | '16:9' | '16:10' | '4:3' | 'custom';
export type SecondaryDisplayOrientation = 'auto' | 'landscape' | 'portrait';
export type SecondaryProjectorPosition = 'auto' | 'right' | 'left' | 'top' | 'bottom';
export type SplitPreviewOrientation = 'side_by_side' | 'stacked';
export type SplitPreviewRatioPreset = '50/50' | '40/60' | '60/40';
export type SplitPreviewEditorBarMode = 'compact_dock' | 'auto_hide';

export type SketchAnimationStyle = 'loop' | 'ping_pong';
export type SketchShapeScope = 'everywhere' | 'inside' | 'outside';

export interface SketchAnimationSettings {
  style: SketchAnimationStyle;
  playOnce: boolean;
  fps: number; // 1..30 (default 12)
  onionSkin: boolean;
  onionSkinOpacity: number; // 0..100 (default 22)
  onionSkinFrames: 1 | 2 | 3 | 4;
  firstFrameReference: boolean;
}

export interface SketchAnimationData {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  frames: string[]; // PNG data URLs
  settings: SketchAnimationSettings;
  shapeScope: SketchShapeScope;
  targetShapeId: string | null;
}

export interface ConnectedProjectorInfo {
  connected: boolean;
  id?: string;
  name?: string;
  type?: 'wired' | 'wireless' | 'window' | 'cast' | 'native';
  ip?: string;
  connectedAt?: string;
}

export interface LiveReceiverInfo {
  id: string;
  name: string;
  screenId?: string;
  transport: 'broadcast' | 'websocket' | 'presentation' | 'native';
  connectedAt: string;
}

export interface DetectedScreenInfo {
  id: string;
  label: string;
  left: number;
  top: number;
  width: number;
  height: number;
  isPrimary: boolean;
  displayId?: number;
  refreshRate?: number;
  scaleFactor?: number;
  isNative?: boolean;
}

export interface NativeDisplayInfo {
  connected: boolean;
  displayId?: number;
  name?: string;
  width?: number;
  height?: number;
  displays?: DetectedScreenInfo[];
}

export type WsRelayStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export type DiscoveredDeviceSource = 'lan_ssdp' | 'lan_mdns' | 'native_android' | 'native_desktop' | 'cast';

export interface DiscoveredWirelessDevice {
  id: string;
  name: string;
  address?: string;
  port?: number;
  source: DiscoveredDeviceSource;
  protocolLabel: string;
  reachableHint?: string;
}

export interface WirelessScanState {
  status: 'idle' | 'scanning' | 'done' | 'error' | 'unavailable';
  devices: DiscoveredWirelessDevice[];
  message?: string;
  scannedAt?: number;
  localNetworkReachable?: boolean;
}

export interface NativeScanStateInfo {
  status: 'scanning' | 'done' | 'error' | 'unavailable';
  message?: string;
  localNetworkReachable?: boolean;
}

export type BackgroundSourceType = 'sample' | 'camera' | 'photo' | 'none';

export type Vec2 = { x: number; y: number };
export type Vec3 = { x: number; y: number; z: number };

export interface CornerPins {
  tl: Vec2;
  tr: Vec2;
  br: Vec2;
  bl: Vec2;
}

export interface EdgeBezier {
  c1: Vec2; // tangent handle offset (local space) near start corner (1/3 along edge)
  c2: Vec2; // tangent handle offset (local space) near end corner (2/3 along edge)
}

export interface EdgeCurves {
  top?: EdgeBezier;    // TL -> TR
  right?: EdgeBezier;  // TR -> BR (stored top->bottom; shader reads bottom->top)
  bottom?: EdgeBezier; // BL -> BR
  left?: EdgeBezier;   // TL -> BL (stored top->bottom; shader reads bottom->top)
}

export type PlayFxType =
  | 'tile'
  | 'slide'
  | 'kaleidoscope'
  | 'rotate'
  | 'zoom'
  | 'blur'
  | 'bw'
  | 'invert'
  | 'color_cycle'
  | 'mirror';

export interface PlayFxItem {
  id: string;
  type: PlayFxType;
  enabled: boolean;
  amount: number; // 0..100
  speed: number;  // -100..100
  stage: 'pre' | 'post';
}

export type VisualFitMode = 'crop' | 'aspect' | 'uniform' | 'fit';
export type MediaFitMode = 'fill' | 'cover' | 'contain';

export interface VisualAdjustParams {
  opacity: number; // 0..100
  color: number;   // 0..100 (hue shift)
  rainbow: number; // 0..100 (prism saturation)
  motion: number;  // 0..100 (speed)
  density: number; // 0..100 (pattern scale)
  shape: number;   // 0..100 (contrast / crispness)
  warp: number;    // 0..100 (fluid swirl distortion)
  detail: number;  // 0..100 (brightness / detail)
}

export const DEFAULT_VISUAL_ADJUST: VisualAdjustParams = {
  opacity: 100,
  color: 50,
  rainbow: 35,
  motion: 50,
  density: 50,
  shape: 50,
  warp: 0,
  detail: 50,
};

export interface LfoChannel {
  id: string;
  name: string;
  enabled: boolean;
  wave: 'sine' | 'triangle' | 'square' | 'saw';
  syncBpm: boolean;
  rateHz: number;
  depth: number;
  target: 'opacity' | 'hue' | 'zoom' | 'motion';
}

export type TimelineTransitionType = 'cut' | 'crossfade' | 'dip_black' | 'wipe_left' | 'wipe_right';

export interface TimelineTransition {
  type: TimelineTransitionType;
  durationSec: number; // 0.1..3.0
}

export type TimelineEasing = 'linear' | 'ease_in' | 'ease_out' | 'ease_in_out' | 'step' | 'bounce';

export type TimelineParamTarget =
  | 'opacity'
  | 'intensity'
  | 'hue'
  | 'speed'
  | 'scale'
  | 'rotation'
  | 'fxAmount'
  | 'bgStrength'
  | 'bgSoftness'
  | 'bgDespill';

export interface TimelineKeyframe {
  id: string;
  timeSec: number; // relative to clip start
  value: number;
  easing: TimelineEasing;
}

export interface TimelineParamTrack {
  id: string;
  target: TimelineParamTarget;
  label: string;
  scopeShapeId?: string; // undefined = all shapes + full projector
  enabled: boolean;
  keyframes: TimelineKeyframe[];
}

export type TimelineSnapMode = 'off' | 'beat' | 'bar' | 'second';

export interface TimelineAudioTrack {
  id: string;
  name: string;
  mediaRef?: string; // IndexedDB key or blob/data URL
  durationSec: number;
  offsetSec: number; // where audio starts on the timeline
  volume: number; // 0..1
  muted: boolean;
  peaks: number[]; // normalized 0..1 amplitude peaks for waveform canvas
}

export interface TimelineCue {
  id: string;
  sceneId: string;
  label: string;
  startSec: number;
  durationSec: number;
  color: string;
  transitionIn?: TimelineTransition;
  paramTracks?: TimelineParamTrack[];
}

export interface TimelineSequence {
  cues: TimelineCue[];
  bpm: number;
  snapMode: TimelineSnapMode;
  rippleEdit: boolean;
  loopEnabled: boolean;
  loopStartSec?: number;
  loopEndSec?: number;
  zoomPxPerSec: number;
  audioTrack?: TimelineAudioTrack | null;
}

export interface TimelineOverrides {
  activeSceneId: string;
  outgoingSceneId?: string | null;
  transitionType?: TimelineTransitionType;
  transitionProgress?: number; // 0..1 (1 = fully arrived on incoming scene)
  fadeBlack?: number; // 0..1 (for dip_black transition)
  wipeProgress?: number; // 0..1 (for wipe_left / wipe_right)
  wipeDir?: 'left' | 'right';
  params: Partial<Record<TimelineParamTarget, number>>;
  scopedParams?: Record<string, Partial<Record<TimelineParamTarget, number>>>;
}

export interface SceneVisualSlot {
  id: string;
  name: string;
  hidden?: boolean;
  order: number;
  fullProjector: boolean;
  shapeIds: string[];
  visualSource: VisualSourceType;
  effect: EffectSettings;
  blendMode: BlendModeType;
  opacity?: number;
  mediaDataUrl?: string;
  mediaFileName?: string;
  videoDataUrl?: string;
  videoFileName?: string;
  videoPlayback?: VideoPlaybackSettings;
  sketchDataUrl?: string;
  sketchAnimation?: SketchAnimationData;
  mediaFitMode?: MediaFitMode;
  mediaZoom?: number;
  mediaPan?: Vec2;
  visualFitMode?: VisualFitMode;
  visualCrop?: CornerPins;
  visualAdjust?: VisualAdjustParams;
  fxStack?: PlayFxItem[];
  colorGrade?: ColorGrade;
  chromaKey?: ChromaKeySettings;
  colorTint?: ColorTintSettings;
  flipH?: boolean;
  flipV?: boolean;
  audioBand?: AudioFrequencyBand;
}

export interface EdgeFeather {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ColorGrade {
  brightness: number; // 0.2..2.0
  contrast: number; // 0.5..2.0
  saturation: number; // 0..2.0
  hue: number; // -180..180 deg
  gamma: number; // 0.5..2.2
}

export type AudioFrequencyBand = 'full' | 'bass' | 'mids' | 'highs';

export interface AudioReactiveSettings {
  enabled: boolean;
  source: 'mic' | 'file' | 'system';
  sensitivity: number; // 0.2..3.0
  reactIntensity: boolean;
  reactSpeed: boolean;
  reactScale: boolean;
  idleMode?: 'preview' | 'flat';
  audioBand?: AudioFrequencyBand;
  autoBpmSync?: boolean;
}

export interface ProjectorRouteConfig {
  sceneId: string; // 'follow' or explicit ScenePreset.id
  blackout?: boolean;
}

export interface ShowPlaylistSettings {
  autoAdvance: boolean;
  intervalSec: number; // 3..120
  crossfadeMs: number; // 0..2500
  masterBlackout: boolean;
  globalSpeed: number; // 0..3.0
  strobeActive?: boolean;
  strobeSpeedMult?: number; // 1 | 2 | 4 | 8
  whiteoutActive?: boolean;
  showLocked?: boolean;
  countdownTargetAt?: number | null;
  projectorRoutes?: Record<string, ProjectorRouteConfig>;
  stageHealthVisible?: boolean;
  cueNotes?: Record<string, string>;
}

export interface EffectSettings {
  preset: EffectPreset;
  color: string;
  secondaryColor: string;
  speed: number;
  intensity: number;
}

export interface SyncedAudioFrame {
  bass: number;
  mid: number;
  treble: number;
  energy: number;
  beat: boolean;
  isActive?: boolean;
  /** Compact 64-bin spectrum magnitudes (0..255) for external projector visualizers */
  spectrum?: number[];
  /** Compact 64-sample waveform (0..255, centered at 128) for external projector visualizers */
  waveform?: number[];
  ts: number;
}

export interface VideoSyncClock {
  anchorTimeSec: number;
  anchorEpochMs: number;
  syncNonce?: number;
}

export interface VideoPlaybackSettings {
  playing: boolean;
  loopMode: 'loop' | 'reverse' | 'pingpong';
  playbackSpeed: number; // 0.25..3.0
  trimStart: number; // 0..1 normalized
  trimEnd: number; // 0..1 normalized
  freezeFrame?: boolean;
  syncClock?: VideoSyncClock;
}

export interface TextStyleSettings {
  fontFamily: string;
  bold: boolean;
  italic: boolean;
  fillMode: 'fill' | 'outline' | 'both';
  letterSpacing: number; // px
  align: 'left' | 'center' | 'right';
  animation: 'none' | 'pulse' | 'marquee' | 'fade' | 'neon' | 'glitch' | 'rainbow';
}

export interface ChromaKeySettings {
  enabled: boolean;
  mode?: 'chroma' | 'luma';
  color: string; // hex e.g. #000000, #ffffff, #00ff00, #0044ff
  tolerance: number; // 0..1
  softness: number; // 0..0.5
  despill?: number; // 0..1 edge fringe/spill cleanup
  invert?: boolean; // invert transparency mask
}

export interface ColorTintSettings {
  enabled: boolean;
  color: string;
  opacity: number; // 0..1
}

export interface ShapeMediaPlaylistItem {
  id: string;
  name: string;
  kind: 'image' | 'video';
  url: string;
}

export interface ShapeMediaPlaylist {
  enabled: boolean;
  intervalSec: number; // 2..120
  items: ShapeMediaPlaylistItem[];
}

export interface KeyframeAutomation {
  enabled: boolean;
  durationSec: number; // 1..30
  target: 'opacity' | 'intensity' | 'speed' | 'hue' | 'scale';
  minVal: number;
  maxVal: number;
  wave: 'sine' | 'triangle' | 'square';
}

export interface EffectPresetPack {
  id: string;
  name: string;
  effect: EffectSettings;
  colorGrade: ColorGrade;
}

export type MidiShortcutAction =
  | 'blackout'
  | 'strobe'
  | 'whiteout'
  | 'panic'
  | 'next_scene'
  | 'prev_scene'
  | 'scene_index'
  | 'speed_up'
  | 'speed_down'
  | 'toggle_play'
  | 'show_lock'
  | 'tap_tempo'
  | 'snapshot'
  | 'undo'
  | 'redo';

export interface MidiBinding {
  id: string;
  label: string;
  midiNote?: number;
  key?: string;
  action: MidiShortcutAction;
  sceneIndex?: number;
}

export type ParametricShapeKind =
  | 'triangle'
  | 'polygon'
  | 'arch'
  | 'ring'
  | 'ribbon'
  | 'grid_panel'
  | 'frame';

export interface ParametricShapeConfig {
  kind: ParametricShapeKind;
  sides?: number; // 3..12 for polygon / star
  starMode?: boolean;
  starInnerRatio?: number; // 0.2..0.85
  archHeight?: number; // 0.1..1.2
  innerRadius?: number; // 0.15..0.88 (ring cutout ratio)
  rows?: number; // 1..6 (grid panel)
  cols?: number; // 1..6 (grid panel)
  gap?: number; // 0..0.4 (grid panel)
  borderWidth?: number; // 0.08..0.45 (frame thickness ratio)
  skew?: number; // -0.6..0.6 (triangle tilt)
}

export interface OpacityGradientSettings {
  enabled: boolean;
  angle: number; // 0..360 deg
  startOpacity: number; // 0..1
  endOpacity: number; // 0..1
}

export interface MappedShape {
  id: string;
  name: string;
  type: ShapeType;
  visible: boolean;
  locked: boolean;
  muted?: boolean;
  solo?: boolean;
  groupId?: string;
  opacity?: number; // 0..1
  isMask?: boolean;
  maskInvert?: boolean;
  maskFeather?: number; // 0..0.35
  layerOrder: number;
  position: Vec3;
  rotation: Vec3; // degrees
  scale: Vec3;
  blendMode: BlendModeType;
  effect: EffectSettings;
  visualSource?: VisualSourceType;
  // Per-shape 4-corner normalized pin offsets (-0.5..0.5)
  cornerWarp: CornerPins;
  // Direct easy-mapping modifiers (corner rounding, curved arch bend, flip, true Bezier edge curves)
  cornerRadius?: number; // 0..0.5
  bendAmount?: number; // -100..100
  edgeCurves?: EdgeCurves;
  flipH?: boolean;
  flipV?: boolean;
  // Play-mode visual Adjust / Fit / Effects pipeline
  visualFitMode?: VisualFitMode;
  visualCrop?: CornerPins;
  mediaFitMode?: MediaFitMode;
  mediaZoom?: number; // 0.4..3.0 (default 1.0 = full fill edge-to-edge)
  mediaPan?: Vec2; // -0.6..0.6
  mediaAspect?: number;
  visualAdjust?: VisualAdjustParams;
  fxStack?: PlayFxItem[];
  // Curved 3x3 mesh warp offsets (9 points in row-major order: top-left..bottom-right)
  meshWarpEnabled?: boolean;
  meshWarp?: Vec2[];
  // Per-shape edge feathering & color grading calibration
  edgeFeather?: EdgeFeather;
  colorGrade?: ColorGrade;
  // Keyframe loop automation
  automation?: KeyframeAutomation;
  // Type-specific & media fields
  text?: string;
  fontSize?: number;
  textStyle?: TextStyleSettings;
  outlinePoints?: Vec2[];
  depthStrength?: number;
  mediaDataUrl?: string;
  depthMapDataUrl?: string;
  videoDataUrl?: string;
  videoPlayback?: VideoPlaybackSettings;
  sketchDataUrl?: string;
  sketchAnimation?: SketchAnimationData;
  mediaFileName?: string;
  depthMapFileName?: string;
  videoFileName?: string;
  // Batch 1 extensions: parametric geometry, curved cylinder/dome warp, opacity gradient, vignette, tags
  parametric?: ParametricShapeConfig;
  curveMode?: 'none' | 'cylinder' | 'dome';
  curveAmount?: number; // -100..100
  opacityGradient?: OpacityGradientSettings;
  vignette?: number; // 0..100
  labelBadge?: string;
  colorTag?: string;
  // Batch 2 extensions: chroma key, color tint overlay, per-shape media playlist
  chromaKey?: ChromaKeySettings;
  colorTint?: ColorTintSettings;
  mediaPlaylist?: ShapeMediaPlaylist;
  // Batch 3 extensions: per-shape frequency band targeting
  audioBand?: AudioFrequencyBand;
}

export interface ScenePreset {
  id: string;
  name: string;
  shapes: MappedShape[];
  visualSlots?: SceneVisualSlot[];
}

export interface StudioSettings {
  disableAppAnimations: boolean;
  projectorOrientation: ProjectorOrientation;
  showShapeOutlineInCrop: boolean;
  enableMaskMode: boolean;
  hideBarsOnScroll: boolean;
  muteImportedVideos: boolean;
  showBorder: boolean;
  snapCorners: boolean;
  miniMapThumbnails: boolean;
  autoAssignNewVisuals?: boolean;
  customLogoDataUrl?: string;
  customLogoOpacity: number;
  customLogoCorner: 'tl' | 'tr' | 'bl' | 'br';
  autoSaveEnabled?: boolean;
  // Output & Display
  outputAspectPreset?: OutputAspectPreset;
  secondaryOrientation?: SecondaryDisplayOrientation;
  secondaryProjectorPosition?: SecondaryProjectorPosition;
  splitPreviewOrientation?: SplitPreviewOrientation;
  splitPreviewRatio?: SplitPreviewRatioPreset;
  splitPreviewEditorBar?: SplitPreviewEditorBarMode;
  fpsCap?: 30 | 60 | 120;
  overscanMargin?: number; // 0..0.15
  startupBehavior?: StartupBehavior;
  keepScreenAwake?: boolean;
  // Canvas & Editing
  showKeystoneControls?: boolean;
  keystonePackPos?: { x: number; y: number };
  pinHandleSize?: PinHandleSize;
  pinHandleColor?: string;
  showCrosshairOnDrag?: boolean;
  snapGridEnabled?: boolean;
  snapGridSize?: 8 | 16 | 32;
  touchSensitivity?: number; // 0.5..2.0
  lockCanvasPan?: boolean;
  undoLimit?: 20 | 50 | 100;
  // Audio & Performance
  audioDeviceId?: string;
  beatSmoothing?: 'snappy' | 'smooth';
  lowPowerMode?: boolean;
  // Safety, Backup & Appearance
  autoSaveIntervalSec?: 30 | 60 | 300;
  confirmBeforeDelete?: boolean;
  confirmBeforeExit?: boolean;
  accentTheme?: AccentTheme;
  customTheme?: CustomThemeColors;
  uiFont?: UiFontFamily;
  uiScale?: UiScaleOption;
  stageXlDensity?: boolean;
  customAppTitle?: string;
  customAppSubtitle?: string;
  skipSplash?: boolean;
  inspectorFloating?: boolean;
  floatingInspectorPos?: { x: number; y: number };
  floatingInspectorSize?: { w: number; h: number };
  leftHandedMode?: boolean;
  oneHandedMode?: boolean;
  toastDurationMs?: number;
  toastPosition?: ToastPosition;
  toastShowUndo?: boolean;
  selectionBorderColor?: string;
  pinHandleShape?: PinHandleShape;
  gridOpacity?: number; // 0.1..1.0
  homeCustomization?: HomeCustomization;
  standbyScreen?: StandbyScreenSettings;
  buttonLabels?: ButtonLabelsMap;
  hiddenTopBarActions?: string[];
  stageLowGlow?: boolean;
  blackoutHotkey?: string;
  doubleTapExit?: boolean;
}

export interface ProjectorSettings {
  fov: number; // degrees (15 - 95)
  position: Vec3;
  rotation: Vec3; // pitch, yaw, roll in degrees
  lensShift: Vec2; // -0.5 to 0.5
  exposure: number; // 0.2 to 2.5
  aspectRatio: number; // 1.777 (16:9), 1.333 (4:3), 1.6 (16:10), 1.0
}

export interface KeystoneSettings {
  enabled: boolean;
  corners: CornerPins; // normalized 0..1 screen space
  edgeSoftness: number; // 0..0.25
  edgeFeather?: EdgeFeather; // independent T/R/B/L edge blending
  wallTint?: string; // hex color compensation for colored/warm walls
  showTestGrid: boolean;
  testPattern?: TestPatternMode;
}

export type CameraFacingMode = 'environment' | 'user';

export interface BackgroundSettings {
  source: BackgroundSourceType;
  editorOnlyVisible: boolean;
  opacity: number; // 0..1
  fitMode?: 'cover' | 'contain';
  flipX?: boolean;
  flipY?: boolean;
  zoom?: number; // 0.25..3.0
  panX?: number; // -0.6..0.6
  panY?: number; // -0.6..0.6
  photoDataUrl?: string;
  frozenFrameDataUrl?: string;
  isCameraFrozen: boolean;
  cameraFacingMode?: CameraFacingMode;
}

export interface ProjectData {
  id?: string;
  version: string;
  name: string;
  updatedAt: string;
  shapes: MappedShape[];
  scenes?: ScenePreset[];
  activeSceneId?: string;
  timelineSequence?: TimelineSequence;
  mappingStyle?: MappingStyle;
  recentVisuals?: EffectPreset[];
  settings?: StudioSettings;
  projector: ProjectorSettings;
  keystone: KeystoneSettings;
  background: BackgroundSettings;
}

export const LUMENMAP_ICON_URL = '/assets/lumenmap-icon.jpg';

export const DEFAULT_EDGE_FEATHER: EdgeFeather = {
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
};

export const DEFAULT_COLOR_GRADE: ColorGrade = {
  brightness: 1.0,
  contrast: 1.0,
  saturation: 1.0,
  hue: 0,
  gamma: 1.0,
};

export const DEFAULT_MESH_WARP = (): Vec2[] =>
  Array.from({ length: 9 }, () => ({ x: 0, y: 0 }));

export const DEFAULT_VIDEO_PLAYBACK: VideoPlaybackSettings = {
  playing: true,
  loopMode: 'loop',
  playbackSpeed: 1.0,
  trimStart: 0,
  trimEnd: 1,
};

export const DEFAULT_TEXT_STYLE: TextStyleSettings = {
  fontFamily: 'Plus Jakarta Sans',
  bold: true,
  italic: false,
  fillMode: 'fill',
  letterSpacing: 0,
  align: 'center',
  animation: 'none',
};

export const DEFAULT_AUTOMATION: KeyframeAutomation = {
  enabled: false,
  durationSec: 6,
  target: 'intensity',
  minVal: 0.4,
  maxVal: 1.8,
  wave: 'sine',
};

export const ACCENT_THEME_COLORS: Record<AccentTheme, { primary: string; secondary: string; label: string }> = {
  purple: { primary: '#8B7CF6', secondary: '#34D399', label: 'Violet' },
  cyan: { primary: '#22D3EE', secondary: '#8B7CF6', label: 'Cyan' },
  emerald: { primary: '#34D399', secondary: '#38BDF8', label: 'Emerald' },
  amber: { primary: '#F59E0B', secondary: '#EC4899', label: 'Amber' },
  custom: { primary: '#8B7CF6', secondary: '#34D399', label: 'Custom' },
};

export const DEFAULT_STUDIO_SETTINGS: StudioSettings = {
  disableAppAnimations: false,
  projectorOrientation: 0,
  showShapeOutlineInCrop: false,
  enableMaskMode: true,
  hideBarsOnScroll: false,
  muteImportedVideos: true,
  showBorder: false,
  snapCorners: true,
  miniMapThumbnails: true,
  customLogoOpacity: 0.7,
  customLogoCorner: 'br',
  autoSaveEnabled: true,
  outputAspectPreset: 'native',
  secondaryOrientation: 'auto',
  secondaryProjectorPosition: 'auto',
  splitPreviewOrientation: 'side_by_side',
  splitPreviewRatio: '50/50',
  splitPreviewEditorBar: 'compact_dock',
  fpsCap: 60,
  overscanMargin: 0,
  startupBehavior: 'home',
  keepScreenAwake: true,
  showKeystoneControls: true,
  pinHandleSize: 'md',
  pinHandleColor: '#34D399',
  pinHandleShape: 'circle',
  selectionBorderColor: '#FFFFFF',
  gridOpacity: 0.35,
  showCrosshairOnDrag: true,
  snapGridEnabled: false,
  snapGridSize: 16,
  touchSensitivity: 1.0,
  lockCanvasPan: false,
  undoLimit: 50,
  audioDeviceId: '',
  beatSmoothing: 'smooth',
  lowPowerMode: false,
  autoSaveIntervalSec: 60,
  confirmBeforeDelete: false,
  confirmBeforeExit: false,
  accentTheme: 'purple',
  customTheme: {
    primary: '#8B7CF6',
    secondary: '#34D399',
    bg: '#161424',
    card: '#242136',
  },
  uiFont: 'plus_jakarta',
  uiScale: 1,
  stageXlDensity: false,
  customAppTitle: 'LumenMap',
  customAppSubtitle: 'Projection Mapping Studio',
  skipSplash: false,
  inspectorFloating: false,
  floatingInspectorPos: { x: 24, y: 72 },
  floatingInspectorSize: { w: 340, h: 520 },
  leftHandedMode: false,
  oneHandedMode: false,
  toastDurationMs: 2200,
  toastPosition: 'bottom',
  toastShowUndo: true,
  homeCustomization: {
    title: 'LumenMap',
    subtitle: '',
    heroBgTint: '',
    showQuickStart: true,
    showDocs: true,
    showLibrary: true,
  },
  standbyScreen: {
    title: 'Waiting for room state',
    subtitle: 'Open LumenMap on your studio controller to start streaming mapped shapes to this projector.',
    bgColor: '#0d0b15',
    accentColor: '#9d7bfa',
  },
  buttonLabels: {},
  hiddenTopBarActions: [],
  stageLowGlow: false,
  blackoutHotkey: 'b',
  doubleTapExit: true,
};

export const SHAPE_LABELS: Record<ShapeType, string> = {
  square: 'Square',
  circle: 'Circle',
  text: '3D Text',
  outline: 'Outline',
  cube: 'Cube',
  box: 'Hollow Box',
  png: 'Transparent PNG',
  depth_map: 'Depth Surface',
};

export const EFFECT_LABELS: Record<EffectPreset, string> = {
  solid_color: 'Solid Color',
  solid_glow: 'Solid Glow',
  rainbow_pulse: 'Rainbow Pulse',
  spotlight_sweep: 'Spotlight Sweep',
  wireframe_trace: 'Wireframe Trace',
  geometric_shimmer: 'Geometric Shimmer',
  tunnel_vortex: 'Tunnel Vortex',
  liquid_blobs: 'Liquid Blobs',
  synthwave_grid: 'Synthwave Grid',
  pixel_matrix: 'Pixel Matrix',
  contour_waves: 'Contour Waves',
  shape_aware_neon: 'Shape Aware Neon',
  audio_spectrum: 'Sound Spectrum',
  audio_waveform: 'Sound Waveform',
  audio_radial: 'Radial Spectrum',
  audio_plasma: 'Plasma Waves',
  audio_ribbons: 'Neon Ribbons',
  audio_particles: 'Bass Particles',
  audio_vu_meter: 'Mirrored VU',
  milkdrop: 'Milkdrop (.milk)',
};

export const VISUAL_CATEGORIES: VisualCategory[] = [
  'All',
  'Audio Reactive',
  'Abstract',
  'Tunnel',
  'Blobs',
  'Neon',
  'Synthwave',
  'Geometric',
  'Pixel',
  'Psychedelic',
  'Contours',
  'Static',
  'Shape Aware',
  'Draw',
  'VJ Loops',
  '3D',
];

export interface VisualCatalogItem {
  preset: EffectPreset;
  name: string;
  categories: VisualCategory[];
  defaultColor: string;
  defaultSecondary: string;
  gradient: string;
}

export const VISUAL_CATALOG: VisualCatalogItem[] = [
  {
    preset: 'audio_spectrum',
    name: 'Sound Spectrum',
    categories: ['Audio Reactive', 'Neon', 'Shape Aware'],
    defaultColor: '#34D399',
    defaultSecondary: '#8B7CF6',
    gradient:
      'repeating-linear-gradient(90deg, #0b0a14 0px, #0b0a14 5px, transparent 5px, transparent 10px), linear-gradient(0deg, #8B7CF6 0%, #22D3EE 48%, #34D399 100%)',
  },
  {
    preset: 'audio_waveform',
    name: 'Sound Waveform',
    categories: ['Audio Reactive', 'Neon', 'Abstract'],
    defaultColor: '#22D3EE',
    defaultSecondary: '#EC4899',
    gradient:
      'radial-gradient(ellipse at 50% 50%, #22D3EE 0%, #8B7CF6 38%, #EC4899 64%, #0d0b18 92%)',
  },
  {
    preset: 'audio_radial',
    name: 'Radial Spectrum',
    categories: ['Audio Reactive', 'Psychedelic', '3D'],
    defaultColor: '#34D399',
    defaultSecondary: '#F43F5E',
    gradient:
      'radial-gradient(circle, #0d0b18 22%, #34D399 34%, #22D3EE 52%, #8B7CF6 68%, #0d0b18 86%)',
  },
  {
    preset: 'audio_plasma',
    name: 'Plasma Waves',
    categories: ['Audio Reactive', 'Abstract', 'Psychedelic'],
    defaultColor: '#8B7CF6',
    defaultSecondary: '#22D3EE',
    gradient:
      'linear-gradient(125deg, #0b0918 0%, #8B7CF6 30%, #22D3EE 58%, #EC4899 82%, #0b0918 100%)',
  },
  {
    preset: 'audio_ribbons',
    name: 'Neon Ribbons',
    categories: ['Audio Reactive', 'Neon', 'VJ Loops'],
    defaultColor: '#EC4899',
    defaultSecondary: '#22D3EE',
    gradient:
      'linear-gradient(160deg, #090714 15%, #EC4899 42%, #ffffff 50%, #22D3EE 58%, #090714 85%)',
  },
  {
    preset: 'audio_particles',
    name: 'Bass Particles',
    categories: ['Audio Reactive', '3D', 'Abstract'],
    defaultColor: '#F59E0B',
    defaultSecondary: '#8B7CF6',
    gradient:
      'radial-gradient(circle at 30% 35%, #F59E0B 0%, transparent 28%), radial-gradient(circle at 72% 60%, #22D3EE 0%, transparent 26%), radial-gradient(circle at 50% 50%, #8B7CF6 0%, #090714 70%)',
  },
  {
    preset: 'audio_vu_meter',
    name: 'Mirrored VU',
    categories: ['Audio Reactive', 'Neon', 'Shape Aware'],
    defaultColor: '#34D399',
    defaultSecondary: '#F43F5E',
    gradient:
      'repeating-linear-gradient(0deg, #0b0a14 0px, #0b0a14 4px, transparent 4px, transparent 9px), linear-gradient(90deg, #F43F5E 0%, #F59E0B 35%, #34D399 50%, #F59E0B 65%, #F43F5E 100%)',
  },
  {
    preset: 'milkdrop',
    name: 'Milkdrop (.milk)',
    categories: ['Audio Reactive', 'Psychedelic', 'VJ Loops'],
    defaultColor: '#22D3EE',
    defaultSecondary: '#EC4899',
    gradient:
      'conic-gradient(from 45deg at 50% 50%, #8B7CF6, #22D3EE, #34D399, #EC4899, #8B7CF6)',
  },
  {
    preset: 'shape_aware_neon',
    name: 'Shape Aware Neon',
    categories: ['Shape Aware', 'Neon', 'VJ Loops'],
    defaultColor: '#34D399',
    defaultSecondary: '#8B7CF6',
    gradient: 'linear-gradient(135deg, #161424 0%, #34D399 45%, #8B7CF6 100%)',
  },
  {
    preset: 'tunnel_vortex',
    name: 'Tunnel Vortex',
    categories: ['Tunnel', 'Psychedelic', 'VJ Loops', '3D'],
    defaultColor: '#22D3EE',
    defaultSecondary: '#A855F7',
    gradient: 'radial-gradient(circle, #06050b 10%, #22D3EE 42%, #A855F7 78%, #161424 100%)',
  },
  {
    preset: 'liquid_blobs',
    name: 'Liquid Blobs',
    categories: ['Blobs', 'Abstract', 'Psychedelic'],
    defaultColor: '#EC4899',
    defaultSecondary: '#8B7CF6',
    gradient: 'radial-gradient(circle at 30% 35%, #EC4899 0%, #8B7CF6 48%, #161424 90%)',
  },
  {
    preset: 'synthwave_grid',
    name: 'Synthwave Grid',
    categories: ['Synthwave', 'Neon', '3D', 'Geometric'],
    defaultColor: '#F43F5E',
    defaultSecondary: '#38BDF8',
    gradient: 'linear-gradient(180deg, #1e1038 0%, #F43F5E 48%, #38BDF8 100%)',
  },
  {
    preset: 'contour_waves',
    name: 'Contour Waves',
    categories: ['Contours', 'Abstract', 'Shape Aware'],
    defaultColor: '#34D399',
    defaultSecondary: '#0EA5E9',
    gradient: 'repeating-radial-gradient(circle at 40% 50%, #34D399 0px, #161424 6px, #0EA5E9 12px)',
  },
  {
    preset: 'pixel_matrix',
    name: 'Pixel Matrix',
    categories: ['Pixel', 'Geometric', 'VJ Loops'],
    defaultColor: '#34D399',
    defaultSecondary: '#7C3AED',
    gradient: 'conic-gradient(from 90deg, #34D399, #7C3AED, #22D3EE, #34D399)',
  },
  {
    preset: 'wireframe_trace',
    name: 'Wireframe Trace',
    categories: ['Shape Aware', 'Geometric', 'Neon'],
    defaultColor: '#34D399',
    defaultSecondary: '#0EA5E9',
    gradient: 'linear-gradient(135deg, #0b161b 0%, #34D399 50%, #0EA5E9 100%)',
  },
  {
    preset: 'rainbow_pulse',
    name: 'Rainbow Pulse',
    categories: ['Neon', 'Psychedelic', 'VJ Loops'],
    defaultColor: '#A855F7',
    defaultSecondary: '#22D3EE',
    gradient: 'linear-gradient(90deg, #EC4899, #F59E0B, #34D399, #38BDF8, #8B5CF6)',
  },
  {
    preset: 'geometric_shimmer',
    name: 'Geometric Shimmer',
    categories: ['Geometric', 'Abstract', '3D'],
    defaultColor: '#7C3AED',
    defaultSecondary: '#34D399',
    gradient: 'linear-gradient(125deg, #311f6b 0%, #7C3AED 45%, #34D399 100%)',
  },
  {
    preset: 'spotlight_sweep',
    name: 'Spotlight Sweep',
    categories: ['Abstract', 'Static', 'Neon'],
    defaultColor: '#F1EFFA',
    defaultSecondary: '#34D399',
    gradient: 'linear-gradient(110deg, #161424 15%, #F1EFFA 50%, #161424 85%)',
  },
  {
    preset: 'solid_glow',
    name: 'Solid Glow',
    categories: ['Static', 'Shape Aware'],
    defaultColor: '#34D399',
    defaultSecondary: '#7C3AED',
    gradient: 'radial-gradient(circle, #34D399 0%, #161424 85%)',
  },
  {
    preset: 'solid_color',
    name: 'Solid Color',
    categories: ['Static', 'Abstract'],
    defaultColor: '#8B7CF6',
    defaultSecondary: '#34D399',
    gradient: 'linear-gradient(135deg, #8B7CF6 0%, #6D28D9 100%)',
  },
];
