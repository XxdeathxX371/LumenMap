import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Magnet,
  Music,
  Palette,
  Pause,
  Play,
  Plus,
  Redo2,
  Repeat,
  Scissors,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  ScenePreset,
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
import {
  CUE_COLOR_SWATCHES,
  TIMELINE_EASING_OPTIONS,
  TIMELINE_PARAM_DEFS,
  TIMELINE_PARAM_MAP,
  TIMELINE_TRANSITION_OPTIONS,
  applyEasing,
  buildEmptyAudioTrack,
  createParamTrack,
  decodeAudioWaveformPeaks,
  duplicateCueInList,
  formatParamDisplay,
  formatTimelineTime,
  getTimelineTotalSec,
  reflowCuesBackToBack,
  snapTimeSec,
  splitCueAtTime,
} from '../utils/timelineEngine';

interface TimelineModalProps {
  isOpen: boolean;
  onClose: () => void;
  scenes: ScenePreset[];
  activeSceneId: string;
  onSelectScene: (id: string) => void;
  onAddScene: () => void;
  sequence: TimelineSequence;
  onChangeSequence: (seq: TimelineSequence) => void;
  playing: boolean;
  onTogglePlaying: (next?: boolean) => void;
  playhead: number;
  onSeekPlayhead: (sec: number) => void;
  overrides: TimelineOverrides | null;
  onAudioFileSelected?: (file: File) => void;
  audioUrl?: string | null;
}

const LANE_HEIGHT = 48;
const SNAP_CYCLE: TimelineSnapMode[] = ['off', 'beat', 'bar', 'second'];
const SNAP_LABELS: Record<TimelineSnapMode, string> = {
  off: 'Free',
  beat: 'Beat',
  bar: 'Bar',
  second: '0.5s',
};

function getScenePreviewGradient(scene?: ScenePreset): string {
  const sh = scene?.shapes?.[0];
  if (!sh) return 'linear-gradient(135deg, #242136, #161424)';
  return `linear-gradient(135deg, ${sh.effect.color || '#8B7CF6'}, ${sh.effect.secondaryColor || '#34D399'})`;
}

