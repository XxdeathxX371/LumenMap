import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  FolderOpen,
  History,
  Image as ImageIcon,
  Monitor,
  Smartphone,
  Trash2,
} from 'lucide-react';
import {
  OutputAspectPreset,
  PinHandleSize,
  ProjectorOrientation,
  StudioSettings,
} from '../types/studio';
import {
  DEFAULT_LAYOUT_SPACING,
  LAYOUT_SPACING_PRESETS,
  LayoutSpacingConfig,
  loadLayoutSpacing,
  saveLayoutSpacing,
} from '../utils/layoutSpacing';
import { CustomizationSettingsSections } from './CustomizationSettingsSections';
import {
  useProjectorHeroEnabled,
  useProjectorHeroRotateEnabled,
  useProjectorHeroZoomEnabled,
} from './ParticleProjectorEmptyState';

interface GeneralSettingsViewProps {
  settings: StudioSettings;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
  onBack: () => void;
  isTouchLayout: boolean;
  onToggleTouchLayout: () => void;
  onImportProjectJson: () => void;
  onRestoreAutoSave?: () => void;
  lastAutoSaveAt?: string | null;
  mediaStorageLabel?: string | null;
  onCleanupUnusedMedia?: () => void;
  audioReactiveEnabled?: boolean;
  onToggleAudioReactive?: () => void;
  onReloadFromBackup?: () => void;
  onNotify?: (msg: string) => void;
}

const ToggleSwitch: React.FC<{
  checked: boolean;
  onToggle: () => void;
  label: string;
}> = ({ checked, onToggle, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={onToggle}
    className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
      checked ? 'bg-[#8B7CF6]' : 'bg-[#3c3852]'
    }`}
  >
    <span
      className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${
        checked ? 'left-6' : 'left-1'
      }`}
    />
  </button>
);

const ORIENTATIONS: Array<{ deg: ProjectorOrientation; label: string }> = [
  { deg: 0, label: '0°' },
  { deg: 90, label: '90°' },
  { deg: 270, label: '270°' },
  { deg: 180, label: '180°' },
];

const ASPECT_PRESETS: Array<{ id: OutputAspectPreset; label: string }> = [
  { id: 'native', label: 'Native' },
  { id: '16:9', label: '16:9' },
  { id: '16:10', label: '16:10' },
  { id: '4:3', label: '4:3' },
  { id: 'custom', label: 'Custom' },
];

