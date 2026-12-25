import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  Camera,
  ChevronDown,
  Code2,
  Download,
  Folder,
  Home,
  LayoutGrid,
  Link2Off,
  Menu,
  Monitor,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Upload,
  Waves,
  Clock,
} from 'lucide-react';
import {
  MappingStyle,
  OutputViewMode,
  ScenePreset,
  StudioMode,
  StudioSettings,
} from '../types/studio';

interface TopBarProps {
  activeWorkspace: 'studio' | 'godot';
  onChangeWorkspace: (w: 'studio' | 'godot') => void;
  studioMode: StudioMode;
  onToggleStudioMode: () => void;
  outputViewMode: OutputViewMode;
  projectorConnected: boolean;
  scenes: ScenePreset[];
  activeSceneId: string;
  onSelectScene: (id: string) => void;
  onAddScene: () => void;
  onDeleteScene: (id: string) => void;
  settings: StudioSettings;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
  mappingStyle: MappingStyle;
  onCycleMappingStyle: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenConnectProjector: () => void;
  onSaveJson: () => void;
  onLoadJson: () => void;
  onExportGodotZip: () => void;
  onResetScene: () => void;
  onGoHome: () => void;
  onOpenSettings: () => void;
  onOpenLibrary?: () => void;
  onOpenShowDeck?: () => void;
  onOpenReactive?: () => void;
  onOpenTimeline?: () => void;
  onOpenMappingBackground?: () => void;
  onAnyMenuOpenChange?: (open: boolean) => void;
}

const MiniSwitch: React.FC<{ checked: boolean; onToggle: () => void; label: string }> = ({
  checked,
  onToggle,
  label,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={onToggle}
    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
      checked ? 'bg-[#8B7CF6]' : 'bg-[#3c3852]'
    }`}
  >
    <span
      className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
        checked ? 'left-5' : 'left-0.5'
      }`}
    />
  </button>
);

