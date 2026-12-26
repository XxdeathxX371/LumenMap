import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { MappedShape } from '../types/studio';
import {
  buildBuiltInQuickLayoutEntry,
  cloneShapesWithFreshIds,
  exportQuickLayoutsJson,
  getQuickLayoutBackground,
  parseImportedQuickLayouts,
  QUICK_LAYOUT_COLORS,
  QUICK_RIG_LAYOUTS,
  QuickLayoutEntry,
} from '../data/livePresets';

export const QuickLayoutMiniPreview: React.FC<{
  shapes: MappedShape[];
  className?: string;
}> = ({ shapes, className = 'h-7 w-full' }) => {
  const rects = useMemo(() => {
    if (!shapes || shapes.length === 0) return [];
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const boxes = shapes.map((s) => {
      const w = Math.max(0.4, Math.abs(s.scale?.x ?? 1));
      const h = Math.max(0.4, Math.abs(s.scale?.y ?? 1));
      const cx = s.position?.x ?? 0;
      const cy = -(s.position?.y ?? 0);
      minX = Math.min(minX, cx - w * 0.5);
      maxX = Math.max(maxX, cx + w * 0.5);
      minY = Math.min(minY, cy - h * 0.5);
      maxY = Math.max(maxY, cy + h * 0.5);
      return { cx, cy, w, h, type: s.type, isMask: Boolean(s.isMask) };
    });
    const spanX = Math.max(1.5, maxX - minX);
    const spanY = Math.max(1.5, maxY - minY);
    const scale = Math.min(84 / spanX, 42 / spanY);
    const midX = (minX + maxX) * 0.5;
    const midY = (minY + maxY) * 0.5;
    return boxes.map((b) => ({
      x: 50 + (b.cx - midX) * scale - (b.w * scale) * 0.5,
      y: 26 + (b.cy - midY) * scale - (b.h * scale) * 0.5,
      w: Math.max(3, b.w * scale),
      h: Math.max(3, b.h * scale),
      isCircle: b.type === 'circle',
      isMask: b.isMask,
    }));
  }, [shapes]);

  return (
    <svg viewBox="0 0 100 52" className={className} aria-hidden="true">
      {rects.map((r, idx) =>
        r.isCircle ? (
          <ellipse
            key={idx}
            cx={r.x + r.w * 0.5}
            cy={r.y + r.h * 0.5}
            rx={r.w * 0.5}
            ry={r.h * 0.5}
            fill={r.isMask ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.28)'}
            stroke="rgba(255,255,255,0.8)"
            strokeWidth={r.isMask ? 1.4 : 1.8}
            strokeDasharray={r.isMask ? '3 2' : undefined}
          />
        ) : (
          <rect
            key={idx}
            x={r.x}
            y={r.y}
            width={r.w}
            height={r.h}
            rx={2}
            fill={r.isMask ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.28)'}
            stroke="rgba(255,255,255,0.8)"
            strokeWidth={r.isMask ? 1.4 : 1.8}
            strokeDasharray={r.isMask ? '3 2' : undefined}
          />
        ),
      )}
    </svg>
  );
};

