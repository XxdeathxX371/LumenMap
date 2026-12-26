import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Copy,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Grid3X3,
  GripHorizontal,
  Image as ImageIcon,
  Lock,
  Maximize2,
  Mic,
  Minimize2,
  Music,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square as SquareIcon,
  Tag,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import {
  AudioReactiveSettings,
  BackgroundSettings,
  BlendModeType,
  CameraFacingMode,
  CornerPins,
  DEFAULT_AUTOMATION,
  DEFAULT_COLOR_GRADE,
  DEFAULT_EDGE_FEATHER,
  DEFAULT_MESH_WARP,
  DEFAULT_TEXT_STYLE,
  DEFAULT_VIDEO_PLAYBACK,
  EFFECT_LABELS,
  EffectPreset,
  EffectPresetPack,
  KeystoneSettings,
  MappedShape,
  ProjectorSettings,
  SHAPE_LABELS,
  ShowPlaylistSettings,
} from '../types/studio';
import {
  AlignMode,
  buildCurveMeshWarp,
  computeAlignedPatches,
  generateOutlinePoints,
  SHAPE_COLOR_TAGS,
} from '../utils/parametricShapes';
import { getStraightenPatch } from '../utils/stageProjection';
import { loadCustomSwatches, saveCustomSwatches } from '../utils/studioCustomization';

type InspectorTab = 'layers' | 'effects' | 'projector' | 'calibrate';

interface InspectorPanelProps {
  shapes: MappedShape[];
  selectedShapeId: string | null;
  searchQuery: string;
  projector: ProjectorSettings;
  keystone: KeystoneSettings;
  background: BackgroundSettings;
  editKeystonePins: boolean;
  cameraActive: boolean;
  cameraError: string | null;
  cameraFacingMode?: CameraFacingMode;
  onChangeCameraFacingMode?: (mode: CameraFacingMode) => void;
  enableMaskMode: boolean;
  onOpenSelectVisual: () => void;
  onSelectShape: (id: string) => void;
  onUpdateShape: (id: string, patch: Partial<MappedShape>, recordHistory?: boolean) => void;
  onDuplicateShape: (id: string) => void;
  onDeleteShape: (id: string) => void;
  onReorderShape: (id: string, direction: 'up' | 'down') => void;
  onUpdateProjector: (patch: Partial<ProjectorSettings>) => void;
  onUpdateKeystone: (patch: Partial<KeystoneSettings>) => void;
  onResetKeystone: () => void;
  onToggleEditKeystonePins: () => void;
  onUpdateBackground: (patch: Partial<BackgroundSettings>) => void;
  onStartCamera: (overrideFacing?: CameraFacingMode) => void;
  onStopCamera: () => void;
  onFreezeCamera: () => void;
  onResumeCamera: () => void;
  audioSettings: AudioReactiveSettings;
  audioActive: boolean;
  audioSource: 'mic' | 'file' | 'system' | null;
  audioFileName: string | null;
  audioError: string | null;
  onUpdateAudioSettings: (patch: Partial<AudioReactiveSettings>) => void;
  onStartAudioMic: () => void;
  onStartAudioFile: (file: File) => void;
  onStopAudio: () => void;
  playlistSettings: ShowPlaylistSettings;
  onUpdatePlaylistSettings: (patch: Partial<ShowPlaylistSettings>) => void;
  onCopyShapeToNextScene?: (id: string) => void;
  onAutoDetectCorners?: () => void;
  effectPacks?: EffectPresetPack[];
  onSaveEffectPack?: (name: string, shape: MappedShape) => void;
  onApplyEffectPack?: (pack: EffectPresetPack) => void;
  isMobileDrawer?: boolean;
  panelSizePct?: number;
  onChangePanelSizePct?: (pct: number) => void;
  onOpenBgRemover?: (shape: MappedShape) => void;
  isFloating?: boolean;
  onDragHeaderStart?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onToggleFloating?: () => void;
  dockLeft?: boolean;
}

const PRESET_KEYS: EffectPreset[] = [
  'audio_spectrum',
  'audio_waveform',
  'audio_radial',
  'audio_plasma',
  'audio_ribbons',
  'audio_particles',
  'audio_vu_meter',
  'milkdrop',
  'shape_aware_neon',
  'tunnel_vortex',
  'liquid_blobs',
  'synthwave_grid',
  'contour_waves',
  'pixel_matrix',
  'wireframe_trace',
  'rainbow_pulse',
  'geometric_shimmer',
  'spotlight_sweep',
  'solid_glow',
  'solid_color',
];

