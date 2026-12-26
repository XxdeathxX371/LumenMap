import {
  TimelineAudioTrack,
  TimelineCue,
  TimelineEasing,
  TimelineKeyframe,
  TimelineOverrides,
  TimelineParamTarget,
  TimelineParamTrack,
  TimelineSequence,
  TimelineSnapMode,
  TimelineTransitionType,
} from '../types/studio';

export interface TimelineParamDef {
  target: TimelineParamTarget;
  label: string;
  shortLabel: string;
  category: 'Look & Light' | 'Motion & Transform' | 'Effects' | 'Live BG Removal';
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit: string;
  color: string;
}

export const TIMELINE_PARAM_DEFS: TimelineParamDef[] = [
  {
    target: 'opacity',
    label: 'Opacity',
    shortLabel: 'Opacity',
    category: 'Look & Light',
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 1,
    unit: '%',
    color: '#8B7CF6',
  },
  {
    target: 'intensity',
    label: 'Brightness / Intensity',
    shortLabel: 'Bright',
    category: 'Look & Light',
    min: 0,
    max: 2,
    step: 0.02,
    defaultValue: 1,
    unit: '×',
    color: '#34D399',
  },
  {
    target: 'hue',
    label: 'Color Hue Shift',
    shortLabel: 'Hue',
    category: 'Look & Light',
    min: -180,
    max: 180,
    step: 1,
    defaultValue: 0,
    unit: '°',
    color: '#22D3EE',
  },
  {
    target: 'speed',
    label: 'Animation Speed',
    shortLabel: 'Speed',
    category: 'Motion & Transform',
    min: 0,
    max: 3,
    step: 0.05,
    defaultValue: 1,
    unit: '×',
    color: '#F59E0B',
  },
  {
    target: 'scale',
    label: 'Scale Multiplier',
    shortLabel: 'Scale',
    category: 'Motion & Transform',
    min: 0.2,
    max: 2.2,
    step: 0.02,
    defaultValue: 1,
    unit: '×',
    color: '#A78BFA',
  },
  {
    target: 'rotation',
    label: 'Rotation Offset',
    shortLabel: 'Rotate',
    category: 'Motion & Transform',
    min: -180,
    max: 180,
    step: 1,
    defaultValue: 0,
    unit: '°',
    color: '#38BDF8',
  },
  {
    target: 'fxAmount',
    label: 'FX Stack Strength',
    shortLabel: 'FX',
    category: 'Effects',
    min: 0,
    max: 1.5,
    step: 0.02,
    defaultValue: 1,
    unit: '×',
    color: '#EC4899',
  },
  {
    target: 'bgStrength',
    label: 'BG Removal Strength',
    shortLabel: 'BG Cut',
    category: 'Live BG Removal',
    min: 0.01,
    max: 0.85,
    step: 0.01,
    defaultValue: 0.14,
    unit: '%',
    color: '#F472B6',
  },
  {
    target: 'bgSoftness',
    label: 'BG Removal Softness',
    shortLabel: 'BG Soft',
    category: 'Live BG Removal',
    min: 0.01,
    max: 0.45,
    step: 0.01,
    defaultValue: 0.12,
    unit: '%',
    color: '#FB7185',
  },
  {
    target: 'bgDespill',
    label: 'BG Edge Cleanup',
    shortLabel: 'BG Clean',
    category: 'Live BG Removal',
    min: 0,
    max: 1,
    step: 0.02,
    defaultValue: 0.35,
    unit: '%',
    color: '#F9A8D4',
  },
];

export const TIMELINE_PARAM_MAP: Record<TimelineParamTarget, TimelineParamDef> =
  Object.fromEntries(TIMELINE_PARAM_DEFS.map((d) => [d.target, d])) as Record<
    TimelineParamTarget,
    TimelineParamDef
  >;

export const TIMELINE_EASING_OPTIONS: Array<{ id: TimelineEasing; label: string }> = [
  { id: 'linear', label: 'Linear' },
  { id: 'ease_in', label: 'Ease In' },
  { id: 'ease_out', label: 'Ease Out' },
  { id: 'ease_in_out', label: 'Ease I/O' },
  { id: 'step', label: 'Step' },
  { id: 'bounce', label: 'Bounce' },
];

export const TIMELINE_TRANSITION_OPTIONS: Array<{ id: TimelineTransitionType; label: string }> = [
  { id: 'cut', label: 'Cut' },
  { id: 'crossfade', label: 'Crossfade' },
  { id: 'dip_black', label: 'Dip Black' },
  { id: 'wipe_left', label: 'Wipe Left' },
  { id: 'wipe_right', label: 'Wipe Right' },
];