const MAPPING_STYLE_LABELS: Record<MappingStyle, string> = {
  corner_pin: 'Corner Pin',
  grid: 'Grid Snap',
  freeform: 'Freeform',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeWorkspace,
  onChangeWorkspace,
  studioMode,
  onToggleStudioMode,
  projectorConnected,
  scenes,
  activeSceneId,
  onSelectScene,
  onAddScene,
  onDeleteScene,
  settings,
  onUpdateSettings,
  mappingStyle,
  onCycleMappingStyle,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenConnectProjector,
  onSaveJson,
  onLoadJson,
  onExportGodotZip,
  onResetScene,
  onGoHome,
  onOpenSettings,
  onOpenLibrary,
  onOpenShowDeck,
  onOpenReactive,
  onOpenTimeline,
  onOpenMappingBackground,
  onAnyMenuOpenChange,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuWidthPx, setMenuWidthPx] = useState(288);
  const [folderOpen, setFolderOpen] = useState(false);
  const [sceneMenuOpen, setSceneMenuOpen] = useState(false);
  const [confirmDeleteSceneId, setConfirmDeleteSceneId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const folderRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const close = (e: PointerEvent) => {
      const target = e.target as Node;
      if (menuRef.current && !menuRef.current.contains(target)) setMenuOpen(false);
      if (folderRef.current && !folderRef.current.contains(target)) setFolderOpen(false);
      if (sceneRef.current && !sceneRef.current.contains(target)) {
        setSceneMenuOpen(false);
        setConfirmDeleteSceneId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setFolderOpen(false);
        setSceneMenuOpen(false);
        setConfirmDeleteSceneId(null);
      }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const anyMenuOpen = menuOpen || folderOpen || sceneMenuOpen;
  useEffect(() => {
    onAnyMenuOpenChange?.(anyMenuOpen);
  }, [anyMenuOpen, onAnyMenuOpenChange]);

  const activeScene = scenes.find((s) => s.id === activeSceneId) ?? scenes[0];

  return (
    <header
      style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 4px)' }}
      className={`relative z-[60] flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.06] bg-[#161424] px-3 pb-1.5 transition-all sm:px-4 ${
        settings.hideBarsOnScroll ? 'min-h-11' : 'min-h-14'
      }`}
    >
      {/* Left: Hamburger Menu + Folder */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setMenuOpen((v) => !v);
              setFolderOpen(false);
              setSceneMenuOpen(false);
            }}
            aria-label="Menu"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#F1EFFA] transition-colors hover:bg-white/10"
          >
            <Menu className="h-5 w-5" />
          </button>

          {/* Lazy Lighting-inspired Popover Menu */}
          {menuOpen && (
            <div
              style={{ width: `${menuWidthPx}px` }}
              className="absolute left-0 top-12 z-50 max-h-[calc(100dvh-76px)] max-w-[92vw] overflow-y-auto overscroll-contain rounded-2xl border border-white/10 bg-[#242136] p-2.5 shadow-2xl space-y-2 transition-[width] duration-150 ease-out"
            >
              {/* Easy Panel Size Slider */}
              <label className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-[#161424]/70 px-2.5 py-1.5 text-xs">
                <span className="shrink-0 text-[10px] font-medium text-[#d5d0eb]">Panel Size</span>
                <input
                  type="range"
                  min={228}
                  max={360}
                  step={4}
                  value={menuWidthPx}
                  onChange={(e) => setMenuWidthPx(Number(e.target.value))}
                  aria-label="Settings menu panel size"
                  className="studio-slider flex-1"
                />
                <span className="w-8 text-right font-mono text-[10px] tabular-nums text-[#9E99B8]">
                  {Math.round(((menuWidthPx - 228) / (360 - 228)) * 100)}%
                </span>
              </label>
              {/* Projector Live Status Row */}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenConnectProjector();
                }}
                className="flex w-full items-center justify-between rounded-xl border border-white/[0.08] bg-[#1e1b2e] px-3 py-2.5 text-left transition-colors hover:border-white/25"
              >
                <span className="flex items-center gap-2.5 text-xs font-semibold text-white">
                  {projectorConnected ? (
                    <Monitor className="h-4 w-4 text-[#34D399]" />
                  ) : (
                    <Link2Off className="h-4 w-4 text-[#9E99B8]" />
                  )}
                  {projectorConnected ? 'Projector Connected' : 'Projector Not Connected'}
                </span>
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full border transition-colors ${
                    projectorConnected ? 'border-[#34D399]/60' : 'border-[#948FB0]/70'
                  }`}
                >
                  <span
                    className={`h-2.5 w-2.5 rounded-full transition-colors ${
                      projectorConnected ? 'bg-[#34D399] ring-2 ring-[#34D399]/40' : 'bg-[#948FB0]'
                    }`}
                  />
                </span>
              </button>

              {/* Show Border / Snap Corners / Mini-map Thumbnails */}
              <div className="space-y-1 px-1 py-1">
                <div className="flex items-center justify-between py-1.5">
                  <span className="text-xs font-medium text-[#F1EFFA]">Show Border</span>
                  <MiniSwitch
                    checked={settings.showBorder}
                    onToggle={() => onUpdateSettings({ showBorder: !settings.showBorder })}
                    label="Show Border"
                  />
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span className="text-xs font-medium text-[#F1EFFA]">Snap Corners</span>
                  <MiniSwitch
                    checked={settings.snapCorners}
                    onToggle={() => onUpdateSettings({ snapCorners: !settings.snapCorners })}
                    label="Snap Corners"
                  />
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span className="text-xs font-medium text-[#F1EFFA]">Layer Folder Menu</span>
                  <MiniSwitch
                    checked={settings.miniMapThumbnails}
                    onToggle={() =>
                      onUpdateSettings({ miniMapThumbnails: !settings.miniMapThumbnails })
                    }
                    label="Layer Folder Menu"
                  />
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span className="text-xs font-medium text-[#F1EFFA]">Auto-assign New Visuals</span>
                  <MiniSwitch
                    checked={Boolean(settings.autoAssignNewVisuals)}
                    onToggle={() =>
                      onUpdateSettings({ autoAssignNewVisuals: !settings.autoAssignNewVisuals })
                    }
                    label="Auto-assign New Visuals"
                  />
                </div>
              </div>

              {/* Mapping Style */}
              <button
                type="button"
                onClick={onCycleMappingStyle}
                className="flex w-full items-center justify-between rounded-xl bg-[#34304a] px-3.5 py-2.5 text-xs font-medium text-white hover:bg-[#3f3a59]"
              >
                <span className="flex items-center gap-2">
                  <LayoutGrid className="h-4 w-4 text-[#F1EFFA]" />
                  Mapping Style
                </span>
                <span className="text-[11px] text-[#34D399]">
                  {MAPPING_STYLE_LABELS[mappingStyle]}
                </span>
              </button>

              {onOpenMappingBackground && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenMappingBackground();
                  }}
                  className="flex w-full items-center justify-between rounded-xl bg-[#1e1b2e] px-3.5 py-2.5 text-xs font-medium text-white border border-white/[0.06] hover:border-[#8B7CF6]/50"
                >
                  <span className="flex items-center gap-2">
                    <Camera className="h-4 w-4 text-[#8B7CF6]" />
                    Mapping Background
                  </span>
                  <span className="text-[11px] text-[#9E99B8]">Size & Photo</span>
                </button>
              )}

              {/* Compact Undo / Redo + Workspace Switch */}
              <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                <button
                  type="button"
                  disabled={!canUndo}
                  onClick={() => {
                    onUndo();
                    setMenuOpen(false);
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-[#161424] py-2 text-xs font-medium text-[#F1EFFA] disabled:opacity-35"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Undo
                </button>
                <button
                  type="button"
                  disabled={!canRedo}
                  onClick={() => {
                    onRedo();
                    setMenuOpen(false);
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-[#161424] py-2 text-xs font-medium text-[#F1EFFA] disabled:opacity-35"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                  Redo
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {onOpenLibrary && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenLibrary();
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-[#161424] py-2 text-xs font-medium text-[#F1EFFA] hover:bg-white/10"
                  >
                    <Folder className="h-3.5 w-3.5 text-[#8B7CF6]" />
                    Library
                  </button>
                )}
                {onOpenShowDeck && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenShowDeck();
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-[#161424] py-2 text-xs font-medium text-[#F1EFFA] hover:bg-white/10"
                  >
                    <Play className="h-3.5 w-3.5 text-[#34D399]" />
                    Show Deck
                  </button>
                )}
              </div>

              {(onOpenReactive || onOpenTimeline) && (
                <div className="grid grid-cols-2 gap-1.5">
                  {onOpenReactive && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenReactive();
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-xl bg-[#161424] py-2 text-xs font-medium text-[#F1EFFA] hover:bg-white/10"
                    >
                      <Waves className="h-3.5 w-3.5 text-[#8B7CF6]" />
                      Reactive
                    </button>
                  )}
                  {onOpenTimeline && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenTimeline();
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-xl bg-[#161424] py-2 text-xs font-medium text-[#F1EFFA] hover:bg-white/10"
                    >
                      <Clock className="h-3.5 w-3.5 text-[#22D3EE]" />
                      Timeline
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  onChangeWorkspace(activeWorkspace === 'studio' ? 'godot' : 'studio');
                  setMenuOpen(false);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#34D399]/35 bg-[#161424] py-2 text-xs font-medium text-[#34D399] hover:bg-[#34D399]/10"
              >
                <Code2 className="h-3.5 w-3.5" />
                {activeWorkspace === 'studio' ? 'Browse Godot 4.7 Files' : 'Back to Live Stage'}
              </button>

              <div className="border-t border-white/[0.08] pt-2 space-y-1.5">
                {/* Highlighted General Settings button */}
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenSettings();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#6855D6] px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-[#5B48C4]"
                >
                  <SlidersHorizontal className="h-4 w-4" />
                  General Settings
                </button>

                {/* Return Home */}
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onGoHome();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#34304a] px-3.5 py-2.5 text-xs font-medium text-white hover:bg-[#3f3a59]"
                >
                  <Home className="h-4 w-4" />
                  Return Home
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Folder (Save / Open / Export ZIP / Reset) */}
        <div ref={folderRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setFolderOpen((v) => !v);
              setMenuOpen(false);
              setSceneMenuOpen(false);
            }}
            aria-label="Project Folder"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#F1EFFA] transition-colors hover:bg-white/10"
          >
            <Folder className="h-5 w-5" />
          </button>

          {folderOpen && (
            <div className="absolute left-0 top-12 z-50 max-h-[calc(100dvh-76px)] w-56 overflow-y-auto overscroll-contain rounded-2xl border border-white/10 bg-[#242136] p-1.5 shadow-2xl">
              <button
                type="button"
                onClick={() => {
                  setFolderOpen(false);
                  onSaveJson();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-white hover:bg-white/5"
              >
                <Save className="h-3.5 w-3.5 text-[#34D399]" />
                Save Project
              </button>
              <button
                type="button"
                onClick={() => {
                  setFolderOpen(false);
                  onLoadJson();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-white hover:bg-white/5"
              >
                <Upload className="h-3.5 w-3.5 text-[#8B7CF6]" />
                Open Project (.json)
              </button>
              <button
                type="button"
                onClick={() => {
                  setFolderOpen(false);
                  onExportGodotZip();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#34D399] hover:bg-[#34D399]/10"
              >
                <Download className="h-3.5 w-3.5" />
                Export Godot 4.7 (.zip)
              </button>
              <div className="my-1 border-t border-white/[0.08]" />
              <button
                type="button"
                onClick={() => {
                  setFolderOpen(false);
                  onResetScene();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#9E99B8] hover:bg-white/5 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Clear Scene
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Center: Multi-Scene Switcher Pill ("Scene 1") */}
      {activeWorkspace === 'studio' ? (
        <div ref={sceneRef} className="relative">
          <button
            type="button"
            title={activeScene?.name ?? 'Scene 1'}
            onClick={() => {
              setSceneMenuOpen((v) => !v);
              setMenuOpen(false);
              setFolderOpen(false);
            }}
            className="flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-[#242136] px-4 text-xs font-semibold text-white transition-colors hover:border-[#8B7CF6]/70"
          >
            <span className="max-w-[110px] truncate">{activeScene?.name ?? 'Scene 1'}</span>
            <ChevronDown className="h-3.5 w-3.5 text-[#9E99B8]" />
          </button>

          {sceneMenuOpen && (
            <div className="absolute left-1/2 top-11 z-50 max-h-[calc(100dvh-76px)] w-60 -translate-x-1/2 overflow-y-auto overscroll-contain rounded-2xl border border-white/10 bg-[#242136] p-1.5 shadow-2xl">
              <div className="px-2.5 pb-1.5 pt-1 text-[11px] font-medium text-[#948FB0]">
                {scenes.length} scene{scenes.length === 1 ? '' : 's'}
              </div>
              {scenes.map((sc) => {
                const confirming = confirmDeleteSceneId === sc.id;
                return (
                  <div
                    key={sc.id}
                    className="flex items-center justify-between gap-2 rounded-xl hover:bg-white/5"
                  >
                    <button
                      type="button"
                      title={sc.name}
                      onClick={() => {
                        onSelectScene(sc.id);
                        setConfirmDeleteSceneId(null);
                        setSceneMenuOpen(false);
                      }}
                      className={`min-w-0 flex-1 truncate px-3 py-2 text-left text-xs font-medium ${
                        sc.id === activeSceneId ? 'text-[#34D399]' : 'text-white'
                      }`}
                    >
                      {sc.name}
                    </button>
                    {scenes.length > 1 && (
                      confirming ? (
                        <div className="mr-1 flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteScene(sc.id);
                              setConfirmDeleteSceneId(null);
                            }}
                            className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-500"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSceneId(null)}
                            className="rounded-lg border border-white/15 px-2 py-1 text-[11px] text-[#d5d0eb] hover:bg-white/5"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSceneId(sc.id)}
                          aria-label={`Delete ${sc.name}`}
                          className="mr-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#948FB0] hover:bg-white/5 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )
                    )}
                  </div>
                );
              })}
              <div className="my-1 border-t border-white/[0.08]" />
              <button
                type="button"
                onClick={() => {
                  onAddScene();
                  setConfirmDeleteSceneId(null);
                  setSceneMenuOpen(false);
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#6855D6] py-2 text-xs font-semibold text-white hover:bg-[#5B48C4]"
              >
                <Plus className="h-3.5 w-3.5" />
                New Scene
              </button>
            </div>
          )}
        </div>
      ) : (
        <span className="text-xs font-semibold text-[#34D399]">Godot 4.7 Export</span>
      )}

      {/* Right: Live Projector Monitor Status Icon + Clear [Fit | Play] Mode Toggle */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onOpenConnectProjector}
          title={
            projectorConnected
              ? 'Projector connected — click to configure output'
              : 'Projector not connected — click to connect'
          }
          aria-label="Projector Output Status"
          className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
            projectorConnected
              ? 'border-[#34D399]/70 bg-[#34D399]/15 text-[#34D399] shadow-[0_0_10px_rgba(52,211,153,0.25)]'
              : 'border-white/10 bg-[#242136] text-[#9E99B8] hover:border-white/20 hover:text-white'
          }`}
        >
          <Monitor className="h-4 w-4" />
        </button>

        <div
          className="flex h-9 items-center rounded-full border border-white/15 bg-[#242136] p-0.5"
          role="group"
          aria-label="Editor Mode"
        >
          <button
            type="button"
            onClick={() => {
              if (studioMode !== 'fit') onToggleStudioMode();
            }}
            aria-pressed={studioMode === 'fit'}
            className={`flex h-full items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition-colors ${
              studioMode === 'fit'
                ? 'bg-[#6855D6] text-white'
                : 'text-[#9E99B8] hover:text-white'
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            <span>Fit</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (studioMode !== 'play') onToggleStudioMode();
            }}
            aria-pressed={studioMode === 'play'}
            className={`flex h-full items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition-colors ${
              studioMode === 'play'
                ? 'bg-[#6855D6] text-white'
                : 'text-[#9E99B8] hover:text-white'
            }`}
          >
            <Play className="h-3 w-3 fill-current" />
            <span>Play</span>
          </button>
        </div>
      </div>
    </header>
  );
};
