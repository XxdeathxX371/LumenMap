import { AudioFrequencyBand, AudioReactiveSettings, EffectPreset, MappedShape } from '../types/studio';
import { createShape } from './defaultScene';

export type QuickRigId = 'twin_columns' | 'dj_booth' | 'center_arch' | 'corner_frame' | 'three_panel';

export interface QuickRigMeta {
  id: QuickRigId;
  label: string;
  gradient: string;
}

export const QUICK_RIG_LAYOUTS: QuickRigMeta[] = [
  { id: 'twin_columns', label: 'Twin Columns', gradient: 'linear-gradient(135deg, #22D3EE 0%, #8B7CF6 100%)' },
  { id: 'dj_booth', label: 'DJ Booth', gradient: 'linear-gradient(135deg, #F43F5E 0%, #8B7CF6 100%)' },
  { id: 'center_arch', label: 'Center Arch', gradient: 'linear-gradient(135deg, #34D399 0%, #22D3EE 100%)' },
  { id: 'corner_frame', label: 'Corner Frame', gradient: 'linear-gradient(135deg, #F59E0B 0%, #EC4899 100%)' },
  { id: 'three_panel', label: '3-Panel Wall', gradient: 'linear-gradient(135deg, #6366F1 0%, #38BDF8 100%)' },
];

export function buildQuickRigShapes(rigId: QuickRigId, baseIndex: number): MappedShape[] {
  switch (rigId) {
    case 'twin_columns': {
      const left = {
        ...createShape('square', baseIndex),
        name: 'Left Column',
        position: { x: -2.1, y: 0, z: 0 },
        scale: { x: 0.9, y: 3.1, z: 1 },
        effect: { preset: 'pixel_matrix' as const, color: '#22D3EE', secondaryColor: '#8B7CF6', speed: 1.25, intensity: 1.3 },
      };
      const right = {
        ...createShape('square', baseIndex + 1),
        name: 'Right Column',
        position: { x: 2.1, y: 0, z: 0 },
        scale: { x: 0.9, y: 3.1, z: 1 },
        effect: { preset: 'pixel_matrix' as const, color: '#22D3EE', secondaryColor: '#8B7CF6', speed: 1.25, intensity: 1.3 },
      };
      return [left, right];
    }
    case 'dj_booth': {
      const deck = {
        ...createShape('square', baseIndex),
        name: 'Booth Center',
        position: { x: 0, y: -0.3, z: 0 },
        scale: { x: 3.4, y: 1.75, z: 1 },
        effect: { preset: 'synthwave_grid' as const, color: '#F43F5E', secondaryColor: '#8B7CF6', speed: 1.2, intensity: 1.35 },
      };
      const wingL = {
        ...createShape('square', baseIndex + 1),
        name: 'Left Wing',
        position: { x: -2.55, y: 0.1, z: 0.05 },
        scale: { x: 0.95, y: 2.75, z: 1 },
        effect: { preset: 'audio_spectrum' as const, color: '#38BDF8', secondaryColor: '#F43F5E', speed: 1.3, intensity: 1.3 },
      };
      const wingR = {
        ...createShape('square', baseIndex + 2),
        name: 'Right Wing',
        position: { x: 2.55, y: 0.1, z: 0.05 },
        scale: { x: 0.95, y: 2.75, z: 1 },
        effect: { preset: 'audio_spectrum' as const, color: '#38BDF8', secondaryColor: '#F43F5E', speed: 1.3, intensity: 1.3 },
      };
      return [deck, wingL, wingR];
    }
    case 'center_arch': {
      const arch = {
        ...createShape('outline', baseIndex),
        name: 'Stage Arch',
        scale: { x: 2.0, y: 2.4, z: 1 },
        outlinePoints: [
          { x: -1, y: -1 },
          { x: 1, y: -1 },
          { x: 1, y: 0.25 },
          { x: 0.72, y: 0.78 },
          { x: 0, y: 1.04 },
          { x: -0.72, y: 0.78 },
          { x: -1, y: 0.25 },
        ],
        effect: { preset: 'contour_waves' as const, color: '#34D399', secondaryColor: '#22D3EE', speed: 0.9, intensity: 1.35 },
      };
      return [arch];
    }
    case 'corner_frame': {
      const outer = {
        ...createShape('square', baseIndex),
        name: 'Outer Frame',
        position: { x: 0, y: 0, z: 0 },
        scale: { x: 4.0, y: 2.6, z: 1 },
        effect: { preset: 'shape_aware_neon' as const, color: '#F59E0B', secondaryColor: '#EC4899', speed: 1.0, intensity: 1.3 },
      };
      const innerMask = {
        ...createShape('square', baseIndex + 1),
        name: 'Frame Cutout',
        isMask: true,
        position: { x: 0, y: 0, z: 0.08 },
        scale: { x: 3.1, y: 1.8, z: 1 },
      };
      return [outer, innerMask];
    }
    case 'three_panel': {
      const xs = [-2.25, 0, 2.25];
      return xs.map((x, idx) => ({
        ...createShape('square', baseIndex + idx),
        name: `Panel ${idx + 1}`,
        position: { x, y: 0, z: 0 },
        scale: { x: 1.65, y: 2.55, z: 1 },
        effect: {
          preset: (idx === 1 ? 'tunnel_vortex' : 'geometric_shimmer') as EffectPreset,
          color: idx === 1 ? '#8B7CF6' : '#38BDF8',
          secondaryColor: '#34D399',
          speed: 1.05,
          intensity: 1.25,
        },
      }));
    }
  }
}