function downloadJsonFile(filename: string, jsonText: string) {
  const blob = new Blob([jsonText], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface QuickLayoutManagerModalProps {
  isOpen: boolean;
  initialMode?: 'manage' | 'create';
  initialEditId?: string | null;
  onClose: () => void;
  currentShapes: MappedShape[];
  selectedShapes: MappedShape[];
  customLayouts: QuickLayoutEntry[];
  hiddenBuiltInIds: string[];
  onSaveCustomLayouts: (next: QuickLayoutEntry[]) => void;
  onSaveHiddenBuiltInIds: (next: string[]) => void;
  onApplyLayout: (entry: QuickLayoutEntry) => void;
  onNotify?: (msg: string) => void;
}

export const QuickLayoutManagerModal: React.FC<QuickLayoutManagerModalProps> = ({
  isOpen,
  initialMode = 'manage',
  initialEditId = null,
  onClose,
  currentShapes,
  selectedShapes,
  customLayouts,
  hiddenBuiltInIds,
  onSaveCustomLayouts,
  onSaveHiddenBuiltInIds,
  onApplyLayout,
  onNotify,
}) => {
  const [editingId, setEditingId] = useState<string | null>(initialEditId);
  const [isCreating, setIsCreating] = useState<boolean>(initialMode === 'create' && !initialEditId);
  const [nameDraft, setNameDraft] = useState('');
  const [bgColor, setBgColor] = useState('#8B7CF6');
  const [useGradient, setUseGradient] = useState(true);
  const [bgColorEnd, setBgColorEnd] = useState('#22D3EE');
  const [sourceMode, setSourceMode] = useState<'all' | 'selected'>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const builtInEntries = useMemo(
    () =>
      QUICK_RIG_LAYOUTS.filter((r) => !hiddenBuiltInIds.includes(r.id)).map((r) =>
        buildBuiltInQuickLayoutEntry(r.id),
      ),
    [hiddenBuiltInIds],
  );

  // Sync initial open intent
  React.useEffect(() => {
    if (!isOpen) return;
    setConfirmDeleteId(null);
    setSearch('');
    if (initialEditId) {
      const target =
        customLayouts.find((l) => l.id === initialEditId) ??
        builtInEntries.find((l) => l.id === initialEditId);
      if (target) {
        setEditingId(target.isBuiltIn ? null : target.id);
        setIsCreating(Boolean(target.isBuiltIn));
        setNameDraft(target.isBuiltIn ? `${target.label} Copy` : target.label);
        setBgColor(target.bgColor);
        setUseGradient(Boolean(target.bgColorEnd && target.bgColorEnd !== target.bgColor));
        setBgColorEnd(target.bgColorEnd ?? '#22D3EE');
        setSourceMode('all');
        return;
      }
    }
    if (initialMode === 'create') {
      setIsCreating(true);
      setEditingId(null);
      setNameDraft('');
      setBgColor('#8B7CF6');
      setUseGradient(true);
      setBgColorEnd('#22D3EE');
      setSourceMode(selectedShapes.length > 0 && selectedShapes.length < currentShapes.length ? 'selected' : 'all');
    } else {
      setIsCreating(false);
      setEditingId(null);
    }
  }, [isOpen, initialMode, initialEditId]);

  if (!isOpen) return null;

  const allVisible = [...customLayouts, ...builtInEntries];
  const filtered = search.trim()
    ? allVisible.filter((l) => l.label.toLowerCase().includes(search.trim().toLowerCase()))
    : allVisible;

  const editingEntry = editingId ? customLayouts.find((l) => l.id === editingId) ?? null : null;
  const activeSourceShapes =
    sourceMode === 'selected' && selectedShapes.length > 0 ? selectedShapes : currentShapes;
  const previewShapes = editingEntry ? editingEntry.shapes : activeSourceShapes;

  const openCreate = () => {
    setEditingId(null);
    setIsCreating(true);
    setNameDraft('');
    setBgColor('#8B7CF6');
    setUseGradient(true);
    setBgColorEnd('#22D3EE');
    setSourceMode(selectedShapes.length > 0 && selectedShapes.length < currentShapes.length ? 'selected' : 'all');
  };

  const openEdit = (entry: QuickLayoutEntry) => {
    if (entry.isBuiltIn) {
      // Built-in rigs duplicate into an editable custom copy
      const now = Date.now();
      const copy: QuickLayoutEntry = {
        id: `ql_${now}_${Math.random().toString(36).slice(2, 6)}`,
        label: `${entry.label} Copy`,
        bgColor: entry.bgColor,
        bgColorEnd: entry.bgColorEnd,
        shapes: cloneShapesWithFreshIds(entry.shapes, now),
        createdAt: now,
        updatedAt: now,
      };
      onSaveCustomLayouts([copy, ...customLayouts]);
      setEditingId(copy.id);
      setIsCreating(false);
      setNameDraft(copy.label);
      setBgColor(copy.bgColor);
      setUseGradient(Boolean(copy.bgColorEnd && copy.bgColorEnd !== copy.bgColor));
      setBgColorEnd(copy.bgColorEnd ?? '#22D3EE');
      onNotify?.('Duplicated');
      return;
    }
    setIsCreating(false);
    setEditingId(entry.id);
    setNameDraft(entry.label);
    setBgColor(entry.bgColor);
    setUseGradient(Boolean(entry.bgColorEnd && entry.bgColorEnd !== entry.bgColor));
    setBgColorEnd(entry.bgColorEnd ?? '#22D3EE');
  };

  const handleSaveForm = () => {
    const cleanName = nameDraft.trim() || `Layout ${customLayouts.length + 1}`;
    const now = Date.now();
    const endColor = useGradient && bgColorEnd !== bgColor ? bgColorEnd : undefined;

    if (editingEntry) {
      const next = customLayouts.map((l) =>
        l.id === editingEntry.id
          ? { ...l, label: cleanName, bgColor, bgColorEnd: endColor, updatedAt: now }
          : l,
      );
      onSaveCustomLayouts(next);
      setEditingId(null);
      onNotify?.('Updated');
      return;
    }

    if (activeSourceShapes.length === 0) {
      onNotify?.('Add shapes first');
      return;
    }

    const entry: QuickLayoutEntry = {
      id: `ql_${now}_${Math.random().toString(36).slice(2, 6)}`,
      label: cleanName,
      bgColor,
      bgColorEnd: endColor,
      shapes: cloneShapesWithFreshIds(activeSourceShapes, now),
      createdAt: now,
      updatedAt: now,
    };
    onSaveCustomLayouts([entry, ...customLayouts]);
    setIsCreating(false);
    setNameDraft('');
    onNotify?.('Saved layout');
  };

  const handleUpdateShapesFromScene = () => {
    if (!editingEntry) return;
    if (currentShapes.length === 0) {
      onNotify?.('Scene empty');
      return;
    }
    const now = Date.now();
    const next = customLayouts.map((l) =>
      l.id === editingEntry.id
        ? { ...l, shapes: cloneShapesWithFreshIds(currentShapes, now), updatedAt: now }
        : l,
    );
    onSaveCustomLayouts(next);
    onNotify?.('Shapes updated');
  };

  const handleDuplicate = (entry: QuickLayoutEntry) => {
    const now = Date.now();
    const copy: QuickLayoutEntry = {
      id: `ql_${now}_${Math.random().toString(36).slice(2, 6)}`,
      label: `${entry.label} Copy`,
      bgColor: entry.bgColor,
      bgColorEnd: entry.bgColorEnd,
      shapes: cloneShapesWithFreshIds(entry.shapes, now),
      createdAt: now,
      updatedAt: now,
    };
    if (entry.isBuiltIn) {
      onSaveCustomLayouts([copy, ...customLayouts]);
    } else {
      const idx = customLayouts.findIndex((l) => l.id === entry.id);
      const next = [...customLayouts];
      next.splice(idx + 1, 0, copy);
      onSaveCustomLayouts(next);
    }
    onNotify?.('Duplicated');
  };

  const handleDelete = (entry: QuickLayoutEntry) => {
    if (entry.isBuiltIn) {
      const rigId = entry.id.replace(/^builtin_/, '');
      if (!hiddenBuiltInIds.includes(rigId)) {
        onSaveHiddenBuiltInIds([...hiddenBuiltInIds, rigId]);
      }
      setConfirmDeleteId(null);
      onNotify?.('Deleted');
      return;
    }
    onSaveCustomLayouts(customLayouts.filter((l) => l.id !== entry.id));
    if (editingId === entry.id) setEditingId(null);
    setConfirmDeleteId(null);
    onNotify?.('Deleted');
  };

  const handleMove = (id: string, dir: -1 | 1) => {
    const idx = customLayouts.findIndex((l) => l.id === id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= customLayouts.length) return;
    const next = [...customLayouts];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    onSaveCustomLayouts(next);
  };

  const handleExportOne = (entry: QuickLayoutEntry) => {
    const slug = entry.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'layout';
    downloadJsonFile(`lumenmap-${slug}.json`, exportQuickLayoutsJson([entry]));
    onNotify?.('Exported');
  };

  const handleExportAll = () => {
    const list = customLayouts.length > 0 ? customLayouts : builtInEntries;
    if (list.length === 0) {
      onNotify?.('Nothing to export');
      return;
    }
    downloadJsonFile('lumenmap-quick-layouts.json', exportQuickLayoutsJson(list));
    onNotify?.('Exported');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseImportedQuickLayouts(text);
      if (imported.length === 0) {
        onNotify?.('Invalid file');
        return;
      }
      onSaveCustomLayouts([...imported, ...customLayouts]);
      onNotify?.(`Imported ${imported.length}`);
    } catch {
      onNotify?.('Import failed');
    }
  };

  const handleRestoreDefaults = () => {
    onSaveHiddenBuiltInIds([]);
    onNotify?.('Restored');
  };

  const showForm = isCreating || Boolean(editingEntry);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/65 p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="lumen-spring-pop flex max-h-[88dvh] w-full max-w-lg flex-col rounded-t-3xl border border-white/15 bg-[#242136] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Hidden file input for Import */}
        <input
          ref={importInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImportFile}
          className="hidden"
        />

        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-3">
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold text-white">
              {showForm ? (editingEntry ? 'Edit Layout' : 'New Quick Layout') : 'Quick Layouts'}
            </h3>
            <p className="text-[11px] text-[#A8A3C4]">
              {showForm
                ? `${previewShapes.length} shape${previewShapes.length === 1 ? '' : 's'}`
                : `${customLayouts.length} custom · ${builtInEntries.length} built-in`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick layouts manager"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#9E99B8] hover:bg-white/5 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-3">
          {showForm ? (
            <div className="space-y-3.5">
              {/* Live Card Preview */}
              <div
                className="relative overflow-hidden rounded-2xl border border-white/15 p-3.5 shadow-inner"
                style={{ background: getQuickLayoutBackground({ bgColor, bgColorEnd: useGradient ? bgColorEnd : undefined }) }}
              >
                <div className="absolute inset-0 bg-black/28" />
                <div className="relative z-10 flex items-center gap-3">
                  <div className="w-24 shrink-0 rounded-xl bg-black/25 p-1.5 backdrop-blur-xs">
                    <QuickLayoutMiniPreview shapes={previewShapes} className="h-10 w-full" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-white">
                      {nameDraft.trim() || 'Untitled Layout'}
                    </div>
                    <div className="text-[11px] text-white/80">
                      {previewShapes.length} shape{previewShapes.length === 1 ? '' : 's'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Name */}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#d5d0eb]">Name</label>
                <input
                  type="text"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  maxLength={48}
                  placeholder="e.g. Main Stage Rig"
                  autoFocus
                  className="w-full rounded-xl border border-white/15 bg-[#161424] px-3 py-2.5 text-sm text-white placeholder-[#A8A3C4] focus:border-[#8B7CF6] focus:outline-none"
                />
              </div>

              {/* Source selector (create only) */}
              {!editingEntry && selectedShapes.length > 0 && selectedShapes.length < currentShapes.length && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#d5d0eb]">Capture shapes</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setSourceMode('all')}
                      className={`rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                        sourceMode === 'all'
                          ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                          : 'border-white/10 bg-[#161424] text-[#9E99B8] hover:text-white'
                      }`}
                    >
                      All ({currentShapes.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSourceMode('selected')}
                      className={`rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                        sourceMode === 'selected'
                          ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                          : 'border-white/10 bg-[#161424] text-[#9E99B8] hover:text-white'
                      }`}
                    >
                      Selected ({selectedShapes.length})
                    </button>
                  </div>
                </div>
              )}

              {/* Background Color */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-[#d5d0eb]">Background color</label>
                  <button
                    type="button"
                    onClick={() => setUseGradient((v) => !v)}
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                      useGradient
                        ? 'border-[#8B7CF6]/70 bg-[#8B7CF6]/20 text-white'
                        : 'border-white/10 bg-[#161424] text-[#9E99B8]'
                    }`}
                  >
                    {useGradient ? 'Gradient On' : 'Solid Color'}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {QUICK_LAYOUT_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Color ${hex}`}
                      onClick={() => setBgColor(hex)}
                      style={{ backgroundColor: hex }}
                      className={`h-7 w-7 rounded-full border-2 transition-transform hover:scale-110 ${
                        bgColor.toLowerCase() === hex.toLowerCase()
                          ? 'border-white scale-110'
                          : 'border-white/15'
                      }`}
                    />
                  ))}
                  <label
                    className="flex h-7 items-center gap-1.5 rounded-full border border-white/15 bg-[#161424] px-2 text-[10px] font-mono text-[#d5d0eb] cursor-pointer"
                    title="Custom start color"
                  >
                    <input
                      type="color"
                      value={bgColor}
                      onChange={(e) => setBgColor(e.target.value)}
                      className="h-4 w-4 cursor-pointer rounded-full border-0 bg-transparent p-0"
                    />
                    <span>{bgColor.toUpperCase()}</span>
                  </label>
                </div>

                {useGradient && (
                  <div className="mt-2 flex items-center gap-2">
                    <span className="text-[11px] text-[#A8A3C4]">Fade to</span>
                    <label className="flex h-7 items-center gap-1.5 rounded-full border border-white/15 bg-[#161424] px-2 text-[10px] font-mono text-[#d5d0eb] cursor-pointer">
                      <input
                        type="color"
                        value={bgColorEnd}
                        onChange={(e) => setBgColorEnd(e.target.value)}
                        className="h-4 w-4 cursor-pointer rounded-full border-0 bg-transparent p-0"
                      />
                      <span>{bgColorEnd.toUpperCase()}</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      {['#22D3EE', '#8B7CF6', '#EC4899', '#161424'].map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setBgColorEnd(hex)}
                          style={{ backgroundColor: hex }}
                          className={`h-5 w-5 rounded-full border ${
                            bgColorEnd.toLowerCase() === hex.toLowerCase()
                              ? 'border-white'
                              : 'border-white/20'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Replace shapes with current scene when editing */}
              {editingEntry && (
                <button
                  type="button"
                  onClick={handleUpdateShapesFromScene}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#161424] px-3 py-2 text-xs font-medium text-[#d5d0eb] hover:border-[#8B7CF6]/60 hover:text-white"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-[#34D399]" />
                  Replace shapes with current scene ({currentShapes.length})
                </button>
              )}

              {/* Form actions */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setIsCreating(false);
                  }}
                  className="flex-1 rounded-xl border border-white/10 bg-[#161424] py-2.5 text-xs font-medium text-[#9E99B8] hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveForm}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#6855D6] py-2.5 text-xs font-semibold text-white hover:bg-[#5B48C4]"
                >
                  <Check className="h-4 w-4" />
                  {editingEntry ? 'Save Changes' : 'Save Layout'}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Bulk Action Row */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openCreate}
                  className="flex flex-1 min-w-[110px] items-center justify-center gap-1.5 rounded-xl bg-[#6855D6] px-3 py-2 text-xs font-semibold text-white hover:bg-[#5B48C4]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Save Current
                </button>
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#161424] px-3 py-2 text-xs font-medium text-[#d5d0eb] hover:border-[#8B7CF6]/60 hover:text-white"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Import
                </button>
                <button
                  type="button"
                  onClick={handleExportAll}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#161424] px-3 py-2 text-xs font-medium text-[#d5d0eb] hover:border-[#8B7CF6]/60 hover:text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export All
                </button>
              </div>

              {hiddenBuiltInIds.length > 0 && (
                <button
                  type="button"
                  onClick={handleRestoreDefaults}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#34D399]/35 bg-[#34D399]/10 py-1.5 text-[11px] font-medium text-[#34D399] hover:bg-[#34D399]/15"
                >
                  <RotateCcw className="h-3 w-3" />
                  Restore {hiddenBuiltInIds.length} hidden default{hiddenBuiltInIds.length === 1 ? '' : 's'}
                </button>
              )}

              {allVisible.length > 5 && (
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A8A3C4]" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search layouts..."
                    className="w-full rounded-xl border border-white/10 bg-[#161424] py-2 pl-8 pr-3 text-xs text-white placeholder-[#A8A3C4] focus:border-[#8B7CF6] focus:outline-none"
                  />
                </div>
              )}

              {/* Layout List */}
              {filtered.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/10 bg-[#161424]/50 py-8 text-center text-xs text-[#A8A3C4]">
                  No layouts found
                </div>
              ) : (
                <div className="space-y-2">
                  {filtered.map((entry) => {
                    const customIdx = customLayouts.findIndex((l) => l.id === entry.id);
                    const isCustom = !entry.isBuiltIn;
                    const confirming = confirmDeleteId === entry.id;
                    return (
                      <div
                        key={entry.id}
                        className="flex items-center gap-2.5 rounded-2xl border border-white/[0.08] bg-[#1b1829] p-2"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onApplyLayout(entry);
                            onClose();
                          }}
                          style={{ background: getQuickLayoutBackground(entry) }}
                          title={`Add ${entry.label}`}
                          className="relative h-12 w-16 shrink-0 overflow-hidden rounded-xl border border-white/15 p-1 transition-transform active:scale-95"
                        >
                          <div className="absolute inset-0 bg-black/25" />
                          <QuickLayoutMiniPreview shapes={entry.shapes} className="relative z-10 h-full w-full" />
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            onApplyLayout(entry);
                            onClose();
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="truncate text-xs font-semibold text-white">{entry.label}</div>
                          <div className="text-[11px] text-[#A8A3C4]">
                            {entry.shapes.length} shape{entry.shapes.length === 1 ? '' : 's'} ·{' '}
                            {isCustom ? 'Custom' : 'Built-in'}
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-0.5">
                          {isCustom && (
                            <>
                              <button
                                type="button"
                                disabled={customIdx <= 0}
                                onClick={() => handleMove(entry.id, -1)}
                                aria-label={`Move ${entry.label} up`}
                                className="flex h-8 w-7 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/5 hover:text-white disabled:opacity-25"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={customIdx < 0 || customIdx >= customLayouts.length - 1}
                                onClick={() => handleMove(entry.id, 1)}
                                aria-label={`Move ${entry.label} down`}
                                className="flex h-8 w-7 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/5 hover:text-white disabled:opacity-25"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => openEdit(entry)}
                            aria-label={`Edit ${entry.label}`}
                            title={isCustom ? 'Edit' : 'Customize copy'}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/5 hover:text-white"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicate(entry)}
                            aria-label={`Duplicate ${entry.label}`}
                            title="Duplicate"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/5 hover:text-white"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportOne(entry)}
                            aria-label={`Export ${entry.label}`}
                            title="Export JSON"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/5 hover:text-white"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          {confirming ? (
                            <button
                              type="button"
                              onClick={() => handleDelete(entry)}
                              className="rounded-lg bg-rose-500 px-2 py-1 text-[10px] font-semibold text-white hover:bg-rose-400"
                            >
                              Delete
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(entry.id)}
                              aria-label={`Delete ${entry.label}`}
                              title="Delete"
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-400/80 hover:bg-rose-500/15 hover:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
