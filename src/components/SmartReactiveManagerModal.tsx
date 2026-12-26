import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Disc3,
  Download,
  Flame,
  Music,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Upload,
  Waves,
  X,
  Zap,
} from 'lucide-react';
import {
  AudioFrequencyBand,
  AudioReactiveSettings,
  EffectPreset,
  EffectSettings,
  VISUAL_CATALOG,
} from '../types/studio';
import {
  exportSmartRecipesJson,
  getSmartRecipeGradient,
  getSmartRecipeIconId,
  parseImportedSmartRecipes,
  QUICK_LAYOUT_COLORS,
  SMART_REACTIVE_RECIPES,
  SmartReactiveRecipe,
  SmartRecipeIconId,
} from '../data/livePresets';

const ICON_OPTIONS: Array<{
  id: SmartRecipeIconId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'disc', label: 'Bass', Icon: Disc3 },
  { id: 'zap', label: 'Strobe', Icon: Zap },
  { id: 'sparkles', label: 'Glow', Icon: Sparkles },
  { id: 'waves', label: 'Wave', Icon: Waves },
  { id: 'activity', label: 'Pulse', Icon: Activity },
  { id: 'flame', label: 'Drop', Icon: Flame },
  { id: 'sun', label: 'Bright', Icon: Sun },
  { id: 'music', label: 'Audio', Icon: Music },
];

