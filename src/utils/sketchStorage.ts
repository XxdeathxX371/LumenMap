import { SketchAnimationData, SketchAnimationSettings } from '../types/studio';

export const SKETCH_STORAGE_KEY = 'lumenmap_sketch_animations_v1';

export const DEFAULT_SKETCH_SETTINGS: SketchAnimationSettings = {
  style: 'loop',
  playOnce: false,
  fps: 12,
  onionSkin: true,
  onionSkinOpacity: 22,
  onionSkinFrames: 1,
  firstFrameReference: false,
};

export const SKETCH_COLOR_SWATCHES: Array<{ hex: string; label: string }> = [
  { hex: '#FFFFFF', label: 'White' },
  { hex: '#FF4D2D', label: 'Red-Orange' },
  { hex: '#FF9500', label: 'Orange' },
  { hex: '#A3E635', label: 'Lime' },
  { hex: '#22C55E', label: 'Green' },
  { hex: '#22D3EE', label: 'Cyan' },
  { hex: '#3B82F6', label: 'Blue' },
  { hex: '#8B7CF6', label: 'Violet' },
  { hex: '#EC4899', label: 'Magenta' },
  { hex: '#FACC15', label: 'Yellow' },
];

export function loadSavedSketches(): SketchAnimationData[] {
  try {
    const raw = localStorage.getItem(SKETCH_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SketchAnimationData =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        Array.isArray(item.frames) &&
        item.frames.length > 0,
    );
  } catch {
    return [];
  }
}

export function saveSketches(list: SketchAnimationData[]): boolean {
  try {
    localStorage.setItem(SKETCH_STORAGE_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export function upsertSketch(sketch: SketchAnimationData): SketchAnimationData[] {
  const existing = loadSavedSketches();
  const idx = existing.findIndex((s) => s.id === sketch.id);
  const next =
    idx >= 0
      ? [sketch, ...existing.filter((s) => s.id !== sketch.id)]
      : [sketch, ...existing];
  // Keep latest 20 sketches to avoid hitting localStorage quota
  const trimmed = next.slice(0, 20);
  saveSketches(trimmed);
  return trimmed;
}

export function removeSketch(id: string): SketchAnimationData[] {
  const next = loadSavedSketches().filter((s) => s.id !== id);
  saveSketches(next);
  return next;
}

export function formatRelativeTime(isoDate: string): string {
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return '0 minutes ago';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 1) return '0 minutes ago';
  if (diffMin === 1) return '1 minute ago';
  if (diffMin < 60) return `${diffMin} minutes ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr === 1) return '1 hour ago';
  if (diffHr < 24) return `${diffHr} hours ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return '1 day ago';
  return `${diffDays} days ago`;
}

export function createBlankFrameDataUrl(width = 512, height = 288): string {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c.toDataURL('image/png');
}
