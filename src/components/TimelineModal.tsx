import React, { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Info,
  Pause,
  Play,
  Plus,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import { ScenePreset, TimelineCue } from '../types/studio';

interface TimelineModalProps {
  isOpen: boolean;
  onClose: () => void;
  scenes: ScenePreset[];
  activeSceneId: string;
  onSelectScene: (id: string) => void;
  onAddScene: () => void;
  cues: TimelineCue[];
  onChangeCues: (cues: TimelineCue[]) => void;
}

const CUE_COLORS = ['#8B7CF6', '#34D399', '#22D3EE', '#F59E0B', '#EC4899'];

export const TimelineModal: React.FC<TimelineModalProps> = ({
  isOpen,
  onClose,
  scenes,
  activeSceneId,
  onSelectScene,
  onAddScene,
  cues,
  onChangeCues,
}) => {
  const [mode, setMode] = useState<'scenes' | 'timeline'>('scenes');
  const [playing, setPlaying] = useState(false);
  const [looping, setLooping] = useState(true);
  const [playhead, setPlayhead] = useState(0);
  const [showInfo, setShowInfo] = useState(false);

  const totalSec = Math.max(
    3,
    cues.reduce((max, c) => Math.max(max, c.startSec + c.durationSec), 0),
  );

  // Playback engine driving live scene switching!
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      setPlayhead((prev) => {
        const next = prev + dt;
        if (next >= totalSec) {
          if (looping) return 0;
          setPlaying(false);
          return totalSec;
        }
        return next;
      });
    }, 60);
    return () => window.clearInterval(timer);
  }, [looping, playing, totalSec]);

  useEffect(() => {
    if (!playing) return;
    const hit = cues.find((c) => playhead >= c.startSec && playhead < c.startSec + c.durationSec);
    if (hit && hit.sceneId !== activeSceneId) {
      onSelectScene(hit.sceneId);
    }
  }, [activeSceneId, cues, onSelectScene, playhead, playing]);

  if (!isOpen) return null;

  const appendCue = () => {
    const targetScene = scenes[cues.length % Math.max(1, scenes.length)];
    if (!targetScene) return;
    const startSec = cues.reduce((max, c) => Math.max(max, c.startSec + c.durationSec), 0);
    const next: TimelineCue = {
      id: `cue_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      sceneId: targetScene.id,
      label: targetScene.name,
      startSec,
      durationSec: 3,
      color: CUE_COLORS[cues.length % CUE_COLORS.length],
    };
    onChangeCues([...cues, next]);
  };

  const removeCue = (id: string) => {
    onChangeCues(cues.filter((c) => c.id !== id));
  };

  const updateDuration = (id: string, delta: number) => {
    const updated = cues.map((c) =>
      c.id === id ? { ...c, durationSec: Math.max(1, Math.min(30, c.durationSec + delta)) } : c,
    );
    // Reflow cue start times cleanly back-to-back
    let cursor = 0;
    onChangeCues(
      updated.map((c) => {
        const out = { ...c, startSec: cursor };
        cursor += c.durationSec;
        return out;
      }),
    );
  };

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4" onClick={onClose}>
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#161424] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3.5">
          <div className="flex rounded-full bg-[#242136] p-0.5">
            <button
              type="button"
              onClick={() => setMode('scenes')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                mode === 'scenes' ? 'bg-[#8B7CF6] text-white' : 'text-[#9E99B8]'
              }`}
            >
              Scenes
            </button>
            <button
              type="button"
              onClick={() => setMode('timeline')}
              className={`flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                mode === 'timeline' ? 'bg-[#8B7CF6] text-white' : 'text-[#9E99B8]'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              Timeline
            </button>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowInfo(true)}
              aria-label="About scenes"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[#9E99B8] hover:bg-white/10 hover:text-white"
            >
              <Info className="h-4.5 w-4.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close scenes and timeline"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[#9E99B8] hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {mode === 'scenes' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {scenes.map((sc) => {
                  const active = sc.id === activeSceneId;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => onSelectScene(sc.id)}
                      className={`rounded-2xl border p-3.5 text-left transition-colors ${
                        active
                          ? 'border-[#8B7CF6] bg-[#8B7CF6]/20'
                          : 'border-white/10 bg-[#242136] hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="truncate text-sm font-semibold text-white">{sc.name}</span>
                        {active && <Check className="h-4 w-4 text-[#34D399]" />}
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs text-[#9E99B8]">
                        <span>{sc.shapes.length} shapes</span>
                        {active && <span className="text-[#34D399]">Live</span>}
                      </div>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={onAddScene}
                  className="flex min-h-[78px] flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-white/20 bg-white/[0.03] text-xs font-semibold text-[#c4b5fd] hover:border-[#8B7CF6]"
                >
                  <Plus className="h-5 w-5" />
                  Add Scene
                </button>
              </div>

              <button
                type="button"
                onClick={() => setMode('timeline')}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#242136] py-3.5 text-sm font-semibold text-white hover:bg-[#302c46]"
              >
                <Clock className="h-4 w-4 text-[#8B7CF6]" />
                Open Timeline Sequencer
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Transport controls */}
              <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#242136] px-4 py-3">
                <div className="font-mono text-sm font-semibold text-white">
                  {formatTime(playhead)} <span className="text-[#9E99B8]">/ {formatTime(totalSec)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPlaying((v) => !v)}
                    aria-label={playing ? 'Pause timeline' : 'Play timeline'}
                    className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#8B7CF6] text-white hover:bg-[#7A68F0]"
                  >
                    {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLooping((v) => !v)}
                    aria-label="Toggle timeline loop"
                    className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                      looping ? 'bg-[#34D399]/20 text-[#34D399]' : 'bg-white/10 text-[#9E99B8]'
                    }`}
                  >
                    <Repeat className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Scrubber */}
              <div className="space-y-1.5">
                <input
                  type="range"
                  min={0}
                  max={totalSec}
                  step={0.05}
                  value={playhead}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setPlayhead(next);
                    const hit = cues.find((c) => next >= c.startSec && next < c.startSec + c.durationSec);
                    if (hit && hit.sceneId !== activeSceneId) onSelectScene(hit.sceneId);
                  }}
                  className="w-full accent-[#8B7CF6]"
                />
                <div className="flex justify-between font-mono text-[10px] text-[#9E99B8]">
                  <span>0:00</span>
                  <span>{formatTime(totalSec / 2)}</span>
                  <span>{formatTime(totalSec)}</span>
                </div>
              </div>

              {/* Cue Track */}
              <div className="space-y-2">
                {cues.map((cue) => {
                  const isLive = playhead >= cue.startSec && playhead < cue.startSec + cue.durationSec;
                  return (
                    <div
                      key={cue.id}
                      style={{ borderLeftColor: cue.color }}
                      className={`flex items-center justify-between gap-2 rounded-2xl border border-l-4 px-3.5 py-2.5 ${
                        isLive
                          ? 'border-[#8B7CF6]/60 bg-[#8B7CF6]/15'
                          : 'border-white/[0.08] bg-[#242136]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-white">{cue.label}</div>
                        <div className="font-mono text-[11px] text-[#9E99B8]">
                          {formatTime(cue.startSec)} – {formatTime(cue.startSec + cue.durationSec)} ({cue.durationSec}s)
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => updateDuration(cue.id, -1)}
                          className="h-7 w-7 rounded-lg bg-white/10 text-xs font-bold text-white hover:bg-white/20"
                        >
                          -
                        </button>
                        <button
                          type="button"
                          onClick={() => updateDuration(cue.id, 1)}
                          className="h-7 w-7 rounded-lg bg-white/10 text-xs font-bold text-white hover:bg-white/20"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          onClick={() => removeCue(cue.id)}
                          aria-label={`Remove ${cue.label}`}
                          className="ml-1 flex h-7 w-7 items-center justify-center rounded-lg bg-[#ef4444]/15 text-[#f87171] hover:bg-[#ef4444]/25"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
                {cues.length === 0 && (
                  <div className="rounded-2xl border border-dashed border-white/10 py-6 text-center text-xs text-[#9E99B8]">
                    No timeline cues yet. Tap + Add Cue below to sequence scenes automatically.
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={appendCue}
                className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-[#8B7CF6] py-3 text-sm font-semibold text-white shadow-lg hover:bg-[#7A68F0]"
              >
                <Plus className="h-4 w-4" />
                Add Cue Block
              </button>
            </div>
          )}
        </div>
      </div>

      {showInfo && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
          onClick={(e) => {
            e.stopPropagation();
            setShowInfo(false);
          }}
        >
          <div
            className="w-full max-w-xs space-y-4 rounded-3xl border border-white/10 bg-[#1e1b2e] p-5 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-[#8B7CF6]/20 text-[#c4b5fd]">
              <Info className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">Scenes</h3>
              <p className="mt-2 text-xs leading-relaxed text-[#9E99B8]">
                Save different groups of visuals and mappings, then switch between them instantly.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowInfo(false)}
              className="w-full rounded-xl bg-[#8B7CF6] py-2.5 text-sm font-semibold text-white hover:bg-[#7A68F0]"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
