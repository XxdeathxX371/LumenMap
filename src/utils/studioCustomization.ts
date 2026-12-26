import {
  CustomSwatch,
  MidiBinding,
  StudioSettings,
  UiFontFamily,
  WorkspaceProfile,
} from '../types/studio';
import { LayoutSpacingConfig, loadLayoutSpacing, saveLayoutSpacing } from './layoutSpacing';

export const PALETTE_SWATCHES_KEY = 'lumenmap_palette_swatches_v1';
export const WORKSPACE_PROFILES_KEY = 'lumenmap_workspace_profiles_v1';
export const MIDI_BINDINGS_KEY = 'lumenmap_midi_bindings_v1';

export const UI_FONT_OPTIONS: Array<{ id: UiFontFamily; label: string; stack: string }> = [
  { id: 'plus_jakarta', label: 'Plus Jakarta', stack: '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif' },
  { id: 'inter', label: 'Inter', stack: '"Inter", ui-sans-serif, system-ui, sans-serif' },
  { id: 'space_grotesk', label: 'Space Grotesk', stack: '"Space Grotesk", ui-sans-serif, system-ui, sans-serif' },
  { id: 'outfit', label: 'Outfit', stack: '"Outfit", ui-sans-serif, system-ui, sans-serif' },
  { id: 'jetbrains_mono', label: 'JetBrains Mono', stack: '"JetBrains Mono", ui-monospace, monospace' },
  { id: 'syne', label: 'Syne Display', stack: '"Syne", ui-sans-serif, system-ui, sans-serif' },
  { id: 'system', label: 'System UI', stack: 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif' },
];

export const DEFAULT_SWATCHES: CustomSwatch[] = [
  { id: 'sw_violet', name: 'Studio Violet', hex: '#8B7CF6', pinned: true },
  { id: 'sw_emerald', name: 'Laser Mint', hex: '#34D399', pinned: true },
  { id: 'sw_cyan', name: 'Neon Cyan', hex: '#22D3EE', pinned: true },
  { id: 'sw_amber', name: 'Stage Amber', hex: '#F59E0B', pinned: false },
  { id: 'sw_magenta', name: 'Hot Magenta', hex: '#EC4899', pinned: false },
  { id: 'sw_crimson', name: 'Laser Red', hex: '#F43F5E', pinned: false },
  { id: 'sw_white', name: 'Pure White', hex: '#FFFFFF', pinned: true },
];

export const DEFAULT_MIDI_BINDINGS: MidiBinding[] = [
  { id: 'mb_blackout', label: 'Master Blackout', action: 'blackout', key: 'b', midiNote: 60 },
  { id: 'mb_strobe', label: 'Toggle Strobe', action: 'strobe', key: 'x', midiNote: 61 },
  { id: 'mb_whiteout', label: 'Toggle Whiteout', action: 'whiteout', key: 'w', midiNote: 63 },
  { id: 'mb_next', label: 'Next Scene', action: 'next_scene', key: 'n', midiNote: 62 },
  { id: 'mb_prev', label: 'Previous Scene', action: 'prev_scene', key: 'p', midiNote: 64 },
  { id: 'mb_play', label: 'Toggle Play / Fit', action: 'toggle_play', key: ' ', midiNote: 65 },
  { id: 'mb_tap', label: 'Tap Tempo', action: 'tap_tempo', key: 't', midiNote: 66 },
  { id: 'mb_lock', label: 'Show Lock', action: 'show_lock', key: 'l', midiNote: 67 },
  { id: 'mb_snapshot', label: 'Save Snapshot', action: 'snapshot', key: 'k', midiNote: 68 },
  { id: 'mb_panic', label: 'Panic Reset', action: 'panic', key: 'r', midiNote: 69 },
  { id: 'mb_undo', label: 'Undo Action', action: 'undo', midiNote: 70 },
  { id: 'mb_redo', label: 'Redo Action', action: 'redo', midiNote: 71 },
];

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const cleaned = hex.trim().replace(/^#/, '');
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

function adjustHex(hex: string, amount: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(rgb.r + amount);
  const g = clamp(rgb.g + amount);
  const b = clamp(rgb.b + amount);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function applyStudioThemeCssVars(settings: StudioSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const accent = settings.accentTheme ?? 'purple';
  root.dataset.accent = accent;
  root.dataset.stageXl = settings.stageXlDensity ? '1' : '0';
  root.dataset.leftHanded = settings.leftHandedMode ? '1' : '0';
  root.dataset.oneHanded = settings.oneHandedMode ? '1' : '0';

  // UI Font
  const fontMeta = UI_FONT_OPTIONS.find((f) => f.id === (settings.uiFont ?? 'plus_jakarta'));
  if (fontMeta) {
    root.style.setProperty('--app-ui-font', fontMeta.stack);
  }

  // UI Scale
  const uiScale = settings.uiScale ?? 1;
  root.style.setProperty('--app-ui-scale', String(uiScale));

  // Custom theme CSS vars
  if (accent === 'custom') {
    const custom = settings.customTheme ?? {
      primary: '#8B7CF6',
      secondary: '#34D399',
      bg: '#161424',
      card: '#242136',
    };
    const rgb = hexToRgb(custom.primary) ?? { r: 139, g: 124, b: 246 };
    root.style.setProperty('--accent-primary', custom.primary);
    root.style.setProperty('--accent-hover', adjustHex(custom.primary, -22));
    root.style.setProperty('--accent-soft', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.22)`);
    root.style.setProperty('--accent-tint', adjustHex(custom.primary, 48));
    root.style.setProperty('--accent-secondary', custom.secondary);
    root.style.setProperty('--studio-bg', custom.bg);
    root.style.setProperty('--studio-card', custom.card);
    root.style.setProperty('--studio-elevated', adjustHex(custom.card, 14));
  } else {
    root.style.removeProperty('--accent-primary');
    root.style.removeProperty('--accent-hover');
    root.style.removeProperty('--accent-soft');
    root.style.removeProperty('--accent-tint');
    root.style.removeProperty('--accent-secondary');
    root.style.removeProperty('--studio-bg');
    root.style.removeProperty('--studio-card');
    root.style.removeProperty('--studio-elevated');
  }
}

export function loadCustomSwatches(): CustomSwatch[] {
  try {
    const raw = localStorage.getItem(PALETTE_SWATCHES_KEY);
    if (!raw) return DEFAULT_SWATCHES;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_SWATCHES;
    return parsed.filter(
      (s) => s && typeof s.id === 'string' && typeof s.hex === 'string' && typeof s.name === 'string',
    );
  } catch {
    return DEFAULT_SWATCHES;
  }
}

export function saveCustomSwatches(swatches: CustomSwatch[]): CustomSwatch[] {
  try {
    localStorage.setItem(PALETTE_SWATCHES_KEY, JSON.stringify(swatches));
  } catch {
    // ignore quota errors
  }
  return swatches;
}

export function loadWorkspaceProfiles(): WorkspaceProfile[] {
  try {
    const raw = localStorage.getItem(WORKSPACE_PROFILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveWorkspaceProfiles(profiles: WorkspaceProfile[]): WorkspaceProfile[] {
  try {
    localStorage.setItem(WORKSPACE_PROFILES_KEY, JSON.stringify(profiles));
  } catch {
    // ignore quota errors
  }
  return profiles;
}

export function createWorkspaceProfileFromSettings(
  name: string,
  settings: StudioSettings,
  layoutSpacing?: LayoutSpacingConfig,
): WorkspaceProfile {
  return {
    id: `wp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || 'Stage Setup',
    createdAt: new Date().toISOString(),
    accentTheme: settings.accentTheme ?? 'purple',
    customTheme: settings.customTheme ? { ...settings.customTheme } : undefined,
    uiFont: settings.uiFont ?? 'plus_jakarta',
    uiScale: settings.uiScale ?? 1,
    stageXlDensity: Boolean(settings.stageXlDensity),
    inspectorFloating: Boolean(settings.inspectorFloating),
    leftHandedMode: Boolean(settings.leftHandedMode),
    oneHandedMode: Boolean(settings.oneHandedMode),
    buttonLabels: settings.buttonLabels ? { ...settings.buttonLabels } : {},
    layoutSpacing: layoutSpacing ?? loadLayoutSpacing(),
  };
}

export function loadMidiBindings(): MidiBinding[] {
  try {
    const raw = localStorage.getItem(MIDI_BINDINGS_KEY);
    if (!raw) return DEFAULT_MIDI_BINDINGS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_MIDI_BINDINGS;
    const existingIds = new Set(parsed.map((b: MidiBinding) => b.id));
    const merged = [...parsed];
    for (const def of DEFAULT_MIDI_BINDINGS) {
      if (!existingIds.has(def.id)) merged.push(def);
    }
    return merged;
  } catch {
    return DEFAULT_MIDI_BINDINGS;
  }
}

export function saveMidiBindings(bindings: MidiBinding[]): void {
  try {
    localStorage.setItem(MIDI_BINDINGS_KEY, JSON.stringify(bindings));
  } catch {
    // ignore
  }
}

export interface StudioBackupBundle {
  bundleVersion: 1;
  app: 'LumenMap Studio';
  exportedAt: string;
  keys: Record<string, string>;
}

const KNOWN_BACKUP_PREFIXES = ['lumenmap_'];

export function buildAllInOneBackupBundle(): StudioBackupBundle {
  const keys: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (KNOWN_BACKUP_PREFIXES.some((prefix) => k.startsWith(prefix))) {
        const val = localStorage.getItem(k);
        if (val !== null) keys[k] = val;
      }
    }
  } catch {
    // ignore storage read errors
  }
  return {
    bundleVersion: 1,
    app: 'LumenMap Studio',
    exportedAt: new Date().toISOString(),
    keys,
  };
}

export function parseBackupBundle(rawText: string): StudioBackupBundle | null {
  try {
    const parsed = JSON.parse(rawText) as Partial<StudioBackupBundle>;
    if (
      !parsed ||
      parsed.app !== 'LumenMap Studio' ||
      typeof parsed.keys !== 'object' ||
      parsed.keys === null
    ) {
      return null;
    }
    return {
      bundleVersion: 1,
      app: 'LumenMap Studio',
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
      keys: parsed.keys as Record<string, string>,
    };
  } catch {
    return null;
  }
}

export function restoreAllInOneBackupBundle(
  bundle: StudioBackupBundle,
  mode: 'replace' | 'merge',
): { restoredCount: number; layoutSpacingRestored: boolean } {
  let restoredCount = 0;
  let layoutSpacingRestored = false;
  try {
    if (mode === 'replace') {
      const toRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && KNOWN_BACKUP_PREFIXES.some((p) => k.startsWith(p))) {
          toRemove.push(k);
        }
      }
      for (const k of toRemove) {
        localStorage.removeItem(k);
      }
    }

    for (const [key, val] of Object.entries(bundle.keys)) {
      if (!KNOWN_BACKUP_PREFIXES.some((p) => key.startsWith(p))) continue;
      if (typeof val !== 'string') continue;
      localStorage.setItem(key, val);
      restoredCount += 1;
      if (key === 'lumenmap_layout_spacing_v1') {
        try {
          saveLayoutSpacing(JSON.parse(val));
          layoutSpacingRestored = true;
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore quota errors
  }
  return { restoredCount, layoutSpacingRestored };
}