export const TimelineModal: React.FC<TimelineModalProps> = ({
  isOpen,
  onClose,
  scenes,
  activeSceneId,
  onSelectScene,
  onAddScene,
  sequence,
  onChangeSequence,
  playing,
  onTogglePlaying,
  playhead,
  onSeekPlayhead,
  overrides,
  onAudioFileSelected,
  audioUrl,
}) => {
  const [mode, setMode] = useState<'scenes' | 'timeline'>('scenes');
  const [selectedCueId, setSelectedCueId] = useState<string | null>(null);
  const [expandedCueIds, setExpandedCueIds] = useState<Record<string, boolean>>({});
  const [selectedKf, setSelectedKf] = useState<{
    cueId: string;
    trackId: string;
    kfId: string;
  } | null>(null);
  const [showParamPickerForCue, setShowParamPickerForCue] = useState<string | null>(null);
  const [showTransitionForCue, setShowTransitionForCue] = useState<string | null>(null);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [addSceneMenuOpen, setAddSceneMenuOpen] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [dragCueTooltip, setDragCueTooltip] = useState<string | null>(null);
  const [reorderPreviewIdx, setReorderPreviewIdx] = useState<number | null>(null);

  // Dedicated Timeline Undo / Redo stacks
  const [undoStack, setUndoStack] = useState<TimelineSequence[]>([]);
  const [redoStack, setRedoStack] = useState<TimelineSequence[]>([]);

  // Tap BPM state
  const tapTimesRef = useRef<number[]>([]);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const waveformCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Active pointer drag ref
  const dragRef = useRef<{
    kind: 'scrub' | 'resize_right' | 'resize_left' | 'reorder' | 'kf' | 'audio_offset';
    cueId?: string;
    trackId?: string;
    kfId?: string;
    startX: number;
    startY: number;
    origStart?: number;
    origDur?: number;
    origVal?: number;
    origTime?: number;
    origOffset?: number;
    snapshot: TimelineSequence;
    moved: boolean;
  } | null>(null);

  const cues = sequence.cues;
  const pxPerSec = Math.max(24, Math.min(180, sequence.zoomPxPerSec || 64));
  const totalSec = getTimelineTotalSec(sequence);
  const timelineWidthPx = Math.max(600, Math.ceil((totalSec + 3) * pxPerSec));

  const selectedCue = useMemo(
    () => cues.find((c) => c.id === selectedCueId) ?? null,
    [cues, selectedCueId],
  );

  const activeScene = useMemo(() => {
    const id = overrides?.activeSceneId ?? activeSceneId;
    return scenes.find((s) => s.id === id) ?? scenes[0];
  }, [activeSceneId, overrides?.activeSceneId, scenes]);

  const outgoingScene = useMemo(() => {
    if (!overrides?.outgoingSceneId) return null;
    return scenes.find((s) => s.id === overrides.outgoingSceneId) ?? null;
  }, [overrides?.outgoingSceneId, scenes]);

  const snapTargets = useMemo(() => {
    const pts: number[] = [];
    for (const c of cues) {
      pts.push(c.startSec, c.startSec + c.durationSec);
    }
    return pts;
  }, [cues]);

  const activeKfObj = useMemo(() => {
    if (!selectedKf) return null;
    const cue = cues.find((c) => c.id === selectedKf.cueId);
    const track = cue?.paramTracks?.find((pt) => pt.id === selectedKf.trackId);
    const kf = track?.keyframes.find((k) => k.id === selectedKf.kfId);
    if (!cue || !track || !kf) return null;
    return { cue, track, kf, def: TIMELINE_PARAM_MAP[track.target] };
  }, [cues, selectedKf]);

  const pushHistory = (prev: TimelineSequence) => {
    setUndoStack((st) => [...st.slice(-29), prev]);
    setRedoStack([]);
  };

  const commitSequence = (next: TimelineSequence, record = true) => {
    if (record) pushHistory(sequence);
    onChangeSequence(next);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((st) => st.slice(0, -1));
    setRedoStack((st) => [...st, sequence]);
    onChangeSequence(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((st) => st.slice(0, -1));
    setUndoStack((st) => [...st, sequence]);
    onChangeSequence(next);
  };

  // Render waveform canvas whenever peaks, zoom, or offset change
  useEffect(() => {
    const canvas = waveformCanvasRef.current;
    const track = sequence.audioTrack;
    if (!canvas || !track || track.peaks.length === 0) return;
    const w = Math.max(40, Math.round(track.durationSec * pxPerSec));
    const h = 38;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    const barCount = track.peaks.length;
    const barW = w / barCount;
    ctx.fillStyle = track.muted ? 'rgba(158,153,184,0.35)' : 'rgba(52,211,153,0.78)';
    for (let i = 0; i < barCount; i++) {
      const amp = Math.max(0.06, track.peaks[i]);
      const bh = amp * (h - 6);
      const x = i * barW;
      const y = (h - bh) / 2;
      ctx.fillRect(x, y, Math.max(1.5, barW - 1), bh);
    }
  }, [pxPerSec, sequence.audioTrack]);

  // Global pointer drag handling for scrub, resize, reorder, keyframe drag, audio offset
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;

      if (drag.kind === 'scrub') {
        const ruler = rulerRef.current;
        if (!ruler) return;
        const rect = ruler.getBoundingClientRect();
        const rawSec = Math.max(0, (e.clientX - rect.left) / pxPerSec);
        const snapped = snapTimeSec(rawSec, sequence.snapMode, sequence.bpm, snapTargets, 0.12);
        onSeekPlayhead(snapped);
        return;
      }

      if (drag.kind === 'audio_offset' && sequence.audioTrack) {
        const deltaSec = dx / pxPerSec;
        const nextOffset = Math.max(0, snapTimeSec((drag.origOffset ?? 0) + deltaSec, sequence.snapMode, sequence.bpm, [], 0.12));
        onChangeSequence({
          ...drag.snapshot,
          audioTrack: { ...drag.snapshot.audioTrack!, offsetSec: nextOffset },
        });
        return;
      }

      if (drag.kind === 'resize_right' && drag.cueId) {
        const deltaSec = dx / pxPerSec;
        const rawDur = Math.max(0.5, Math.min(120, (drag.origDur ?? 3) + deltaSec));
        const endSec = snapTimeSec(
          (drag.origStart ?? 0) + rawDur,
          sequence.snapMode,
          sequence.bpm,
          snapTargets.filter((t) => Math.abs(t - ((drag.origStart ?? 0) + (drag.origDur ?? 0))) > 0.01),
          0.14,
        );
        const nextDur = Math.max(0.5, Math.round((endSec - (drag.origStart ?? 0)) * 100) / 100);
        setDragCueTooltip(`${nextDur.toFixed(1)}s`);
        const updated = drag.snapshot.cues.map((c) =>
          c.id === drag.cueId ? { ...c, durationSec: nextDur } : c,
        );
        onChangeSequence({
          ...drag.snapshot,
          cues: sequence.rippleEdit ? reflowCuesBackToBack(updated) : updated,
        });
        return;
      }

      if (drag.kind === 'resize_left' && drag.cueId) {
        const deltaSec = dx / pxPerSec;
        const origEnd = (drag.origStart ?? 0) + (drag.origDur ?? 3);
        const nextStart = snapTimeSec(
          Math.max(0, Math.min(origEnd - 0.5, (drag.origStart ?? 0) + deltaSec)),
          sequence.snapMode,
          sequence.bpm,
          [],
          0.14,
        );
        const nextDur = Math.max(0.5, Math.round((origEnd - nextStart) * 100) / 100);
        setDragCueTooltip(`${nextDur.toFixed(1)}s`);
        const updated = drag.snapshot.cues.map((c) =>
          c.id === drag.cueId ? { ...c, startSec: nextStart, durationSec: nextDur } : c,
        );
        onChangeSequence({
          ...drag.snapshot,
          cues: sequence.rippleEdit ? reflowCuesBackToBack(updated) : updated,
        });
        return;
      }

      if (drag.kind === 'reorder' && drag.cueId && drag.moved) {
        const targetTime = (drag.origStart ?? 0) + (drag.origDur ?? 0) / 2 + dx / pxPerSec;
        const sorted = [...drag.snapshot.cues].sort((a, b) => a.startSec - b.startSec);
        let insertIdx = sorted.findIndex((c) => targetTime < c.startSec + c.durationSec / 2);
        if (insertIdx < 0) insertIdx = sorted.length;
        setReorderPreviewIdx(insertIdx);
        return;
      }

      if (drag.kind === 'kf' && drag.cueId && drag.trackId && drag.kfId) {
        const cue = drag.snapshot.cues.find((c) => c.id === drag.cueId);
        const track = cue?.paramTracks?.find((pt) => pt.id === drag.trackId);
        if (!cue || !track) return;
        const def = TIMELINE_PARAM_MAP[track.target];
        const rawTime = Math.max(0, Math.min(cue.durationSec, (drag.origTime ?? 0) + dx / pxPerSec));
        const nextTime = snapTimeSec(rawTime, sequence.snapMode, sequence.bpm, [0, cue.durationSec], 0.1);
        const valRange = def.max - def.min;
        const rawVal = (drag.origVal ?? def.defaultValue) - (dy / (LANE_HEIGHT - 12)) * valRange;
        const clampedVal = Math.max(
          def.min,
          Math.min(def.max, Math.round(rawVal / def.step) * def.step),
        );
        const updatedCues = drag.snapshot.cues.map((c) => {
          if (c.id !== drag.cueId) return c;
          return {
            ...c,
            paramTracks: (c.paramTracks ?? []).map((pt) => {
              if (pt.id !== drag.trackId) return pt;
              return {
                ...pt,
                keyframes: pt.keyframes.map((k) =>
                  k.id === drag.kfId ? { ...k, timeSec: nextTime, value: clampedVal } : k,
                ),
              };
            }),
          };
        });
        onChangeSequence({ ...drag.snapshot, cues: updatedCues });
        setDragCueTooltip(formatParamDisplay(track.target, clampedVal));
      }
    };

    const onUp = () => {
      const drag = dragRef.current;
      if (!drag) return;
      if (drag.kind === 'reorder' && drag.cueId && drag.moved && reorderPreviewIdx !== null) {
        const sorted = [...drag.snapshot.cues].sort((a, b) => a.startSec - b.startSec);
        const fromIdx = sorted.findIndex((c) => c.id === drag.cueId);
        if (fromIdx >= 0) {
          const [movedItem] = sorted.splice(fromIdx, 1);
          const adjIdx = reorderPreviewIdx > fromIdx ? reorderPreviewIdx - 1 : reorderPreviewIdx;
          sorted.splice(Math.max(0, Math.min(sorted.length, adjIdx)), 0, movedItem);
          pushHistory(drag.snapshot);
          onChangeSequence({ ...drag.snapshot, cues: reflowCuesBackToBack(sorted) });
        }
      } else if (
        drag.moved &&
        drag.kind !== 'scrub' &&
        (drag.kind === 'resize_right' ||
          drag.kind === 'resize_left' ||
          drag.kind === 'kf' ||
          drag.kind === 'audio_offset')
      ) {
        pushHistory(drag.snapshot);
      }
      setReorderPreviewIdx(null);
      setDragCueTooltip(null);
      dragRef.current = null;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [onChangeSequence, onSeekPlayhead, pxPerSec, reorderPreviewIdx, sequence, snapTargets]);

  if (!isOpen) return null;

  const appendClipForScene = (scene?: ScenePreset) => {
    const target = scene ?? scenes.find((s) => s.id === activeSceneId) ?? scenes[0];
    if (!target) return;
    const startSec = cues.reduce((max, c) => Math.max(max, c.startSec + c.durationSec), 0);
    const nextCue: TimelineCue = {
      id: `cue_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sceneId: target.id,
      label: target.name,
      startSec: Math.round(startSec * 1000) / 1000,
      durationSec: 4,
      color: CUE_COLOR_SWATCHES[cues.length % CUE_COLOR_SWATCHES.length],
      transitionIn: {
        type: cues.length > 0 ? 'crossfade' : 'cut',
        durationSec: 0.6,
      },
      paramTracks: [],
    };
    commitSequence({ ...sequence, cues: [...cues, nextCue] });
    setSelectedCueId(nextCue.id);
    setAddSceneMenuOpen(false);
  };

  const handleSplitSelected = () => {
    if (!selectedCue) return;
    const res = splitCueAtTime(selectedCue, playhead);
    if (!res) return;
    const idx = cues.findIndex((c) => c.id === selectedCue.id);
    if (idx < 0) return;
    const nextCues = [...cues.slice(0, idx), res[0], res[1], ...cues.slice(idx + 1)];
    commitSequence({ ...sequence, cues: nextCues });
    setSelectedCueId(res[1].id);
  };

  const handleDuplicateSelected = () => {
    if (!selectedCue) return;
    const nextCues = duplicateCueInList(cues, selectedCue.id, sequence.rippleEdit);
    commitSequence({ ...sequence, cues: nextCues });
  };

  const handleDeleteSelected = () => {
    if (!selectedCue) return;
    const filtered = cues.filter((c) => c.id !== selectedCue.id);
    commitSequence({
      ...sequence,
      cues: sequence.rippleEdit ? reflowCuesBackToBack(filtered) : filtered,
    });
    setSelectedCueId(null);
    setSelectedKf(null);
  };

  const handleColorSelected = (hex: string) => {
    if (!selectedCue) return;
    commitSequence({
      ...sequence,
      cues: cues.map((c) => (c.id === selectedCue.id ? { ...c, color: hex } : c)),
    });
    setShowColorPicker(false);
  };

  const handleUpdateTransition = (
    cueId: string,
    type: TimelineTransitionType,
    durationSec?: number,
  ) => {
    commitSequence({
      ...sequence,
      cues: cues.map((c) =>
        c.id === cueId
          ? {
              ...c,
              transitionIn: {
                type,
                durationSec: Math.max(
                  0.1,
                  Math.min(3, durationSec ?? c.transitionIn?.durationSec ?? 0.6),
                ),
              },
            }
          : c,
      ),
    });
  };

  const handleAddParamTrack = (cueId: string, target: TimelineParamTarget) => {
    const cue = cues.find((c) => c.id === cueId);
    if (!cue) return;
    const pt = createParamTrack(target, cue.durationSec);
    commitSequence({
      ...sequence,
      cues: cues.map((c) =>
        c.id === cueId ? { ...c, paramTracks: [...(c.paramTracks ?? []), pt] } : c,
      ),
    });
    setExpandedCueIds((prev) => ({ ...prev, [cueId]: true }));
    setShowParamPickerForCue(null);
  };

  const handleDeleteParamTrack = (cueId: string, trackId: string) => {
    commitSequence({
      ...sequence,
      cues: cues.map((c) =>
        c.id === cueId
          ? { ...c, paramTracks: (c.paramTracks ?? []).filter((pt) => pt.id !== trackId) }
          : c,
      ),
    });
    if (selectedKf?.trackId === trackId) setSelectedKf(null);
  };

  const handleAddKeyframeAtTime = (cueId: string, trackId: string, localTimeSec: number, val?: number) => {
    const cue = cues.find((c) => c.id === cueId);
    const track = cue?.paramTracks?.find((pt) => pt.id === trackId);
    if (!cue || !track) return;
    const def = TIMELINE_PARAM_MAP[track.target];
    const clampedT = Math.max(0, Math.min(cue.durationSec, Math.round(localTimeSec * 100) / 100));
    const kf: TimelineKeyframe = {
      id: `kf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timeSec: clampedT,
      value: val !== undefined ? Math.max(def.min, Math.min(def.max, val)) : def.defaultValue,
      easing: 'ease_in_out',
    };
    commitSequence({
      ...sequence,
      cues: cues.map((c) =>
        c.id !== cueId
          ? c
          : {
              ...c,
              paramTracks: (c.paramTracks ?? []).map((pt) =>
                pt.id !== trackId
                  ? pt
                  : {
                      ...pt,
                      keyframes: [...pt.keyframes, kf].sort((a, b) => a.timeSec - b.timeSec),
                    },
              ),
            },
      ),
    });
    setSelectedKf({ cueId, trackId, kfId: kf.id });
  };

  const handleUpdateSelectedKf = (patch: Partial<TimelineKeyframe>) => {
    if (!selectedKf) return;
    commitSequence({
      ...sequence,
      cues: cues.map((c) =>
        c.id !== selectedKf.cueId
          ? c
          : {
              ...c,
              paramTracks: (c.paramTracks ?? []).map((pt) =>
                pt.id !== selectedKf.trackId
                  ? pt
                  : {
                      ...pt,
                      keyframes: pt.keyframes
                        .map((k) => (k.id === selectedKf.kfId ? { ...k, ...patch } : k))
                        .sort((a, b) => a.timeSec - b.timeSec),
                    },
              ),
            },
      ),
    });
  };

  const handleDeleteSelectedKf = () => {
    if (!selectedKf) return;
    commitSequence({
      ...sequence,
      cues: cues.map((c) =>
        c.id !== selectedKf.cueId
          ? c
          : {
              ...c,
              paramTracks: (c.paramTracks ?? []).map((pt) =>
                pt.id !== selectedKf.trackId
                  ? pt
                  : { ...pt, keyframes: pt.keyframes.filter((k) => k.id !== selectedKf.kfId) },
              ),
            },
      ),
    });
    setSelectedKf(null);
  };

  const handleTapBpm = () => {
    const now = performance.now();
    const prev = tapTimesRef.current.filter((t) => now - t < 2500);
    prev.push(now);
    tapTimesRef.current = prev.slice(-6);
    if (prev.length >= 2) {
      let sum = 0;
      for (let i = 1; i < prev.length; i++) sum += prev[i] - prev[i - 1];
      const avgMs = sum / (prev.length - 1);
      const nextBpm = Math.max(40, Math.min(240, Math.round(60000 / avgMs)));
      commitSequence({ ...sequence, bpm: nextBpm });
    }
  };

  const handleAudioPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAudioLoading(true);
    try {
      const { durationSec, peaks } = await decodeAudioWaveformPeaks(file, 260);
      onAudioFileSelected?.(file);
      const objUrl = URL.createObjectURL(file);
      const track = buildEmptyAudioTrack(file.name, durationSec, peaks, objUrl);
      commitSequence({ ...sequence, audioTrack: track });
    } catch {
      // ignore unsupported audio file decode error
    } finally {
      setAudioLoading(false);
    }
  };

  const handleFitZoom = () => {
    const w = scrollWrapRef.current?.clientWidth ?? 520;
    const fitPx = Math.max(24, Math.min(140, Math.floor((w - 60) / Math.max(4, totalSec))));
    onChangeSequence({ ...sequence, zoomPxPerSec: fitPx });
  };

  // Beat / second ruler ticks
  const beatSec = 60 / Math.max(40, Math.min(240, sequence.bpm || 120));
  const secTickStep = pxPerSec < 36 ? 2 : 1;
  const secTicks: number[] = [];
  for (let s = 0; s <= Math.ceil(totalSec + 2); s += secTickStep) secTicks.push(s);
  const beatTicks: number[] = [];
  if (sequence.snapMode === 'beat' || sequence.snapMode === 'bar') {
    for (let b = 0; b * beatSec <= totalSec + 2; b++) {
      beatTicks.push(b);
    }
  }

  const canSplit =
    Boolean(selectedCue) &&
    playhead > (selectedCue?.startSec ?? 0) + 0.35 &&
    playhead < (selectedCue?.startSec ?? 0) + (selectedCue?.durationSec ?? 0) - 0.35;

  const sortedCues = [...cues].sort((a, b) => a.startSec - b.startSec);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[#12101c] shadow-2xl sm:h-[min(92dvh,860px)] sm:max-w-5xl sm:rounded-3xl sm:border sm:border-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-3 py-2.5 sm:px-4">
          <div className="flex rounded-xl bg-[#201c31] p-0.5">
            <button
              type="button"
              onClick={() => setMode('scenes')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                mode === 'scenes' ? 'bg-[#8B7CF6] text-white' : 'text-[#9E99B8] hover:text-white'
              }`}
            >
              Scenes
            </button>
            <button
              type="button"
              onClick={() => setMode('timeline')}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                mode === 'timeline' ? 'bg-[#8B7CF6] text-white' : 'text-[#9E99B8] hover:text-white'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              Timeline
            </button>
          </div>

          <div className="hidden items-center gap-2 text-xs text-[#9E99B8] sm:flex">
            <span>{scenes.length} {scenes.length === 1 ? 'scene' : 'scenes'}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{cues.length} {cues.length === 1 ? 'clip' : 'clips'}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{sequence.bpm} BPM</span>
          </div>

          <div className="flex items-center gap-1">
            {playing && (
              <span className="mr-1 text-[11px] font-medium text-[#34D399]">Live Sync</span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close scenes and timeline"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-[#9E99B8] hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {mode === 'scenes' ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {scenes.map((sc) => {
                const active = sc.id === activeSceneId;
                const visualCount = sc.visualSlots?.length ?? sc.shapes.length;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => onSelectScene(sc.id)}
                    className={`group overflow-hidden rounded-2xl border text-left transition-colors ${
                      active
                        ? 'border-[#8B7CF6] bg-[#8B7CF6]/15'
                        : 'border-white/10 bg-[#1d192b] hover:border-white/25'
                    }`}
                  >
                    <div
                      className="h-20 w-full"
                      style={{ background: getScenePreviewGradient(sc) }}
                    />
                    <div className="p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-white">{sc.name}</span>
                        {active && <Check className="h-4 w-4 shrink-0 text-[#34D399]" />}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#9E99B8] tabular-nums">
                        <span>{visualCount} {visualCount === 1 ? 'visual' : 'visuals'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{sc.shapes.length} {sc.shapes.length === 1 ? 'shape' : 'shapes'}</span>
                      </div>
                    </div>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={onAddScene}
                className="flex min-h-[132px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-white/20 bg-white/[0.03] text-xs font-semibold text-[#c4b5fd] hover:border-[#8B7CF6] hover:bg-[#8B7CF6]/10"
              >
                <Plus className="h-5 w-5" />
                New Scene
              </button>
            </div>

            <button
              type="button"
              onClick={() => setMode('timeline')}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#8B7CF6] py-3.5 text-sm font-semibold text-white shadow-lg hover:bg-[#7A68F0]"
            >
              <Clock className="h-4 w-4" />
              Open Timeline Editor
            </button>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Live Preview Window */}
            <div className="relative flex shrink-0 items-center justify-center bg-[#090810] px-4 py-3 border-b border-white/[0.08]">
              <div className="relative aspect-video w-full max-w-[340px] overflow-hidden rounded-xl border border-white/10 bg-black sm:max-w-[400px]">
                {outgoingScene &&
                  overrides?.transitionType === 'crossfade' &&
                  (overrides.transitionProgress ?? 1) < 1 && (
                    <div
                      className="absolute inset-0"
                      style={{
                        background: getScenePreviewGradient(outgoingScene),
                        opacity: 1 - (overrides.transitionProgress ?? 1),
                      }}
                    />
                  )}
                <div
                  className="absolute inset-0 flex items-center justify-center transition-none"
                  style={{
                    background: getScenePreviewGradient(activeScene),
                    opacity:
                      (overrides?.transitionType === 'crossfade'
                        ? overrides.transitionProgress ?? 1
                        : 1) * (overrides?.params.opacity ?? 1),
                    filter: `brightness(${overrides?.params.intensity ?? 1}) hue-rotate(${overrides?.params.hue ?? 0}deg)`,
                    transform: `scale(${overrides?.params.scale ?? 1}) rotate(${overrides?.params.rotation ?? 0}deg)`,
                  }}
                >
                  <div className="flex h-full w-full items-center justify-center gap-3 p-4">
                    {(activeScene?.shapes ?? []).slice(0, 4).map((sh) => (
                      <div
                        key={sh.id}
                        className={`h-10 w-10 border border-white/50 bg-black/25 ${
                          sh.type === 'circle' ? 'rounded-full' : 'rounded-md'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                {(overrides?.fadeBlack ?? 0) > 0.01 && (
                  <div
                    className="pointer-events-none absolute inset-0 bg-black"
                    style={{ opacity: overrides!.fadeBlack }}
                  />
                )}
                {overrides?.wipeDir && (overrides.wipeProgress ?? 1) < 0.999 && (
                  <div
                    className="pointer-events-none absolute inset-0 bg-black"
                    style={{
                      transform:
                        overrides.wipeDir === 'right'
                          ? `translateX(${(overrides.wipeProgress ?? 1) * 100}%)`
                          : `translateX(${-(overrides.wipeProgress ?? 1) * 100}%)`,
                    }}
                  />
                )}
                <div className="pointer-events-none absolute left-2 top-2 rounded-md bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white/90">
                  {activeScene?.name ?? 'Empty'}
                </div>
                {dragCueTooltip && (
                  <div className="pointer-events-none absolute right-2 top-2 rounded-md bg-[#8B7CF6] px-2 py-0.5 font-mono text-[10px] font-bold text-white tabular-nums">
                    {dragCueTooltip}
                  </div>
                )}
              </div>
            </div>

            {/* Transport & Tool Row */}
            <div className="flex shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-white/[0.08] bg-[#191528] px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={undoStack.length === 0}
                  aria-label="Undo timeline edit"
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.06] text-[#d5d0eb] hover:bg-white/12 disabled:opacity-35"
                >
                  <Undo2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={redoStack.length === 0}
                  aria-label="Redo timeline edit"
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.06] text-[#d5d0eb] hover:bg-white/12 disabled:opacity-35"
                >
                  <Redo2 className="h-4 w-4" />
                </button>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <span className="font-mono text-xs font-semibold text-white tabular-nums">
                  {formatTimelineTime(playhead)}
                  <span className="text-[#9E99B8]"> / {formatTimelineTime(totalSec)}</span>
                </span>
                <button
                  type="button"
                  onClick={() => onTogglePlaying()}
                  aria-label={playing ? 'Pause timeline' : 'Play timeline'}
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#8B7CF6] text-white shadow hover:bg-[#7A68F0]"
                >
                  {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => commitSequence({ ...sequence, loopEnabled: !sequence.loopEnabled })}
                  aria-label="Toggle loop"
                  className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                    sequence.loopEnabled
                      ? 'bg-[#34D399]/20 text-[#34D399]'
                      : 'bg-white/[0.06] text-[#9E99B8]'
                  }`}
                >
                  <Repeat className="h-4 w-4" />
                </button>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleTapBpm}
                  title="Tap rhythmically to match BPM"
                  className="flex h-9 items-center gap-1 rounded-xl bg-white/[0.06] px-2.5 text-[11px] font-semibold text-white hover:bg-white/12 tabular-nums"
                >
                  <Activity className="h-3.5 w-3.5 text-[#34D399]" />
                  {sequence.bpm}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextIdx = (SNAP_CYCLE.indexOf(sequence.snapMode) + 1) % SNAP_CYCLE.length;
                    commitSequence({ ...sequence, snapMode: SNAP_CYCLE[nextIdx] }, false);
                  }}
                  title="Snap playhead & clips to grid"
                  className={`flex h-9 items-center gap-1 rounded-xl px-2.5 text-[11px] font-semibold ${
                    sequence.snapMode !== 'off'
                      ? 'bg-[#8B7CF6]/25 text-[#d8b4fe]'
                      : 'bg-white/[0.06] text-[#9E99B8]'
                  }`}
                >
                  <Magnet className="h-3.5 w-3.5" />
                  {SNAP_LABELS[sequence.snapMode]}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    commitSequence({ ...sequence, rippleEdit: !sequence.rippleEdit }, false)
                  }
                  title="Ripple edit shifts downstream clips automatically"
                  className={`h-9 rounded-xl px-2.5 text-[11px] font-semibold ${
                    sequence.rippleEdit
                      ? 'bg-[#22D3EE]/20 text-[#67e8f9]'
                      : 'bg-white/[0.06] text-[#9E99B8]'
                  }`}
                >
                  Ripple
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeSequence({
                      ...sequence,
                      zoomPxPerSec: Math.max(24, pxPerSec - 16),
                    })
                  }
                  aria-label="Zoom out timeline"
                  className="flex h-9 w-8 items-center justify-center rounded-xl bg-white/[0.06] text-[#d5d0eb] hover:bg-white/12"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeSequence({
                      ...sequence,
                      zoomPxPerSec: Math.min(180, pxPerSec + 16),
                    })
                  }
                  aria-label="Zoom in timeline"
                  className="flex h-9 w-8 items-center justify-center rounded-xl bg-white/[0.06] text-[#d5d0eb] hover:bg-white/12"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleFitZoom}
                  className="h-9 rounded-xl bg-white/[0.06] px-2 text-[10px] font-semibold text-[#d5d0eb] hover:bg-white/12"
                >
                  Fit
                </button>
              </div>
            </div>

            {/* Scrollable Multi-Track Runway */}
            <div
              ref={scrollWrapRef}
              className="relative flex-1 overflow-auto bg-[#0f0d18]"
            >
              <div style={{ width: timelineWidthPx, minHeight: '100%' }} className="relative pb-24">
                {/* Beat Grid Background Lines */}
                {beatTicks.map((b) => {
                  const isBar = b % 4 === 0;
                  return (
                    <div
                      key={b}
                      aria-hidden="true"
                      style={{ left: b * beatSec * pxPerSec }}
                      className={`pointer-events-none absolute inset-y-0 w-px ${
                        isBar ? 'bg-white/[0.09]' : 'bg-white/[0.035]'
                      }`}
                    />
                  );
                })}

                {/* Time Ruler */}
                <div
                  ref={rulerRef}
                  onPointerDown={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const rawSec = Math.max(0, (e.clientX - rect.left) / pxPerSec);
                    onSeekPlayhead(
                      snapTimeSec(rawSec, sequence.snapMode, sequence.bpm, snapTargets, 0.12),
                    );
                    dragRef.current = {
                      kind: 'scrub',
                      startX: e.clientX,
                      startY: e.clientY,
                      snapshot: sequence,
                      moved: false,
                    };
                  }}
                  className="sticky top-0 z-30 h-9 cursor-ew-resize border-b border-white/10 bg-[#191528]/95 backdrop-blur-sm"
                >
                  {secTicks.map((s) => (
                    <div
                      key={s}
                      style={{ left: s * pxPerSec }}
                      className="pointer-events-none absolute top-0 flex h-full flex-col justify-between pl-1"
                    >
                      <span className="font-mono text-[10px] text-[#9E99B8] tabular-nums">
                        {formatTimelineTime(s, false)}
                      </span>
                      <span className="h-2 w-px bg-white/25" />
                    </div>
                  ))}
                  {/* Playhead Cap */}
                  <div
                    style={{ transform: `translateX(${playhead * pxPerSec}px)` }}
                    className="pointer-events-none absolute top-0 z-40 -ml-3 flex h-full w-6 flex-col items-center"
                  >
                    <span className="mt-1 rounded bg-[#6366f1] px-1 py-0.5 font-mono text-[9px] font-bold text-white tabular-nums shadow">
                      {formatTimelineTime(playhead)}
                    </span>
                  </div>
                </div>

                {/* Vertical Playhead Line */}
                <div
                  aria-hidden="true"
                  style={{ transform: `translateX(${playhead * pxPerSec}px)` }}
                  className="pointer-events-none absolute bottom-0 top-9 z-30 w-0.5 bg-[#6366f1] shadow-[0_0_8px_rgba(99,102,241,0.8)]"
                />

                {/* Audio Waveform Track */}
                <div className="relative border-b border-white/[0.06] bg-[#141122]/70 px-0 py-2">
                  <input
                    ref={audioInputRef}
                    type="file"
                    accept="audio/*"
                    onChange={handleAudioPick}
                    className="hidden"
                  />
                  {sequence.audioTrack ? (
                    <div className="relative h-10 w-full">
                      <div
                        style={{
                          left: sequence.audioTrack.offsetSec * pxPerSec,
                          width: Math.max(80, sequence.audioTrack.durationSec * pxPerSec),
                        }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          dragRef.current = {
                            kind: 'audio_offset',
                            startX: e.clientX,
                            startY: e.clientY,
                            origOffset: sequence.audioTrack!.offsetSec,
                            snapshot: sequence,
                            moved: false,
                          };
                        }}
                        className="absolute top-0 flex h-10 cursor-grab items-center overflow-hidden rounded-lg border border-[#34D399]/35 bg-[#34D399]/10 active:cursor-grabbing"
                      >
                        <canvas ref={waveformCanvasRef} className="pointer-events-none h-[38px]" />
                        <div className="sticky left-1 flex items-center gap-1.5 rounded bg-black/75 px-2 py-0.5 text-[10px] text-white backdrop-blur-sm">
                          <Music className="h-3 w-3 text-[#34D399]" />
                          <span className="max-w-[110px] truncate">{sequence.audioTrack.name}</span>
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() =>
                              commitSequence({
                                ...sequence,
                                audioTrack: {
                                  ...sequence.audioTrack!,
                                  muted: !sequence.audioTrack!.muted,
                                },
                              })
                            }
                            aria-label={sequence.audioTrack.muted ? 'Unmute audio' : 'Mute audio'}
                            className="text-[#d5d0eb] hover:text-white"
                          >
                            {sequence.audioTrack.muted ? (
                              <VolumeX className="h-3 w-3 text-[#f87171]" />
                            ) : (
                              <Volume2 className="h-3 w-3 text-[#34D399]" />
                            )}
                          </button>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={sequence.audioTrack.volume}
                            onPointerDown={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              commitSequence(
                                {
                                  ...sequence,
                                  audioTrack: {
                                    ...sequence.audioTrack!,
                                    volume: parseFloat(e.target.value),
                                  },
                                },
                                false,
                              )
                            }
                            className="w-12 accent-[#34D399]"
                          />
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() => commitSequence({ ...sequence, audioTrack: null })}
                            aria-label="Remove audio track"
                            className="text-[#f87171] hover:text-red-300"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                      {audioUrl && (
                        <span className="sr-only">Audio loaded</span>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => audioInputRef.current?.click()}
                      disabled={audioLoading}
                      className="sticky left-2 flex h-9 items-center gap-1.5 rounded-lg border border-dashed border-white/15 bg-white/[0.03] px-3 text-[11px] font-medium text-[#c7c2df] hover:border-[#34D399] hover:text-white"
                    >
                      <Music className="h-3.5 w-3.5 text-[#34D399]" />
                      {audioLoading ? 'Decoding waveform...' : 'Add Audio Track'}
                    </button>
                  )}
                </div>

                {/* Scene Clip Track */}
                <div className="relative min-h-[120px] px-0 pt-3 pb-2">
                  <div className="relative h-[86px]">
                    {sortedCues.map((cue, idx) => {
                      const scene = scenes.find((s) => s.id === cue.sceneId);
                      const isSel = cue.id === selectedCueId;
                      const widthPx = Math.max(48, cue.durationSec * pxPerSec);
                      const trans = cue.transitionIn ?? { type: 'cut' as const, durationSec: 0.6 };
                      const paramCount = cue.paramTracks?.length ?? 0;
                      const isExpanded = Boolean(expandedCueIds[cue.id]);

                      return (
                        <div
                          key={cue.id}
                          style={{
                            left: cue.startSec * pxPerSec,
                            width: widthPx,
                            top: 0,
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedCueId(cue.id);
                          }}
                          className={`group absolute flex h-[82px] flex-col justify-between overflow-visible rounded-xl border-2 transition-shadow ${
                            isSel
                              ? 'z-20 border-white shadow-[0_0_0_2px_rgba(139,124,246,0.55)]'
                              : 'z-10 border-white/15 hover:border-white/35'
                          }`}
                        >
                          {/* Clip Background */}
                          <div
                            onPointerDown={(e) => {
                              setSelectedCueId(cue.id);
                              dragRef.current = {
                                kind: 'reorder',
                                cueId: cue.id,
                                startX: e.clientX,
                                startY: e.clientY,
                                origStart: cue.startSec,
                                origDur: cue.durationSec,
                                snapshot: sequence,
                                moved: false,
                              };
                            }}
                            style={{
                              background: `linear-gradient(135deg, ${cue.color}cc, ${cue.color}55)`,
                            }}
                            className="flex h-full w-full cursor-grab flex-col justify-between overflow-hidden rounded-[10px] p-2 active:cursor-grabbing"
                          >
                            <div className="flex items-start justify-between gap-1">
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold text-white drop-shadow">
                                  {cue.label}
                                </div>
                                <div className="font-mono text-[10px] text-white/85 tabular-nums">
                                  {cue.durationSec.toFixed(1)}s · {scene?.shapes.length ?? 0} sh
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedCueIds((prev) => ({
                                  ...prev,
                                  [cue.id]: !prev[cue.id],
                                }));
                              }}
                              className="flex w-fit items-center gap-1 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white/95 hover:bg-black/75"
                            >
                              {isExpanded ? (
                                <ChevronDown className="h-3 w-3" />
                              ) : (
                                <ChevronRight className="h-3 w-3" />
                              )}
                              <span>
                                {paramCount} {paramCount === 1 ? 'parameter' : 'parameters'}
                              </span>
                            </button>
                          </div>

                          {/* Transition indicator on left edge */}
                          {idx > 0 && (
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                setShowTransitionForCue((v) => (v === cue.id ? null : cue.id));
                                setSelectedCueId(cue.id);
                              }}
                              title={`Transition: ${trans.type} (${trans.durationSec}s)`}
                              className={`-left-3 top-1/2 z-30 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full border text-[9px] font-bold shadow ${
                                trans.type !== 'cut'
                                  ? 'border-[#34D399] bg-[#161424] text-[#34D399]'
                                  : 'border-white/30 bg-[#161424] text-white/80 hover:border-white'
                              } absolute`}
                            >
                              {trans.type === 'cut' ? '+' : '⇄'}
                            </button>
                          )}

                          {/* Left Resize Handle */}
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              dragRef.current = {
                                kind: 'resize_left',
                                cueId: cue.id,
                                startX: e.clientX,
                                startY: e.clientY,
                                origStart: cue.startSec,
                                origDur: cue.durationSec,
                                snapshot: sequence,
                                moved: false,
                              };
                            }}
                            className="absolute -left-1.5 top-2 bottom-2 z-20 w-3 cursor-ew-resize rounded-full bg-white/0 hover:bg-white/60 active:bg-white"
                          />

                          {/* Right Resize Handle */}
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              dragRef.current = {
                                kind: 'resize_right',
                                cueId: cue.id,
                                startX: e.clientX,
                                startY: e.clientY,
                                origStart: cue.startSec,
                                origDur: cue.durationSec,
                                snapshot: sequence,
                                moved: false,
                              };
                            }}
                            className={`absolute -right-1.5 top-2 bottom-2 z-20 w-3.5 cursor-ew-resize rounded-full transition-colors ${
                              isSel ? 'bg-white shadow' : 'bg-white/35 hover:bg-white'
                            }`}
                          />
                        </div>
                      );
                    })}

                    {/* Reorder drop marker */}
                    {reorderPreviewIdx !== null && (() => {
                      const refCue = sortedCues[reorderPreviewIdx];
                      const markerX = refCue
                        ? refCue.startSec * pxPerSec
                        : sortedCues.reduce(
                            (m, c) => Math.max(m, (c.startSec + c.durationSec) * pxPerSec),
                            0,
                          );
                      return (
                        <div
                          aria-hidden="true"
                          style={{ left: markerX }}
                          className="pointer-events-none absolute top-0 z-40 h-[82px] w-1 rounded-full bg-[#34D399]"
                        />
                      );
                    })()}

                    {/* Append Clip "+" Button */}
                    <button
                      type="button"
                      onClick={() =>
                        scenes.length > 1
                          ? setAddSceneMenuOpen((v) => !v)
                          : appendClipForScene(scenes[0])
                      }
                      style={{
                        left:
                          sortedCues.reduce(
                            (m, c) => Math.max(m, (c.startSec + c.durationSec) * pxPerSec),
                            0,
                          ) + 12,
                      }}
                      title="Add scene clip to timeline"
                      className="absolute top-3 flex h-[58px] w-12 items-center justify-center rounded-xl border border-dashed border-white/25 bg-white/[0.04] text-[#d5d0eb] hover:border-[#8B7CF6] hover:bg-[#8B7CF6]/15 hover:text-white"
                    >
                      <Plus className="h-5 w-5" />
                    </button>
                  </div>

                  {/* Expanded Parameter Automation Lanes */}
                  {sortedCues
                    .filter((c) => expandedCueIds[c.id])
                    .map((cue) => (
                      <div key={`lanes_${cue.id}`} className="mt-2 space-y-1.5 border-t border-white/[0.06] pt-2">
                        <div className="sticky left-2 flex w-fit items-center gap-2 text-[11px] font-medium text-[#d5d0eb]">
                          <span
                            className="inline-block h-2 w-2 rounded-full"
                            style={{ backgroundColor: cue.color }}
                          />
                          <span>{cue.label} parameters</span>
                          <button
                            type="button"
                            onClick={() => setShowParamPickerForCue(cue.id)}
                            className="rounded-md bg-white/[0.08] px-2 py-0.5 text-[10px] font-semibold text-[#c4b5fd] hover:bg-[#8B7CF6] hover:text-white"
                          >
                            + Add Param
                          </button>
                        </div>

                        {(cue.paramTracks ?? []).map((track) => {
                          const def = TIMELINE_PARAM_MAP[track.target];
                          const widthPx = Math.max(60, cue.durationSec * pxPerSec);
                          const sortedKfs = [...track.keyframes].sort((a, b) => a.timeSec - b.timeSec);
                          const toY = (val: number) =>
                            LANE_HEIGHT - 8 - ((val - def.min) / Math.max(0.0001, def.max - def.min)) * (LANE_HEIGHT - 16);

                          // Build polyline/curve SVG path
                          let pathD = '';
                          for (let i = 0; i < sortedKfs.length; i++) {
                            const kf = sortedKfs[i];
                            const x = kf.timeSec * pxPerSec;
                            const y = toY(kf.value);
                            if (i === 0) {
                              pathD = `M ${x} ${y}`;
                            } else {
                              const prev = sortedKfs[i - 1];
                              const px = prev.timeSec * pxPerSec;
                              const samples = 12;
                              for (let s = 1; s <= samples; s++) {
                                const t = s / samples;
                                const u = applyEasing(t, prev.easing);
                                const sx = px + (x - px) * t;
                                const sy = toY(prev.value + (kf.value - prev.value) * u);
                                pathD += ` L ${sx} ${sy}`;
                              }
                            }
                          }

                          return (
                            <div
                              key={track.id}
                              style={{ left: cue.startSec * pxPerSec, width: widthPx, height: LANE_HEIGHT }}
                              onDoubleClick={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                const localT = (e.clientX - rect.left) / pxPerSec;
                                const frac = 1 - Math.max(0, Math.min(1, (e.clientY - rect.top - 8) / (LANE_HEIGHT - 16)));
                                const val = Math.round((def.min + frac * (def.max - def.min)) / def.step) * def.step;
                                handleAddKeyframeAtTime(cue.id, track.id, localT, val);
                              }}
                              className="relative overflow-visible rounded-lg border border-white/10 bg-[#19152a]"
                            >
                              <svg
                                width={widthPx}
                                height={LANE_HEIGHT}
                                className="pointer-events-none absolute inset-0 overflow-visible"
                              >
                                {pathD && (
                                  <path
                                    d={pathD}
                                    fill="none"
                                    stroke={def.color}
                                    strokeWidth={2}
                                    strokeLinecap="round"
                                  />
                                )}
                              </svg>

                              {/* Label + quick controls */}
                              <div className="pointer-events-auto sticky left-1 top-1 z-20 flex w-fit items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                                <span>{def.shortLabel}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAddKeyframeAtTime(
                                      cue.id,
                                      track.id,
                                      Math.max(0, Math.min(cue.durationSec, playhead - cue.startSec)),
                                    )
                                  }
                                  title="Add keyframe at playhead"
                                  className="text-[#34D399] hover:text-white"
                                >
                                  +◆
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteParamTrack(cue.id, track.id)}
                                  aria-label={`Remove ${def.label} track`}
                                  className="text-[#9E99B8] hover:text-[#f87171]"
                                >
                                  <X className="h-2.5 w-2.5" />
                                </button>
                              </div>

                              {/* Draggable Diamond Keyframes */}
                              {sortedKfs.map((kf) => {
                                const isSelKf = selectedKf?.kfId === kf.id;
                                return (
                                  <button
                                    key={kf.id}
                                    type="button"
                                    onPointerDown={(e) => {
                                      e.stopPropagation();
                                      setSelectedKf({ cueId: cue.id, trackId: track.id, kfId: kf.id });
                                      dragRef.current = {
                                        kind: 'kf',
                                        cueId: cue.id,
                                        trackId: track.id,
                                        kfId: kf.id,
                                        startX: e.clientX,
                                        startY: e.clientY,
                                        origTime: kf.timeSec,
                                        origVal: kf.value,
                                        snapshot: sequence,
                                        moved: false,
                                      };
                                    }}
                                    style={{
                                      left: kf.timeSec * pxPerSec,
                                      top: toY(kf.value),
                                      backgroundColor: isSelKf ? '#ffffff' : def.color,
                                    }}
                                    title={`${formatParamDisplay(track.target, kf.value)} · ${kf.easing}`}
                                    className={`absolute z-30 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rotate-45 cursor-grab rounded-[2px] border border-black/60 shadow active:cursor-grabbing ${
                                      isSelKf ? 'scale-125 ring-2 ring-[#8B7CF6]' : ''
                                    }`}
                                  />
                                );
                              })}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                </div>
              </div>
            </div>

            {/* Selected Keyframe Editor Strip */}
            {activeKfObj && (
              <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-white/[0.08] bg-[#1d1831] px-3 py-2">
                <span className="text-[11px] font-semibold text-white">
                  {activeKfObj.def.shortLabel}
                </span>
                <input
                  type="range"
                  min={activeKfObj.def.min}
                  max={activeKfObj.def.max}
                  step={activeKfObj.def.step}
                  value={activeKfObj.kf.value}
                  onChange={(e) => handleUpdateSelectedKf({ value: parseFloat(e.target.value) })}
                  className="w-24 flex-1 accent-[#8B7CF6] sm:max-w-[160px]"
                />
                <span className="font-mono text-[11px] text-[#34D399] tabular-nums">
                  {formatParamDisplay(activeKfObj.track.target, activeKfObj.kf.value)}
                </span>
                <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {TIMELINE_EASING_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleUpdateSelectedKf({ easing: opt.id as TimelineEasing })}
                      className={`shrink-0 rounded-md px-2 py-1 text-[10px] font-semibold ${
                        activeKfObj.kf.easing === opt.id
                          ? 'bg-[#8B7CF6] text-white'
                          : 'bg-white/[0.07] text-[#9E99B8] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleDeleteSelectedKf}
                  aria-label="Delete keyframe"
                  className="ml-auto flex h-7 w-7 items-center justify-center rounded-lg bg-[#ef4444]/15 text-[#f87171] hover:bg-[#ef4444]/25"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Inline Transition Popover */}
            {showTransitionForCue && (() => {
              const target = cues.find((c) => c.id === showTransitionForCue);
              if (!target) return null;
              const trans = target.transitionIn ?? { type: 'cut' as const, durationSec: 0.6 };
              return (
                <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-white/[0.08] bg-[#1e1a32] px-3 py-2.5">
                  <span className="text-[11px] font-semibold text-white">Transition In</span>
                  <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {TIMELINE_TRANSITION_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleUpdateTransition(target.id, opt.id)}
                        className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                          trans.type === opt.id
                            ? 'bg-[#34D399] text-[#0b1512]'
                            : 'bg-white/[0.08] text-[#d5d0eb] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {trans.type !== 'cut' && (
                    <label className="flex items-center gap-1.5 text-[11px] text-[#d5d0eb]">
                      <span>{trans.durationSec.toFixed(1)}s</span>
                      <input
                        type="range"
                        min={0.1}
                        max={3.0}
                        step={0.1}
                        value={trans.durationSec}
                        onChange={(e) =>
                          handleUpdateTransition(target.id, trans.type, parseFloat(e.target.value))
                        }
                        className="w-24 accent-[#34D399]"
                      />
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowTransitionForCue(null)}
                    className="ml-auto rounded-lg bg-white/10 px-2 py-1 text-[10px] font-semibold text-white"
                  >
                    Done
                  </button>
                </div>
              );
            })()}

            {/* Color Swatches Popover */}
            {showColorPicker && selectedCue && (
              <div className="flex shrink-0 items-center justify-center gap-2 border-t border-white/[0.08] bg-[#1e1a32] px-3 py-2">
                {CUE_COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => handleColorSelected(hex)}
                    style={{ backgroundColor: hex }}
                    aria-label={`Set clip color ${hex}`}
                    className={`h-8 w-8 rounded-full border-2 ${
                      selectedCue.color === hex ? 'border-white scale-110' : 'border-transparent'
                    }`}
                  />
                ))}
              </div>
            )}

            {/* Add Scene Quick Picker */}
            {addSceneMenuOpen && (
              <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-t border-white/[0.08] bg-[#1e1a32] px-3 py-2">
                <span className="shrink-0 text-[11px] font-semibold text-[#9E99B8]">Add:</span>
                {scenes.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => appendClipForScene(sc)}
                    className="shrink-0 rounded-lg border border-white/10 bg-[#27223e] px-3 py-1.5 text-xs font-medium text-white hover:border-[#8B7CF6]"
                  >
                    {sc.name}
                  </button>
                ))}
              </div>
            )}

            {/* Bottom Contextual Action Bar (Video 2 Split / Duplicate / Color / Delete) */}
            <div className="flex shrink-0 items-center justify-around border-t border-white/[0.08] bg-[#151223] px-2 pt-2 pb-[max(10px,env(safe-area-inset-bottom))]">
              {selectedCue ? (
                <>
                  <button
                    type="button"
                    onClick={handleSplitSelected}
                    disabled={!canSplit}
                    className="flex min-w-[54px] flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-[10px] font-medium text-[#d5d0eb] hover:bg-white/[0.06] disabled:opacity-35"
                  >
                    <Scissors className="h-4 w-4 text-[#22D3EE]" />
                    Split
                  </button>
                  <button
                    type="button"
                    onClick={handleDuplicateSelected}
                    className="flex min-w-[54px] flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-[10px] font-medium text-[#d5d0eb] hover:bg-white/[0.06]"
                  >
                    <Copy className="h-4 w-4" />
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowParamPickerForCue(selectedCue.id)}
                    className="flex min-w-[54px] flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-[10px] font-medium text-[#d5d0eb] hover:bg-white/[0.06]"
                  >
                    <SlidersHorizontal className="h-4 w-4 text-[#34D399]" />
                    Param
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowColorPicker((v) => !v)}
                    className="flex min-w-[54px] flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-[10px] font-medium text-[#d5d0eb] hover:bg-white/[0.06]"
                  >
                    <Palette className="h-4 w-4" style={{ color: selectedCue.color }} />
                    Color
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="flex min-w-[54px] flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-[10px] font-medium text-[#f87171] hover:bg-[#ef4444]/15"
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      scenes.length > 1
                        ? setAddSceneMenuOpen((v) => !v)
                        : appendClipForScene(scenes[0])
                    }
                    className="flex items-center gap-1.5 rounded-xl bg-[#8B7CF6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7A68F0]"
                  >
                    <Plus className="h-4 w-4" />
                    Add Clip
                  </button>
                  <button
                    type="button"
                    onClick={() => audioInputRef.current?.click()}
                    className="flex items-center gap-1.5 rounded-xl bg-white/[0.08] px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/15"
                  >
                    <Music className="h-4 w-4 text-[#34D399]" />
                    Audio
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = cues[0];
                      if (target) {
                        setSelectedCueId(target.id);
                        setShowParamPickerForCue(target.id);
                      }
                    }}
                    disabled={cues.length === 0}
                    className="flex items-center gap-1.5 rounded-xl bg-white/[0.08] px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/15 disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4 text-[#c4b5fd]" />
                    Add Param
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Parameter Track Picker Modal */}
      {showParamPickerForCue && (
        <div
          className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-3 sm:items-center"
          onClick={() => setShowParamPickerForCue(null)}
        >
          <div
            className="w-full max-w-md space-y-3 rounded-3xl border border-white/10 bg-[#1a162b] p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Add Parameter Track</h3>
              <button
                type="button"
                onClick={() => setShowParamPickerForCue(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {(['Look & Light', 'Motion & Transform', 'Effects', 'Live BG Removal'] as const).map(
              (cat) => (
                <div key={cat} className="space-y-1.5">
                  <div className="text-[11px] font-medium text-[#9E99B8]">{cat}</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {TIMELINE_PARAM_DEFS.filter((d) => d.category === cat).map((def) => (
                      <button
                        key={def.target}
                        type="button"
                        onClick={() => handleAddParamTrack(showParamPickerForCue, def.target)}
                        className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#24203b] px-3 py-2 text-left text-xs font-medium text-white hover:border-[#8B7CF6]"
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: def.color }}
                        />
                        <span className="truncate">{def.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ),
            )}
          </div>
        </div>
      )}
    </div>
  );
};