export const CUE_COLOR_SWATCHES = [
  '#8B7CF6',
  '#34D399',
  '#22D3EE',
  '#F59E0B',
  '#EC4899',
  '#F43F5E',
];

export function formatParamDisplay(target: TimelineParamTarget, value: number): string {
  const def = TIMELINE_PARAM_MAP[target];
  if (def.unit === '%') return `${Math.round(value * 100)}%`;
  if (def.unit === '°') return `${Math.round(value)}°`;
  return `${value.toFixed(2)}×`;
}

export function formatTimelineTime(sec: number, showTenths = true): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  if (!showTenths) return `${m}:${String(s).padStart(2, '0')}`;
  const t = Math.floor((safe - Math.floor(safe)) * 10);
  return `${m}:${String(s).padStart(2, '0')}.${t}`;
}

export function applyEasing(t: number, easing: TimelineEasing): number {
  const x = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'ease_in':
      return x * x * x;
    case 'ease_out': {
      const inv = 1 - x;
      return 1 - inv * inv * inv;
    }
    case 'ease_in_out':
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case 'step':
      return x < 1 ? 0 : 1;
    case 'bounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      if (x < 1 / d1) return n1 * x * x;
      if (x < 2 / d1) {
        const k = x - 1.5 / d1;
        return n1 * k * k + 0.75;
      }
      if (x < 2.5 / d1) {
        const k = x - 2.25 / d1;
        return n1 * k * k + 0.9375;
      }
      const k = x - 2.625 / d1;
      return n1 * k * k + 0.984375;
    }
    case 'linear':
    default:
      return x;
  }
}

export function evaluateParamTrack(track: TimelineParamTrack, localTimeSec: number): number | null {
  if (!track.enabled || track.keyframes.length === 0) return null;
  const sorted = [...track.keyframes].sort((a, b) => a.timeSec - b.timeSec);
  if (localTimeSec <= sorted[0].timeSec) return sorted[0].value;
  const last = sorted[sorted.length - 1];
  if (localTimeSec >= last.timeSec) return last.value;
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (localTimeSec >= a.timeSec && localTimeSec <= b.timeSec) {
      const span = Math.max(0.0001, b.timeSec - a.timeSec);
      const u = applyEasing((localTimeSec - a.timeSec) / span, a.easing);
      return a.value + (b.value - a.value) * u;
    }
  }
  return last.value;
}

export function getSnapIntervalSec(snapMode: TimelineSnapMode, bpm: number): number {
  const safeBpm = Math.max(40, Math.min(240, bpm || 120));
  const beatSec = 60 / safeBpm;
  if (snapMode === 'beat') return beatSec;
  if (snapMode === 'bar') return beatSec * 4;
  if (snapMode === 'second') return 0.5;
  return 0;
}

export function snapTimeSec(
  rawTime: number,
  snapMode: TimelineSnapMode,
  bpm: number,
  extraTargets: number[] = [],
  thresholdSec = 0.14,
): number {
  const clamped = Math.max(0, rawTime);
  if (snapMode === 'off') return Math.round(clamped * 100) / 100;
  let best = clamped;
  let bestDist = thresholdSec;

  const interval = getSnapIntervalSec(snapMode, bpm);
  if (interval > 0) {
    const grid = Math.round(clamped / interval) * interval;
    const d = Math.abs(grid - clamped);
    if (d <= bestDist) {
      best = grid;
      bestDist = d;
    }
  }
  for (const target of extraTargets) {
    const d = Math.abs(target - clamped);
    if (d <= bestDist) {
      best = target;
      bestDist = d;
    }
  }
  return Math.max(0, Math.round(best * 1000) / 1000);
}

export function getTimelineTotalSec(seq: TimelineSequence): number {
  const cueEnd = seq.cues.reduce((max, c) => Math.max(max, c.startSec + c.durationSec), 0);
  const audioEnd = seq.audioTrack && !seq.audioTrack.muted
    ? Math.max(0, seq.audioTrack.offsetSec + seq.audioTrack.durationSec)
    : 0;
  return Math.max(4, cueEnd, audioEnd);
}

export function reflowCuesBackToBack(cues: TimelineCue[]): TimelineCue[] {
  let cursor = 0;
  return cues.map((cue) => {
    const next = { ...cue, startSec: Math.round(cursor * 1000) / 1000 };
    cursor += Math.max(0.4, cue.durationSec);
    return next;
  });
}