export type SmartRecipeIconId = 'activity' | 'zap' | 'waves' | 'flame' | 'disc' | 'sun' | 'music' | 'sparkles';

export interface SmartReactiveRecipe {
  id: string;
  name: string;
  tag: string;
  preset: EffectPreset;
  color: string;
  secondaryColor: string;
  speed: number;
  intensity: number;
  audioBand?: AudioFrequencyBand;
  audioPatch: Partial<AudioReactiveSettings>;
  gradient: string;
  icon?: SmartRecipeIconId;
  isBuiltIn?: boolean;
}

export const SMART_REACTIVE_RECIPES: SmartReactiveRecipe[] = [
  {
    id: 'bass_pulse',
    name: 'Bass Pulse',
    tag: 'Low punch',
    preset: 'audio_radial',
    color: '#8B7CF6',
    secondaryColor: '#38BDF8',
    speed: 1.1,
    intensity: 1.35,
    audioBand: 'bass',
    audioPatch: { enabled: true, sensitivity: 1.6, reactIntensity: true, reactScale: true, reactSpeed: false },
    gradient: 'linear-gradient(135deg, #6855D6 0%, #38BDF8 100%)',
  },
  {
    id: 'strobe_beat',
    name: 'Strobe Beat',
    tag: 'High energy',
    preset: 'audio_spectrum',
    color: '#F43F5E',
    secondaryColor: '#FBBF24',
    speed: 1.55,
    intensity: 1.5,
    audioBand: 'highs',
    audioPatch: { enabled: true, sensitivity: 1.9, reactIntensity: true, reactSpeed: true, reactScale: false },
    gradient: 'linear-gradient(135deg, #F43F5E 0%, #FBBF24 100%)',
  },
  {
    id: 'vocal_shimmer',
    name: 'Vocal Shimmer',
    tag: 'Smooth glow',
    preset: 'audio_plasma',
    color: '#34D399',
    secondaryColor: '#A78BFA',
    speed: 0.78,
    intensity: 1.18,
    audioBand: 'mids',
    audioPatch: { enabled: true, sensitivity: 1.35, reactIntensity: true, reactSpeed: false, reactScale: false },
    gradient: 'linear-gradient(135deg, #34D399 0%, #A78BFA 100%)',
  },
  {
    id: 'ambient_drift',
    name: 'Ambient Drift',
    tag: 'Chill flow',
    preset: 'liquid_blobs',
    color: '#22D3EE',
    secondaryColor: '#6366F1',
    speed: 0.55,
    intensity: 1.05,
    audioBand: 'full',
    audioPatch: { enabled: true, sensitivity: 1.0, reactIntensity: true, reactSpeed: false, reactScale: false },
    gradient: 'linear-gradient(135deg, #22D3EE 0%, #6366F1 100%)',
  },
  {
    id: 'rhythm_split',
    name: 'Rhythm Split',
    tag: 'Crisp lines',
    preset: 'audio_waveform',
    color: '#EC4899',
    secondaryColor: '#22D3EE',
    speed: 1.3,
    intensity: 1.4,
    audioBand: 'full',
    audioPatch: { enabled: true, sensitivity: 1.7, reactIntensity: true, reactSpeed: true, reactScale: true },
    gradient: 'linear-gradient(135deg, #EC4899 0%, #22D3EE 100%)',
  },
  {
    id: 'peak_flash',
    name: 'Peak Flash',
    tag: 'Drop ready',
    preset: 'shape_aware_neon',
    color: '#F59E0B',
    secondaryColor: '#8B7CF6',
    speed: 1.4,
    intensity: 1.48,
    audioBand: 'bass',
    audioPatch: { enabled: true, sensitivity: 2.0, reactIntensity: true, reactSpeed: true, reactScale: false },
    gradient: 'linear-gradient(135deg, #F59E0B 0%, #8B7CF6 100%)',
    icon: 'zap',
    isBuiltIn: true,
  },
];

