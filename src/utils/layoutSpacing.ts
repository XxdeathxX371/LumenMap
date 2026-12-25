export interface LayoutSpacingConfig {
  newProjectMargin: number;
  openProjectMargin: number;
  editorBarMargin: number;
  editorBarGap: number;
}

export const LAYOUT_SPACING_STORAGE_KEY = 'lumenmap_layout_spacing_v1';

export const DEFAULT_LAYOUT_SPACING: LayoutSpacingConfig = {
  newProjectMargin: 12,
  openProjectMargin: 12,
  editorBarMargin: 12,
  editorBarGap: 8,
};

export const LAYOUT_SPACING_PRESETS: Record<
  'compact' | 'default' | 'spacious',
  { label: string; values: LayoutSpacingConfig }
> = {
  compact: {
    label: 'Compact',
    values: {
      newProjectMargin: 8,
      openProjectMargin: 8,
      editorBarMargin: 8,
      editorBarGap: 6,
    },
  },
  default: {
    label: 'Default',
    values: { ...DEFAULT_LAYOUT_SPACING },
  },
  spacious: {
    label: 'Spacious',
    values: {
      newProjectMargin: 20,
      openProjectMargin: 20,
      editorBarMargin: 18,
      editorBarGap: 12,
    },
  },
};

function clampPx(val: unknown, fallback: number, min = 0, max = 36): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(min, Math.min(max, n)));
}

export function normalizeLayoutSpacing(input?: Partial<LayoutSpacingConfig> | null): LayoutSpacingConfig {
  return {
    newProjectMargin: clampPx(input?.newProjectMargin, DEFAULT_LAYOUT_SPACING.newProjectMargin, 0, 32),
    openProjectMargin: clampPx(input?.openProjectMargin, DEFAULT_LAYOUT_SPACING.openProjectMargin, 0, 32),
    editorBarMargin: clampPx(input?.editorBarMargin, DEFAULT_LAYOUT_SPACING.editorBarMargin, 4, 32),
    editorBarGap: clampPx(input?.editorBarGap, DEFAULT_LAYOUT_SPACING.editorBarGap, 2, 24),
  };
}

export function loadLayoutSpacing(): LayoutSpacingConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_LAYOUT_SPACING };
  try {
    const raw = localStorage.getItem(LAYOUT_SPACING_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LAYOUT_SPACING };
    return normalizeLayoutSpacing(JSON.parse(raw) as Partial<LayoutSpacingConfig>);
  } catch {
    return { ...DEFAULT_LAYOUT_SPACING };
  }
}

export function saveLayoutSpacing(config: LayoutSpacingConfig): LayoutSpacingConfig {
  const normalized = normalizeLayoutSpacing(config);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(LAYOUT_SPACING_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // ignore storage write errors
    }
    applyLayoutSpacingCssVars(normalized);
  }
  return normalized;
}

export function applyLayoutSpacingCssVars(config: LayoutSpacingConfig): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.setProperty('--lumen-new-project-margin', `${config.newProjectMargin}px`);
  root.style.setProperty('--lumen-open-project-margin', `${config.openProjectMargin}px`);
  root.style.setProperty('--lumen-editor-bar-margin', `${config.editorBarMargin}px`);
  root.style.setProperty('--lumen-editor-bar-gap', `${config.editorBarGap}px`);
}