export const GeneralSettingsView: React.FC<GeneralSettingsViewProps> = ({
  settings,
  onUpdateSettings,
  onBack,
  isTouchLayout,
  onToggleTouchLayout,
  onImportProjectJson,
  onRestoreAutoSave,
  lastAutoSaveAt,
  mediaStorageLabel,
  onCleanupUnusedMedia,
  audioReactiveEnabled = false,
  onToggleAudioReactive,
  onReloadFromBackup,
  onNotify,
}) => {
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [layoutSpacing, setLayoutSpacing] = useState<LayoutSpacingConfig>(() => loadLayoutSpacing());

  const updateSpacing = (patch: Partial<LayoutSpacingConfig>) => {
    setLayoutSpacing((prev) => saveLayoutSpacing({ ...prev, ...patch }));
  };

  useEffect(() => {
    let active = true;
    navigator.mediaDevices
      ?.enumerateDevices?.()
      .then((list) => {
        if (active) setAudioInputs(list.filter((d) => d.kind === 'audioinput'));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const [homeProjectorEnabled, setHomeProjectorEnabled] = useProjectorHeroEnabled('home');
  const [editorProjectorEnabled, setEditorProjectorEnabled] = useProjectorHeroEnabled('editor');
  const [heroRotateEnabled, setHeroRotateEnabled] = useProjectorHeroRotateEnabled();
  const [heroZoomEnabled, setHeroZoomEnabled] = useProjectorHeroZoomEnabled();
  const rowClass = 'flex items-center justify-between gap-4 p-4';
  const cardClass = 'divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-[#242136]';

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-[#161424] text-[#F1EFFA]">
      <input
        ref={logoInputRef}
        type="file"
        accept="image/png,image/webp,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result === 'string') {
                onUpdateSettings({ customLogoDataUrl: reader.result });
              }
            };
            reader.readAsDataURL(file);
          }
          e.target.value = '';
        }}
      />

      {/* Header */}
      <header
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 10px)' }}
        className="shrink-0 border-b border-white/[0.08] bg-[#161424] pb-1"
      >
        <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#F1EFFA] touch-manipulation hover:bg-white/10"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="text-lg font-semibold text-white">General Settings</h1>
        </div>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-xl space-y-6 pb-12">
          {/* Output & Display */}
          <section className="space-y-2.5">
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
              Output & Display
            </h2>

            <div className="grid grid-cols-4 gap-1.5 rounded-2xl border border-white/[0.08] bg-[#242136] p-1.5">
              {ORIENTATIONS.map(({ deg, label }) => (
                <button
                  key={deg}
                  type="button"
                  onClick={() => onUpdateSettings({ projectorOrientation: deg })}
                  className={`flex flex-col items-center justify-center gap-1 rounded-xl py-2.5 text-center transition-colors ${
                    settings.projectorOrientation === deg
                      ? 'bg-[#8B7CF6] text-white'
                      : 'text-[#9E99B8] hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span
                    className="inline-block h-4 w-6 rounded border-2 border-current"
                    style={{
                      transform:
                        deg === 90
                          ? 'rotate(90deg)'
                          : deg === 270
                            ? 'rotate(-90deg)'
                            : deg === 180
                              ? 'rotate(180deg)'
                              : 'none',
                    }}
                  />
                  <span className="text-[10px] font-medium whitespace-nowrap">{label}</span>
                </button>
              ))}
            </div>

            <div className={cardClass}>
              <div className="p-4 space-y-2">
                <div className="text-sm font-medium text-white">Target Output Aspect Ratio</div>
                <div className="grid grid-cols-5 gap-1.5">
                  {ASPECT_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onUpdateSettings({ outputAspectPreset: p.id })}
                      className={`rounded-lg py-1.5 text-[11px] font-medium transition-colors ${
                        (settings.outputAspectPreset ?? 'native') === p.id
                          ? 'bg-[#8B7CF6] text-white'
                          : 'bg-[#161424] text-[#9E99B8] hover:text-white'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-white">Frame Rate Cap</span>
                  <span className="font-mono text-xs text-[#9E99B8]">{settings.fpsCap ?? 60} FPS</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {([30, 60, 120] as const).map((fps) => (
                    <button
                      key={fps}
                      type="button"
                      onClick={() => onUpdateSettings({ fpsCap: fps })}
                      className={`rounded-lg py-1.5 font-mono text-xs ${
                        (settings.fpsCap ?? 60) === fps
                          ? 'bg-[#8B7CF6] text-white'
                          : 'bg-[#161424] text-[#9E99B8]'
                      }`}
                    >
                      {fps} FPS
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-white">Safe Area / Overscan Margin</span>
                  <span className="font-mono text-xs text-white">
                    {Math.round((settings.overscanMargin ?? 0) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.15}
                  step={0.01}
                  value={settings.overscanMargin ?? 0}
                  onChange={(e) => onUpdateSettings({ overscanMargin: parseFloat(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>

              <div className={rowClass}>
                <div>
                  <div className="text-sm font-medium text-white">Keep Screen Awake</div>
                  <p className="mt-0.5 text-xs text-[#9E99B8]">
                    Prevents your device from dimming or sleeping during projection.
                  </p>
                </div>
                <ToggleSwitch
                  checked={settings.keepScreenAwake !== false}
                  onToggle={() =>
                    onUpdateSettings({ keepScreenAwake: settings.keepScreenAwake === false })
                  }
                  label="Keep Screen Awake"
                />
              </div>

              <div className="p-4 space-y-2">
                <div className="text-sm font-medium text-white">Startup Behavior</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'home', label: 'Open Home Screen' },
                      { id: 'last_project', label: 'Reopen Last Project' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateSettings({ startupBehavior: opt.id })}
                      className={`rounded-lg py-2 text-xs font-medium ${
                        (settings.startupBehavior ?? 'home') === opt.id
                          ? 'bg-[#8B7CF6] text-white'
                          : 'bg-[#161424] text-[#9E99B8]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Canvas & Controls */}
          <section className="space-y-2.5">
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
              Canvas & Controls
            </h2>
            <div className={cardClass}>
              <div className={rowClass}>
                <div>
                  <div className="text-sm font-medium text-white">Show Keystone Controls</div>
                  <p className="mt-0.5 text-xs text-[#9E99B8]">
                    Display the bottom-right orientation and L/R/T/B Keystone control panel in Split view.
                  </p>
                </div>
                <ToggleSwitch
                  checked={Boolean(settings.showKeystoneControls)}
                  onToggle={() =>
                    onUpdateSettings({ showKeystoneControls: !settings.showKeystoneControls })
                  }
                  label="Show Keystone Controls"
                />
              </div>

              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-white">Corner Pin Handle Size</span>
                  <div className="flex gap-1">
                    {(['sm', 'md', 'lg'] as PinHandleSize[]).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => onUpdateSettings({ pinHandleSize: sz })}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-medium uppercase ${
                          (settings.pinHandleSize ?? 'md') === sz
                            ? 'bg-[#8B7CF6] text-white'
                            : 'bg-[#161424] text-[#9E99B8]'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#9E99B8]">Pin Handle Color</span>
                  <div className="flex items-center gap-2">
                    {['#34D399', '#8B7CF6', '#22D3EE', '#F59E0B', '#F43F5E', '#FFFFFF'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => onUpdateSettings({ pinHandleColor: c })}
                        aria-label={`Set pin color ${c}`}
                        className={`h-6 w-6 rounded-full border-2 ${
                          (settings.pinHandleColor ?? '#34D399') === c
                            ? 'border-white scale-110'
                            : 'border-white/20'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className={rowClass}>
                <div>
                  <div className="text-sm font-medium text-white">Show Crosshair While Dragging</div>
                  <p className="mt-0.5 text-xs text-[#9E99B8]">
                    Displays precision X/Y guide lines while adjusting corner or mesh pins.
                  </p>
                </div>
                <ToggleSwitch
                  checked={settings.showCrosshairOnDrag !== false}
                  onToggle={() =>
                    onUpdateSettings({ showCrosshairOnDrag: settings.showCrosshairOnDrag === false })
                  }
                  label="Show Crosshair While Dragging"
                />
              </div>

              <div className="p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium text-white">Snap Grid Overlay</div>
                    <p className="mt-0.5 text-xs text-[#9E99B8]">
                      Align corners cleanly to an editor spacing grid.
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={Boolean(settings.snapGridEnabled)}
                    onToggle={() =>
                      onUpdateSettings({ snapGridEnabled: !settings.snapGridEnabled })
                    }
                    label="Snap Grid Overlay"
                  />
                </div>
                {settings.snapGridEnabled && (
                  <div className="grid grid-cols-3 gap-1.5 pt-1">
                    {([8, 16, 32] as const).map((px) => (
                      <button
                        key={px}
                        type="button"
                        onClick={() => onUpdateSettings({ snapGridSize: px })}
                        className={`rounded-lg py-1.5 font-mono text-xs ${
                          (settings.snapGridSize ?? 16) === px
                            ? 'bg-[#8B7CF6] text-white'
                            : 'bg-[#161424] text-[#9E99B8]'
                        }`}
                      >
                        {px}px
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-4 space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-white">Touch / Drag Sensitivity</span>
                  <span className="font-mono text-xs text-white">
                    {(settings.touchSensitivity ?? 1).toFixed(1)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.1}
                  value={settings.touchSensitivity ?? 1}
                  onChange={(e) =>
                    onUpdateSettings({ touchSensitivity: parseFloat(e.target.value) })
                  }
                  className="studio-slider w-full"
                />
              </div>

              <div className={rowClass}>
                <div>
                  <div className="text-sm font-medium text-white">Lock Canvas Pan</div>
                  <p className="mt-0.5 text-xs text-[#9E99B8]">
                    Prevents accidental camera shifts when dragging shapes.
                  </p>
                </div>
                <ToggleSwitch
                  checked={Boolean(settings.lockCanvasPan)}
                  onToggle={() => onUpdateSettings({ lockCanvasPan: !settings.lockCanvasPan })}
                  label="Lock Canvas Pan"
                />
              </div>

              <div className="p-4 space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-white">Undo History Limit</span>
                  <span className="font-mono text-xs text-[#9E99B8]">
                    {settings.undoLimit ?? 50} steps
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {([20, 50, 100] as const).map((lim) => (
                    <button
                      key={lim}
                      type="button"
                      onClick={() => onUpdateSettings({ undoLimit: lim })}
                      className={`rounded-lg py-1.5 font-mono text-xs ${
                        (settings.undoLimit ?? 50) === lim
                          ? 'bg-[#8B7CF6] text-white'
                          : 'bg-[#161424] text-[#9E99B8]'
                      }`}
                    >
                      {lim}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Split Preview */}
          <section className="space-y-2.5">
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
              Split Preview
            </h2>
            <div className={cardClass}>
              <div className="p-4 space-y-2">
                <div className="text-sm font-medium text-white">Split Orientation</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['auto', 'landscape', 'portrait'] as const).map((orient) => {
                    const currentOrient =
                      settings.secondaryOrientation ??
                      (settings.splitPreviewOrientation === 'stacked'
                        ? 'portrait'
                        : settings.splitPreviewOrientation === 'side_by_side'
                          ? 'landscape'
                          : 'auto');
                    const active = currentOrient === orient;
                    return (
                      <button
                        key={orient}
                        type="button"
                        onClick={() => {
                          if (orient === 'auto') {
                            onUpdateSettings({
                              secondaryOrientation: 'auto',
                              secondaryProjectorPosition: 'auto',
                              splitPreviewOrientation: undefined,
                            });
                          } else if (orient === 'landscape') {
                            const nextPos =
                              settings.secondaryProjectorPosition === 'left' ? 'left' : 'right';
                            onUpdateSettings({
                              secondaryOrientation: 'landscape',
                              secondaryProjectorPosition: nextPos,
                              splitPreviewOrientation: 'side_by_side',
                            });
                          } else {
                            const nextPos =
                              settings.secondaryProjectorPosition === 'bottom' ? 'bottom' : 'top';
                            onUpdateSettings({
                              secondaryOrientation: 'portrait',
                              secondaryProjectorPosition: nextPos,
                              splitPreviewOrientation: 'stacked',
                            });
                          }
                        }}
                        className={`rounded-lg py-2 px-2 text-xs font-semibold capitalize transition-colors ${
                          active
                            ? 'bg-[#8B7CF6] text-white'
                            : 'bg-[#161424] text-[#9E99B8] hover:text-white'
                        }`}
                      >
                        {orient}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-[#9E99B8]">
                  Switch Split Preview between Landscape (side-by-side), Portrait (stacked), or Auto.
                </p>
              </div>

              <div className="p-4 space-y-2">
                <div className="text-sm font-medium text-white">Split Position</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'left', label: 'Left', orient: 'side_by_side', secOrient: 'landscape' },
                      { id: 'right', label: 'Right', orient: 'side_by_side', secOrient: 'landscape' },
                      { id: 'top', label: 'Top', orient: 'stacked', secOrient: 'portrait' },
                      { id: 'bottom', label: 'Bottom', orient: 'stacked', secOrient: 'portrait' },
                    ] as const
                  ).map((opt) => {
                    const secOrient = settings.secondaryOrientation ?? 'auto';
                    const secPos = settings.secondaryProjectorPosition ?? 'auto';
                    const splitOrient = settings.splitPreviewOrientation;
                    const currentPos =
                      splitOrient === 'stacked'
                        ? secPos === 'bottom'
                          ? 'bottom'
                          : 'top'
                        : splitOrient === 'side_by_side'
                          ? secPos === 'right'
                            ? 'right'
                            : 'left'
                          : secPos !== 'auto'
                            ? secPos
                            : secOrient === 'landscape'
                              ? 'right'
                              : secOrient === 'portrait'
                                ? 'top'
                                : 'auto';
                    const active = currentPos === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            splitPreviewOrientation: opt.orient,
                            secondaryProjectorPosition: opt.id,
                            secondaryOrientation: opt.secOrient,
                          })
                        }
                        className={`rounded-lg py-2 px-2 text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-[#8B7CF6] text-white'
                            : 'bg-[#161424] text-[#9E99B8] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-[#9E99B8]">
                  Choose where the Projector Output pane appears in Split Preview.
                </p>
              </div>

              <div className="p-4 space-y-2">
                <div className="text-sm font-medium text-white">Split Ratio</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['50/50', '40/60', '60/40'] as const).map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => onUpdateSettings({ splitPreviewRatio: ratio })}
                      className={`rounded-lg py-2 font-mono text-xs font-semibold transition-colors ${
                        (settings.splitPreviewRatio ?? '50/50') === ratio
                          ? 'bg-[#8B7CF6] text-white'
                          : 'bg-[#161424] text-[#9E99B8] hover:text-white'
                      }`}
                    >
                      {ratio}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-[#9E99B8]">
                  Output / Editor share (you can also drag the center divider).
                </p>
              </div>

              <div className="p-4 space-y-2">
                <div className="text-sm font-medium text-white">Editor Bar in Split Mode</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'compact_dock', label: 'Fixed Dock' },
                      { id: 'auto_hide', label: 'Auto-Hide' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => onUpdateSettings({ splitPreviewEditorBar: mode.id })}
                      className={`rounded-lg py-2 text-xs font-medium transition-colors ${
                        (settings.splitPreviewEditorBar ?? 'compact_dock') === mode.id
                          ? 'bg-[#8B7CF6] text-white'
                          : 'bg-[#161424] text-[#9E99B8] hover:text-white'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Layout Spacing */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
                Layout Spacing
              </h2>
              <button
                type="button"
                onClick={() => setLayoutSpacing(saveLayoutSpacing(DEFAULT_LAYOUT_SPACING))}
                className="text-[11px] font-semibold text-[#9d7bfa] hover:underline"
              >
                Reset
              </button>
            </div>
            <div className={cardClass}>
              <div className="p-4 space-y-3">
                <div className="grid grid-cols-3 gap-1.5">
                  {(['compact', 'default', 'spacious'] as const).map((presetKey) => {
                    const preset = LAYOUT_SPACING_PRESETS[presetKey];
                    const active =
                      layoutSpacing.newProjectMargin === preset.values.newProjectMargin &&
                      layoutSpacing.openProjectMargin === preset.values.openProjectMargin &&
                      layoutSpacing.editorBarMargin === preset.values.editorBarMargin &&
                      layoutSpacing.editorBarGap === preset.values.editorBarGap;
                    return (
                      <button
                        key={presetKey}
                        type="button"
                        onClick={() => setLayoutSpacing(saveLayoutSpacing(preset.values))}
                        className={`rounded-lg py-2 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-[#8B7CF6] text-white'
                            : 'bg-[#161424] text-[#9E99B8] hover:text-white'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                {(
                  [
                    { key: 'newProjectMargin', label: 'New Project Margin', min: 0, max: 32 },
                    { key: 'openProjectMargin', label: 'Open Project Margin', min: 0, max: 32 },
                    { key: 'editorBarMargin', label: 'Editor Bar Margin', min: 4, max: 32 },
                    { key: 'editorBarGap', label: 'Editor Bar Gap', min: 2, max: 24 },
                  ] as const
                ).map((item) => (
                  <div key={item.key} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[#d5d0eb]">{item.label}</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={item.min}
                          max={item.max}
                          aria-label={`${item.label} in pixels`}
                          value={layoutSpacing[item.key]}
                          onChange={(e) =>
                            updateSpacing({ [item.key]: Number(e.target.value) })
                          }
                          className="h-7 w-14 rounded-md border border-white/10 bg-[#161424] px-2 text-right font-mono text-xs text-white focus:border-[#8B7CF6] focus:outline-none"
                        />
                        <span className="font-mono text-[10px] text-[#9E99B8]">px</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={item.min}
                      max={item.max}
                      step={1}
                      value={layoutSpacing[item.key]}
                      onChange={(e) =>
                        updateSpacing({ [item.key]: Number(e.target.value) })
                      }
                      className="studio-slider w-full"
                    />
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Visual & Audio Performance */}
          <section className="space-y-2.5">
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
              Visual, Audio & Performance
            </h2>
            <div className={cardClass}>
              <div className={rowClass}>
                <div>
                  <div className="text-sm font-medium text-white">Disable App Animations</div>
                  <p className="mt-0.5 text-xs text-[#9E99B8]">
                    Reduces motion to keep frame rates steady on live output.
                  </p>
                </div>
                <ToggleSwitch
                  checked={settings.disableAppAnimations}
                  onToggle={() =>
                    onUpdateSettings({ disableAppAnimations: !settings.disableAppAnimations })
                  }
                  label="Disable App Animations"
                />
              </div>

              <div className={rowClass}>
                <div>
                  <div className="text-sm font-medium text-white">Low-Power Shader Mode</div>
                  <p className="mt-0.5 text-xs text-[#9E99B8]">
                    Uses lower pixel ratio to prevent overheating on older phones.
                  </p>
                </div>
                <ToggleSwitch
                  checked={Boolean(settings.lowPowerMode)}
                  onToggle={() => onUpdateSettings({ lowPowerMode: !settings.lowPowerMode })}
                  label="Low-Power Shader Mode"
                />
              </div>

              <div className={rowClass}>
                <div>
                  <div className="text-sm font-medium text-white">
                    Show shape outline in crop view
                  </div>
                  <p className="mt-0.5 text-xs text-[#9E99B8]">
                    Shows borders while aligning shapes in Fit mode.
                  </p>
                </div>
                <ToggleSwitch
                  checked={settings.showShapeOutlineInCrop}
                  onToggle={() =>
                    onUpdateSettings({
                      showShapeOutlineInCrop: !settings.showShapeOutlineInCrop,
                    })
                  }
                  label="Show shape outline in crop view"
                />
              </div>

              <div className={rowClass}>
                <div>
                  <div className="text-sm font-medium text-white">Enable Mask Mode</div>
                  <p className="mt-0.5 text-xs text-[#9E99B8]">
                    Enables cutout mask, invert, and feather controls.
                  </p>
                </div>
                <ToggleSwitch
                  checked={settings.enableMaskMode}
                  onToggle={() =>
                    onUpdateSettings({ enableMaskMode: !settings.enableMaskMode })
                  }
                  label="Enable Mask Mode"
                />
              </div>

              <div className={rowClass}>
                <div>
                  <div className="text-sm font-medium text-white">Hide Bars on Scroll</div>
                  <p className="mt-0.5 text-xs text-[#9E99B8]">
                    Compact editor chrome while adjusting sliders on mobile.
                  </p>
                </div>
                <ToggleSwitch
                  checked={settings.hideBarsOnScroll}
                  onToggle={() =>
                    onUpdateSettings({ hideBarsOnScroll: !settings.hideBarsOnScroll })
                  }
                  label="Hide Bars on Scroll"
                />
              </div>

              <div className={rowClass}>
                <div>
                  <div className="text-sm font-medium text-white">Mute Imported Videos</div>
                  <p className="mt-0.5 text-xs text-[#9E99B8]">
                    Turns off audio for video loops inside Play mode.
                  </p>
                </div>
                <ToggleSwitch
                  checked={settings.muteImportedVideos}
                  onToggle={() =>
                    onUpdateSettings({ muteImportedVideos: !settings.muteImportedVideos })
                  }
                  label="Mute Imported Videos"
                />
              </div>

              {onToggleAudioReactive && (
                <div className={rowClass}>
                  <div>
                    <div className="text-sm font-medium text-white">Audio Reactive</div>
                    <p className="mt-0.5 text-xs text-[#9E99B8]">
                      Quickly pause or resume sound reactivity across shapes, visuals, and videos.
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={audioReactiveEnabled}
                    onToggle={onToggleAudioReactive}
                    label="Audio Reactive"
                  />
                </div>
              )}

              <div className="p-4 space-y-2">
                <div className="text-sm font-medium text-white">Audio Beat Smoothing</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['snappy', 'smooth'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onUpdateSettings({ beatSmoothing: mode })}
                      className={`rounded-lg py-1.5 text-xs font-medium capitalize ${
                        (settings.beatSmoothing ?? 'smooth') === mode
                          ? 'bg-[#8B7CF6] text-white'
                          : 'bg-[#161424] text-[#9E99B8]'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
                {audioInputs.length > 0 && (
                  <label className="block pt-1">
                    <span className="text-[11px] text-[#9E99B8]">Preferred Audio Input Device</span>
                    <select
                      value={settings.audioDeviceId ?? ''}
                      onChange={(e) => onUpdateSettings({ audioDeviceId: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#161424] px-2.5 py-2 text-xs text-white"
                    >
                      <option value="">System Default Microphone</option>
                      {audioInputs.map((d, i) => (
                        <option key={d.deviceId || i} value={d.deviceId}>
                          {d.label || `Audio Input ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            </div>
          </section>

          {/* Safety, Backup & Appearance */}
          <section className="space-y-2.5">
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
              Safety, Backup & Appearance
            </h2>
            <div className={cardClass}>
              <div className="p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-white">Auto-Save & Crash Recovery</div>
                    <p className="mt-0.5 text-xs text-[#9E99B8]">
                      Snapshots your active mapping locally in the background.
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.autoSaveEnabled !== false}
                    onToggle={() =>
                      onUpdateSettings({ autoSaveEnabled: settings.autoSaveEnabled === false })
                    }
                    label="Auto-Save & Crash Recovery"
                  />
                </div>
                {settings.autoSaveEnabled !== false && (
                  <div className="grid grid-cols-3 gap-1.5">
                    {([30, 60, 300] as const).map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => onUpdateSettings({ autoSaveIntervalSec: sec })}
                        className={`rounded-lg py-1.5 font-mono text-xs ${
                          (settings.autoSaveIntervalSec ?? 60) === sec
                            ? 'bg-[#8B7CF6] text-white'
                            : 'bg-[#161424] text-[#9E99B8]'
                        }`}
                      >
                        {sec === 300 ? '5 min' : `${sec}s`}
                      </button>
                    ))}
                  </div>
                )}
                {onRestoreAutoSave && (
                  <button
                    type="button"
                    onClick={onRestoreAutoSave}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#161424] py-2 text-xs font-medium text-[#F1EFFA] hover:border-white/25"
                  >
                    <History className="h-3.5 w-3.5 text-[#34D399]" />
                    Restore Last Auto-Save
                    {lastAutoSaveAt ? ` (${new Date(lastAutoSaveAt).toLocaleTimeString()})` : ''}
                  </button>
                )}
              </div>

              {(mediaStorageLabel || onCleanupUnusedMedia) && (
                <div className="space-y-2 rounded-2xl border border-white/[0.08] bg-[#242136] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-medium text-white">Offline Media Storage</div>
                      <p className="mt-0.5 text-xs text-[#948FB0] tabular-nums">
                        {mediaStorageLabel || 'Checking on-device storage...'}
                      </p>
                    </div>
                  </div>
                  {onCleanupUnusedMedia && (
                    <button
                      type="button"
                      onClick={onCleanupUnusedMedia}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#161424] py-2 text-xs font-medium text-[#F1EFFA] hover:border-white/25"
                    >
                      Clean Unused Media
                    </button>
                  )}
                </div>
              )}

              <div className={rowClass}>
                <div>
                  <div className="text-sm font-medium text-white">Confirm Before Delete</div>
                  <p className="mt-0.5 text-xs text-[#9E99B8]">
                    Ask before removing shapes during live setup.
                  </p>
                </div>
                <ToggleSwitch
                  checked={Boolean(settings.confirmBeforeDelete)}
                  onToggle={() =>
                    onUpdateSettings({ confirmBeforeDelete: !settings.confirmBeforeDelete })
                  }
                  label="Confirm Before Delete"
                />
              </div>

              <div className={rowClass}>
                <div>
                  <div className="text-sm font-medium text-white">Confirm Before Exiting Editor</div>
                  <p className="mt-0.5 text-xs text-[#9E99B8]">
                    Protects against accidental Home taps during a live show.
                  </p>
                </div>
                <ToggleSwitch
                  checked={Boolean(settings.confirmBeforeExit)}
                  onToggle={() =>
                    onUpdateSettings({ confirmBeforeExit: !settings.confirmBeforeExit })
                  }
                  label="Confirm Before Exiting Editor"
                />
              </div>

              <div className={rowClass}>
                <div>
                  <div className="text-sm font-medium text-white">Stage Low-Glow Dimmer</div>
                  <p className="mt-0.5 text-xs text-[#9E99B8]">
                    Dims editor chrome so laptop light doesn’t spill onto your wall.
                  </p>
                </div>
                <ToggleSwitch
                  checked={Boolean(settings.stageLowGlow)}
                  onToggle={() => onUpdateSettings({ stageLowGlow: !settings.stageLowGlow })}
                  label="Stage Low-Glow Dimmer"
                />
              </div>

              <div className={rowClass}>
                <div>
                  <div className="text-sm font-medium text-white">3D Projector on Home Screen</div>
                  <p className="mt-0.5 text-xs text-[#9E99B8]">
                    Shows the interactive swipe-to-rotate particle projector on the Home Screen.
                  </p>
                </div>
                <ToggleSwitch
                  checked={homeProjectorEnabled}
                  onToggle={() => setHomeProjectorEnabled(!homeProjectorEnabled)}
                  label="3D Projector on Home Screen"
                />
              </div>

              <div className={rowClass}>
                <div>
                  <div className="text-sm font-medium text-white">3D Projector in Editor</div>
                  <p className="mt-0.5 text-xs text-[#9E99B8]">
                    Shows the interactive particle hero on the empty canvas.
                  </p>
                </div>
                <ToggleSwitch
                  checked={editorProjectorEnabled}
                  onToggle={() => setEditorProjectorEnabled(!editorProjectorEnabled)}
                  label="3D Projector in Editor"
                />
              </div>

              <div className={rowClass}>
                <div>
                  <div className="text-sm font-medium text-white">3D Projector Rotate</div>
                  <p className="mt-0.5 text-xs text-[#9E99B8]">
                    Allow swiping or dragging to rotate the 3D hero.
                  </p>
                </div>
                <ToggleSwitch
                  checked={heroRotateEnabled}
                  onToggle={() => setHeroRotateEnabled(!heroRotateEnabled)}
                  label="3D Projector Rotate"
                />
              </div>

              <div className={rowClass}>
                <div>
                  <div className="text-sm font-medium text-white">3D Projector Zoom</div>
                  <p className="mt-0.5 text-xs text-[#9E99B8]">
                    Allow pinching, scrolling, or double-tapping to zoom the 3D hero.
                  </p>
                </div>
                <ToggleSwitch
                  checked={heroZoomEnabled}
                  onToggle={() => setHeroZoomEnabled(!heroZoomEnabled)}
                  label="3D Projector Zoom"
                />
              </div>

              <div className={rowClass}>
                <div>
                  <div className="text-sm font-medium text-white">Double-Tap Corner to Exit</div>
                  <p className="mt-0.5 text-xs text-[#9E99B8]">
                    Allows double-tapping corners to exit Fullscreen Blackout mode.
                  </p>
                </div>
                <ToggleSwitch
                  checked={settings.doubleTapExit !== false}
                  onToggle={() =>
                    onUpdateSettings({ doubleTapExit: settings.doubleTapExit === false })
                  }
                  label="Double-Tap Corner to Exit"
                />
              </div>

              <div className="p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-white">Blackout Hotkey</div>
                  <p className="text-xs text-[#9E99B8]">Single key to toggle instant pure #000000.</p>
                </div>
                <input
                  type="text"
                  maxLength={1}
                  value={(settings.blackoutHotkey ?? 'b').toUpperCase()}
                  onChange={(e) =>
                    onUpdateSettings({
                      blackoutHotkey: (e.target.value || 'b').toLowerCase().slice(0, 1),
                    })
                  }
                  className="h-9 w-12 rounded-lg border border-white/15 bg-[#161424] text-center font-mono text-sm font-semibold uppercase text-white"
                />
              </div>
            </div>
          </section>

          {/* Custom Logo Overlay */}
          <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#242136] p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#8B7CF6]/15 text-[#8B7CF6]">
                  <ImageIcon className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-white">Custom Logo Overlay</div>
                  <p className="text-xs text-[#9E99B8]">
                    Optionally add your own transparent logo to output.
                  </p>
                </div>
              </div>
              {settings.customLogoDataUrl ? (
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ customLogoDataUrl: undefined })}
                  aria-label="Remove custom logo"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-400 hover:bg-white/5"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="rounded-xl border border-white/15 bg-[#161424] px-3 py-1.5 text-xs font-medium text-white hover:border-white/30"
                >
                  Upload
                </button>
              )}
            </div>

            {settings.customLogoDataUrl && (
              <div className="space-y-2 border-t border-white/[0.08] pt-3">
                <div className="grid grid-cols-4 gap-1.5">
                  {(['tl', 'tr', 'bl', 'br'] as const).map((corner) => (
                    <button
                      key={corner}
                      type="button"
                      onClick={() => onUpdateSettings({ customLogoCorner: corner })}
                      className={`rounded-lg py-1.5 font-mono text-[11px] uppercase ${
                        settings.customLogoCorner === corner
                          ? 'bg-[#8B7CF6] text-white'
                          : 'bg-[#161424] text-[#9E99B8]'
                      }`}
                    >
                      {corner}
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-3 text-xs">
                  <span className="w-14 text-[#9E99B8]">Opacity</span>
                  <input
                    type="range"
                    min={0.15}
                    max={1}
                    step={0.05}
                    value={settings.customLogoOpacity}
                    onChange={(e) =>
                      onUpdateSettings({ customLogoOpacity: parseFloat(e.target.value) })
                    }
                    className="studio-slider flex-1"
                  />
                  <span className="w-10 text-right font-mono tabular-nums text-white">
                    {Math.round(settings.customLogoOpacity * 100)}%
                  </span>
                </label>
              </div>
            )}
          </div>

          <CustomizationSettingsSections
            settings={settings}
            onUpdateSettings={onUpdateSettings}
            layoutSpacing={layoutSpacing}
            onApplyLayoutSpacing={(next) => {
              setLayoutSpacing(saveLayoutSpacing(next));
            }}
            onReloadFromBackup={() => {
              setLayoutSpacing(loadLayoutSpacing());
              onReloadFromBackup?.();
            }}
            onNotify={onNotify}
          />

          {/* Project & Device */}
          <section className="space-y-2.5">
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
              Project & Device
            </h2>
            <div className="space-y-2">
              <button
                type="button"
                onClick={onToggleTouchLayout}
                className="flex w-full items-center justify-between rounded-2xl border border-white/[0.08] bg-[#242136] px-4 py-3.5 text-sm font-medium text-white hover:border-white/25"
              >
                <span className="flex items-center gap-2.5">
                  {isTouchLayout ? (
                    <Smartphone className="h-4 w-4 text-[#34D399]" />
                  ) : (
                    <Monitor className="h-4 w-4 text-[#8B7CF6]" />
                  )}
                  {isTouchLayout ? 'Android Touch Layout' : 'Desktop Studio Layout'}
                </span>
                <span className="text-xs text-[#9E99B8]">Switch</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onBack();
                  onImportProjectJson();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/[0.08] bg-[#242136] px-3 py-3 text-xs font-medium text-white hover:border-white/25"
              >
                <FolderOpen className="h-4 w-4 text-[#8B7CF6]" />
                Open Project JSON
              </button>
            </div>
          </section>

          <p className="text-center text-xs text-[#9E99B8]">
            LumenMap works completely offline and keeps all projects locally on your device.
          </p>
        </div>
      </div>
    </div>
  );
};