export interface QuickLayoutEntry {
  id: string;
  label: string;
  bgColor: string;
  bgColorEnd?: string;
  shapes: MappedShape[];
  isBuiltIn?: boolean;
  createdAt: number;
  updatedAt: number;
}

export const QUICK_LAYOUT_COLORS: string[] = [
  '#8B7CF6',
  '#22D3EE',
  '#34D399',
  '#F43F5E',
  '#F59E0B',
  '#EC4899',
  '#6366F1',
  '#38BDF8',
  '#10B981',
  '#A855F7',
  '#242136',
  '#0F172A',
];

export const CUSTOM_QUICK_LAYOUTS_KEY = 'lumenmap_custom_quick_layouts';
export const HIDDEN_BUILTIN_RIGS_KEY = 'lumenmap_hidden_builtin_rigs';

const BUILTIN_BG_COLORS: Record<QuickRigId, { start: string; end: string }> = {
  twin_columns: { start: '#22D3EE', end: '#8B7CF6' },
  dj_booth: { start: '#F43F5E', end: '#8B7CF6' },
  center_arch: { start: '#34D399', end: '#22D3EE' },
  corner_frame: { start: '#F59E0B', end: '#EC4899' },
  three_panel: { start: '#6366F1', end: '#38BDF8' },
};

export function getQuickLayoutBackground(entry: Pick<QuickLayoutEntry, 'bgColor' | 'bgColorEnd'>): string {
  const start = entry.bgColor || '#8B7CF6';
  if (entry.bgColorEnd && entry.bgColorEnd !== start) {
    return `linear-gradient(135deg, ${start} 0%, ${entry.bgColorEnd} 100%)`;
  }
  return start;
}