export const SmartRecipeIcon: React.FC<{
  id: SmartRecipeIconId;
  className?: string;
}> = ({ id, className = 'h-3.5 w-3.5' }) => {
  const entry = ICON_OPTIONS.find((i) => i.id === id) ?? ICON_OPTIONS[7];
  const Icon = entry.Icon;
  return <Icon className={className} />;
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

interface SmartReactiveManagerModalProps {
  isOpen: boolean;
  initialMode?: 'manage' | 'create';
  initialEditId?: string | null;
  onClose: () => void;
  currentEffect?: EffectSettings | null;
  currentAudioSettings?: AudioReactiveSettings | null;
  customRecipes: SmartReactiveRecipe[];
  hiddenBuiltInIds: string[];
  pinnedIds: string[];
  onSaveCustomRecipes: (next: SmartReactiveRecipe[]) => void;
  onSaveHiddenBuiltInIds: (next: string[]) => void;
  onSavePinnedIds: (next: string[]) => void;
  onApplyRecipe: (recipe: SmartReactiveRecipe) => void;
  onNotify?: (msg: string) => void;
}

export const SmartReactiveManagerModal: React.FC<SmartReactiveManagerModalProps> = ({
  isOpen,
  initialMode = 'manage',
  initialEditId = null,
  onClose,
  currentEffect,
  currentAudioSettings,
  customRecipes,
  hiddenBuiltInIds,
  pinnedIds,
  onSaveCustomRecipes,
  onSaveHiddenBuiltInIds,
  onSavePinnedIds,
  onApplyRecipe,
  onNotify,
}) => {
  const [editingId, setEditingId] = useState<string | null>(initialEditId);
  const [isCreating, setIsCreating] = useState<boolean>(initialMode === 'create' && !initialEditId);
  const [nameDraft, setNameDraft] = useState('');
  const [tagDraft, setTagDraft] = useState('');
  const [iconDraft, setIconDraft] = useState<SmartRecipeIconId>('disc');
  const [presetDraft, setPresetDraft] = useState<EffectPreset>('audio_radial');
  const [colorDraft, setColorDraft] = useState('#8B7CF6');
  const [secondaryColorDraft, setSecondaryColorDraft] = useState('#38BDF8');
  const [speedDraft, setSpeedDraft] = useState(1.1);
  const [intensityDraft, setIntensityDraft] = useState(1.3);
  const [sensitivityDraft, setSensitivityDraft] = useState(1.6);
  const [reactIntensity, setReactIntensity] = useState(true);
  const [reactSpeed, setReactSpeed] = useState(false);
  const [reactScale, setReactScale] = useState(true);
  const [idleMode, setIdleMode] = useState<'preview' | 'flat'>('preview');
  const [audioBandDraft, setAudioBandDraft] = useState<AudioFrequencyBand>('full');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const builtInRecipes = useMemo(
    () =>
      SMART_REACTIVE_RECIPES.filter((r) => !hiddenBuiltInIds.includes(r.id)).map((r) => ({
        ...r,
        isBuiltIn: true,
        icon: getSmartRecipeIconId(r),
      })),
    [hiddenBuiltInIds],
  );

  const loadDraftFromRecipe = (recipe: SmartReactiveRecipe, asCopy = false) => {
    setNameDraft(asCopy ? `${recipe.name} Copy` : recipe.name);
    setTagDraft(recipe.tag);
    setIconDraft(getSmartRecipeIconId(recipe));
    setPresetDraft(recipe.preset);
    setColorDraft(recipe.color);
    setSecondaryColorDraft(recipe.secondaryColor);
    setSpeedDraft(recipe.speed);
    setIntensityDraft(recipe.intensity);
    setSensitivityDraft(recipe.audioPatch.sensitivity ?? 1.5);
    setReactIntensity(recipe.audioPatch.reactIntensity ?? true);
    setReactSpeed(recipe.audioPatch.reactSpeed ?? false);
    setReactScale(recipe.audioPatch.reactScale ?? false);
    setIdleMode(recipe.audioPatch.idleMode === 'flat' ? 'flat' : 'preview');
    setAudioBandDraft(recipe.audioBand ?? recipe.audioPatch.audioBand ?? 'full');
  };

  const loadDraftFromCurrent = () => {
    setPresetDraft(currentEffect?.preset ?? 'audio_radial');
    setColorDraft(currentEffect?.color ?? '#8B7CF6');
    setSecondaryColorDraft(currentEffect?.secondaryColor ?? '#38BDF8');
    setSpeedDraft(currentEffect?.speed ?? 1.1);
    setIntensityDraft(currentEffect?.intensity ?? 1.3);
    setSensitivityDraft(currentAudioSettings?.sensitivity ?? 1.6);
    setReactIntensity(currentAudioSettings?.reactIntensity ?? true);
    setReactSpeed(currentAudioSettings?.reactSpeed ?? false);
    setReactScale(currentAudioSettings?.reactScale ?? true);
    setIdleMode(currentAudioSettings?.idleMode === 'flat' ? 'flat' : 'preview');
    setAudioBandDraft(currentAudioSettings?.audioBand ?? 'full');
  };

  React.useEffect(() => {
    if (!isOpen) return;
    setConfirmDeleteId(null);
    setSearch('');
    if (initialEditId) {
      const target =
        customRecipes.find((r) => r.id === initialEditId) ??
        builtInRecipes.find((r) => r.id === initialEditId);
      if (target) {
        setEditingId(target.isBuiltIn ? null : target.id);
        setIsCreating(Boolean(target.isBuiltIn));
        loadDraftFromRecipe(target, Boolean(target.isBuiltIn));
        return;
      }
    }
    if (initialMode === 'create') {
      setIsCreating(true);
      setEditingId(null);
      setNameDraft('');
      setTagDraft('Custom');
      setIconDraft('disc');
      loadDraftFromCurrent();
    } else {
      setIsCreating(false);
      setEditingId(null);
    }
  }, [isOpen, initialMode, initialEditId]);

  if (!isOpen) return null;

  const allCombined = [...customRecipes, ...builtInRecipes].sort((a, b) => {
    const ap = pinnedIds.includes(a.id) ? 0 : 1;
    const bp = pinnedIds.includes(b.id) ? 0 : 1;
    return ap - bp;
  });
  const filtered = search.trim()
    ? allCombined.filter(
        (r) =>
          r.name.toLowerCase().includes(search.trim().toLowerCase()) ||
          r.tag.toLowerCase().includes(search.trim().toLowerCase()),
      )
    : allCombined;

  const editingEntry = editingId ? customRecipes.find((r) => r.id === editingId) ?? null : null;
  const showForm = isCreating || Boolean(editingEntry);

  const buildDraftRecipe = (id: string): SmartReactiveRecipe => ({
    id,
    name: nameDraft.trim() || `Reactive ${customRecipes.length + 1}`,
    tag: tagDraft.trim() || 'Custom',
    preset: presetDraft,
    color: colorDraft,
    secondaryColor: secondaryColorDraft,
    speed: +speedDraft.toFixed(2),
    intensity: +intensityDraft.toFixed(2),
    icon: iconDraft,
    gradient: getSmartRecipeGradient({ color: colorDraft, secondaryColor: secondaryColorDraft }),
    audioBand: audioBandDraft,
    audioPatch: {
      enabled: true,
      sensitivity: +sensitivityDraft.toFixed(2),
      reactIntensity,
      reactSpeed,
      reactScale,
      idleMode,
      audioBand: audioBandDraft,
    },
  });

  const handleOpenCreate = () => {
    setEditingId(null);
    setIsCreating(true);
    setNameDraft('');
    setTagDraft('Custom');
    setIconDraft('disc');
    loadDraftFromCurrent();
  };

  const handleOpenEdit = (recipe: SmartReactiveRecipe) => {
    if (recipe.isBuiltIn) {
      const now = Date.now();
      const copy: SmartReactiveRecipe = {
        ...recipe,
        isBuiltIn: undefined,
        id: `sr_${now}_${Math.random().toString(36).slice(2, 6)}`,
        name: `${recipe.name} Copy`,
      };
      onSaveCustomRecipes([copy, ...customRecipes]);
      setEditingId(copy.id);
      setIsCreating(false);
      loadDraftFromRecipe(copy, false);
      onNotify?.('Duplicated');
      return;
    }
    setIsCreating(false);
    setEditingId(recipe.id);
    loadDraftFromRecipe(recipe, false);
  };

  const handleSaveForm = () => {
    if (editingEntry) {
      const updated = buildDraftRecipe(editingEntry.id);
      onSaveCustomRecipes(customRecipes.map((r) => (r.id === editingEntry.id ? updated : r)));
      setEditingId(null);
      onNotify?.('Updated');
      return;
    }
    const created = buildDraftRecipe(`sr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
    onSaveCustomRecipes([created, ...customRecipes]);
    setIsCreating(false);
    setNameDraft('');
    onNotify?.('Saved recipe');
  };

  const handleDuplicate = (recipe: SmartReactiveRecipe) => {
    const copy: SmartReactiveRecipe = {
      ...recipe,
      isBuiltIn: undefined,
      id: `sr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${recipe.name} Copy`,
      audioPatch: { ...recipe.audioPatch },
    };
    if (recipe.isBuiltIn) {
      onSaveCustomRecipes([copy, ...customRecipes]);
    } else {
      const idx = customRecipes.findIndex((r) => r.id === recipe.id);
      const next = [...customRecipes];
      next.splice(idx + 1, 0, copy);
      onSaveCustomRecipes(next);
    }
    onNotify?.('Duplicated');
  };

  const handleDelete = (recipe: SmartReactiveRecipe) => {
    if (recipe.isBuiltIn) {
      if (!hiddenBuiltInIds.includes(recipe.id)) {
        onSaveHiddenBuiltInIds([...hiddenBuiltInIds, recipe.id]);
      }
      setConfirmDeleteId(null);
      onNotify?.('Deleted');
      return;
    }
    onSaveCustomRecipes(customRecipes.filter((r) => r.id !== recipe.id));
    if (pinnedIds.includes(recipe.id)) {
      onSavePinnedIds(pinnedIds.filter((id) => id !== recipe.id));
    }
    if (editingId === recipe.id) setEditingId(null);
    setConfirmDeleteId(null);
    onNotify?.('Deleted');
  };

  const handleTogglePin = (id: string) => {
    const next = pinnedIds.includes(id) ? pinnedIds.filter((x) => x !== id) : [id, ...pinnedIds];
    onSavePinnedIds(next);
  };

  const handleMove = (id: string, dir: -1 | 1) => {
    const idx = customRecipes.findIndex((r) => r.id === id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= customRecipes.length) return;
    const next = [...customRecipes];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    onSaveCustomRecipes(next);
  };

  const handleExportOne = (recipe: SmartReactiveRecipe) => {
    const slug = recipe.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'recipe';
    downloadJsonFile(`lumenmap-reactive-${slug}.json`, exportSmartRecipesJson([recipe]));
    onNotify?.('Exported');
  };

  const handleExportAll = () => {
    const list = customRecipes.length > 0 ? customRecipes : builtInRecipes;
    if (list.length === 0) {
      onNotify?.('Nothing to export');
      return;
    }
    downloadJsonFile('lumenmap-smart-reactive.json', exportSmartRecipesJson(list));
    onNotify?.('Exported');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseImportedSmartRecipes(text);
      if (imported.length === 0) {
        onNotify?.('Invalid file');
        return;
      }
      onSaveCustomRecipes([...imported, ...customRecipes]);
      onNotify?.(`Imported ${imported.length}`);
    } catch {
      onNotify?.('Import failed');
    }
  };

  const shaderLabel =
    VISUAL_CATALOG.find((v) => v.preset === presetDraft)?.name ?? presetDraft.replace(/_/g, ' ');

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="lumen-spring-pop flex max-h-[90dvh] w-full max-w-lg flex-col rounded-t-3xl border border-white/15 bg-[#242136] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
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
              {showForm ? (editingEntry ? 'Edit Recipe' : 'New Reactive Recipe') : 'Smart Reactive'}
            </h3>
            <p className="text-[11px] text-[#A8A3C4]">
              {showForm
                ? shaderLabel
                : `${customRecipes.length} custom · ${builtInRecipes.length} built-in`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Smart Reactive manager"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#9E99B8] hover:bg-white/5 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-3.5">
          {showForm ? (
            <div className="space-y-3.5">
              {/* Live Gradient Card Preview */}
              <div
                className="relative overflow-hidden rounded-2xl border border-white/15 p-3.5 shadow-inner"
                style={{ background: getSmartRecipeGradient({ color: colorDraft, secondaryColor: secondaryColorDraft }) }}
              >
                <div className="absolute inset-0 bg-black/38" />
                <div className="relative z-10 flex items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 text-white">
                      <SmartRecipeIcon id={iconDraft} className="h-4 w-4 shrink-0" />
                      <span className="truncate text-sm font-semibold">
                        {nameDraft.trim() || 'Untitled Recipe'}
                      </span>
                    </div>
                    <div className="text-[11px] text-white/80">
                      {tagDraft.trim() || 'Custom'} · {shaderLabel} · {sensitivityDraft.toFixed(1)}×
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onApplyRecipe(buildDraftRecipe(editingEntry?.id ?? 'preview'))}
                    className="flex shrink-0 items-center gap-1 rounded-xl bg-black/45 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-black/65"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    Try Live
                  </button>
                </div>
              </div>

              {/* Capture current shape + audio */}
              {(currentEffect || currentAudioSettings) && (
                <button
                  type="button"
                  onClick={() => {
                    loadDraftFromCurrent();
                    onNotify?.('Captured current');
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#34D399]/35 bg-[#34D399]/10 py-2 text-xs font-medium text-[#34D399] hover:bg-[#34D399]/15"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Use current shape &amp; audio settings
                </button>
              )}

              {/* Name & Tag */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#d5d0eb]">Name</label>
                  <input
                    type="text"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    maxLength={36}
                    placeholder="e.g. Sub Drop"
                    autoFocus
                    className="w-full rounded-xl border border-white/15 bg-[#161424] px-3 py-2 text-sm text-white placeholder-[#A8A3C4] focus:border-[#8B7CF6] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#d5d0eb]">Short tag</label>
                  <input
                    type="text"
                    value={tagDraft}
                    onChange={(e) => setTagDraft(e.target.value)}
                    maxLength={20}
                    placeholder="e.g. Heavy bass"
                    className="w-full rounded-xl border border-white/15 bg-[#161424] px-3 py-2 text-sm text-white placeholder-[#A8A3C4] focus:border-[#8B7CF6] focus:outline-none"
                  />
                </div>
              </div>

              {/* Icon picker */}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#d5d0eb]">Icon</label>
                <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
                  {ICON_OPTIONS.map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setIconDraft(id)}
                      title={label}
                      className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border py-2 text-[10px] transition-colors ${
                        iconDraft === id
                          ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                          : 'border-white/10 bg-[#161424] text-[#9E99B8] hover:text-white'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </button>
                  ))}
                </div>
              </div>

              {/* Shader Visual Picker */}
              <div>
                <label className="mb-1 block text-xs font-medium text-[#d5d0eb]">Visual shader</label>
                <select
                  value={presetDraft}
                  onChange={(e) => setPresetDraft(e.target.value as EffectPreset)}
                  className="w-full rounded-xl border border-white/15 bg-[#161424] px-3 py-2 text-sm text-white focus:border-[#8B7CF6] focus:outline-none"
                >
                  {VISUAL_CATALOG.map((item) => (
                    <option key={item.preset} value={item.preset}>
                      {item.name}{item.categories[0] ? ` (${item.categories[0]})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Color Duo */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#d5d0eb]">Color duo</label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-[#161424] px-3 py-2 text-xs text-white">
                    <input
                      type="color"
                      value={colorDraft}
                      onChange={(e) => setColorDraft(e.target.value)}
                      className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                    <span className="font-mono text-[11px]">{colorDraft.toUpperCase()}</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-[#161424] px-3 py-2 text-xs text-white">
                    <input
                      type="color"
                      value={secondaryColorDraft}
                      onChange={(e) => setSecondaryColorDraft(e.target.value)}
                      className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                    <span className="font-mono text-[11px]">{secondaryColorDraft.toUpperCase()}</span>
                  </label>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_LAYOUT_COLORS.slice(0, 10).map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setColorDraft(hex)}
                      style={{ backgroundColor: hex }}
                      className={`h-6 w-6 rounded-full border-2 ${
                        colorDraft.toLowerCase() === hex.toLowerCase() ? 'border-white' : 'border-white/15'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {/* Sliders */}
              <div className="space-y-2.5 rounded-2xl border border-white/[0.08] bg-[#161424] p-3">
                <label className="flex items-center gap-3 text-xs">
                  <span className="w-20 shrink-0 text-[#d5d0eb]">Speed</span>
                  <input
                    type="range"
                    min={0.2}
                    max={2.5}
                    step={0.05}
                    value={speedDraft}
                    onChange={(e) => setSpeedDraft(Number(e.target.value))}
                    className="studio-slider flex-1"
                  />
                  <span className="w-10 text-right font-mono text-[11px] tabular-nums text-[#9E99B8]">
                    {speedDraft.toFixed(2)}×
                  </span>
                </label>
                <label className="flex items-center gap-3 text-xs">
                  <span className="w-20 shrink-0 text-[#d5d0eb]">Intensity</span>
                  <input
                    type="range"
                    min={0.4}
                    max={2.0}
                    step={0.05}
                    value={intensityDraft}
                    onChange={(e) => setIntensityDraft(Number(e.target.value))}
                    className="studio-slider flex-1"
                  />
                  <span className="w-10 text-right font-mono text-[11px] tabular-nums text-[#9E99B8]">
                    {intensityDraft.toFixed(2)}×
                  </span>
                </label>
                <label className="flex items-center gap-3 text-xs">
                  <span className="w-20 shrink-0 text-[#d5d0eb]">Sensitivity</span>
                  <input
                    type="range"
                    min={0.2}
                    max={3.0}
                    step={0.05}
                    value={sensitivityDraft}
                    onChange={(e) => setSensitivityDraft(Number(e.target.value))}
                    className="studio-slider flex-1"
                  />
                  <span className="w-10 text-right font-mono text-[11px] tabular-nums text-[#34D399]">
                    {sensitivityDraft.toFixed(2)}×
                  </span>
                </label>
              </div>

              {/* Frequency Band Target */}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#d5d0eb]">Target frequency band</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      ['full', 'Full'],
                      ['bass', 'Bass'],
                      ['mids', 'Mids'],
                      ['highs', 'Highs'],
                    ] as const
                  ).map(([band, label]) => (
                    <button
                      key={band}
                      type="button"
                      onClick={() => setAudioBandDraft(band)}
                      className={`rounded-xl border py-1.5 text-[11px] font-semibold transition-colors ${
                        audioBandDraft === band
                          ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                          : 'border-white/10 bg-[#161424] text-[#9E99B8] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* React toggles */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(
                  [
                    ['Intensity', reactIntensity, () => setReactIntensity((v) => !v)],
                    ['Speed', reactSpeed, () => setReactSpeed((v) => !v)],
                    ['Scale', reactScale, () => setReactScale((v) => !v)],
                    ['Idle Preview', idleMode === 'preview', () => setIdleMode((m) => (m === 'preview' ? 'flat' : 'preview'))],
                  ] as const
                ).map(([label, active, toggle]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={toggle}
                    className={`rounded-xl border px-2 py-2 text-[11px] font-medium transition-colors ${
                      active
                        ? 'border-[#34D399]/60 bg-[#34D399]/15 text-[#34D399]'
                        : 'border-white/10 bg-[#161424] text-[#9E99B8] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Actions */}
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
                  {editingEntry ? 'Save Changes' : 'Save Recipe'}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Bulk Controls */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleOpenCreate}
                  className="flex flex-1 min-w-[110px] items-center justify-center gap-1.5 rounded-xl bg-[#6855D6] px-3 py-2 text-xs font-semibold text-white hover:bg-[#5B48C4]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Recipe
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
                  onClick={() => {
                    onSaveHiddenBuiltInIds([]);
                    onNotify?.('Restored');
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#34D399]/35 bg-[#34D399]/10 py-1.5 text-[11px] font-medium text-[#34D399] hover:bg-[#34D399]/15"
                >
                  <RotateCcw className="h-3 w-3" />
                  Restore {hiddenBuiltInIds.length} hidden default{hiddenBuiltInIds.length === 1 ? '' : 's'}
                </button>
              )}

              {allCombined.length > 5 && (
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A8A3C4]" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search recipes..."
                    className="w-full rounded-xl border border-white/10 bg-[#161424] py-2 pl-8 pr-3 text-xs text-white placeholder-[#A8A3C4] focus:border-[#8B7CF6] focus:outline-none"
                  />
                </div>
              )}

              <div className="space-y-2">
                {filtered.map((recipe) => {
                  const isCustom = !recipe.isBuiltIn;
                  const customIdx = customRecipes.findIndex((r) => r.id === recipe.id);
                  const isPinned = pinnedIds.includes(recipe.id);
                  const confirming = confirmDeleteId === recipe.id;
                  return (
                    <div
                      key={recipe.id}
                      className="flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-[#1b1829] p-2"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onApplyRecipe(recipe);
                          onClose();
                        }}
                        style={{ background: getSmartRecipeGradient(recipe) }}
                        className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 text-white transition-transform active:scale-95"
                        title={`Apply ${recipe.name}`}
                      >
                        <div className="absolute inset-0 rounded-xl bg-black/28" />
                        <SmartRecipeIcon id={getSmartRecipeIconId(recipe)} className="relative z-10 h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onApplyRecipe(recipe);
                          onClose();
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate text-xs font-semibold text-white">{recipe.name}</div>
                        <div className="truncate text-[10px] text-[#A8A3C4]">
                          {recipe.tag} · {isCustom ? 'Custom' : 'Built-in'}
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => handleTogglePin(recipe.id)}
                          aria-label={isPinned ? 'Unpin recipe' : 'Pin recipe'}
                          title={isPinned ? 'Pinned' : 'Pin to top'}
                          className={`flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/5 ${
                            isPinned ? 'text-amber-400' : 'text-[#A8A3C4] hover:text-white'
                          }`}
                        >
                          <Star className={`h-3.5 w-3.5 ${isPinned ? 'fill-current' : ''}`} />
                        </button>
                        {isCustom && (
                          <>
                            <button
                              type="button"
                              disabled={customIdx <= 0}
                              onClick={() => handleMove(recipe.id, -1)}
                              aria-label="Move up"
                              className="flex h-7 w-6 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/5 hover:text-white disabled:opacity-25"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={customIdx < 0 || customIdx >= customRecipes.length - 1}
                              onClick={() => handleMove(recipe.id, 1)}
                              aria-label="Move down"
                              className="flex h-7 w-6 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/5 hover:text-white disabled:opacity-25"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(recipe)}
                          aria-label={`Edit ${recipe.name}`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/5 hover:text-white"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicate(recipe)}
                          aria-label={`Duplicate ${recipe.name}`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/5 hover:text-white"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportOne(recipe)}
                          aria-label={`Export ${recipe.name}`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/5 hover:text-white"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        {confirming ? (
                          <button
                            type="button"
                            onClick={() => handleDelete(recipe)}
                            className="rounded-lg bg-rose-500 px-2 py-1 text-[10px] font-semibold text-white hover:bg-rose-400"
                          >
                            Delete
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(recipe.id)}
                            aria-label={`Delete ${recipe.name}`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-rose-400/80 hover:bg-rose-500/15 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