export function createParamTrack(
  target: TimelineParamTarget,
  clipDurationSec: number,
  scopeShapeId?: string,
): TimelineParamTrack {
  const def = TIMELINE_PARAM_MAP[target];
  const uid = `pt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const startVal = target === 'opacity' ? 0 : def.defaultValue;
  const endVal = def.defaultValue;
  const kfs: TimelineKeyframe[] = [
    {
      id: `kf_${Date.now()}_a`,
      timeSec: 0,
      value: startVal,
      easing: 'ease_in_out',
    },
    {
      id: `kf_${Date.now()}_b`,
      timeSec: Math.max(0.2, Math.round(Math.min(clipDurationSec, clipDurationSec * 0.6) * 100) / 100),
      value: endVal,
      easing: 'ease_in_out',
    },
  ];
  return {
    id: uid,
    target,
    label: def.label,
    scopeShapeId,
    enabled: true,
    keyframes: kfs,
  };
}

export function splitCueAtTime(cue: TimelineCue, globalTimeSec: number): [TimelineCue, TimelineCue] | null {
  const localSplit = globalTimeSec - cue.startSec;
  if (localSplit <= 0.35 || localSplit >= cue.durationSec - 0.35) return null;
  const leftDur = Math.round(localSplit * 1000) / 1000;
  const rightDur = Math.round((cue.durationSec - leftDur) * 1000) / 1000;

  const leftTracks: TimelineParamTrack[] = [];
  const rightTracks: TimelineParamTrack[] = [];

  for (const track of cue.paramTracks ?? []) {
    const boundaryVal = evaluateParamTrack(track, leftDur);
    const lKfs = track.keyframes
      .filter((k) => k.timeSec < leftDur)
      .map((k) => ({ ...k, id: `kf_${Math.random().toString(36).slice(2, 8)}` }));
    const rKfs = track.keyframes
      .filter((k) => k.timeSec > leftDur)
      .map((k) => ({
        ...k,
        id: `kf_${Math.random().toString(36).slice(2, 8)}`,
        timeSec: Math.round((k.timeSec - leftDur) * 1000) / 1000,
      }));
    if (boundaryVal !== null) {
      lKfs.push({
        id: `kf_${Math.random().toString(36).slice(2, 8)}`,
        timeSec: leftDur,
        value: boundaryVal,
        easing: 'linear',
      });
      rKfs.unshift({
        id: `kf_${Math.random().toString(36).slice(2, 8)}`,
        timeSec: 0,
        value: boundaryVal,
        easing: 'linear',
      });
    }
    leftTracks.push({
      ...track,
      id: `pt_${Math.random().toString(36).slice(2, 8)}`,
      keyframes: lKfs,
    });
    rightTracks.push({
      ...track,
      id: `pt_${Math.random().toString(36).slice(2, 8)}`,
      keyframes: rKfs,
    });
  }

  const leftCue: TimelineCue = {
    ...cue,
    id: cue.id,
    durationSec: leftDur,
    paramTracks: leftTracks,
  };
  const rightCue: TimelineCue = {
    ...cue,
    id: `cue_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    startSec: Math.round((cue.startSec + leftDur) * 1000) / 1000,
    durationSec: rightDur,
    transitionIn: { type: 'cut', durationSec: 0.4 },
    paramTracks: rightTracks,
  };
  return [leftCue, rightCue];
}