const ASPECT_OPTIONS = [
  { label: '16:9', value: 16 / 9 },
  { label: '16:10', value: 1.6 },
  { label: '4:3', value: 4 / 3 },
  { label: '1:1', value: 1 },
];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  shapes,
  selectedShapeId,
  searchQuery,
  projector,
  keystone,
  background,
  editKeystonePins,
  cameraActive,
  cameraError,
  cameraFacingMode = 'environment',
  onChangeCameraFacingMode,
  enableMaskMode,
  onOpenSelectVisual,
  onSelectShape,
  onUpdateShape,
  onDuplicateShape,
  onDeleteShape,
  onReorderShape,
  onUpdateProjector,
  onUpdateKeystone,
  onResetKeystone,
  onToggleEditKeystonePins,
  onUpdateBackground,
  onStartCamera,
  onStopCamera,
  onFreezeCamera,
  onResumeCamera,
  audioSettings,
  audioActive,
  audioSource,
  audioFileName,
  audioError,
  onUpdateAudioSettings,
  onStartAudioMic,
  onStartAudioFile,
  onStopAudio,
  playlistSettings,
  onUpdatePlaylistSettings,
  onCopyShapeToNextScene,
  onAutoDetectCorners,
  effectPacks = [],
  onSaveEffectPack,
  onApplyEffectPack,
  isMobileDrawer = false,
  panelSizePct = 78,
  onChangePanelSizePct,
  onOpenBgRemover,
  isFloating = false,
  onDragHeaderStart,
  onToggleFloating,
  dockLeft = false,
}) => {
  const [tab, setTab] = useState<InspectorTab>('layers');
  const [activeMeshIdx, setActiveMeshIdx] = useState<number>(4);
  const [swatchRefresh, setSwatchRefresh] = useState(0);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const pngInputRef = useRef<HTMLInputElement | null>(null);
  const depthInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  const sortedShapes = [...shapes].sort((a, b) => a.layerOrder - b.layerOrder);
  const filteredShapes = sortedShapes.filter((s) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return s.name.toLowerCase().includes(q) || SHAPE_LABELS[s.type].toLowerCase().includes(q);
  });

  const selected = shapes.find((s) => s.id === selectedShapeId) ?? null;

  const readFileAsDataUrl = (file: File, cb: (url: string, name: string) => void) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') cb(reader.result, file.name);
    };
    reader.readAsDataURL(file);
  };

  const approxThrowRatio = (1 / (2 * Math.tan(((projector.fov * Math.PI) / 180) * 0.5) * Math.max(projector.aspectRatio, 0.5))).toFixed(2);
  const desktopWidthPx = Math.round(240 + ((panelSizePct - 44) / 52) * 240);

  return (
    <aside
      style={!isMobileDrawer && !isFloating ? { width: `${desktopWidthPx}px` } : undefined}
      className={`flex h-full flex-col bg-[#1a172a] ${
        isMobileDrawer || isFloating
          ? 'w-full'
          : `${dockLeft ? 'border-r' : 'border-l'} border-white/[0.08] shrink-0 transition-[width] duration-100 ease-out`
      }`}
    >
      {/* Desktop Studio Inspector Panel Size / Floating Drag Bar */}
      {!isMobileDrawer && (onChangePanelSizePct || isFloating || onToggleFloating) && (
        <div
          onPointerDown={isFloating ? onDragHeaderStart : undefined}
          className={`flex items-center gap-2 border-b border-white/[0.06] bg-[#161424]/80 px-3 py-2 ${
            isFloating ? 'cursor-grab touch-none select-none active:cursor-grabbing' : ''
          }`}
        >
          {isFloating && <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-[#8B7CF6]" />}
          <span className="shrink-0 text-[11px] font-semibold text-white">Studio Inspector</span>
          {!isFloating && onChangePanelSizePct && (
            <>
              <input
                type="range"
                min={44}
                max={96}
                step={1}
                value={panelSizePct}
                onChange={(e) => onChangePanelSizePct(Number(e.target.value))}
                aria-label="Studio Inspector panel size"
                className="studio-slider ml-auto w-24"
              />
              <span className="w-8 text-right font-mono text-[10px] tabular-nums text-[#9E99B8]">
                {panelSizePct}%
              </span>
            </>
          )}
          {onToggleFloating && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onToggleFloating}
              title={isFloating ? 'Dock Inspector' : 'Float Inspector Window'}
              aria-label={isFloating ? 'Dock Inspector' : 'Float Inspector Window'}
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/10 bg-[#242136] text-[#9E99B8] hover:text-white ${
                isFloating || !onChangePanelSizePct ? 'ml-auto' : ''
              }`}
            >
              {isFloating ? (
                <Minimize2 className="h-3 w-3" />
              ) : (
                <Maximize2 className="h-3 w-3" />
              )}
            </button>
          )}
        </div>
      )}

      {/* Tab Bar */}
      <div className="grid grid-cols-4 gap-1 border-b border-white/[0.08] p-2">
        {(
          [
            { id: 'layers', label: 'Layers' },
            { id: 'effects', label: 'Effects' },
            { id: 'projector', label: 'Projector' },
            { id: 'calibrate', label: 'Calibrate' },
          ] as Array<{ id: InspectorTab; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-lg py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === item.id
                ? 'bg-[#242136] text-[#34D399] border border-[#34D399]/40'
                : 'text-[#9E99B8] border border-transparent hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-3">
        {/* ================= LAYERS TAB ================= */}
        {tab === 'layers' && (
          <>
            <div className="rounded-xl border border-white/[0.08] bg-[#242136] p-3">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-white">Scene Layers</h3>
                <span className="font-mono text-[11px] tabular-nums text-[#9E99B8]">
                  {filteredShapes.length} items
                </span>
              </div>

              {filteredShapes.length === 0 ? (
                <p className="py-4 text-center text-xs text-[#9E99B8]">
                  No shapes match your filter.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {filteredShapes.map((shape, idx) => {
                    const isSel = shape.id === selectedShapeId;
                    return (
                      <div
                        key={shape.id}
                        onClick={() => onSelectShape(shape.id)}
                        className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
                          isSel
                            ? 'border-[#34D399]/60 bg-[#161424]'
                            : 'border-white/[0.06] bg-[#1b182b] hover:border-white/15'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/20"
                          style={{ backgroundColor: shape.colorTag || shape.effect.color }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-medium text-white">
                              {shape.name}
                            </span>
                            {shape.labelBadge && (
                              <span
                                className="shrink-0 rounded px-1 py-0.5 text-[9px] font-semibold leading-none text-white"
                                style={{
                                  backgroundColor: shape.colorTag
                                    ? `${shape.colorTag}40`
                                    : 'rgba(139,124,246,0.3)',
                                }}
                              >
                                {shape.labelBadge}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-[#9E99B8]">
                            {SHAPE_LABELS[shape.type]} · {EFFECT_LABELS[shape.effect.preset]}
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onReorderShape(shape.id, 'up')}
                            title="Move layer up"
                            className="flex h-6 w-6 items-center justify-center rounded text-[#9E99B8] hover:bg-white/5 hover:text-white disabled:opacity-25"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === filteredShapes.length - 1}
                            onClick={() => onReorderShape(shape.id, 'down')}
                            title="Move layer down"
                            className="flex h-6 w-6 items-center justify-center rounded text-[#9E99B8] hover:bg-white/5 hover:text-white disabled:opacity-25"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateShape(shape.id, { solo: !shape.solo }, true)}
                            title={shape.solo ? 'Unsolo shape' : 'Solo shape'}
                            className={`flex h-6 w-6 items-center justify-center rounded font-mono text-[10px] font-bold ${
                              shape.solo
                                ? 'bg-[#34D399]/20 text-[#34D399]'
                                : 'text-[#9E99B8] hover:bg-white/5 hover:text-white'
                            }`}
                          >
                            S
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateShape(shape.id, { muted: !shape.muted }, true)}
                            title={shape.muted ? 'Unmute shape' : 'Mute shape'}
                            className={`flex h-6 w-6 items-center justify-center rounded font-mono text-[10px] font-bold ${
                              shape.muted
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'text-[#9E99B8] hover:bg-white/5 hover:text-white'
                            }`}
                          >
                            M
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateShape(shape.id, { visible: !shape.visible }, true)}
                            title={shape.visible ? 'Hide shape' : 'Show shape'}
                            className="flex h-6 w-6 items-center justify-center rounded text-[#9E99B8] hover:bg-white/5 hover:text-white"
                          >
                            {shape.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3 text-[#7C3AED]" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateShape(shape.id, { locked: !shape.locked }, true)}
                            title={shape.locked ? 'Unlock shape' : 'Lock shape'}
                            className="flex h-6 w-6 items-center justify-center rounded text-[#9E99B8] hover:bg-white/5 hover:text-white"
                          >
                            {shape.locked ? <Lock className="h-3 w-3 text-[#34D399]" /> : <Unlock className="h-3 w-3" />}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {selected && (
              <div className="rounded-xl border border-[#34D399]/35 bg-[#242136] p-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={selected.name}
                    onChange={(e) => onUpdateShape(selected.id, { name: e.target.value })}
                    className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#161424] px-2.5 py-1.5 text-xs font-semibold text-white outline-none focus:border-[#34D399]/60"
                  />
                  {onCopyShapeToNextScene && (
                    <button
                      type="button"
                      onClick={() => onCopyShapeToNextScene(selected.id)}
                      title="Copy shape to next scene"
                      className="flex h-8 items-center justify-center rounded-lg border border-white/10 bg-[#161424] px-2 text-[10px] font-medium text-[#8B7CF6] hover:border-[#8B7CF6]/50"
                    >
                      →Sc
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDuplicateShape(selected.id)}
                    title="Duplicate shape"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#161424] text-[#F1EFFA] hover:border-[#34D399]/50"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteShape(selected.id)}
                    title="Delete shape (Delete)"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#161424] text-rose-400 hover:border-rose-400/50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Custom Label Badge & Color Tag */}
                <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                  <div className="flex items-center gap-2">
                    <Tag className="h-3.5 w-3.5 shrink-0 text-[#9E99B8]" />
                    <input
                      type="text"
                      maxLength={14}
                      value={selected.labelBadge ?? ''}
                      onChange={(e) =>
                        onUpdateShape(selected.id, { labelBadge: e.target.value })
                      }
                      placeholder="Tag badge (e.g. L-Wing, DJ)"
                      className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#161424] px-2.5 py-1 text-[11px] text-white placeholder:text-[#9E99B8]/60 outline-none focus:border-[#8B7CF6]"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onUpdateShape(selected.id, { colorTag: undefined }, true)}
                      title="No color tag"
                      className={`h-5 w-5 rounded-full border text-[9px] text-[#9E99B8] transition-colors ${
                        !selected.colorTag
                          ? 'border-white bg-[#161424]'
                          : 'border-white/15 bg-[#161424] hover:border-white/40'
                      }`}
                    >
                      ×
                    </button>
                    {SHAPE_COLOR_TAGS.map((swatch) => {
                      const active = selected.colorTag === swatch;
                      return (
                        <button
                          key={swatch}
                          type="button"
                          onClick={() => onUpdateShape(selected.id, { colorTag: swatch }, true)}
                          aria-label={`Color tag ${swatch}`}
                          className={`h-5 w-5 rounded-full transition-transform ${
                            active ? 'scale-110 ring-2 ring-white' : 'ring-1 ring-white/20 hover:scale-105'
                          }`}
                          style={{ backgroundColor: swatch }}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Quick Stage Align & Flip Bar */}
                <div className="space-y-1.5 border-t border-white/[0.08] pt-2.5">
                  <div className="text-[11px] font-medium text-[#9E99B8]">Align & Flip</div>
                  <div className="grid grid-cols-6 gap-1">
                    {(
                      [
                        { mode: 'left', label: 'L', title: 'Align left' },
                        { mode: 'center_x', label: 'CX', title: 'Center horizontally' },
                        { mode: 'right', label: 'R', title: 'Align right' },
                        { mode: 'top', label: 'T', title: 'Align top' },
                        { mode: 'center_y', label: 'CY', title: 'Center vertically' },
                        { mode: 'bottom', label: 'B', title: 'Align bottom' },
                      ] as Array<{ mode: AlignMode; label: string; title: string }>
                    ).map((btn) => (
                      <button
                        key={btn.mode}
                        type="button"
                        title={btn.title}
                        onClick={() => {
                          const [item] = computeAlignedPatches([selected], btn.mode);
                          if (item) onUpdateShape(item.id, item.patch, true);
                        }}
                        className="rounded-lg border border-white/10 bg-[#161424] py-1 font-mono text-[10px] font-semibold text-[#F1EFFA] hover:border-[#8B7CF6]"
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateShape(selected.id, { flipH: !selected.flipH }, true)
                      }
                      className={`flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[10px] font-medium transition-colors ${
                        selected.flipH
                          ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                          : 'border-white/10 bg-[#161424] text-[#9E99B8] hover:text-white'
                      }`}
                    >
                      <FlipHorizontal2 className="h-3.5 w-3.5" />
                      Flip H
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateShape(selected.id, { flipV: !selected.flipV }, true)
                      }
                      className={`flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[10px] font-medium transition-colors ${
                        selected.flipV
                          ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                          : 'border-white/10 bg-[#161424] text-[#9E99B8] hover:text-white'
                      }`}
                    >
                      <FlipVertical2 className="h-3.5 w-3.5" />
                      Flip V
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateShape(selected.id, getStraightenPatch(selected), true)
                      }
                      title="Straighten skewed corners and tilt back to a level rectangle"
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#161424] py-1.5 text-[10px] font-medium text-[#34D399] transition-colors hover:border-[#34D399]/60 hover:text-white"
                    >
                      <SquareIcon className="h-3.5 w-3.5" />
                      Square
                    </button>
                  </div>
                </div>

                {/* Parametric Shape Controls */}
                {selected.parametric &&
                  (selected.parametric.kind === 'triangle' ||
                    selected.parametric.kind === 'polygon' ||
                    selected.parametric.kind === 'arch') && (
                    <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                      <div className="text-[11px] font-medium text-[#9E99B8]">
                        Shape Geometry ({selected.parametric.kind})
                      </div>
                      {selected.parametric.kind === 'triangle' && (
                        <label className="flex items-center gap-2 text-xs">
                          <span className="w-12 text-[11px] text-[#9E99B8]">Peak</span>
                          <input
                            type="range"
                            min={-0.7}
                            max={0.7}
                            step={0.05}
                            value={selected.parametric.skew ?? 0}
                            onChange={(e) => {
                              const nextCfg = {
                                ...selected.parametric!,
                                skew: parseFloat(e.target.value),
                              };
                              onUpdateShape(selected.id, {
                                parametric: nextCfg,
                                outlinePoints: generateOutlinePoints(nextCfg),
                              });
                            }}
                            className="studio-slider flex-1"
                          />
                          <span className="w-10 text-right font-mono text-[10px] tabular-nums text-white">
                            {(selected.parametric.skew ?? 0).toFixed(2)}
                          </span>
                        </label>
                      )}
                      {selected.parametric.kind === 'polygon' && (
                        <>
                          <label className="flex items-center gap-2 text-xs">
                            <span className="w-12 text-[11px] text-[#9E99B8]">Sides</span>
                            <input
                              type="range"
                              min={3}
                              max={12}
                              step={1}
                              value={selected.parametric.sides ?? 6}
                              onChange={(e) => {
                                const nextCfg = {
                                  ...selected.parametric!,
                                  sides: parseInt(e.target.value, 10),
                                };
                                onUpdateShape(selected.id, {
                                  parametric: nextCfg,
                                  outlinePoints: generateOutlinePoints(nextCfg),
                                });
                              }}
                              className="studio-slider flex-1"
                            />
                            <span className="w-10 text-right font-mono text-[10px] tabular-nums text-white">
                              {selected.parametric.sides ?? 6}
                            </span>
                          </label>
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] text-[#9E99B8]">Star Mode</span>
                            <button
                              type="button"
                              onClick={() => {
                                const nextCfg = {
                                  ...selected.parametric!,
                                  starMode: !selected.parametric!.starMode,
                                };
                                onUpdateShape(
                                  selected.id,
                                  {
                                    parametric: nextCfg,
                                    outlinePoints: generateOutlinePoints(nextCfg),
                                  },
                                  true,
                                );
                              }}
                              className={`rounded-md px-2.5 py-0.5 text-[10px] font-semibold ${
                                selected.parametric.starMode
                                  ? 'bg-[#8B7CF6] text-white'
                                  : 'bg-[#161424] text-[#9E99B8]'
                              }`}
                            >
                              {selected.parametric.starMode ? 'Star' : 'Polygon'}
                            </button>
                          </div>
                          {selected.parametric.starMode && (
                            <label className="flex items-center gap-2 text-xs">
                              <span className="w-12 text-[11px] text-[#9E99B8]">Inner</span>
                              <input
                                type="range"
                                min={0.22}
                                max={0.82}
                                step={0.02}
                                value={selected.parametric.starInnerRatio ?? 0.48}
                                onChange={(e) => {
                                  const nextCfg = {
                                    ...selected.parametric!,
                                    starInnerRatio: parseFloat(e.target.value),
                                  };
                                  onUpdateShape(selected.id, {
                                    parametric: nextCfg,
                                    outlinePoints: generateOutlinePoints(nextCfg),
                                  });
                                }}
                                className="studio-slider studio-slider-emerald flex-1"
                              />
                              <span className="w-10 text-right font-mono text-[10px] tabular-nums text-white">
                                {Math.round((selected.parametric.starInnerRatio ?? 0.48) * 100)}%
                              </span>
                            </label>
                          )}
                        </>
                      )}
                      {selected.parametric.kind === 'arch' && (
                        <label className="flex items-center gap-2 text-xs">
                          <span className="w-12 text-[11px] text-[#9E99B8]">Curve</span>
                          <input
                            type="range"
                            min={0.2}
                            max={1.15}
                            step={0.05}
                            value={selected.parametric.archHeight ?? 0.85}
                            onChange={(e) => {
                              const nextCfg = {
                                ...selected.parametric!,
                                archHeight: parseFloat(e.target.value),
                              };
                              onUpdateShape(selected.id, {
                                parametric: nextCfg,
                                outlinePoints: generateOutlinePoints(nextCfg),
                              });
                            }}
                            className="studio-slider flex-1"
                          />
                          <span className="w-10 text-right font-mono text-[10px] tabular-nums text-white">
                            {Math.round((selected.parametric.archHeight ?? 0.85) * 100)}%
                          </span>
                        </label>
                      )}
                    </div>
                  )}

                {/* Transform sliders */}
                <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                  <div className="text-[11px] font-medium text-[#9E99B8]">Position</div>
                  {(['x', 'y', 'z'] as const).map((axis) => (
                    <label key={`pos-${axis}`} className="flex items-center gap-2 text-xs">
                      <span className="w-4 font-mono uppercase text-[#9E99B8]">{axis}</span>
                      <input
                        type="range"
                        min={-8}
                        max={8}
                        step={0.05}
                        value={selected.position[axis]}
                        onChange={(e) =>
                          onUpdateShape(selected.id, {
                            position: { ...selected.position, [axis]: parseFloat(e.target.value) },
                          })
                        }
                        className="studio-slider flex-1"
                      />
                      <span className="w-11 text-right font-mono text-[11px] tabular-nums text-white">
                        {selected.position[axis].toFixed(2)}
                      </span>
                    </label>
                  ))}
                </div>

                <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                  <div className="text-[11px] font-medium text-[#9E99B8]">Rotation (deg)</div>
                  {(['x', 'y', 'z'] as const).map((axis) => (
                    <label key={`rot-${axis}`} className="flex items-center gap-2 text-xs">
                      <span className="w-4 font-mono uppercase text-[#9E99B8]">{axis}</span>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={1}
                        value={selected.rotation[axis]}
                        onChange={(e) =>
                          onUpdateShape(selected.id, {
                            rotation: { ...selected.rotation, [axis]: parseFloat(e.target.value) },
                          })
                        }
                        className="studio-slider flex-1"
                      />
                      <span className="w-11 text-right font-mono text-[11px] tabular-nums text-white">
                        {selected.rotation[axis].toFixed(0)}°
                      </span>
                    </label>
                  ))}
                </div>

                <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                  <div className="text-[11px] font-medium text-[#9E99B8]">Scale</div>
                  {(['x', 'y', 'z'] as const).map((axis) => (
                    <label key={`scl-${axis}`} className="flex items-center gap-2 text-xs">
                      <span className="w-4 font-mono uppercase text-[#9E99B8]">{axis}</span>
                      <input
                        type="range"
                        min={0.15}
                        max={6}
                        step={0.05}
                        value={selected.scale[axis]}
                        onChange={(e) =>
                          onUpdateShape(selected.id, {
                            scale: { ...selected.scale, [axis]: parseFloat(e.target.value) },
                          })
                        }
                        className="studio-slider flex-1"
                      />
                      <span className="w-11 text-right font-mono text-[11px] tabular-nums text-white">
                        {selected.scale[axis].toFixed(2)}
                      </span>
                    </label>
                  ))}
                </div>

                {/* Precision Nudge Pad */}
                <div className="space-y-1.5 border-t border-white/[0.08] pt-2.5">
                  <div className="flex items-center justify-between text-[11px] text-[#9E99B8]">
                    <span>Precision Nudge</span>
                    <span className="font-mono text-[10px]">Step 0.05 / 0.25</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        { label: '←', dx: -0.08, dy: 0 },
                        { label: '→', dx: 0.08, dy: 0 },
                        { label: '↑', dx: 0, dy: 0.08 },
                        { label: '↓', dx: 0, dy: -0.08 },
                      ] as const
                    ).map((n) => (
                      <button
                        key={n.label}
                        type="button"
                        onClick={() =>
                          onUpdateShape(
                            selected.id,
                            {
                              position: {
                                x: +(selected.position.x + n.dx).toFixed(3),
                                y: +(selected.position.y + n.dy).toFixed(3),
                                z: selected.position.z,
                              },
                            },
                            true,
                          )
                        }
                        className="rounded-lg border border-white/10 bg-[#161424] py-1.5 text-xs font-semibold text-white hover:border-[#8B7CF6]"
                      >
                        {n.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Mask / Cutout toggle + Invert & Feather */}
                {enableMaskMode && (
                  <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateShape(selected.id, { isMask: !selected.isMask }, true)
                      }
                      className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                        selected.isMask
                          ? 'border-rose-400/70 bg-rose-500/15 text-rose-200'
                          : 'border-white/10 bg-[#161424] text-[#F1EFFA] hover:border-white/25'
                      }`}
                    >
                      <span>Mask / Cutout (#000000)</span>
                      <span className="font-mono text-[10px]">
                        {selected.isMask ? 'Active' : 'Off'}
                      </span>
                    </button>
                    {selected.isMask && (
                      <div className="space-y-1.5 rounded-lg bg-[#161424] p-2">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateShape(selected.id, { maskInvert: !selected.maskInvert }, true)
                          }
                          className={`w-full rounded-md py-1 text-[11px] font-medium ${
                            selected.maskInvert
                              ? 'bg-[#8B7CF6] text-white'
                              : 'bg-[#242136] text-[#9E99B8]'
                          }`}
                        >
                          {selected.maskInvert ? 'Invert Mask: ON' : 'Invert Mask: OFF'}
                        </button>
                        <label className="flex items-center gap-2 text-[11px]">
                          <span className="w-14 text-[#9E99B8]">Feather</span>
                          <input
                            type="range"
                            min={0}
                            max={0.35}
                            step={0.01}
                            value={selected.maskFeather ?? 0}
                            onChange={(e) =>
                              onUpdateShape(selected.id, { maskFeather: parseFloat(e.target.value) })
                            }
                            className="studio-slider flex-1"
                          />
                          <span className="w-8 text-right font-mono text-white">
                            {Math.round((selected.maskFeather ?? 0) * 100)}%
                          </span>
                        </label>
                      </div>
                    )}
                  </div>
                )}

                {/* Opacity & Blend Mode for ALL shapes */}
                <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                  <label className="flex items-center gap-2 text-xs">
                    <span className="w-14 text-[11px] text-[#9E99B8]">Opacity</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={selected.opacity ?? 1}
                      onChange={(e) =>
                        onUpdateShape(selected.id, { opacity: parseFloat(e.target.value) })
                      }
                      className="studio-slider flex-1"
                    />
                    <span className="w-9 text-right font-mono text-[11px] text-white">
                      {Math.round((selected.opacity ?? 1) * 100)}%
                    </span>
                  </label>
                  <div className="text-[11px] font-medium text-[#9E99B8]">Blend Mode</div>
                  <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#161424] p-0.5 border border-white/[0.06]">
                    {(['normal', 'additive', 'screen', 'multiply'] as BlendModeType[]).map((bm) => (
                      <button
                        key={bm}
                        type="button"
                        onClick={() => onUpdateShape(selected.id, { blendMode: bm }, true)}
                        className={`rounded-md py-1.5 text-[10px] font-medium capitalize transition-colors ${
                          selected.blendMode === bm
                            ? 'bg-[#242136] text-[#34D399]'
                            : 'text-[#9E99B8] hover:text-white'
                        }`}
                      >
                        {bm === 'additive' ? 'Add' : bm === 'multiply' ? 'Mult' : bm}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Type-specific: Rich Text Controls */}
                {selected.type === 'text' && (() => {
                  const ts = { ...DEFAULT_TEXT_STYLE, ...(selected.textStyle ?? {}) };
                  return (
                    <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                      <div className="text-[11px] font-medium text-[#9E99B8]">3D Text Content & Style</div>
                      <input
                        type="text"
                        value={selected.text ?? ''}
                        onChange={(e) => onUpdateShape(selected.id, { text: e.target.value })}
                        className="w-full rounded-lg border border-white/10 bg-[#161424] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#34D399]/60"
                      />
                      <label className="flex items-center gap-2 text-xs">
                        <span className="w-12 text-[11px] text-[#9E99B8]">Size</span>
                        <input
                          type="range"
                          min={40}
                          max={160}
                          value={selected.fontSize ?? 96}
                          onChange={(e) => onUpdateShape(selected.id, { fontSize: parseInt(e.target.value, 10) })}
                          className="studio-slider flex-1"
                        />
                        <span className="w-9 text-right font-mono text-[11px] tabular-nums text-white">
                          {selected.fontSize ?? 96}
                        </span>
                      </label>
                      <div className="grid grid-cols-3 gap-1">
                        {(['fill', 'outline', 'both'] as const).map((fm) => (
                          <button
                            key={fm}
                            type="button"
                            onClick={() =>
                              onUpdateShape(selected.id, { textStyle: { ...ts, fillMode: fm } }, true)
                            }
                            className={`rounded-md py-1 text-[10px] capitalize ${
                              ts.fillMode === fm ? 'bg-[#8B7CF6] text-white' : 'bg-[#161424] text-[#9E99B8]'
                            }`}
                          >
                            {fm}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {(
                          [
                            { id: 'none', label: 'None' },
                            { id: 'marquee', label: 'Scroll' },
                            { id: 'neon', label: 'Neon' },
                            { id: 'glitch', label: 'Glitch' },
                            { id: 'pulse', label: 'Pulse' },
                            { id: 'rainbow', label: 'Rainbow' },
                            { id: 'fade', label: 'Fade' },
                          ] as const
                        ).map((an) => (
                          <button
                            key={an.id}
                            type="button"
                            onClick={() =>
                              onUpdateShape(selected.id, { textStyle: { ...ts, animation: an.id } }, true)
                            }
                            className={`rounded-md py-1 text-[10px] font-medium ${
                              ts.animation === an.id
                                ? 'bg-[#34D399]/20 text-[#34D399]'
                                : 'bg-[#161424] text-[#9E99B8] hover:text-white'
                            }`}
                          >
                            {an.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* Type-specific: Custom Polygon / Outline Vertex Editor */}
                {selected.type === 'outline' && (() => {
                  const pts = selected.outlinePoints ?? [];
                  return (
                    <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-medium text-[#9E99B8]">
                          Polygon Vertices ({pts.length})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateShape(
                              selected.id,
                              { outlinePoints: [...pts, { x: 0, y: 0.9 }] },
                              true,
                            )
                          }
                          className="rounded bg-[#8B7CF6]/25 px-2 py-0.5 text-[10px] font-semibold text-[#c4b5fd]"
                        >
                          + Point
                        </button>
                      </div>
                      <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                        {pts.map((pt, i) => (
                          <div key={i} className="flex items-center gap-1.5 text-[10px]">
                            <span className="w-4 font-mono text-[#9E99B8]">{i + 1}</span>
                            <input
                              type="number"
                              step={0.1}
                              value={pt.x}
                              onChange={(e) => {
                                const next = pts.map((p, idx) =>
                                  idx === i ? { ...p, x: parseFloat(e.target.value) || 0 } : p,
                                );
                                onUpdateShape(selected.id, { outlinePoints: next });
                              }}
                              className="w-16 rounded border border-white/10 bg-[#161424] px-1.5 py-0.5 font-mono text-white"
                            />
                            <input
                              type="number"
                              step={0.1}
                              value={pt.y}
                              onChange={(e) => {
                                const next = pts.map((p, idx) =>
                                  idx === i ? { ...p, y: parseFloat(e.target.value) || 0 } : p,
                                );
                                onUpdateShape(selected.id, { outlinePoints: next });
                              }}
                              className="w-16 rounded border border-white/10 bg-[#161424] px-1.5 py-0.5 font-mono text-white"
                            />
                            {pts.length > 3 && (
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateShape(
                                    selected.id,
                                    { outlinePoints: pts.filter((_, idx) => idx !== i) },
                                    true,
                                  )
                                }
                                className="ml-auto text-rose-400 hover:text-rose-300"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* Video Playback & Trim Controls */}
                {selected.visualSource === 'video' && (() => {
                  const vp = { ...DEFAULT_VIDEO_PLAYBACK, ...(selected.videoPlayback ?? {}) };
                  return (
                    <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-medium text-[#9E99B8]">Video Loop Controls</span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateShape(selected.id, { videoPlayback: { ...vp, playing: !vp.playing } }, true)
                          }
                          className="rounded bg-[#8B7CF6] px-2 py-0.5 text-[10px] font-semibold text-white"
                        >
                          {vp.playing ? 'Pause' : 'Play'}
                        </button>
                      </div>
                      <label className="flex items-center gap-2 text-[10px]">
                        <span className="w-12 text-[#9E99B8]">Speed</span>
                        <input
                          type="range"
                          min={0.25}
                          max={3}
                          step={0.05}
                          value={vp.playbackSpeed}
                          onChange={(e) =>
                            onUpdateShape(selected.id, {
                              videoPlayback: { ...vp, playbackSpeed: parseFloat(e.target.value) },
                            })
                          }
                          className="studio-slider flex-1"
                        />
                        <span className="w-8 text-right font-mono text-white">{vp.playbackSpeed.toFixed(1)}×</span>
                      </label>
                      <div className="grid grid-cols-4 gap-1">
                        {(
                          [
                            { id: 'loop', label: 'Fwd' },
                            { id: 'reverse', label: 'Rev' },
                            { id: 'pingpong', label: 'Bounce' },
                          ] as const
                        ).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() =>
                              onUpdateShape(
                                selected.id,
                                { videoPlayback: { ...vp, loopMode: m.id } },
                                true,
                              )
                            }
                            className={`rounded-md py-1 text-[10px] font-medium ${
                              vp.loopMode === m.id
                                ? 'bg-[#6855D6] text-white'
                                : 'bg-[#242136] text-[#9E99B8] hover:text-white'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateShape(
                              selected.id,
                              { videoPlayback: { ...vp, freezeFrame: !vp.freezeFrame } },
                              true,
                            )
                          }
                          className={`rounded-md py-1 text-[10px] font-medium ${
                            vp.freezeFrame
                              ? 'bg-sky-500/25 text-sky-300'
                              : 'bg-[#242136] text-[#9E99B8] hover:text-white'
                          }`}
                        >
                          Freeze
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                        <label className="space-y-0.5">
                          <span className="text-[#9E99B8]">Trim Start ({Math.round(vp.trimStart * 100)}%)</span>
                          <input
                            type="range"
                            min={0}
                            max={0.9}
                            step={0.05}
                            value={vp.trimStart}
                            onChange={(e) =>
                              onUpdateShape(selected.id, {
                                videoPlayback: { ...vp, trimStart: parseFloat(e.target.value) },
                              })
                            }
                            className="studio-slider w-full"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[#9E99B8]">Trim End ({Math.round(vp.trimEnd * 100)}%)</span>
                          <input
                            type="range"
                            min={0.1}
                            max={1}
                            step={0.05}
                            value={vp.trimEnd}
                            onChange={(e) =>
                              onUpdateShape(selected.id, {
                                videoPlayback: { ...vp, trimEnd: parseFloat(e.target.value) },
                              })
                            }
                            className="studio-slider w-full"
                          />
                        </label>
                      </div>
                    </div>
                  );
                })()}

                {/* Keyframe Loop Automation */}
                {(() => {
                  const auto = { ...DEFAULT_AUTOMATION, ...(selected.automation ?? {}) };
                  return (
                    <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-medium text-[#9E99B8]">Keyframe Automation</span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateShape(selected.id, { automation: { ...auto, enabled: !auto.enabled } }, true)
                          }
                          className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                            auto.enabled ? 'bg-[#34D399] text-[#161424]' : 'bg-[#161424] text-[#9E99B8]'
                          }`}
                        >
                          {auto.enabled ? 'Active' : 'Off'}
                        </button>
                      </div>
                      {auto.enabled && (
                        <div className="space-y-1.5 rounded-lg bg-[#161424] p-2 text-[10px]">
                          <div className="grid grid-cols-5 gap-1">
                            {(['opacity', 'intensity', 'speed', 'hue', 'scale'] as const).map((tgt) => (
                              <button
                                key={tgt}
                                type="button"
                                onClick={() =>
                                  onUpdateShape(selected.id, { automation: { ...auto, target: tgt } }, true)
                                }
                                className={`rounded py-1 capitalize ${
                                  auto.target === tgt ? 'bg-[#8B7CF6] text-white' : 'bg-[#242136] text-[#9E99B8]'
                                }`}
                              >
                                {tgt.slice(0, 4)}
                              </button>
                            ))}
                          </div>
                          <div className="grid grid-cols-3 gap-1">
                            {(['sine', 'triangle', 'square'] as const).map((w) => (
                              <button
                                key={w}
                                type="button"
                                onClick={() =>
                                  onUpdateShape(selected.id, { automation: { ...auto, wave: w } }, true)
                                }
                                className={`rounded py-1 capitalize ${
                                  auto.wave === w ? 'bg-[#34D399]/20 text-[#34D399]' : 'bg-[#242136] text-[#9E99B8]'
                                }`}
                              >
                                {w}
                              </button>
                            ))}
                          </div>
                          <label className="flex items-center gap-2">
                            <span className="w-12 text-[#9E99B8]">Loop</span>
                            <input
                              type="range"
                              min={1}
                              max={20}
                              step={0.5}
                              value={auto.durationSec}
                              onChange={(e) =>
                                onUpdateShape(selected.id, {
                                  automation: { ...auto, durationSec: parseFloat(e.target.value) },
                                })
                              }
                              className="studio-slider flex-1"
                            />
                            <span className="w-8 text-right font-mono text-white">{auto.durationSec}s</span>
                          </label>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Saved Effect Preset Packs */}
                {(onSaveEffectPack || effectPacks.length > 0) && (
                  <div className="space-y-1.5 border-t border-white/[0.08] pt-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-[#9E99B8]">Effect Preset Packs</span>
                      {onSaveEffectPack && (
                        <button
                          type="button"
                          onClick={() => onSaveEffectPack(`${selected.name} Look`, selected)}
                          className="rounded bg-[#8B7CF6]/20 px-2 py-0.5 text-[10px] font-semibold text-[#c4b5fd]"
                        >
                          + Save Look
                        </button>
                      )}
                    </div>
                    {effectPacks.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {effectPacks.map((pk) => (
                          <button
                            key={pk.id}
                            type="button"
                            onClick={() => onApplyEffectPack?.(pk)}
                            className="rounded-lg border border-white/10 bg-[#161424] px-2 py-1 text-[10px] text-white hover:border-[#34D399]"
                          >
                            {pk.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Type-specific: PNG & Depth Map */}
                {(selected.type === 'png' || selected.type === 'depth_map') && (
                  <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                    <input
                      ref={pngInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          readFileAsDataUrl(file, (url, name) =>
                            onUpdateShape(selected.id, { mediaDataUrl: url, mediaFileName: name }, true),
                          );
                        }
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => pngInputRef.current?.click()}
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#34D399]/40 bg-[#161424] px-3 py-2 text-xs font-medium text-[#34D399] hover:bg-[#34D399]/10"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      {selected.mediaFileName ? `Image: ${selected.mediaFileName}` : 'Import Photo / Alpha PNG'}
                    </button>

                    {selected.type === 'png' && onOpenBgRemover && (
                      <button
                        type="button"
                        onClick={() => onOpenBgRemover(selected)}
                        className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#8B7CF6]/50 bg-[#6855D6]/20 px-3 py-2 text-xs font-semibold text-white hover:bg-[#6855D6]/35"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[#8B7CF6]" />
                        <span>{selected.mediaDataUrl ? 'Edit / Remove Background' : 'Open Background Remover'}</span>
                      </button>
                    )}

                    {selected.type === 'depth_map' && (
                      <>
                        <input
                          ref={depthInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              readFileAsDataUrl(file, (url, name) =>
                                onUpdateShape(selected.id, { depthMapDataUrl: url, depthMapFileName: name }, true),
                              );
                            }
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => depthInputRef.current?.click()}
                          className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-[#161424] px-3 py-2 text-xs font-medium text-[#F1EFFA] hover:border-white/25"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          {selected.depthMapFileName ? `Depth: ${selected.depthMapFileName}` : 'Import Grayscale Depth Map'}
                        </button>
                        <label className="flex items-center gap-2 text-xs">
                          <span className="w-12 text-[11px] text-[#9E99B8]">Height</span>
                          <input
                            type="range"
                            min={0}
                            max={1.8}
                            step={0.02}
                            value={selected.depthStrength ?? 0.45}
                            onChange={(e) =>
                              onUpdateShape(selected.id, { depthStrength: parseFloat(e.target.value) })
                            }
                            className="studio-slider studio-slider-emerald flex-1"
                          />
                          <span className="w-9 text-right font-mono text-[11px] tabular-nums text-white">
                            {(selected.depthStrength ?? 0.45).toFixed(2)}
                          </span>
                        </label>
                      </>
                    )}
                  </div>
                )}

                {/* Per-shape 4-corner pin warp */}
                <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[#9E99B8]">Per-Shape Corner Warp</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateShape(
                          selected.id,
                          {
                            cornerWarp: {
                              tl: { x: 0, y: 0 },
                              tr: { x: 0, y: 0 },
                              br: { x: 0, y: 0 },
                              bl: { x: 0, y: 0 },
                            },
                          },
                          true,
                        )
                      }
                      className="text-[11px] text-[#34D399] hover:underline"
                    >
                      Reset
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {(['tl', 'tr', 'bl', 'br'] as Array<keyof CornerPins>).map((corner) => (
                      <div key={corner} className="rounded-lg bg-[#161424] p-2 space-y-1">
                        <div className="font-mono text-[10px] uppercase text-[#9E99B8]">{corner}</div>
                        <input
                          type="range"
                          min={-0.35}
                          max={0.35}
                          step={0.01}
                          value={selected.cornerWarp[corner].x}
                          onChange={(e) =>
                            onUpdateShape(selected.id, {
                              cornerWarp: {
                                ...selected.cornerWarp,
                                [corner]: {
                                  ...selected.cornerWarp[corner],
                                  x: parseFloat(e.target.value),
                                },
                              },
                            })
                          }
                          className="studio-slider"
                          title={`${corner.toUpperCase()} X offset`}
                        />
                        <input
                          type="range"
                          min={-0.35}
                          max={0.35}
                          step={0.01}
                          value={selected.cornerWarp[corner].y}
                          onChange={(e) =>
                            onUpdateShape(selected.id, {
                              cornerWarp: {
                                ...selected.cornerWarp,
                                [corner]: {
                                  ...selected.cornerWarp[corner],
                                  y: parseFloat(e.target.value),
                                },
                              },
                            })
                          }
                          className="studio-slider studio-slider-emerald"
                          title={`${corner.toUpperCase()} Y offset`}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Curved Surface Warp Presets (Cylinder / Dome) */}
                <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                  <div className="text-[11px] font-medium text-[#9E99B8]">Curved Surface Warp</div>
                  <div className="grid grid-cols-3 gap-1 rounded-lg border border-white/[0.06] bg-[#161424] p-0.5">
                    {(
                      [
                        { id: 'none', label: 'Flat' },
                        { id: 'cylinder', label: 'Cylinder' },
                        { id: 'dome', label: 'Dome' },
                      ] as const
                    ).map((opt) => {
                      const active = (selected.curveMode ?? 'none') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            const amt =
                              opt.id === 'none'
                                ? 0
                                : Math.abs(selected.curveAmount ?? 0) < 5
                                  ? 40
                                  : (selected.curveAmount ?? 40);
                            onUpdateShape(
                              selected.id,
                              {
                                curveMode: opt.id,
                                curveAmount: amt,
                                meshWarpEnabled: opt.id !== 'none',
                                meshWarp:
                                  opt.id === 'none'
                                    ? DEFAULT_MESH_WARP()
                                    : buildCurveMeshWarp(opt.id, amt),
                              },
                              true,
                            );
                          }}
                          className={`rounded-md py-1 text-[10px] font-semibold transition-colors ${
                            active
                              ? 'bg-[#6855D6] text-white'
                              : 'text-[#9E99B8] hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  {(selected.curveMode ?? 'none') !== 'none' && (
                    <label className="flex items-center gap-2 text-xs">
                      <span className="w-12 text-[11px] text-[#9E99B8]">Bend</span>
                      <input
                        type="range"
                        min={-100}
                        max={100}
                        step={2}
                        value={selected.curveAmount ?? 40}
                        onChange={(e) => {
                          const amt = parseFloat(e.target.value);
                          const mode = selected.curveMode ?? 'cylinder';
                          onUpdateShape(selected.id, {
                            curveAmount: amt,
                            meshWarpEnabled: true,
                            meshWarp: buildCurveMeshWarp(mode, amt),
                          });
                        }}
                        className="studio-slider flex-1"
                      />
                      <span className="w-10 text-right font-mono text-[10px] tabular-nums text-white">
                        {Math.round(selected.curveAmount ?? 40)}%
                      </span>
                    </label>
                  )}
                </div>

                {/* 3x3 Curved Surface Mesh Warp */}
                <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[#9E99B8]">Curved 3×3 Mesh Warp</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateShape(
                            selected.id,
                            { meshWarpEnabled: !selected.meshWarpEnabled, meshWarp: selected.meshWarp ?? DEFAULT_MESH_WARP() },
                            true,
                          )
                        }
                        className={`rounded-md px-2 py-0.5 text-[10px] font-medium ${
                          selected.meshWarpEnabled
                            ? 'bg-[#34D399]/20 text-[#34D399]'
                            : 'bg-[#161424] text-[#9E99B8]'
                        }`}
                      >
                        {selected.meshWarpEnabled ? 'On' : 'Off'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateShape(
                            selected.id,
                            { curveMode: 'none', curveAmount: 0, meshWarp: DEFAULT_MESH_WARP() },
                            true,
                          )
                        }
                        className="text-[11px] text-[#34D399] hover:underline"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                  {selected.meshWarpEnabled && (() => {
                    const pts = selected.meshWarp && selected.meshWarp.length === 9 ? selected.meshWarp : DEFAULT_MESH_WARP();
                    const labels = ['TL', 'TC', 'TR', 'ML', 'C', 'MR', 'BL', 'BC', 'BR'];
                    const cur = pts[activeMeshIdx] ?? { x: 0, y: 0 };
                    const setPt = (axis: 'x' | 'y', val: number) => {
                      const next = pts.map((p, i) => (i === activeMeshIdx ? { ...p, [axis]: val } : p));
                      onUpdateShape(selected.id, { meshWarp: next });
                    };
                    return (
                      <div className="space-y-2 rounded-lg bg-[#161424] p-2">
                        <div className="grid grid-cols-3 gap-1">
                          {labels.map((lbl, idx) => (
                            <button
                              key={lbl}
                              type="button"
                              onClick={() => setActiveMeshIdx(idx)}
                              className={`rounded py-1 font-mono text-[10px] ${
                                activeMeshIdx === idx
                                  ? 'bg-[#8B7CF6] text-white'
                                  : 'bg-[#242136] text-[#9E99B8] hover:text-white'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                        <label className="flex items-center gap-2 text-[11px]">
                          <span className="w-8 font-mono text-[#9E99B8]">X</span>
                          <input
                            type="range"
                            min={-0.6}
                            max={0.6}
                            step={0.01}
                            value={cur.x}
                            onChange={(e) => setPt('x', parseFloat(e.target.value))}
                            className="studio-slider flex-1"
                          />
                          <span className="w-10 text-right font-mono tabular-nums text-white">{cur.x.toFixed(2)}</span>
                        </label>
                        <label className="flex items-center gap-2 text-[11px]">
                          <span className="w-8 font-mono text-[#9E99B8]">Y</span>
                          <input
                            type="range"
                            min={-0.6}
                            max={0.6}
                            step={0.01}
                            value={cur.y}
                            onChange={(e) => setPt('y', parseFloat(e.target.value))}
                            className="studio-slider studio-slider-emerald flex-1"
                          />
                          <span className="w-10 text-right font-mono tabular-nums text-white">{cur.y.toFixed(2)}</span>
                        </label>
                      </div>
                    );
                  })()}
                </div>

                {/* Per-Shape Edge Feathering */}
                <div className="space-y-1.5 border-t border-white/[0.08] pt-2.5">
                  <div className="text-[11px] font-medium text-[#9E99B8]">Edge Feathering (T/R/B/L)</div>
                  <div className="grid grid-cols-2 gap-2">
                    {(['top', 'right', 'bottom', 'left'] as const).map((edge) => {
                      const ef = selected.edgeFeather ?? DEFAULT_EDGE_FEATHER;
                      return (
                        <label key={edge} className="flex items-center gap-1.5 text-[10px]">
                          <span className="w-8 capitalize text-[#9E99B8]">{edge.slice(0, 3)}</span>
                          <input
                            type="range"
                            min={0}
                            max={0.4}
                            step={0.01}
                            value={ef[edge]}
                            onChange={(e) =>
                              onUpdateShape(selected.id, {
                                edgeFeather: { ...ef, [edge]: parseFloat(e.target.value) },
                              })
                            }
                            className="studio-slider studio-slider-emerald flex-1"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Vignette Mask & Opacity Gradient */}
                <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[#9E99B8]">Vignette & Opacity Fade</span>
                    <button
                      type="button"
                      onClick={() => {
                        const og = selected.opacityGradient ?? {
                          enabled: false,
                          angle: 0,
                          startOpacity: 100,
                          endOpacity: 20,
                        };
                        onUpdateShape(
                          selected.id,
                          { opacityGradient: { ...og, enabled: !og.enabled } },
                          true,
                        );
                      }}
                      className={`rounded-md px-2 py-0.5 text-[10px] font-medium ${
                        selected.opacityGradient?.enabled
                          ? 'bg-[#8B7CF6]/25 text-[#c4b5fd]'
                          : 'bg-[#161424] text-[#9E99B8]'
                      }`}
                    >
                      {selected.opacityGradient?.enabled ? 'Gradient On' : 'Gradient Off'}
                    </button>
                  </div>
                  <label className="flex items-center gap-2 text-xs">
                    <span className="w-14 text-[11px] text-[#9E99B8]">Vignette</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={2}
                      value={selected.vignette ?? 0}
                      onChange={(e) =>
                        onUpdateShape(selected.id, { vignette: parseFloat(e.target.value) })
                      }
                      className="studio-slider studio-slider-emerald flex-1"
                    />
                    <span className="w-9 text-right font-mono text-[10px] tabular-nums text-white">
                      {Math.round(selected.vignette ?? 0)}%
                    </span>
                  </label>
                  {selected.opacityGradient?.enabled && (() => {
                    const og = selected.opacityGradient!;
                    return (
                      <div className="space-y-1.5 rounded-lg bg-[#161424] p-2">
                        <label className="flex items-center gap-2 text-[11px]">
                          <span className="w-12 text-[#9E99B8]">Angle</span>
                          <input
                            type="range"
                            min={0}
                            max={360}
                            step={5}
                            value={og.angle}
                            onChange={(e) =>
                              onUpdateShape(selected.id, {
                                opacityGradient: { ...og, angle: parseFloat(e.target.value) },
                              })
                            }
                            className="studio-slider flex-1"
                          />
                          <span className="w-9 text-right font-mono text-[10px] text-white">
                            {Math.round(og.angle)}°
                          </span>
                        </label>
                        <label className="flex items-center gap-2 text-[11px]">
                          <span className="w-12 text-[#9E99B8]">Start</span>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={2}
                            value={og.startOpacity}
                            onChange={(e) =>
                              onUpdateShape(selected.id, {
                                opacityGradient: { ...og, startOpacity: parseFloat(e.target.value) },
                              })
                            }
                            className="studio-slider studio-slider-emerald flex-1"
                          />
                          <span className="w-9 text-right font-mono text-[10px] text-white">
                            {Math.round(og.startOpacity)}%
                          </span>
                        </label>
                        <label className="flex items-center gap-2 text-[11px]">
                          <span className="w-12 text-[#9E99B8]">End</span>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={2}
                            value={og.endOpacity}
                            onChange={(e) =>
                              onUpdateShape(selected.id, {
                                opacityGradient: { ...og, endOpacity: parseFloat(e.target.value) },
                              })
                            }
                            className="studio-slider studio-slider-emerald flex-1"
                          />
                          <span className="w-9 text-right font-mono text-[10px] text-white">
                            {Math.round(og.endOpacity)}%
                          </span>
                        </label>
                      </div>
                    );
                  })()}
                </div>

                {/* Per-Shape Color Grading */}
                <div className="space-y-1.5 border-t border-white/[0.08] pt-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[#9E99B8]">Color Calibration</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateShape(selected.id, { colorGrade: { ...DEFAULT_COLOR_GRADE } }, true)
                      }
                      className="text-[11px] text-[#34D399] hover:underline"
                    >
                      Reset
                    </button>
                  </div>
                  {(
                    [
                      { key: 'brightness', label: 'Bright', min: 0.2, max: 2.0, step: 0.05 },
                      { key: 'contrast', label: 'Contrast', min: 0.5, max: 2.0, step: 0.05 },
                      { key: 'saturation', label: 'Saturate', min: 0, max: 2.0, step: 0.05 },
                      { key: 'hue', label: 'Hue', min: -180, max: 180, step: 1 },
                      { key: 'gamma', label: 'Gamma', min: 0.5, max: 2.2, step: 0.05 },
                    ] as const
                  ).map(({ key, label, min, max, step }) => {
                    const cg = selected.colorGrade ?? DEFAULT_COLOR_GRADE;
                    return (
                      <label key={key} className="flex items-center gap-2 text-xs">
                        <span className="w-14 text-[11px] text-[#9E99B8]">{label}</span>
                        <input
                          type="range"
                          min={min}
                          max={max}
                          step={step}
                          value={cg[key]}
                          onChange={(e) =>
                            onUpdateShape(selected.id, {
                              colorGrade: { ...cg, [key]: parseFloat(e.target.value) },
                            })
                          }
                          className="studio-slider flex-1"
                        />
                        <span className="w-10 text-right font-mono text-[10px] tabular-nums text-white">
                          {key === 'hue' ? `${Math.round(cg[key])}°` : cg[key].toFixed(2)}
                        </span>
                      </label>
                    );
                  })}
                </div>

                {/* Live Background Removal (Luma / Chroma Key) */}
                <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[#9E99B8]">BG Removal (Keying)</span>
                    <button
                      type="button"
                      onClick={() => {
                        const ck = selected.chromaKey ?? {
                          enabled: false,
                          mode: 'luma' as const,
                          color: '#000000',
                          tolerance: 0.14,
                          softness: 0.12,
                          despill: 0.35,
                          invert: false,
                        };
                        onUpdateShape(
                          selected.id,
                          { chromaKey: { ...ck, enabled: !ck.enabled } },
                          true,
                        );
                      }}
                      className={`rounded-md px-2 py-0.5 text-[10px] font-medium ${
                        selected.chromaKey?.enabled
                          ? 'bg-[#34D399]/20 text-[#34D399]'
                          : 'bg-[#161424] text-[#9E99B8]'
                      }`}
                    >
                      {selected.chromaKey?.enabled ? 'On' : 'Off'}
                    </button>
                  </div>
                  {selected.chromaKey?.enabled && (() => {
                    const ck = selected.chromaKey!;
                    const mode = ck.mode ?? 'chroma';
                    return (
                      <div className="space-y-2 rounded-lg bg-[#161424] p-2">
                        <div className="flex items-center gap-1">
                          {(
                            [
                              { label: 'Black', color: '#000000', mode: 'luma', tolerance: 0.14, softness: 0.12, despill: 0.35 },
                              { label: 'White', color: '#ffffff', mode: 'luma', tolerance: 0.16, softness: 0.12, despill: 0.25 },
                              { label: 'Green', color: '#00ff00', mode: 'chroma', tolerance: 0.32, softness: 0.14, despill: 0.5 },
                              { label: 'Blue', color: '#0044ff', mode: 'chroma', tolerance: 0.32, softness: 0.14, despill: 0.5 },
                            ] as const
                          ).map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() =>
                                onUpdateShape(
                                  selected.id,
                                  {
                                    chromaKey: {
                                      ...ck,
                                      color: preset.color,
                                      mode: preset.mode,
                                      tolerance: preset.tolerance,
                                      softness: preset.softness,
                                      despill: preset.despill,
                                    },
                                  },
                                  true,
                                )
                              }
                              className={`flex-1 rounded-md border py-1 text-[10px] font-medium ${
                                ck.color.toLowerCase() === preset.color && mode === preset.mode
                                  ? 'border-[#34D399] bg-[#34D399]/15 text-white'
                                  : 'border-white/10 bg-[#242136] text-[#9E99B8]'
                              }`}
                            >
                              {preset.label}
                            </button>
                          ))}
                          <input
                            type="color"
                            value={ck.color}
                            onChange={(e) =>
                              onUpdateShape(selected.id, {
                                chromaKey: { ...ck, color: e.target.value, mode: 'chroma' },
                              })
                            }
                            aria-label="Custom background removal color"
                            className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex flex-1 overflow-hidden rounded-md border border-white/10 bg-[#242136]">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateShape(
                                  selected.id,
                                  { chromaKey: { ...ck, mode: 'luma' } },
                                  true,
                                )
                              }
                              className={`flex-1 py-1 text-[10px] font-medium ${
                                mode === 'luma' ? 'bg-[#8B7CF6] text-white' : 'text-[#9E99B8]'
                              }`}
                            >
                              Luma
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateShape(
                                  selected.id,
                                  { chromaKey: { ...ck, mode: 'chroma' } },
                                  true,
                                )
                              }
                              className={`flex-1 py-1 text-[10px] font-medium ${
                                mode === 'chroma' ? 'bg-[#8B7CF6] text-white' : 'text-[#9E99B8]'
                              }`}
                            >
                              Color
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateShape(
                                selected.id,
                                { chromaKey: { ...ck, invert: !ck.invert } },
                                true,
                              )
                            }
                            className={`rounded-md border px-2.5 py-1 text-[10px] font-medium ${
                              ck.invert
                                ? 'border-[#f472b6]/60 bg-[#f472b6]/20 text-[#f9a8d4]'
                                : 'border-white/10 bg-[#242136] text-[#9E99B8]'
                            }`}
                          >
                            Invert
                          </button>
                        </div>
                        <label className="flex items-center gap-2 text-[11px]">
                          <span className="w-12 text-[#9E99B8]">Range</span>
                          <input
                            type="range"
                            min={0.01}
                            max={0.85}
                            step={0.01}
                            value={ck.tolerance}
                            onChange={(e) =>
                              onUpdateShape(selected.id, {
                                chromaKey: { ...ck, tolerance: parseFloat(e.target.value) },
                              })
                            }
                            className="studio-slider flex-1"
                          />
                          <span className="w-9 text-right font-mono text-[10px] text-white">
                            {Math.round(ck.tolerance * 100)}%
                          </span>
                        </label>
                        <label className="flex items-center gap-2 text-[11px]">
                          <span className="w-12 text-[#9E99B8]">Soft</span>
                          <input
                            type="range"
                            min={0.01}
                            max={0.45}
                            step={0.01}
                            value={ck.softness}
                            onChange={(e) =>
                              onUpdateShape(selected.id, {
                                chromaKey: { ...ck, softness: parseFloat(e.target.value) },
                              })
                            }
                            className="studio-slider studio-slider-emerald flex-1"
                          />
                          <span className="w-9 text-right font-mono text-[10px] text-white">
                            {Math.round(ck.softness * 100)}%
                          </span>
                        </label>
                        <label className="flex items-center gap-2 text-[11px]">
                          <span className="w-12 text-[#9E99B8]">Clean</span>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.02}
                            value={ck.despill ?? 0.35}
                            onChange={(e) =>
                              onUpdateShape(selected.id, {
                                chromaKey: { ...ck, despill: parseFloat(e.target.value) },
                              })
                            }
                            className="studio-slider flex-1"
                          />
                          <span className="w-9 text-right font-mono text-[10px] text-white">
                            {Math.round((ck.despill ?? 0.35) * 100)}%
                          </span>
                        </label>
                      </div>
                    );
                  })()}
                </div>

                {/* Color-Tint Overlay */}
                <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[#9E99B8]">Color-Tint Overlay</span>
                    <button
                      type="button"
                      onClick={() => {
                        const ct = selected.colorTint ?? {
                          enabled: false,
                          color: '#8B7CF6',
                          opacity: 0.35,
                        };
                        onUpdateShape(
                          selected.id,
                          { colorTint: { ...ct, enabled: !ct.enabled } },
                          true,
                        );
                      }}
                      className={`rounded-md px-2 py-0.5 text-[10px] font-medium ${
                        selected.colorTint?.enabled
                          ? 'bg-[#8B7CF6]/25 text-[#c4b5fd]'
                          : 'bg-[#161424] text-[#9E99B8]'
                      }`}
                    >
                      {selected.colorTint?.enabled ? 'On' : 'Off'}
                    </button>
                  </div>
                  {selected.colorTint?.enabled && (() => {
                    const ct = selected.colorTint!;
                    return (
                      <div className="space-y-1.5 rounded-lg bg-[#161424] p-2">
                        <div className="flex items-center gap-1.5">
                          {SHAPE_COLOR_TAGS.slice(0, 6).map((sw) => (
                            <button
                              key={sw}
                              type="button"
                              onClick={() =>
                                onUpdateShape(selected.id, { colorTint: { ...ct, color: sw } })
                              }
                              className={`h-5 w-5 rounded-full ${
                                ct.color === sw ? 'ring-2 ring-white' : 'ring-1 ring-white/20'
                              }`}
                              style={{ backgroundColor: sw }}
                            />
                          ))}
                          <input
                            type="color"
                            value={ct.color}
                            onChange={(e) =>
                              onUpdateShape(selected.id, {
                                colorTint: { ...ct, color: e.target.value },
                              })
                            }
                            aria-label="Tint color"
                            className="ml-auto h-6 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
                          />
                        </div>
                        <label className="flex items-center gap-2 text-[11px]">
                          <span className="w-12 text-[#9E99B8]">Mix</span>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.02}
                            value={ct.opacity}
                            onChange={(e) =>
                              onUpdateShape(selected.id, {
                                colorTint: { ...ct, opacity: parseFloat(e.target.value) },
                              })
                            }
                            className="studio-slider flex-1"
                          />
                          <span className="w-9 text-right font-mono text-[10px] text-white">
                            {Math.round(ct.opacity * 100)}%
                          </span>
                        </label>
                      </div>
                    );
                  })()}
                </div>

                {/* Shape Media Playlist */}
                <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[#9E99B8]">
                      Media Playlist ({selected.mediaPlaylist?.items.length ?? 0})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const pl = selected.mediaPlaylist ?? {
                          enabled: false,
                          intervalSec: 8,
                          items: [],
                        };
                        onUpdateShape(
                          selected.id,
                          { mediaPlaylist: { ...pl, enabled: !pl.enabled } },
                          true,
                        );
                      }}
                      className={`rounded-md px-2 py-0.5 text-[10px] font-medium ${
                        selected.mediaPlaylist?.enabled
                          ? 'bg-[#34D399]/20 text-[#34D399]'
                          : 'bg-[#161424] text-[#9E99B8]'
                      }`}
                    >
                      {selected.mediaPlaylist?.enabled ? 'Auto On' : 'Off'}
                    </button>
                  </div>
                  {(() => {
                    const pl = selected.mediaPlaylist ?? {
                      enabled: false,
                      intervalSec: 8,
                      items: [],
                    };
                    return (
                      <div className="space-y-1.5 rounded-lg bg-[#161424] p-2">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            disabled={!selected.mediaDataUrl}
                            onClick={() => {
                              if (!selected.mediaDataUrl) return;
                              const nextItem = {
                                id: `pli_${Date.now()}`,
                                name: selected.mediaFileName || `Media ${pl.items.length + 1}`,
                                kind: 'image' as const,
                                url: selected.mediaDataUrl,
                              };
                              onUpdateShape(
                                selected.id,
                                {
                                  mediaPlaylist: {
                                    ...pl,
                                    items: [...pl.items, nextItem].slice(0, 12),
                                  },
                                },
                                true,
                              );
                            }}
                            className="flex-1 rounded-lg bg-[#242136] py-1.5 text-[10px] font-semibold text-[#F1EFFA] hover:bg-[#34304a] disabled:opacity-40"
                          >
                            + Add Current Image/GIF
                          </button>
                        </div>
                        {pl.items.length > 0 && (
                          <>
                            <label className="flex items-center gap-2 text-[10px]">
                              <span className="w-12 text-[#9E99B8]">Every</span>
                              <input
                                type="range"
                                min={2}
                                max={60}
                                step={1}
                                value={pl.intervalSec}
                                onChange={(e) =>
                                  onUpdateShape(selected.id, {
                                    mediaPlaylist: {
                                      ...pl,
                                      intervalSec: parseInt(e.target.value, 10),
                                    },
                                  })
                                }
                                className="studio-slider flex-1"
                              />
                              <span className="w-8 text-right font-mono text-white">
                                {pl.intervalSec}s
                              </span>
                            </label>
                            <div className="space-y-1">
                              {pl.items.map((it) => (
                                <div
                                  key={it.id}
                                  className="flex items-center justify-between gap-2 rounded bg-[#242136] px-2 py-1 text-[10px] text-white"
                                >
                                  <span className="truncate">{it.name}</span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdateShape(
                                        selected.id,
                                        {
                                          mediaPlaylist: {
                                            ...pl,
                                            items: pl.items.filter((x) => x.id !== it.id),
                                          },
                                        },
                                        true,
                                      )
                                    }
                                    className="text-[#9E99B8] hover:text-rose-400"
                                  >
                                    ×
                                  </button>
                                </div>
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}
          </>
        )}

        {/* ================= EFFECTS TAB ================= */}
        {tab === 'effects' && (
          <div className="space-y-3">
            {!selected ? (
              <div className="rounded-xl border border-white/[0.08] bg-[#242136] p-4 text-center text-xs text-[#9E99B8]">
                Select any shape on stage or in Layers to customize its animated projection shader.
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onOpenSelectVisual}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#8B7CF6] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#7A68F0]"
                >
                  Open Select Visual Browser
                </button>

                <div className="rounded-xl border border-[#34D399]/35 bg-[#242136] p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-white">Shader Preset</h3>
                    <span className="truncate text-[11px] text-[#34D399]">{selected.name}</span>
                  </div>
                  <div className="space-y-1.5">
                    {PRESET_KEYS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() =>
                          onUpdateShape(
                            selected.id,
                            { effect: { ...selected.effect, preset } },
                            true,
                          )
                        }
                        className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                          selected.effect.preset === preset
                            ? 'border-[#34D399]/70 bg-[#161424] text-[#34D399]'
                            : 'border-white/[0.06] bg-[#1b182b] text-[#F1EFFA] hover:border-white/20'
                        }`}
                      >
                        <span>{EFFECT_LABELS[preset]}</span>
                        <span className="font-mono text-[10px] text-[#9E99B8]">
                          {selected.effect.preset === preset ? 'Active' : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-white/[0.08] bg-[#242136] p-3 space-y-3">
                  <h3 className="text-xs font-semibold text-white">Shader Controls</h3>
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#161424] px-2.5 py-2 text-xs">
                      <span className="text-[#9E99B8]">Primary</span>
                      <input
                        type="color"
                        value={selected.effect.color}
                        onChange={(e) =>
                          onUpdateShape(selected.id, {
                            effect: { ...selected.effect, color: e.target.value },
                          })
                        }
                        className="h-5 w-7 cursor-pointer rounded bg-transparent border-0"
                      />
                    </label>
                    <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#161424] px-2.5 py-2 text-xs">
                      <span className="text-[#9E99B8]">Accent</span>
                      <input
                        type="color"
                        value={selected.effect.secondaryColor}
                        onChange={(e) =>
                          onUpdateShape(selected.id, {
                            effect: { ...selected.effect, secondaryColor: e.target.value },
                          })
                        }
                        className="h-5 w-7 cursor-pointer rounded bg-transparent border-0"
                      />
                    </label>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-[#9E99B8]">
                      <span>Palette Swatches (click = Primary, right-click = Accent)</span>
                      <button
                        type="button"
                        onClick={() => {
                          const existing = loadCustomSwatches();
                          if (!existing.some((s) => s.hex.toLowerCase() === selected.effect.color.toLowerCase())) {
                            saveCustomSwatches([
                              ...existing,
                              {
                                id: `sw_${Date.now()}`,
                                name: selected.effect.color.toUpperCase(),
                                hex: selected.effect.color,
                              },
                            ]);
                          }
                          setSwatchRefresh((n) => n + 1);
                        }}
                        className="font-semibold text-[#8B7CF6] hover:underline"
                      >
                        + Save
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5" data-swatch-rev={swatchRefresh}>
                      {loadCustomSwatches().map((sw) => (
                        <button
                          key={sw.id}
                          type="button"
                          title={`${sw.name} (${sw.hex})`}
                          onClick={() =>
                            onUpdateShape(
                              selected.id,
                              { effect: { ...selected.effect, color: sw.hex } },
                              true,
                            )
                          }
                          onContextMenu={(e) => {
                            e.preventDefault();
                            onUpdateShape(
                              selected.id,
                              { effect: { ...selected.effect, secondaryColor: sw.hex } },
                              true,
                            );
                          }}
                          style={{ backgroundColor: sw.hex }}
                          className={`h-5 w-5 rounded-full border transition-transform hover:scale-110 ${
                            selected.effect.color.toLowerCase() === sw.hex.toLowerCase()
                              ? 'border-white ring-1 ring-white/50'
                              : 'border-white/25'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs">
                    <span className="w-16 text-[#9E99B8]">Speed</span>
                    <input
                      type="range"
                      min={0}
                      max={4}
                      step={0.05}
                      value={selected.effect.speed}
                      onChange={(e) =>
                        onUpdateShape(selected.id, {
                          effect: { ...selected.effect, speed: parseFloat(e.target.value) },
                        })
                      }
                      className="studio-slider flex-1"
                    />
                    <span className="w-10 text-right font-mono text-[11px] tabular-nums text-white">
                      {selected.effect.speed.toFixed(2)}x
                    </span>
                  </label>

                  <label className="flex items-center gap-2 text-xs">
                    <span className="w-16 text-[#9E99B8]">Intensity</span>
                    <input
                      type="range"
                      min={0.1}
                      max={2.6}
                      step={0.05}
                      value={selected.effect.intensity}
                      onChange={(e) =>
                        onUpdateShape(selected.id, {
                          effect: { ...selected.effect, intensity: parseFloat(e.target.value) },
                        })
                      }
                      className="studio-slider studio-slider-emerald flex-1"
                    />
                    <span className="w-10 text-right font-mono text-[11px] tabular-nums text-white">
                      {selected.effect.intensity.toFixed(2)}
                    </span>
                  </label>
                </div>

                {/* Audio-Reactive Beat Sync */}
                <div className="rounded-xl border border-white/[0.08] bg-[#242136] p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-white">Audio-Reactive Beat Sync</h3>
                    <button
                      type="button"
                      onClick={() => onUpdateAudioSettings({ enabled: !audioSettings.enabled })}
                      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                        audioSettings.enabled
                          ? 'bg-[#34D399]/20 text-[#34D399]'
                          : 'bg-[#161424] text-[#9E99B8]'
                      }`}
                    >
                      {audioSettings.enabled ? 'Active' : 'Off'}
                    </button>
                  </div>
                  <input
                    ref={audioInputRef}
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        onStartAudioFile(file);
                        onUpdateAudioSettings({ enabled: true, source: 'file' });
                      }
                      e.target.value = '';
                    }}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (audioActive && audioSource === 'mic') {
                          onStopAudio();
                        } else {
                          onStartAudioMic();
                          onUpdateAudioSettings({ enabled: true, source: 'mic' });
                        }
                      }}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-medium ${
                        audioActive && audioSource === 'mic'
                          ? 'border-[#34D399] bg-[#34D399]/15 text-[#34D399]'
                          : 'border-white/10 bg-[#161424] text-[#F1EFFA] hover:border-white/25'
                      }`}
                    >
                      <Mic className="h-3.5 w-3.5" />
                      {audioActive && audioSource === 'mic' ? 'Stop Mic' : 'Live Mic'}
                    </button>
                    <button
                      type="button"
                      onClick={() => audioInputRef.current?.click()}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-medium ${
                        audioActive && audioSource === 'file'
                          ? 'border-[#8B7CF6] bg-[#8B7CF6]/15 text-white'
                          : 'border-white/10 bg-[#161424] text-[#F1EFFA] hover:border-white/25'
                      }`}
                    >
                      <Music className="h-3.5 w-3.5" />
                      Audio File
                    </button>
                  </div>
                  {audioFileName && (
                    <p className="truncate text-[10px] text-[#34D399]">Playing: {audioFileName}</p>
                  )}
                  {audioError && (
                    <p className="rounded-lg border border-amber-400/30 bg-amber-500/10 p-2 text-[11px] text-amber-200">
                      {audioError}
                    </p>
                  )}
                  <label className="flex items-center gap-2 text-xs">
                    <span className="w-16 text-[#9E99B8]">Sensitivity</span>
                    <input
                      type="range"
                      min={0.3}
                      max={3.0}
                      step={0.1}
                      value={audioSettings.sensitivity}
                      onChange={(e) => onUpdateAudioSettings({ sensitivity: parseFloat(e.target.value) })}
                      className="studio-slider studio-slider-emerald flex-1"
                    />
                    <span className="w-10 text-right font-mono text-[11px] tabular-nums text-white">
                      {audioSettings.sensitivity.toFixed(1)}x
                    </span>
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { key: 'reactIntensity', label: 'Glow' },
                        { key: 'reactSpeed', label: 'Speed' },
                        { key: 'reactScale', label: 'Pulse' },
                      ] as const
                    ).map(({ key, label }) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => onUpdateAudioSettings({ [key]: !audioSettings[key] })}
                        className={`rounded-lg border py-1.5 text-[11px] font-medium ${
                          audioSettings[key]
                            ? 'border-[#34D399]/60 bg-[#34D399]/10 text-[#34D399]'
                            : 'border-white/10 bg-[#161424] text-[#9E99B8]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="space-y-1.5 border-t border-white/[0.06] pt-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#9E99B8]">Shape Target Band</span>
                      <span className="font-mono text-[10px] uppercase text-[#c4b5fd]">
                        {selected.audioBand ?? 'Inherit'}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {(
                        [
                          { id: undefined, label: 'Auto' },
                          { id: 'full', label: 'Full' },
                          { id: 'bass', label: 'Bass' },
                          { id: 'mids', label: 'Mids' },
                          { id: 'highs', label: 'Highs' },
                        ] as const
                      ).map((band) => {
                        const isActive = selected.audioBand === band.id;
                        return (
                          <button
                            key={band.label}
                            type="button"
                            onClick={() => onUpdateShape(selected.id, { audioBand: band.id }, true)}
                            className={`rounded-lg border py-1.5 text-[10px] font-semibold transition-colors ${
                              isActive
                                ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                                : 'border-white/10 bg-[#161424] text-[#9E99B8] hover:text-white'
                            }`}
                          >
                            {band.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* ================= PROJECTOR TAB ================= */}
        {tab === 'projector' && (
          <div className="space-y-3">
            <div className="rounded-xl border border-[#34D399]/35 bg-[#242136] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-white">Virtual Projector Lens</h3>
                <span className="font-mono text-[11px] tabular-nums text-[#34D399]">
                  Throw {approxThrowRatio}:1
                </span>
              </div>

              <label className="flex items-center gap-2 text-xs">
                <span className="w-16 text-[#9E99B8]">FOV</span>
                <input
                  type="range"
                  min={18}
                  max={85}
                  step={0.5}
                  value={projector.fov}
                  onChange={(e) => onUpdateProjector({ fov: parseFloat(e.target.value) })}
                  className="studio-slider studio-slider-emerald flex-1"
                />
                <span className="w-11 text-right font-mono text-[11px] tabular-nums text-white">
                  {projector.fov.toFixed(1)}°
                </span>
              </label>

              <label className="flex items-center gap-2 text-xs">
                <span className="w-16 text-[#9E99B8]">Exposure</span>
                <input
                  type="range"
                  min={0.2}
                  max={2.4}
                  step={0.05}
                  value={projector.exposure}
                  onChange={(e) => onUpdateProjector({ exposure: parseFloat(e.target.value) })}
                  className="studio-slider flex-1"
                />
                <span className="w-11 text-right font-mono text-[11px] tabular-nums text-white">
                  {projector.exposure.toFixed(2)}
                </span>
              </label>

              <div className="pt-1">
                <div className="mb-1.5 text-[11px] text-[#9E99B8]">Aspect Ratio</div>
                <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#161424] p-0.5 border border-white/[0.06]">
                  {ASPECT_OPTIONS.map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => onUpdateProjector({ aspectRatio: opt.value })}
                      className={`rounded-md py-1.5 font-mono text-[11px] transition-colors ${
                        Math.abs(projector.aspectRatio - opt.value) < 0.02
                          ? 'bg-[#242136] text-[#34D399]'
                          : 'text-[#9E99B8] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#242136] p-3 space-y-2.5">
              <h3 className="text-xs font-semibold text-white">Pose & Optical Lens Shift</h3>
              {(['x', 'y', 'z'] as const).map((axis) => (
                <label key={`ppos-${axis}`} className="flex items-center gap-2 text-xs">
                  <span className="w-12 font-mono text-[#9E99B8]">Pos {axis.toUpperCase()}</span>
                  <input
                    type="range"
                    min={axis === 'z' ? 2.5 : -6}
                    max={axis === 'z' ? 18 : 6}
                    step={0.1}
                    value={projector.position[axis]}
                    onChange={(e) =>
                      onUpdateProjector({
                        position: { ...projector.position, [axis]: parseFloat(e.target.value) },
                      })
                    }
                    className="studio-slider flex-1"
                  />
                  <span className="w-10 text-right font-mono text-[11px] tabular-nums text-white">
                    {projector.position[axis].toFixed(1)}
                  </span>
                </label>
              ))}

              <div className="border-t border-white/[0.08] pt-2 space-y-2">
                {(['x', 'y', 'z'] as const).map((axis, idx) => (
                  <label key={`prot-${axis}`} className="flex items-center gap-2 text-xs">
                    <span className="w-12 text-[#9E99B8]">{['Pitch', 'Yaw', 'Roll'][idx]}</span>
                    <input
                      type="range"
                      min={-45}
                      max={45}
                      step={0.5}
                      value={projector.rotation[axis]}
                      onChange={(e) =>
                        onUpdateProjector({
                          rotation: { ...projector.rotation, [axis]: parseFloat(e.target.value) },
                        })
                      }
                      className="studio-slider flex-1"
                    />
                    <span className="w-10 text-right font-mono text-[11px] tabular-nums text-white">
                      {projector.rotation[axis].toFixed(1)}°
                    </span>
                  </label>
                ))}
              </div>

              <div className="border-t border-white/[0.08] pt-2 space-y-2">
                {(['x', 'y'] as const).map((axis) => (
                  <label key={`shift-${axis}`} className="flex items-center gap-2 text-xs">
                    <span className="w-12 text-[#9E99B8]">Shift {axis.toUpperCase()}</span>
                    <input
                      type="range"
                      min={-0.45}
                      max={0.45}
                      step={0.01}
                      value={projector.lensShift[axis]}
                      onChange={(e) =>
                        onUpdateProjector({
                          lensShift: { ...projector.lensShift, [axis]: parseFloat(e.target.value) },
                        })
                      }
                      className="studio-slider studio-slider-emerald flex-1"
                    />
                    <span className="w-10 text-right font-mono text-[11px] tabular-nums text-white">
                      {projector.lensShift[axis].toFixed(2)}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================= CALIBRATE TAB ================= */}
        {tab === 'calibrate' && (
          <div className="space-y-3">
            {/* 4-Corner Keystone Homography Card */}
            <div className="rounded-xl border border-[#34D399]/35 bg-[#242136] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-white">4-Corner Keystone Warp</h3>
                <button
                  type="button"
                  onClick={onResetKeystone}
                  className="flex items-center gap-1 text-[11px] text-[#34D399] hover:underline"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onUpdateKeystone({ enabled: !keystone.enabled })}
                  className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                    keystone.enabled
                      ? 'border-[#34D399]/60 bg-[#34D399]/10 text-[#34D399]'
                      : 'border-white/10 bg-[#161424] text-[#9E99B8]'
                  }`}
                >
                  {keystone.enabled ? 'Warp Enabled' : 'Warp Bypassed'}
                </button>
                <button
                  type="button"
                  onClick={onToggleEditKeystonePins}
                  className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                    editKeystonePins
                      ? 'border-[#7C3AED] bg-[#7C3AED]/20 text-white'
                      : 'border-white/10 bg-[#161424] text-[#9E99B8]'
                  }`}
                >
                  {editKeystonePins ? 'Hide Pin Handles' : 'Drag 4 Pins'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => onUpdateKeystone({ showTestGrid: !keystone.showTestGrid })}
                className={`flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  keystone.showTestGrid
                    ? 'border-[#34D399]/70 bg-[#161424] text-[#34D399]'
                    : 'border-white/10 bg-[#161424] text-[#F1EFFA] hover:border-white/25'
                }`}
              >
                <Grid3X3 className="h-3.5 w-3.5" />
                {keystone.showTestGrid ? 'Hide Alignment Test Grid' : 'Show Alignment Test Grid'}
              </button>

              <label className="flex items-center gap-2 pt-1 text-xs">
                <span className="w-20 text-[#9E99B8]">Edge Blend</span>
                <input
                  type="range"
                  min={0}
                  max={0.2}
                  step={0.005}
                  value={keystone.edgeSoftness}
                  onChange={(e) => onUpdateKeystone({ edgeSoftness: parseFloat(e.target.value) })}
                  className="studio-slider studio-slider-emerald flex-1"
                />
                <span className="w-10 text-right font-mono text-[11px] tabular-nums text-white">
                  {Math.round(keystone.edgeSoftness * 100)}%
                </span>
              </label>

              <p className="text-[11px] leading-relaxed text-[#9E99B8]">
                Switch Output to <span className="text-white font-medium">Split</span> or{' '}
                <span className="text-white font-medium">Clean</span> to drag the 4 corner homography pins live over the black projector feed.
              </p>
            </div>

            {/* Mapping Background (Camera + Photo Fallback) */}
            <div className="rounded-xl border border-white/[0.08] bg-[#242136] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-white">Guide Background</h3>
                <span className="text-[10px] text-[#34D399]">Editor only</span>
              </div>

              <button
                type="button"
                onClick={() => onUpdateBackground({ editorOnlyVisible: !background.editorOnlyVisible })}
                className={`flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  background.editorOnlyVisible
                    ? 'border-[#34D399]/50 bg-[#161424] text-[#34D399]'
                    : 'border-white/10 bg-[#161424] text-[#9E99B8]'
                }`}
              >
                {background.editorOnlyVisible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                {background.editorOnlyVisible ? 'Visible in Editor Only' : 'Hidden (Pure #000000)'}
              </button>

              {onChangeCameraFacingMode && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#161424] px-2.5 py-1.5">
                  <span className="text-[11px] font-medium text-[#d5d0eb]">Camera Lens</span>
                  <div className="flex rounded-md border border-white/10 bg-[#242136] p-0.5 text-[10px] font-semibold">
                    <button
                      type="button"
                      onClick={() => onChangeCameraFacingMode('environment')}
                      className={`rounded px-2.5 py-0.5 transition-colors ${
                        cameraFacingMode === 'environment'
                          ? 'bg-[#34D399] text-[#11101b]'
                          : 'text-[#9E99B8] hover:text-white'
                      }`}
                    >
                      Rear
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeCameraFacingMode('user')}
                      className={`rounded px-2.5 py-0.5 transition-colors ${
                        cameraFacingMode === 'user'
                          ? 'bg-[#34D399] text-[#11101b]'
                          : 'text-[#9E99B8] hover:text-white'
                      }`}
                    >
                      Front
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                {!cameraActive ? (
                  <button
                    type="button"
                    onClick={() => onStartCamera(cameraFacingMode)}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#161424] px-2.5 py-2 text-xs font-medium text-[#F1EFFA] hover:border-[#34D399]/50"
                  >
                    <Camera className="h-3.5 w-3.5 text-[#34D399]" />
                    Live Camera
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onStopCamera}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-rose-400/40 bg-[#161424] px-2.5 py-2 text-xs font-medium text-rose-300"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Stop Camera
                  </button>
                )}

                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      readFileAsDataUrl(file, (url) => {
                        onStopCamera();
                        onUpdateBackground({
                          source: 'photo',
                          photoDataUrl: url,
                          editorOnlyVisible: true,
                          isCameraFrozen: false,
                        });
                      });
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#161424] px-2.5 py-2 text-xs font-medium text-[#F1EFFA] hover:border-white/25"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Load Photo
                </button>
              </div>

              {cameraActive && (
                <button
                  type="button"
                  onClick={background.isCameraFrozen ? onResumeCamera : onFreezeCamera}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#34D399]/50 bg-[#34D399]/10 px-3 py-2 text-xs font-medium text-[#34D399]"
                >
                  {background.isCameraFrozen ? (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      Resume Live Feed
                    </>
                  ) : (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      Freeze Frame as Reference
                    </>
                  )}
                </button>
              )}

              {cameraError && (
                <p className="rounded-lg border border-amber-400/30 bg-amber-500/10 p-2 text-[11px] text-amber-200">
                  {cameraError}
                </p>
              )}

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onStopCamera();
                    onUpdateBackground({
                      source: 'sample',
                      editorOnlyVisible: true,
                      isCameraFrozen: false,
                    });
                  }}
                  className="rounded-lg border border-white/10 bg-[#161424] px-2.5 py-1.5 text-[11px] font-medium text-[#9E99B8] hover:text-white"
                >
                  Reference Wall
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onStopCamera();
                    onUpdateBackground({
                      source: 'none',
                      editorOnlyVisible: false,
                      isCameraFrozen: false,
                    });
                  }}
                  className="rounded-lg border border-white/10 bg-[#161424] px-2.5 py-1.5 text-[11px] font-medium text-[#9E99B8] hover:text-white"
                >
                  Clear Background
                </button>
              </div>

              <label className="flex items-center gap-2 pt-1 text-xs">
                <span className="w-16 text-[#9E99B8]">Opacity</span>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={background.opacity}
                  onChange={(e) => onUpdateBackground({ opacity: parseFloat(e.target.value) })}
                  className="studio-slider flex-1"
                />
                <span className="w-10 text-right font-mono text-[11px] tabular-nums text-white">
                  {Math.round(background.opacity * 100)}%
                </span>
              </label>

              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => onUpdateBackground({ flipX: !background.flipX })}
                  className={`rounded-lg border py-1.5 text-[11px] font-medium ${
                    background.flipX
                      ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                      : 'border-white/10 bg-[#161424] text-[#9E99B8]'
                  }`}
                >
                  Flip Horizontal
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateBackground({ flipY: !background.flipY })}
                  className={`rounded-lg border py-1.5 text-[11px] font-medium ${
                    background.flipY
                      ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                      : 'border-white/10 bg-[#161424] text-[#9E99B8]'
                  }`}
                >
                  Flip Vertical
                </button>
              </div>
              <label className="flex items-center gap-2 text-xs">
                <span className="w-16 text-[#9E99B8]">Size</span>
                <input
                  type="range"
                  min={0.25}
                  max={3.0}
                  step={0.01}
                  value={background.zoom ?? 1}
                  onChange={(e) => onUpdateBackground({ zoom: parseFloat(e.target.value) })}
                  className="studio-slider flex-1"
                />
                <span className="w-11 text-right font-mono text-[11px] text-white">
                  {Math.round((background.zoom ?? 1) * 100)}%
                </span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center gap-1.5 text-[11px]">
                  <span className="w-9 text-[#9E99B8]">Pos X</span>
                  <input
                    type="range"
                    min={-0.6}
                    max={0.6}
                    step={0.01}
                    value={background.panX ?? 0}
                    onChange={(e) => onUpdateBackground({ panX: parseFloat(e.target.value) })}
                    className="studio-slider flex-1"
                  />
                </label>
                <label className="flex items-center gap-1.5 text-[11px]">
                  <span className="w-9 text-[#9E99B8]">Pos Y</span>
                  <input
                    type="range"
                    min={-0.6}
                    max={0.6}
                    step={0.01}
                    value={background.panY ?? 0}
                    onChange={(e) => onUpdateBackground({ panY: parseFloat(e.target.value) })}
                    className="studio-slider flex-1"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onUpdateBackground({ fitMode: 'cover' })}
                  className={`rounded-lg border py-1.5 text-[11px] font-medium ${
                    (background.fitMode ?? 'cover') === 'cover'
                      ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                      : 'border-white/10 bg-[#161424] text-[#9E99B8]'
                  }`}
                >
                  Fill / Cover
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateBackground({ fitMode: 'contain' })}
                  className={`rounded-lg border py-1.5 text-[11px] font-medium ${
                    background.fitMode === 'contain'
                      ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                      : 'border-white/10 bg-[#161424] text-[#9E99B8]'
                  }`}
                >
                  Fit Whole
                </button>
              </div>
              {onAutoDetectCorners && (
                <button
                  type="button"
                  onClick={onAutoDetectCorners}
                  className="w-full rounded-lg border border-white/15 bg-[#161424] py-2 text-[11px] font-medium text-[#34D399] hover:border-[#34D399]/60"
                >
                  Auto-Snap Corner Hints
                </button>
              )}
            </div>

            {/* Wall Tint & Output Multi-Projector Feathering */}
            <div className="rounded-xl border border-white/[0.08] bg-[#242136] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-white">Wall Balance & Edge Feather</h3>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateKeystone({
                      wallTint: '#FFFFFF',
                      edgeFeather: { ...DEFAULT_EDGE_FEATHER },
                    })
                  }
                  className="text-[11px] text-[#34D399] hover:underline"
                >
                  Reset
                </button>
              </div>
              <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#161424] px-2.5 py-2 text-xs">
                <span className="text-[#9E99B8]">Wall Tint Compensation</span>
                <input
                  type="color"
                  value={keystone.wallTint ?? '#FFFFFF'}
                  onChange={(e) => onUpdateKeystone({ wallTint: e.target.value })}
                  className="h-5 w-7 cursor-pointer rounded bg-transparent border-0"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['top', 'right', 'bottom', 'left'] as const).map((edge) => {
                  const kef = keystone.edgeFeather ?? DEFAULT_EDGE_FEATHER;
                  return (
                    <label key={edge} className="flex items-center gap-1.5 text-[10px]">
                      <span className="w-8 capitalize text-[#9E99B8]">{edge.slice(0, 3)}</span>
                      <input
                        type="range"
                        min={0}
                        max={0.35}
                        step={0.01}
                        value={kef[edge]}
                        onChange={(e) =>
                          onUpdateKeystone({
                            edgeFeather: { ...kef, [edge]: parseFloat(e.target.value) },
                          })
                        }
                        className="studio-slider studio-slider-emerald flex-1"
                      />
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Live Show Playlist & Scene Transitions */}
            <div className="rounded-xl border border-[#8B7CF6]/40 bg-[#242136] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-white">Show Playlist & Transitions</h3>
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePlaylistSettings({ autoAdvance: !playlistSettings.autoAdvance })
                  }
                  className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                    playlistSettings.autoAdvance
                      ? 'bg-[#34D399]/20 text-[#34D399]'
                      : 'bg-[#161424] text-[#9E99B8]'
                  }`}
                >
                  {playlistSettings.autoAdvance ? 'Auto On' : 'Manual'}
                </button>
              </div>
              <label className="flex items-center gap-2 text-xs">
                <span className="w-16 text-[#9E99B8]">Interval</span>
                <input
                  type="range"
                  min={3}
                  max={60}
                  step={1}
                  value={playlistSettings.intervalSec}
                  onChange={(e) =>
                    onUpdatePlaylistSettings({ intervalSec: parseInt(e.target.value, 10) })
                  }
                  className="studio-slider flex-1"
                />
                <span className="w-10 text-right font-mono text-[11px] tabular-nums text-white">
                  {playlistSettings.intervalSec}s
                </span>
              </label>
              <label className="flex items-center gap-2 text-xs">
                <span className="w-16 text-[#9E99B8]">Crossfade</span>
                <input
                  type="range"
                  min={0}
                  max={2000}
                  step={100}
                  value={playlistSettings.crossfadeMs}
                  onChange={(e) =>
                    onUpdatePlaylistSettings({ crossfadeMs: parseInt(e.target.value, 10) })
                  }
                  className="studio-slider studio-slider-emerald flex-1"
                />
                <span className="w-12 text-right font-mono text-[10px] tabular-nums text-white">
                  {playlistSettings.crossfadeMs}ms
                </span>
              </label>
              <label className="flex items-center gap-2 text-xs">
                <span className="w-16 text-[#9E99B8]">Speed</span>
                <input
                  type="range"
                  min={0}
                  max={3}
                  step={0.1}
                  value={playlistSettings.globalSpeed}
                  onChange={(e) =>
                    onUpdatePlaylistSettings({ globalSpeed: parseFloat(e.target.value) })
                  }
                  className="studio-slider flex-1"
                />
                <span className="w-10 text-right font-mono text-[11px] tabular-nums text-white">
                  {playlistSettings.globalSpeed.toFixed(1)}x
                </span>
              </label>
              <button
                type="button"
                onClick={() =>
                  onUpdatePlaylistSettings({ masterBlackout: !playlistSettings.masterBlackout })
                }
                className={`flex w-full items-center justify-center gap-2 rounded-lg border py-2 text-xs font-semibold transition-colors ${
                  playlistSettings.masterBlackout
                    ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                    : 'border-white/15 bg-[#161424] text-[#F1EFFA] hover:border-rose-400/50'
                }`}
              >
                <SquareIcon className="h-3.5 w-3.5 fill-current" />
                {playlistSettings.masterBlackout ? 'Resume Output (Blackout On)' : 'Master Blackout (B)'}
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