export function cloneShapesWithFreshIds(shapes: MappedShape[], seed = Date.now()): MappedShape[] {
  return shapes.map((s, idx) => {
    const cloned = JSON.parse(JSON.stringify(s)) as MappedShape;
    cloned.id = `shape_${seed}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
    return cloned;
  });
}

export function buildBuiltInQuickLayoutEntry(rigId: QuickRigId): QuickLayoutEntry {
  const meta = QUICK_RIG_LAYOUTS.find((r) => r.id === rigId)!;
  const colors = BUILTIN_BG_COLORS[rigId];
  return {
    id: `builtin_${rigId}`,
    label: meta.label,
    bgColor: colors.start,
    bgColorEnd: colors.end,
    shapes: buildQuickRigShapes(rigId, 0),
    isBuiltIn: true,
    createdAt: 0,
    updatedAt: 0,
  };
}

export function loadCustomQuickLayouts(): QuickLayoutEntry[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_QUICK_LAYOUTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QuickLayoutEntry =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.label === 'string' &&
        Array.isArray(item.shapes),
    );
  } catch {
    return [];
  }
}

export function saveCustomQuickLayouts(list: QuickLayoutEntry[]): void {
  try {
    window.localStorage.setItem(CUSTOM_QUICK_LAYOUTS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadHiddenBuiltInRigs(): string[] {
  try {
    const raw = window.localStorage.getItem(HIDDEN_BUILTIN_RIGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function saveHiddenBuiltInRigs(ids: string[]): void {
  try {
    window.localStorage.setItem(HIDDEN_BUILTIN_RIGS_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage errors
  }
}

export function exportQuickLayoutsJson(layouts: QuickLayoutEntry[]): string {
  return JSON.stringify(
    {
      version: 1,
      type: 'lumenmap_quick_layouts',
      exportedAt: new Date().toISOString(),
      layouts: layouts.map(({ isBuiltIn: _omit, ...rest }) => rest),
    },
    null,
    2,
  );
}

export function parseImportedQuickLayouts(rawText: string): QuickLayoutEntry[] {
  const parsed = JSON.parse(rawText);
  const candidates: unknown[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.layouts)
      ? parsed.layouts
      : parsed && Array.isArray(parsed?.shapes)
        ? [parsed]
        : [];
  const now = Date.now();
  const result: QuickLayoutEntry[] = [];
  for (let i = 0; i < candidates.length; i += 1) {
    const item = candidates[i] as Partial<QuickLayoutEntry> | null;
    if (!item || !Array.isArray(item.shapes) || item.shapes.length === 0) continue;
    const validShapes = item.shapes.filter(
      (s): s is MappedShape => Boolean(s) && typeof s === 'object' && 'type' in s && 'position' in s,
    );
    if (validShapes.length === 0) continue;
    const label = typeof item.label === 'string' && item.label.trim() ? item.label.trim().slice(0, 48) : `Layout ${i + 1}`;
    const bgColor = typeof item.bgColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(item.bgColor) ? item.bgColor : '#8B7CF6';
    const bgColorEnd =
      typeof item.bgColorEnd === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(item.bgColorEnd) ? item.bgColorEnd : undefined;
    result.push({
      id: `ql_${now}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      label,
      bgColor,
      bgColorEnd,
      shapes: cloneShapesWithFreshIds(validShapes, now + i),
      createdAt: now,
      updatedAt: now,
    });
  }
  return result;
}

export const CUSTOM_SMART_RECIPES_KEY = 'lumenmap_custom_smart_recipes';
export const HIDDEN_BUILTIN_RECIPES_KEY = 'lumenmap_hidden_builtin_recipes';
export const PINNED_SMART_RECIPES_KEY = 'lumenmap_pinned_smart_recipes';

const BUILTIN_RECIPE_ICONS: Record<string, SmartRecipeIconId> = {
  bass_pulse: 'disc',
  strobe_beat: 'zap',
  vocal_shimmer: 'sparkles',
  ambient_drift: 'waves',
  rhythm_split: 'activity',
  peak_flash: 'flame',
};

export function getSmartRecipeIconId(recipe: Pick<SmartReactiveRecipe, 'id' | 'icon'>): SmartRecipeIconId {
  if (recipe.icon) return recipe.icon;
  return BUILTIN_RECIPE_ICONS[recipe.id] ?? 'music';
}

export function getSmartRecipeGradient(recipe: Pick<SmartReactiveRecipe, 'color' | 'secondaryColor'>): string {
  const c1 = recipe.color || '#8B7CF6';
  const c2 = recipe.secondaryColor || '#38BDF8';
  return `linear-gradient(135deg, ${c1} 0%, ${c2} 100%)`;
}

