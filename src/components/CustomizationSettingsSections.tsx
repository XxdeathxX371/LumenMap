import React, { useRef, useState } from 'react';
import {
  Check,
  Download,
  Layers,
  LayoutGrid,
  Palette,
  Pin,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import {
  ACCENT_THEME_COLORS,
  AccentTheme,
  CustomSwatch,
  DEFAULT_STUDIO_SETTINGS,
  PinHandleShape,
  StudioSettings,
  ToastPosition,
  UiFontFamily,
  UiScaleOption,
  WorkspaceProfile,
} from '../types/studio';
import { LayoutSpacingConfig } from '../utils/layoutSpacing';
import {
  buildAllInOneBackupBundle,
  loadCustomSwatches,
  loadWorkspaceProfiles,
  parseBackupBundle,
  restoreAllInOneBackupBundle,
  saveCustomSwatches,
  saveWorkspaceProfiles,
  createWorkspaceProfileFromSettings,
  UI_FONT_OPTIONS,
} from '../utils/studioCustomization';

interface CustomizationSettingsSectionsProps {
  settings: StudioSettings;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
  layoutSpacing: LayoutSpacingConfig;
  onApplyLayoutSpacing: (next: LayoutSpacingConfig) => void;
  onReloadFromBackup?: () => void;
  onNotify?: (msg: string) => void;
}

const MiniToggle: React.FC<{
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

const UI_SCALES: Array<{ value: UiScaleOption; label: string }> = [
  { value: 0.9, label: '90%' },
  { value: 1, label: '100%' },
  { value: 1.1, label: '110%' },
  { value: 1.25, label: '125%' },
];

const TOAST_POSITIONS: Array<{ id: ToastPosition; label: string }> = [
  { id: 'bottom', label: 'Bottom Center' },
  { id: 'top', label: 'Top Center' },
  { id: 'bottom-left', label: 'Bottom Left' },
  { id: 'bottom-right', label: 'Bottom Right' },
  { id: 'top-left', label: 'Top Left' },
  { id: 'top-right', label: 'Top Right' },
];

const BUTTON_LABEL_FIELDS: Array<{
  key: keyof NonNullable<StudioSettings['buttonLabels']>;
  label: string;
  placeholder: string;
}> = [
  { key: 'fit', label: 'Fit Mode', placeholder: 'Fit' },
  { key: 'play', label: 'Play Mode', placeholder: 'Play' },
  { key: 'library', label: 'Library', placeholder: 'Library' },
  { key: 'showDeck', label: 'Show Deck', placeholder: 'Show Deck' },
  { key: 'reactive', label: 'Audio Reactive', placeholder: 'Reactive' },
  { key: 'visuals', label: 'Visuals', placeholder: 'Visuals' },
  { key: 'addShape', label: 'Add Shape', placeholder: 'Add' },
];

export const CustomizationSettingsSections: React.FC<CustomizationSettingsSectionsProps> = ({
  settings,
  onUpdateSettings,
  layoutSpacing,
  onApplyLayoutSpacing,
  onReloadFromBackup,
  onNotify,
}) => {
  const [swatches, setSwatches] = useState<CustomSwatch[]>(() => loadCustomSwatches());
  const [newSwatchHex, setNewSwatchHex] = useState('#38BDF8');
  const [newSwatchName, setNewSwatchName] = useState('');

  const [profiles, setProfiles] = useState<WorkspaceProfile[]>(() => loadWorkspaceProfiles());
  const [profileName, setProfileName] = useState('');

  const [backupRestoreMode, setBackupRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const customTheme = settings.customTheme ?? {
    primary: '#8B7CF6',
    secondary: '#34D399',
    bg: '#161424',
    card: '#242136',
  };

  const homeCustom = settings.homeCustomization ?? {
    title: 'LumenMap',
    subtitle: '',
    heroBgTint: '',
    showQuickStart: true,
    showDocs: true,
    showLibrary: true,
  };

  const standby = settings.standbyScreen ?? {
    title: 'Waiting for room state',
    subtitle: 'Open LumenMap on your studio controller to start streaming mapped shapes to this projector.',
    bgColor: '#0d0b15',
    accentColor: '#9d7bfa',
  };

  const buttonLabels = settings.buttonLabels ?? {};

  const handleAddSwatch = () => {
    const cleanHex = /^#[0-9a-fA-F]{6}$/.test(newSwatchHex) ? newSwatchHex.toUpperCase() : '#8B7CF6';
    const next: CustomSwatch = {
      id: `sw_${Date.now()}`,
      name: newSwatchName.trim() || cleanHex,
      hex: cleanHex,
      pinned: true,
    };
    const updated = saveCustomSwatches([next, ...swatches]);
    setSwatches(updated);
    setNewSwatchName('');
    onNotify?.(`Added swatch ${next.name}`);
  };

  const handleTogglePinSwatch = (id: string) => {
    const updated = saveCustomSwatches(
      swatches.map((s) => (s.id === id ? { ...s, pinned: !s.pinned } : s)),
    );
    setSwatches(updated);
  };

  const handleDeleteSwatch = (id: string) => {
    const updated = saveCustomSwatches(swatches.filter((s) => s.id !== id));
    setSwatches(updated);
  };

  const handleSaveProfile = () => {
    const profile = createWorkspaceProfileFromSettings(
      profileName.trim() || `Profile ${profiles.length + 1}`,
      settings,
      layoutSpacing,
    );
    const updated = saveWorkspaceProfiles([profile, ...profiles].slice(0, 12));
    setProfiles(updated);
    setProfileName('');
    onNotify?.(`Saved workspace "${profile.name}"`);
  };

  const handleApplyProfile = (profile: WorkspaceProfile) => {
    onUpdateSettings({
      accentTheme: profile.accentTheme,
      customTheme: profile.customTheme ?? settings.customTheme,
      uiFont: profile.uiFont,
      uiScale: profile.uiScale,
      stageXlDensity: profile.stageXlDensity,
      inspectorFloating: profile.inspectorFloating,
      leftHandedMode: profile.leftHandedMode,
      oneHandedMode: profile.oneHandedMode,
      buttonLabels: profile.buttonLabels ?? {},
    });
    if (profile.layoutSpacing) {
      onApplyLayoutSpacing(profile.layoutSpacing);
    }
    onNotify?.(`Loaded workspace "${profile.name}"`);
  };

  const handleDeleteProfile = (id: string) => {
    setProfiles(saveWorkspaceProfiles(profiles.filter((p) => p.id !== id)));
  };

  const handleExportBundle = () => {
    const bundle = buildAllInOneBackupBundle();
    const keyCount = Object.keys(bundle.keys).length;
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lumenmap-studio-bundle-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setBackupStatus(`Exported ${keyCount} studio settings, presets & project records.`);
    onNotify?.('Full bundle exported');
  };

  const handleImportBundleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const bundle = parseBackupBundle(text);
      if (!bundle) {
        setBackupStatus('Invalid backup bundle file. Export a LumenMap Studio bundle first.');
        return;
      }
      const res = restoreAllInOneBackupBundle(bundle, backupRestoreMode);
      setSwatches(loadCustomSwatches());
      setProfiles(loadWorkspaceProfiles());
      onReloadFromBackup?.();
      setBackupStatus(
        `Restored ${res.restoredCount} studio keys (${backupRestoreMode === 'replace' ? 'Replaced all' : 'Merged'}).`,
      );
      onNotify?.(`Restored ${res.restoredCount} studio items`);
    };
    reader.readAsText(file);
  };

  const cardClass = 'divide-y divide-white/[0.08] rounded-2xl border border-white/[0.08] bg-[#242136]';
  const rowClass = 'flex items-center justify-between gap-4 p-4';

  return (
    <>
      {/* Custom Theme Builder, Typography & Scale */}
      <section className="space-y-2.5">
        <h2 className="flex items-center gap-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
          <Palette className="h-3.5 w-3.5 text-[#8B7CF6]" />
          Theme Builder & Typography
        </h2>
        <div className={cardClass}>
          <div className="p-4 space-y-3">
            <div className="text-sm font-medium text-white">UI Accent & Surface Theme</div>
            <div className="grid grid-cols-5 gap-1.5">
              {(Object.keys(ACCENT_THEME_COLORS) as AccentTheme[]).map((key) => {
                const item = ACCENT_THEME_COLORS[key];
                const previewPrimary = key === 'custom' ? customTheme.primary : item.primary;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onUpdateSettings({ accentTheme: key })}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-[11px] font-medium ${
                      (settings.accentTheme ?? 'purple') === key
                        ? 'border-white/60 bg-[#161424] text-white'
                        : 'border-white/10 bg-[#161424] text-[#9E99B8]'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: previewPrimary }}
                    />
                    {item.label}
                  </button>
                );
              })}
            </div>

            {(settings.accentTheme ?? 'purple') === 'custom' && (
              <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-white/10 bg-[#161424] p-3">
                {(
                  [
                    { field: 'primary', label: 'Primary Accent' },
                    { field: 'secondary', label: 'Highlight Mint' },
                    { field: 'bg', label: 'Studio Background' },
                    { field: 'card', label: 'Card Surface' },
                  ] as const
                ).map(({ field, label }) => (
                  <label key={field} className="flex items-center justify-between gap-2 text-xs text-[#C7C2DE]">
                    <span>{label}</span>
                    <input
                      type="color"
                      value={customTheme[field]}
                      onChange={(e) =>
                        onUpdateSettings({
                          accentTheme: 'custom',
                          customTheme: { ...customTheme, [field]: e.target.value },
                        })
                      }
                      className="h-7 w-10 cursor-pointer rounded border border-white/15 bg-transparent p-0.5"
                    />
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-sm font-medium text-white">
                <Type className="h-3.5 w-3.5 text-[#34D399]" />
                App UI Font
              </span>
              <span className="text-[11px] text-[#9E99B8]">Live preview</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {UI_FONT_OPTIONS.map((font) => (
                <button
                  key={font.id}
                  type="button"
                  style={{ fontFamily: font.stack }}
                  onClick={() => onUpdateSettings({ uiFont: font.id as UiFontFamily })}
                  className={`rounded-lg border px-2 py-2 text-xs font-medium ${
                    (settings.uiFont ?? 'plus_jakarta') === font.id
                      ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                      : 'border-white/10 bg-[#161424] text-[#9E99B8] hover:text-white'
                  }`}
                >
                  {font.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-4 space-y-2">
            <div className="text-sm font-medium text-white">Interface Text Scale</div>
            <div className="grid grid-cols-4 gap-1.5">
              {UI_SCALES.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  onClick={() => onUpdateSettings({ uiScale: s.value })}
                  className={`rounded-lg py-1.5 font-mono text-xs ${
                    (settings.uiScale ?? 1) === s.value
                      ? 'bg-[#8B7CF6] text-white'
                      : 'bg-[#161424] text-[#9E99B8]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div className={rowClass}>
            <div>
              <div className="text-sm font-medium text-white">Stage XL Density</div>
              <p className="mt-0.5 text-xs text-[#9E99B8]">
                Compacts the top bar so the live projection canvas gets more space.
              </p>
            </div>
            <MiniToggle
              checked={Boolean(settings.stageXlDensity)}
              onToggle={() => onUpdateSettings({ stageXlDensity: !settings.stageXlDensity })}
              label="Stage XL Density"
            />
          </div>
        </div>
      </section>

      {/* Saved Color Palette Library */}
      <section className="space-y-2.5">
        <h2 className="flex items-center gap-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
          <Sparkles className="h-3.5 w-3.5 text-[#34D399]" />
          Custom Color Palette Library ({swatches.length})
        </h2>
        <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#242136] p-4">
          <div className="flex flex-wrap gap-2">
            {swatches.map((sw) => (
              <div
                key={sw.id}
                className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#161424] px-2.5 py-1.5 text-xs text-white"
              >
                <span
                  className="h-3.5 w-3.5 rounded-full border border-white/25"
                  style={{ backgroundColor: sw.hex }}
                />
                <span className="max-w-[100px] truncate">{sw.name}</span>
                <button
                  type="button"
                  onClick={() => handleTogglePinSwatch(sw.id)}
                  title={sw.pinned ? 'Unpin swatch' : 'Pin swatch'}
                  className={`rounded p-0.5 ${sw.pinned ? 'text-[#34D399]' : 'text-[#9E99B8] hover:text-white'}`}
                >
                  <Pin className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSwatch(sw.id)}
                  aria-label={`Remove ${sw.name}`}
                  className="rounded p-0.5 text-[#9E99B8] hover:text-rose-400"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2 border-t border-white/[0.08] pt-3">
            <input
              type="color"
              value={newSwatchHex}
              onChange={(e) => setNewSwatchHex(e.target.value)}
              className="h-9 w-11 shrink-0 cursor-pointer rounded-lg border border-white/15 bg-[#161424] p-0.5"
            />
            <input
              type="text"
              value={newSwatchName}
              onChange={(e) => setNewSwatchName(e.target.value)}
              placeholder="Swatch name (e.g. Acid Mint)"
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#161424] px-3 py-2 text-xs text-white placeholder:text-[#A8A3C4]"
            />
            <button
              type="button"
              onClick={handleAddSwatch}
              className="flex shrink-0 items-center gap-1 rounded-xl bg-[#8B7CF6] px-3 py-2 text-xs font-semibold text-white hover:bg-[#7A6AE6]"
            >
              <Plus className="h-3.5 w-3.5" />
              Save
            </button>
          </div>
        </div>
      </section>

      {/* Workspace Layouts & Profiles */}
      <section className="space-y-2.5">
        <h2 className="flex items-center gap-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
          <LayoutGrid className="h-3.5 w-3.5 text-[#8B7CF6]" />
          Workspace Ergonomics & Profiles
        </h2>
        <div className={cardClass}>
          <div className={rowClass}>
            <div>
              <div className="text-sm font-medium text-white">Floating Draggable Inspector</div>
              <p className="mt-0.5 text-xs text-[#9E99B8]">
                Detach the desktop inspector into a movable, resizable floating window.
              </p>
            </div>
            <MiniToggle
              checked={Boolean(settings.inspectorFloating)}
              onToggle={() => onUpdateSettings({ inspectorFloating: !settings.inspectorFloating })}
              label="Floating Draggable Inspector"
            />
          </div>

          {settings.inspectorFloating && (
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs text-[#9E99B8]">
              <span>Reset floating panel back to default bounds</span>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    floatingInspectorPos: { x: 24, y: 72 },
                    floatingInspectorSize: { w: 340, h: 520 },
                  })
                }
                className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#161424] px-2.5 py-1 text-white hover:border-white/25"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            </div>
          )}

          <div className={rowClass}>
            <div>
              <div className="text-sm font-medium text-white">Left-Handed Studio Layout</div>
              <p className="mt-0.5 text-xs text-[#9E99B8]">
                Mirrors toolbar controls, inspector dock side, and mobile action button.
              </p>
            </div>
            <MiniToggle
              checked={Boolean(settings.leftHandedMode)}
              onToggle={() => onUpdateSettings({ leftHandedMode: !settings.leftHandedMode })}
              label="Left-Handed Studio Layout"
            />
          </div>

          <div className={rowClass}>
            <div>
              <div className="text-sm font-medium text-white">One-Handed Mobile Mode</div>
              <p className="mt-0.5 text-xs text-[#9E99B8]">
                Tightens floating controls lower for easy single-thumb reach.
              </p>
            </div>
            <MiniToggle
              checked={Boolean(settings.oneHandedMode)}
              onToggle={() => onUpdateSettings({ oneHandedMode: !settings.oneHandedMode })}
              label="One-Handed Mobile Mode"
            />
          </div>

          <div className="p-4 space-y-2.5">
            <div className="text-sm font-medium text-white">Workspace Profiles</div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                placeholder="Profile name (e.g. Live Club Rig)"
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#161424] px-3 py-2 text-xs text-white placeholder:text-[#A8A3C4]"
              />
              <button
                type="button"
                onClick={handleSaveProfile}
                className="flex shrink-0 items-center gap-1 rounded-xl bg-[#34D399]/20 px-3 py-2 text-xs font-semibold text-[#34D399] hover:bg-[#34D399]/30"
              >
                <Save className="h-3.5 w-3.5" />
                Save
              </button>
            </div>
            {profiles.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {profiles.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#161424] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-white">{p.name}</div>
                      <div className="text-[10px] text-[#9E99B8]">
                        {p.accentTheme} · {Math.round((p.uiScale ?? 1) * 100)}%
                        {p.leftHandedMode ? ' · Left-hand' : ''}
                        {p.inspectorFloating ? ' · Floating' : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleApplyProfile(p)}
                        className="rounded-lg bg-[#8B7CF6]/20 px-2.5 py-1 text-[11px] font-medium text-[#C4B5FD] hover:bg-[#8B7CF6]/35"
                      >
                        Apply
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProfile(p.id)}
                        className="rounded-lg p-1 text-[#9E99B8] hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Branding, Button Labels, Home & Standby Screen */}
      <section className="space-y-2.5">
        <h2 className="flex items-center gap-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
          <Layers className="h-3.5 w-3.5 text-[#34D399]" />
          Branding, Labels, Home & Standby
        </h2>
        <div className={cardClass}>
          <div className="p-4 space-y-2.5">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="text-[#9E99B8]">Custom App Title</span>
                <input
                  type="text"
                  value={settings.customAppTitle ?? 'LumenMap'}
                  onChange={(e) => onUpdateSettings({ customAppTitle: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-[#161424] px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="text-[#9E99B8]">Splash Subtitle</span>
                <input
                  type="text"
                  value={settings.customAppSubtitle ?? 'Projection Mapping Studio'}
                  onChange={(e) => onUpdateSettings({ customAppSubtitle: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-[#161424] px-3 py-2 text-xs text-white"
                />
              </label>
            </div>
            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-[#C7C2DE]">Skip Boot Splash Screen</span>
              <MiniToggle
                checked={Boolean(settings.skipSplash)}
                onToggle={() => onUpdateSettings({ skipSplash: !settings.skipSplash })}
                label="Skip Splash Screen"
              />
            </div>
          </div>

          <div className="p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-white">Editable Toolbar Labels</span>
              <button
                type="button"
                onClick={() => onUpdateSettings({ buttonLabels: {} })}
                className="text-[11px] text-[#9E99B8] hover:text-white"
              >
                Reset Labels
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {BUTTON_LABEL_FIELDS.map(({ key, label, placeholder }) => (
                <label key={key} className="space-y-1 text-[11px]">
                  <span className="text-[#9E99B8]">{label}</span>
                  <input
                    type="text"
                    value={buttonLabels[key] ?? ''}
                    placeholder={placeholder}
                    onChange={(e) =>
                      onUpdateSettings({
                        buttonLabels: { ...buttonLabels, [key]: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#161424] px-2.5 py-1.5 text-xs text-white placeholder:text-[#A8A3C4]"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="p-4 space-y-2.5">
            <div className="text-sm font-medium text-white">Home Screen Appearance</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="space-y-1 text-[11px]">
                <span className="text-[#9E99B8]">Home Headline</span>
                <input
                  type="text"
                  value={homeCustom.title}
                  onChange={(e) =>
                    onUpdateSettings({ homeCustomization: { ...homeCustom, title: e.target.value } })
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#161424] px-2.5 py-1.5 text-xs text-white"
                />
              </label>
              <label className="space-y-1 text-[11px]">
                <span className="text-[#9E99B8]">Home Tagline</span>
                <input
                  type="text"
                  value={homeCustom.subtitle}
                  placeholder="Optional custom studio tagline"
                  onChange={(e) =>
                    onUpdateSettings({
                      homeCustomization: { ...homeCustom, subtitle: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#161424] px-2.5 py-1.5 text-xs text-white"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <label className="flex items-center gap-2 text-[#C7C2DE]">
                <span>Hero Glow Tint</span>
                <input
                  type="color"
                  value={homeCustom.heroBgTint || '#8B7CF6'}
                  onChange={(e) =>
                    onUpdateSettings({
                      homeCustomization: { ...homeCustom, heroBgTint: e.target.value },
                    })
                  }
                  className="h-6 w-8 cursor-pointer rounded border border-white/15 bg-transparent"
                />
                {homeCustom.heroBgTint && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        homeCustomization: { ...homeCustom, heroBgTint: '' },
                      })
                    }
                    className="text-[11px] text-[#9E99B8] hover:text-white"
                  >
                    Clear
                  </button>
                )}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { field: 'showQuickStart', label: 'Quick Start' },
                    { field: 'showLibrary', label: 'Library' },
                    { field: 'showDocs', label: 'Manual' },
                  ] as const
                ).map(({ field, label }) => {
                  const active = homeCustom[field] !== false;
                  return (
                    <button
                      key={field}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          homeCustomization: { ...homeCustom, [field]: !active },
                        })
                      }
                      className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] ${
                        active
                          ? 'bg-[#8B7CF6]/25 text-white'
                          : 'bg-[#161424] text-[#A8A3C4]'
                      }`}
                    >
                      {active && <Check className="h-3 w-3 text-[#34D399]" />}
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="p-4 space-y-2.5">
            <div className="text-sm font-medium text-white">Projector Standby Screen</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="space-y-1 text-[11px]">
                <span className="text-[#9E99B8]">Standby Title</span>
                <input
                  type="text"
                  value={standby.title}
                  onChange={(e) =>
                    onUpdateSettings({ standbyScreen: { ...standby, title: e.target.value } })
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#161424] px-2.5 py-1.5 text-xs text-white"
                />
              </label>
              <div className="flex items-end gap-3">
                <label className="flex flex-1 items-center justify-between rounded-lg border border-white/10 bg-[#161424] px-2.5 py-1.5 text-[11px] text-[#C7C2DE]">
                  <span>BG</span>
                  <input
                    type="color"
                    value={standby.bgColor}
                    onChange={(e) =>
                      onUpdateSettings({ standbyScreen: { ...standby, bgColor: e.target.value } })
                    }
                    className="h-5 w-7 cursor-pointer bg-transparent"
                  />
                </label>
                <label className="flex flex-1 items-center justify-between rounded-lg border border-white/10 bg-[#161424] px-2.5 py-1.5 text-[11px] text-[#C7C2DE]">
                  <span>Accent</span>
                  <input
                    type="color"
                    value={standby.accentColor}
                    onChange={(e) =>
                      onUpdateSettings({
                        standbyScreen: { ...standby, accentColor: e.target.value },
                      })
                    }
                    className="h-5 w-7 cursor-pointer bg-transparent"
                  />
                </label>
              </div>
            </div>
            <label className="block space-y-1 text-[11px]">
              <span className="text-[#9E99B8]">Standby Message</span>
              <input
                type="text"
                value={standby.subtitle}
                onChange={(e) =>
                  onUpdateSettings({ standbyScreen: { ...standby, subtitle: e.target.value } })
                }
                className="w-full rounded-lg border border-white/10 bg-[#161424] px-2.5 py-1.5 text-xs text-white"
              />
            </label>
          </div>
        </div>
      </section>

      {/* Canvas Selection & Notification Toasts */}
      <section className="space-y-2.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
          Selection Style & Toast Notifications
        </h2>
        <div className={cardClass}>
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-white">Selection Border Color</div>
                <p className="text-xs text-[#9E99B8]">Outline tint for selected canvas shapes.</p>
              </div>
              <input
                type="color"
                value={settings.selectionBorderColor ?? '#FFFFFF'}
                onChange={(e) => onUpdateSettings({ selectionBorderColor: e.target.value })}
                className="h-8 w-10 cursor-pointer rounded border border-white/15 bg-[#161424] p-0.5"
              />
            </div>

            <div className="space-y-1.5">
              <div className="text-xs text-[#9E99B8]">Corner Pin Handle Shape</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['circle', 'square', 'diamond'] as PinHandleShape[]).map((shape) => (
                  <button
                    key={shape}
                    type="button"
                    onClick={() => onUpdateSettings({ pinHandleShape: shape })}
                    className={`rounded-lg py-1.5 text-xs font-medium capitalize ${
                      (settings.pinHandleShape ?? 'circle') === shape
                        ? 'bg-[#8B7CF6] text-white'
                        : 'bg-[#161424] text-[#9E99B8]'
                    }`}
                  >
                    {shape}
                  </button>
                ))}
              </div>
            </div>

            <label className="block space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#9E99B8]">Alignment Grid Opacity</span>
                <span className="font-mono text-white">
                  {Math.round((settings.gridOpacity ?? 0.35) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.1}
                max={0.95}
                step={0.05}
                value={settings.gridOpacity ?? 0.35}
                onChange={(e) => onUpdateSettings({ gridOpacity: parseFloat(e.target.value) })}
                className="studio-slider w-full"
              />
            </label>
          </div>

          <div className="p-4 space-y-3">
            <div className="space-y-1.5">
              <div className="text-sm font-medium text-white">Toast Position</div>
              <div className="grid grid-cols-3 gap-1.5">
                {TOAST_POSITIONS.map((pos) => (
                  <button
                    key={pos.id}
                    type="button"
                    onClick={() => onUpdateSettings({ toastPosition: pos.id })}
                    className={`rounded-lg px-2 py-1.5 text-[11px] font-medium ${
                      (settings.toastPosition ?? 'bottom') === pos.id
                        ? 'bg-[#8B7CF6] text-white'
                        : 'bg-[#161424] text-[#9E99B8]'
                    }`}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs text-[#9E99B8]">Toast Duration</div>
              <div className="grid grid-cols-4 gap-1.5">
                {[1500, 2200, 3500, 5000].map((ms) => (
                  <button
                    key={ms}
                    type="button"
                    onClick={() => onUpdateSettings({ toastDurationMs: ms })}
                    className={`rounded-lg py-1.5 font-mono text-xs ${
                      (settings.toastDurationMs ?? DEFAULT_STUDIO_SETTINGS.toastDurationMs) === ms
                        ? 'bg-[#8B7CF6] text-white'
                        : 'bg-[#161424] text-[#9E99B8]'
                    }`}
                  >
                    {(ms / 1000).toFixed(1)}s
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 pt-1">
              <div>
                <div className="text-sm font-medium text-white">Inline Undo on Delete Toasts</div>
                <p className="text-xs text-[#9E99B8]">Shows a quick Undo button after deleting shapes.</p>
              </div>
              <MiniToggle
                checked={settings.toastShowUndo !== false}
                onToggle={() => onUpdateSettings({ toastShowUndo: settings.toastShowUndo === false })}
                label="Inline Undo on Delete Toasts"
              />
            </div>
          </div>
        </div>
      </section>

      {/* All-in-One Offline Backup & Restore Bundle */}
      <section className="space-y-2.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
          All-in-One Offline Backup Bundle
        </h2>
        <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#242136] p-4">
          <p className="text-xs leading-relaxed text-[#9E99B8]">
            Bundle all projects, custom themes, saved swatches, presets, MIDI/keyboard bindings, favorite shaders, and online GIF favorites into one portable offline file.
          </p>
          <input
            ref={backupInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportBundleFile}
            className="hidden"
          />
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-[#9E99B8]">Restore Mode:</span>
            {(['merge', 'replace'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setBackupRestoreMode(mode)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium capitalize ${
                  backupRestoreMode === mode
                    ? 'bg-[#8B7CF6] text-white'
                    : 'bg-[#161424] text-[#9E99B8]'
                }`}
              >
                {mode === 'merge' ? 'Merge with current' : 'Replace all'}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleExportBundle}
              className="flex items-center justify-center gap-2 rounded-xl bg-[#8B7CF6] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#7A6AE6]"
            >
              <Download className="h-3.5 w-3.5" />
              Export Studio Bundle
            </button>
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#161424] px-3 py-2.5 text-xs font-semibold text-white hover:border-white/30"
            >
              <Upload className="h-3.5 w-3.5 text-[#34D399]" />
              Restore Bundle
            </button>
          </div>
          {backupStatus && (
            <div className="rounded-xl border border-[#34D399]/30 bg-[#161424] px-3 py-2 text-xs text-[#A7F3D0]">
              {backupStatus}
            </div>
          )}
        </div>
      </section>
    </>
  );
};
