import React from 'react';
import {
  Box,
  Camera,
  ChevronRight,
  Circle,
  Grid3X3,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Minus,
  Move,
  Palette,
  Pencil,
  Pentagon,
  Plus,
  RotateCw,
  Scaling,
  Settings2,
  SlidersHorizontal,
  Spline,
  Square,
  Triangle,
  Waypoints,
  X,
} from 'lucide-react';
import {
  GizmoMode,
  MappedShape,
  ParametricShapeKind,
  ShapeType,
  StudioMode,
  TestPatternMode,
} from '../types/studio';
import {
  buildBuiltInQuickLayoutEntry,
  getQuickLayoutBackground,
  QUICK_RIG_LAYOUTS,
  QuickLayoutEntry,
  QuickRigId,
} from '../data/livePresets';
import { QuickLayoutManagerModal, QuickLayoutMiniPreview } from './QuickLayoutManagerModal';

interface AddShapeSheetProps {
  studioMode: StudioMode;
  isOpen: boolean;
  onToggleAddSheet: () => void;
  onAddShape: (type: ShapeType) => void;
  onAddParametricShape?: (kind: ParametricShapeKind) => void;
  onAddQuickRig?: (rigId: QuickRigId) => void;
  currentShapes?: MappedShape[];
  selectedShapes?: MappedShape[];
  customQuickLayouts?: QuickLayoutEntry[];
  hiddenBuiltInRigs?: string[];
  onSaveCustomQuickLayouts?: (next: QuickLayoutEntry[]) => void;
  onSaveHiddenBuiltInRigs?: (next: string[]) => void;
  onApplyQuickLayout?: (entry: QuickLayoutEntry) => void;
  onNotify?: (msg: string) => void;
  onOpenMappingBackground: () => void;
  onOpenSelectVisual: () => void;
  toolMode: 'move' | 'warp';
  onToggleToolMode: () => void;
  gizmoMode: GizmoMode;
  onChangeGizmoMode: (mode: GizmoMode) => void;
  hasSelectedShape: boolean;
  onOpenInspector: () => void;
  hideDock?: boolean;
  showTestGrid: boolean;
  onToggleTestGrid: () => void;
  testPattern: TestPatternMode;
  onChangeTestPattern: (pattern: TestPatternMode) => void;
  leftHandedMode?: boolean;
  oneHandedMode?: boolean;
  visualsLabel?: string;
  addShapeLabel?: string;
}

const HollowBoxIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="3" y="3" width="18" height="18" rx="1.5" />
    <rect x="7.5" y="7.5" width="9" height="9" rx="0.75" />
    <line x1="3" y1="3" x2="7.5" y2="7.5" />
    <line x1="21" y1="3" x2="16.5" y2="7.5" />
    <line x1="3" y1="21" x2="7.5" y2="16.5" />
    <line x1="21" y1="21" x2="16.5" y2="16.5" />
  </svg>
);

const BoldTextIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M4 7V5h11v2" />
    <path d="M9.5 5v14" />
    <path d="M7 19h5" />
    <path d="M15 11.5v-1h6v1" />
    <path d="M18 10.5V19" />
    <path d="M16.5 19h3" />
  </svg>
);

const BASIC_SHAPES: Array<{
  type: ShapeType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { type: 'square', label: 'Square', icon: Square },
  { type: 'circle', label: 'Circle', icon: Circle },
  { type: 'text', label: 'Text', icon: BoldTextIcon },
  { type: 'outline', label: 'Outline', icon: Spline },
  { type: 'cube', label: 'Cube', icon: Box },
  { type: 'box', label: 'Box', icon: HollowBoxIcon },
];