export function duplicateCueInList(cues: TimelineCue[], cueId: string, rippleEdit: boolean): TimelineCue[] {
  const idx = cues.findIndex((c) => c.id === cueId);
  if (idx < 0) return cues;
  const src = cues[idx];
  const clone: TimelineCue = {
    ...src,
    id: `cue_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    startSec: Math.round((src.startSec + src.durationSec) * 1000) / 1000,
    paramTracks: (src.paramTracks ?? []).map((pt) => ({
      ...pt,
      id: `pt_${Math.random().toString(36).slice(2, 8)}`,
      keyframes: pt.keyframes.map((k) => ({
        ...k,
        id: `kf_${Math.random().toString(36).slice(2, 8)}`,
      })),
    })),
  };
  const next = [...cues.slice(0, idx + 1), clone, ...cues.slice(idx + 1)];
  return rippleEdit ? reflowCuesBackToBack(next) : next;
}

export function computeTimelineOverrides(
  seq: TimelineSequence,
  playheadSec: number,
  fallbackSceneId: string,
): TimelineOverrides {
  const sorted = [...seq.cues].sort((a, b) => a.startSec - b.startSec);
  if (sorted.length === 0) {
    return { activeSceneId: fallbackSceneId, params: {} };
  }

  let activeIdx = sorted.findIndex(
    (c) => playheadSec >= c.startSec && playheadSec < c.startSec + c.durationSec,
  );
  if (activeIdx < 0) {
    // Hold closest cue if playhead sits in a small gap or at exact end
    const past = sorted.filter((c) => c.startSec <= playheadSec);
    activeIdx = past.length > 0 ? sorted.indexOf(past[past.length - 1]) : 0;
  }

  const cue = sorted[activeIdx];
  const prevCue = activeIdx > 0 ? sorted[activeIdx - 1] : null;
  const localTime = Math.max(0, playheadSec - cue.startSec);

  const params: Partial<Record<TimelineParamTarget, number>> = {};
  const scopedParams: Record<string, Partial<Record<TimelineParamTarget, number>>> = {};

  for (const track of cue.paramTracks ?? []) {
    const val = evaluateParamTrack(track, localTime);
    if (val === null) continue;
    if (track.scopeShapeId) {
      if (!scopedParams[track.scopeShapeId]) scopedParams[track.scopeShapeId] = {};
      scopedParams[track.scopeShapeId][track.target] = val;
    } else {
      params[track.target] = val;
    }
  }

  const trans = cue.transitionIn;
  let outgoingSceneId: string | null = null;
  let transitionType: TimelineTransitionType = 'cut';
  let transitionProgress = 1;
  let fadeBlack = 0;
  let wipeProgress = 1;
  let wipeDir: 'left' | 'right' | undefined;

  if (trans && trans.type !== 'cut' && trans.durationSec > 0.05 && localTime < trans.durationSec) {
    const p = Math.max(0, Math.min(1, localTime / trans.durationSec));
    const eased = applyEasing(p, 'ease_in_out');
    transitionType = trans.type;
    transitionProgress = eased;
    outgoingSceneId = prevCue?.sceneId ?? null;

    if (trans.type === 'dip_black') {
      // Fade down to black across first half, rise on second half
      fadeBlack = p < 0.5 ? p * 2 : (1 - p) * 2;
    } else if (trans.type === 'crossfade') {
      // Smooth visual cross-dissolve using global scene opacity envelope when scene changes
      fadeBlack = prevCue && prevCue.sceneId !== cue.sceneId ? 0 : 0;
    } else if (trans.type === 'wipe_left') {
      wipeProgress = eased;
      wipeDir = 'left';
    } else if (trans.type === 'wipe_right') {
      wipeProgress = eased;
      wipeDir = 'right';
    }
  }

  return {
    activeSceneId: cue.sceneId,
    outgoingSceneId,
    transitionType,
    transitionProgress,
    fadeBlack,
    wipeProgress,
    wipeDir,
    params,
    scopedParams: Object.keys(scopedParams).length > 0 ? scopedParams : undefined,
  };
}

export function createDefaultTimelineSequence(initialBpm = 120, legacyCues?: TimelineCue[]): TimelineSequence {
  return {
    cues: legacyCues ? reflowCuesBackToBack(legacyCues) : [],
    bpm: initialBpm,
    snapMode: 'beat',
    rippleEdit: true,
    loopEnabled: true,
    zoomPxPerSec: 64,
    audioTrack: null,
  };
}

export async function decodeAudioWaveformPeaks(
  file: File,
  targetBins = 220,
): Promise<{ durationSec: number; peaks: number[] }> {
  const arrayBuf = await file.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
    const channelData = decoded.getChannelData(0);
    const blockSize = Math.max(1, Math.floor(channelData.length / targetBins));
    const peaks: number[] = [];
    let maxPeak = 0.001;
    for (let i = 0; i < targetBins; i++) {
      const start = i * blockSize;
      const end = Math.min(channelData.length, start + blockSize);
      let peak = 0;
      const stride = Math.max(1, Math.floor((end - start) / 64));
      for (let j = start; j < end; j += stride) {
        const amp = Math.abs(channelData[j]);
        if (amp > peak) peak = amp;
      }
      peaks.push(peak);
      if (peak > maxPeak) maxPeak = peak;
    }
    return {
      durationSec: Math.round(decoded.duration * 100) / 100,
      peaks: peaks.map((p) => Math.round((p / maxPeak) * 1000) / 1000),
    };
  } finally {
    void ctx.close().catch(() => {});
  }
}

export function buildEmptyAudioTrack(name: string, durationSec: number, peaks: number[], mediaRef?: string): TimelineAudioTrack {
  return {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    mediaRef,
    durationSec,
    offsetSec: 0,
    volume: 0.85,
    muted: false,
    peaks,
  };
}