export function loadCustomSmartRecipes(): SmartReactiveRecipe[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_SMART_RECIPES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SmartReactiveRecipe =>
        Boolean(item) && typeof item.id === 'string' && typeof item.name === 'string' && typeof item.preset === 'string',
    );
  } catch {
    return [];
  }
}

export function saveCustomSmartRecipes(list: SmartReactiveRecipe[]): void {
  try {
    window.localStorage.setItem(CUSTOM_SMART_RECIPES_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadHiddenBuiltInRecipes(): string[] {
  try {
    const raw = window.localStorage.getItem(HIDDEN_BUILTIN_RECIPES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function saveHiddenBuiltInRecipes(ids: string[]): void {
  try {
    window.localStorage.setItem(HIDDEN_BUILTIN_RECIPES_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage errors
  }
}

export function loadPinnedSmartRecipes(): string[] {
  try {
    const raw = window.localStorage.getItem(PINNED_SMART_RECIPES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function savePinnedSmartRecipes(ids: string[]): void {
  try {
    window.localStorage.setItem(PINNED_SMART_RECIPES_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage errors
  }
}

export function exportSmartRecipesJson(recipes: SmartReactiveRecipe[]): string {
  return JSON.stringify(
    {
      version: 1,
      type: 'lumenmap_smart_reactive',
      exportedAt: new Date().toISOString(),
      recipes: recipes.map(({ isBuiltIn: _omit, ...rest }) => rest),
    },
    null,
    2,
  );
}

export function parseImportedSmartRecipes(rawText: string): SmartReactiveRecipe[] {
  const parsed = JSON.parse(rawText);
  const candidates: unknown[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.recipes)
      ? parsed.recipes
      : parsed && typeof parsed?.preset === 'string'
        ? [parsed]
        : [];
  const now = Date.now();
  const validIcons: SmartRecipeIconId[] = ['activity', 'zap', 'waves', 'flame', 'disc', 'sun', 'music', 'sparkles'];
  const result: SmartReactiveRecipe[] = [];
  for (let i = 0; i < candidates.length; i += 1) {
    const item = candidates[i] as Partial<SmartReactiveRecipe> | null;
    if (!item || typeof item.preset !== 'string') continue;
    const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 36) : `Recipe ${i + 1}`;
    const tag = typeof item.tag === 'string' && item.tag.trim() ? item.tag.trim().slice(0, 20) : 'Custom';
    const color = typeof item.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(item.color) ? item.color : '#8B7CF6';
    const secondaryColor =
      typeof item.secondaryColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(item.secondaryColor)
        ? item.secondaryColor
        : '#38BDF8';
    const speed = typeof item.speed === 'number' && Number.isFinite(item.speed) ? Math.max(0.1, Math.min(3, item.speed)) : 1.1;
    const intensity =
      typeof item.intensity === 'number' && Number.isFinite(item.intensity)
        ? Math.max(0.2, Math.min(2.5, item.intensity))
        : 1.25;
    const icon = validIcons.includes(item.icon as SmartRecipeIconId) ? (item.icon as SmartRecipeIconId) : 'music';
    const rawPatch = (item.audioPatch && typeof item.audioPatch === 'object' ? item.audioPatch : {}) as Partial<AudioReactiveSettings>;
    result.push({
      id: `sr_${now}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      tag,
      preset: item.preset as EffectPreset,
      color,
      secondaryColor,
      speed,
      intensity,
      icon,
      gradient: getSmartRecipeGradient({ color, secondaryColor }),
      audioPatch: {
        enabled: rawPatch.enabled ?? true,
        sensitivity:
          typeof rawPatch.sensitivity === 'number' && Number.isFinite(rawPatch.sensitivity)
            ? Math.max(0.2, Math.min(3, rawPatch.sensitivity))
            : 1.5,
        reactIntensity: rawPatch.reactIntensity ?? true,
        reactSpeed: rawPatch.reactSpeed ?? false,
        reactScale: rawPatch.reactScale ?? false,
        idleMode: rawPatch.idleMode === 'flat' ? 'flat' : 'preview',
      },
    });
  }
  return result;
}