export const AddShapeSheet: React.FC<AddShapeSheetProps> = ({
  studioMode,
  isOpen,
  onToggleAddSheet,
  onAddShape,
  onAddParametricShape,
  onAddQuickRig,
  currentShapes = [],
  selectedShapes = [],
  customQuickLayouts = [],
  hiddenBuiltInRigs = [],
  onSaveCustomQuickLayouts,
  onSaveHiddenBuiltInRigs,
  onApplyQuickLayout,
  onNotify,
  onOpenMappingBackground,
  onOpenSelectVisual,
  toolMode,
  onToggleToolMode,
  gizmoMode,
  onChangeGizmoMode,
  hasSelectedShape,
  onOpenInspector,
  hideDock = false,
  showTestGrid,
  onToggleTestGrid,
  testPattern,
  onChangeTestPattern,
  leftHandedMode = false,
  oneHandedMode = false,
  visualsLabel,
  addShapeLabel,
}) => {
  const [sheetHeightVh, setSheetHeightVh] = React.useState(56);
  const [isDraggingSheet, setIsDraggingSheet] = React.useState(false);
  const [layoutMgr, setLayoutMgr] = React.useState<{
    open: boolean;
    mode: 'manage' | 'create';
    editId: string | null;
  }>({ open: false, mode: 'manage', editId: null });

  React.useEffect(() => {
    if (!isOpen || studioMode !== 'fit') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onToggleAddSheet();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, studioMode, onToggleAddSheet]);

  const snapSheetHeight = (val: number) => {
    const stops = [36, 56, 88];
    let best = Math.round(Math.max(28, Math.min(92, val)));
    for (const s of stops) {
      if (Math.abs(val - s) <= 5) {
        best = s;
        break;
      }
    }
    return best;
  };

  const handleSheetResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const startY = e.clientY;
    const startVh = sheetHeightVh;
    let latestVh = startVh;
    setIsDraggingSheet(true);
    const onMove = (ev: PointerEvent) => {
      const deltaVh = ((startY - ev.clientY) / Math.max(window.innerHeight, 400)) * 100;
      const rawVh = startVh + deltaVh;
      latestVh = rawVh;
      setSheetHeightVh(Math.round(Math.max(18, Math.min(92, rawVh))));
    };
    const onUp = () => {
      setIsDraggingSheet(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (latestVh < 23) {
        setSheetHeightVh(56);
        onToggleAddSheet();
      } else {
        setSheetHeightVh(snapSheetHeight(latestVh));
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleResizeKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSheetHeightVh((v) => Math.min(92, v + 8));
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSheetHeightVh((v) => Math.max(28, v - 8));
    }
  };

  const patterns: Array<{ id: TestPatternMode; label: string }> = [
    { id: 'none', label: 'Off' },
    { id: 'grid', label: 'Grid' },
    { id: 'crosshair', label: 'Crosshair' },
    { id: 'color_bars', label: 'Color Bars' },
    { id: 'checkerboard', label: 'Checks' },
    { id: 'focus_rings', label: 'Focus' },
  ];

  return (
    <>
      {/* Expandable "Add shape" Vertical Bottom Sheet (Fit mode) */}
      {studioMode === 'fit' && isOpen && (
        <div
          className="fixed inset-0 z-[55] flex flex-col justify-end bg-black/45 touch-manipulation"
          onPointerDown={(e) => {
            (e.currentTarget as HTMLDivElement).dataset.bd = e.target === e.currentTarget ? '1' : '0';
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && (e.currentTarget as HTMLDivElement).dataset.bd === '1') {
              onToggleAddSheet();
            }
            (e.currentTarget as HTMLDivElement).dataset.bd = '0';
          }}
        >
          <aside
            style={{ height: `${sheetHeightVh}vh` }}
            className={`lumen-spring-up relative mx-auto flex w-full max-w-2xl flex-col rounded-t-3xl border-t border-white/15 bg-[#242136] shadow-2xl sm:border-x ${
              isDraggingSheet ? '' : 'transition-[height] duration-150 ease-out'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top swipe-up / swipe-down drag handle (pointer + keyboard accessible) */}
            <div
              tabIndex={0}
              onPointerDown={handleSheetResizeStart}
              onKeyDown={handleResizeKeyDown}
              role="separator"
              aria-orientation="horizontal"
              aria-valuemin={28}
              aria-valuemax={92}
              aria-valuenow={sheetHeightVh}
              aria-label="Drag up or down to resize Add shape panel"
              className="flex shrink-0 cursor-ns-resize touch-none justify-center pt-2.5 pb-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B7CF6]"
            >
              <div className="h-1.5 w-11 rounded-full bg-white/30 transition-colors hover:bg-[#8B7CF6]" />
            </div>

            {/* Header */}
            <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-4 py-2.5">
              <h3 className="text-base font-semibold text-white">Add shape</h3>
              <button
                type="button"
                onClick={onToggleAddSheet}
                aria-label="Close Add shape panel"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-[#9E99B8] touch-manipulation hover:bg-white/5 hover:text-white active:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-3.5 pb-[max(1.5rem,calc(env(safe-area-inset-bottom,0px)+1.25rem))]">
              {/* Basic Shape Grid */}
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {BASIC_SHAPES.map(({ type, label, icon: Icon }) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      onAddShape(type);
                      onToggleAddSheet();
                    }}
                    className="flex min-h-[70px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-white/[0.06] bg-[#302c46] px-2 text-white transition-all hover:border-[#8B7CF6]/70 active:scale-95"
                  >
                    <Icon className="h-5 w-5" />
                    <span className="text-xs font-medium">{label}</span>
                  </button>
                ))}
              </div>

              {/* Parametric Shapes Row */}
              {onAddParametricShape && (
                <div className="mt-3.5">
                  <div className="mb-2 flex items-center justify-between px-0.5">
                    <span className="text-xs font-semibold text-white">More Shapes</span>
                    <span className="text-[11px] text-[#948FB0]">Adjustable geometry</span>
                  </div>
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                    {(
                      [
                        { kind: 'triangle' as ParametricShapeKind, label: 'Triangle', Icon: Triangle },
                        { kind: 'polygon' as ParametricShapeKind, label: 'Polygon', Icon: Pentagon },
                        { kind: 'arch' as ParametricShapeKind, label: 'Arch', Icon: Spline },
                        { kind: 'ring' as ParametricShapeKind, label: 'Ring', Icon: Circle },
                        { kind: 'ribbon' as ParametricShapeKind, label: 'Ribbon', Icon: Minus },
                        { kind: 'grid_panel' as ParametricShapeKind, label: 'Grid Wall', Icon: LayoutGrid },
                        { kind: 'frame' as ParametricShapeKind, label: 'Frame', Icon: Square },
                      ] as const
                    ).map(({ kind, label, Icon }) => (
                      <button
                        key={kind}
                        type="button"
                        onClick={() => {
                          onAddParametricShape(kind);
                          onToggleAddSheet();
                        }}
                        className="flex min-h-[60px] flex-col items-center justify-center gap-1 rounded-2xl border border-white/[0.06] bg-[#1e1b2e] px-1.5 text-[#F1EFFA] transition-all hover:border-[#34D399]/70 active:scale-95"
                      >
                        <Icon className="h-4 w-4 text-[#34D399]" />
                        <span className="truncate text-[10px] font-medium">{label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Rig Layouts (Custom + Built-in) */}
              {(onAddQuickRig || onApplyQuickLayout) && (() => {
                const visibleBuiltIns = QUICK_RIG_LAYOUTS
                  .filter((r) => !hiddenBuiltInRigs.includes(r.id))
                  .map((r) => buildBuiltInQuickLayoutEntry(r.id));
                const allQuickLayouts = [...customQuickLayouts, ...visibleBuiltIns];
                const canManage = Boolean(onSaveCustomQuickLayouts && onSaveHiddenBuiltInRigs);
                return (
                  <div className="mt-3.5">
                    <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
                      <span className="text-xs font-semibold text-white">Quick Layouts</span>
                      {canManage ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setLayoutMgr({ open: true, mode: 'create', editId: null })}
                            className="flex items-center gap-1 rounded-lg border border-[#8B7CF6]/45 bg-[#8B7CF6]/15 px-2 py-1 text-[11px] font-medium text-white hover:bg-[#8B7CF6]/25"
                          >
                            <Plus className="h-3 w-3" />
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setLayoutMgr({ open: true, mode: 'manage', editId: null })}
                            className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#1e1b2e] px-2 py-1 text-[11px] font-medium text-[#d5d0eb] hover:border-white/25 hover:text-white"
                          >
                            <Settings2 className="h-3 w-3" />
                            Manage
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#948FB0]">One-tap rigs</span>
                      )}
                    </div>
                    {allQuickLayouts.length === 0 ? (
                      <button
                        type="button"
                        onClick={() =>
                          canManage && setLayoutMgr({ open: true, mode: 'manage', editId: null })
                        }
                        className="w-full rounded-xl border border-dashed border-white/15 bg-[#1e1b2e]/60 py-3 text-xs text-[#948FB0] hover:border-[#8B7CF6]/50 hover:text-white"
                      >
                        No layouts — tap to create or restore defaults
                      </button>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {allQuickLayouts.map((entry) => (
                          <div
                            key={entry.id}
                            style={{ background: getQuickLayoutBackground(entry) }}
                            className="group relative overflow-hidden rounded-xl border border-white/10 transition-all hover:border-[#8B7CF6]/80 active:scale-[0.98]"
                          >
                            <div className="absolute inset-0 bg-black/38 transition-opacity group-hover:bg-black/26" />
                            <button
                              type="button"
                              onClick={() => {
                                if (onApplyQuickLayout) {
                                  onApplyQuickLayout(entry);
                                } else if (entry.isBuiltIn && onAddQuickRig) {
                                  onAddQuickRig(entry.id.replace(/^builtin_/, '') as QuickRigId);
                                }
                                onToggleAddSheet();
                              }}
                              className="relative z-10 flex w-full flex-col gap-1 p-2 text-left"
                            >
                              <QuickLayoutMiniPreview shapes={entry.shapes} className="h-7 w-full" />
                              <div className="flex items-center justify-between gap-1 pr-5">
                                <span className="truncate text-[11px] font-semibold text-white">
                                  {entry.label}
                                </span>
                              </div>
                            </button>
                            {canManage && (
                              <button
                                type="button"
                                aria-label={`Edit ${entry.label}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setLayoutMgr({ open: true, mode: 'manage', editId: entry.id });
                                }}
                                className="absolute bottom-1.5 right-1.5 z-20 flex h-6 w-6 items-center justify-center rounded-md bg-black/40 text-white/80 hover:bg-black/65 hover:text-white"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* 3 Shape & Alignment Cards */}
              <div className="mt-3 space-y-2 pb-4">
                <button
                  type="button"
                  onClick={() => {
                    onAddShape('png');
                    onToggleAddSheet();
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl border border-white/[0.08] bg-[#1e1b2e] px-3 py-2.5 text-left transition-colors hover:border-white/20 hover:bg-[#2a2640]"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6855D6] text-white">
                    <ImageIcon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-white">Transparent PNG</div>
                    <p className="text-[11px] leading-snug text-[#9E99B8]">
                      Remove an image background automatically or manually.
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#9E99B8]" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onAddShape('depth_map');
                    onToggleAddSheet();
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl border border-white/[0.08] bg-[#1e1b2e] px-3 py-2.5 text-left transition-colors hover:border-white/20 hover:bg-[#2a2640]"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6855D6] text-white">
                    <Layers className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-white">Depth detection</div>
                    <p className="text-[11px] leading-snug text-[#9E99B8]">
                      Turn a photo into a depth surface for animated light.
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#9E99B8]" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onToggleAddSheet();
                    onOpenMappingBackground();
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl border border-white/[0.08] bg-[#1e1b2e] px-3 py-2.5 text-left transition-colors hover:border-white/20 hover:bg-[#2a2640]"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6855D6] text-white">
                    <Camera className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-white">Mapping Background</div>
                    <p className="text-[11px] leading-snug text-[#9E99B8]">
                      Photograph the projection surface for easier alignment.
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#9E99B8]" />
                </button>

                {/* Calibration Test Patterns at bottom of Add Shape sheet */}
                <div className="mt-3 rounded-2xl border border-white/[0.08] bg-[#161424] p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                      <Grid3X3 className="h-3.5 w-3.5 text-[#34D399]" />
                      Calibration Test Patterns
                    </span>
                    {showTestGrid && (
                      <button
                        type="button"
                        onClick={onToggleTestGrid}
                        className="text-[11px] font-medium text-[#34D399] hover:underline"
                      >
                        Clear Grid
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {patterns.map((p) => {
                      const active = testPattern === p.id || (p.id === 'grid' && showTestGrid && testPattern === 'none');
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => onChangeTestPattern(p.id)}
                          className={`rounded-lg border py-1.5 text-[11px] font-medium transition-colors ${
                            active
                              ? 'border-[#34D399]/70 bg-[#34D399]/15 text-[#34D399]'
                              : 'border-white/10 bg-[#242136] text-[#9E99B8] hover:text-white'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Contextual compact toolbar (supports Left-Handed & One-Handed mobile reach) */}
      {!isOpen && !hideDock && (
        <div
          style={{
            bottom: oneHandedMode
              ? 'calc(12px + env(safe-area-inset-bottom, 0px))'
              : 'calc(20px + env(safe-area-inset-bottom, 0px))',
          }}
          className={`pointer-events-auto absolute z-30 flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap sm:overflow-visible ${
            leftHandedMode
              ? 'right-3 left-[76px] justify-end'
              : 'left-3 right-[76px]'
          }`}
        >
          {studioMode === 'fit' && hasSelectedShape && toolMode === 'move' && (
            <div className="pointer-events-auto flex shrink-0 items-center gap-1 rounded-full border border-white/10 bg-[#242136] p-1 shadow-lg">
              {(
                [
                  { mode: 'translate' as GizmoMode, label: 'Move', Icon: Move },
                  { mode: 'rotate' as GizmoMode, label: 'Rotate', Icon: RotateCw },
                  { mode: 'scale' as GizmoMode, label: 'Scale', Icon: Scaling },
                ] as const
              ).map(({ mode, label, Icon }) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onChangeGizmoMode(mode)}
                  className={`flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    gizmoMode === mode
                      ? 'bg-[#6855D6] text-white'
                      : 'text-[#9E99B8] hover:text-white'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              ))}
            </div>
          )}

          {studioMode === 'fit' && (
            <button
              type="button"
              onClick={onToggleToolMode}
              className={`pointer-events-auto flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                toolMode === 'warp'
                  ? 'border-[#8B7CF6] bg-[#6855D6] text-white'
                  : 'border-white/10 bg-[#242136] text-[#F1EFFA] hover:border-white/25'
              }`}
            >
              <Waypoints className="h-3.5 w-3.5" />
              <span>{toolMode === 'warp' ? 'Warp On' : 'Warp'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSelectVisual}
            className="pointer-events-auto flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-[#242136] px-3 text-xs font-medium text-[#F1EFFA] hover:border-[#8B7CF6]/70 whitespace-nowrap"
          >
            <Palette className="h-3.5 w-3.5 text-[#8B7CF6]" />
            <span>{visualsLabel?.trim() || 'Visuals'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenInspector}
            className="pointer-events-auto flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-[#242136] px-3 text-xs font-medium text-[#F1EFFA] hover:border-[#34D399]/60 whitespace-nowrap lg:hidden"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#34D399]" />
            <span>Inspector</span>
          </button>
        </div>
      )}

      {/* Floating Purple "+" FAB (mirrors to bottom-left in Left-Handed mode) */}
      {!hideDock && (
        <button
          type="button"
          onClick={studioMode === 'fit' ? onToggleAddSheet : onOpenSelectVisual}
          title={addShapeLabel?.trim() || (studioMode === 'fit' ? 'Add shape' : 'Add visual')}
          aria-label={addShapeLabel?.trim() || (studioMode === 'fit' ? 'Add shape' : 'Add visual')}
          style={{
            bottom: oneHandedMode
              ? 'calc(12px + env(safe-area-inset-bottom, 0px))'
              : 'calc(20px + env(safe-area-inset-bottom, 0px))',
          }}
          className={`absolute z-30 flex items-center justify-center rounded-full bg-[#6855D6] text-white shadow-xl transition-transform hover:scale-105 hover:bg-[#5B48C4] ${
            oneHandedMode ? 'h-12 w-12' : 'h-14 w-14'
          } ${leftHandedMode ? 'left-4' : 'right-4'}`}
        >
          <Plus className={oneHandedMode ? 'h-6 w-6 stroke-[2.2]' : 'h-7 w-7 stroke-[2.2]'} />
        </button>
      )}

      {onSaveCustomQuickLayouts && onSaveHiddenBuiltInRigs && (
        <QuickLayoutManagerModal
          isOpen={layoutMgr.open}
          initialMode={layoutMgr.mode}
          initialEditId={layoutMgr.editId}
          onClose={() => setLayoutMgr((prev) => ({ ...prev, open: false }))}
          currentShapes={currentShapes}
          selectedShapes={selectedShapes}
          customLayouts={customQuickLayouts}
          hiddenBuiltInIds={hiddenBuiltInRigs}
          onSaveCustomLayouts={onSaveCustomQuickLayouts}
          onSaveHiddenBuiltInIds={onSaveHiddenBuiltInRigs}
          onApplyLayout={(entry) => {
            if (onApplyQuickLayout) {
              onApplyQuickLayout(entry);
            } else if (entry.isBuiltIn && onAddQuickRig) {
              onAddQuickRig(entry.id.replace(/^builtin_/, '') as QuickRigId);
            }
            if (isOpen) onToggleAddSheet();
          }}
          onNotify={onNotify}
        />
      )}
    </>
  );
};
