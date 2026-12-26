import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Activity,
  Calculator,
  Camera,
  Check,
  Clock,
  Copy,
  EyeOff,
  Keyboard,
  Lock,
  Monitor,
  Play,
  QrCode,
  RotateCcw,
  Sliders,
  Smartphone,
  Sun,
  Unlock,
  X,
  Zap,
} from 'lucide-react';
import {
  LiveReceiverInfo,
  MidiBinding,
  ProjectorRouteConfig,
  ScenePreset,
  ShowPlaylistSettings,
  StudioMode,
} from '../types/studio';

interface ShowDeckModalProps {
  isOpen: boolean;
  onClose: () => void;
  scenes: ScenePreset[];
  activeSceneId: string;
  onSelectScene: (id: string) => void;
  playlistSettings: ShowPlaylistSettings;
  onUpdatePlaylist: (patch: Partial<ShowPlaylistSettings>) => void;
  studioMode: StudioMode;
  onToggleStudioMode: () => void;
  onTakeSnapshot: () => void;
  onTapTempo: () => void;
  tapBpm: number | null;
  bpm: number;
  onChangeBpm?: (bpm: number) => void;
  detectedBpm?: number | null;
  autoBpmSync?: boolean;
  onToggleAutoBpmSync?: () => void;
  onPanicReset?: () => void;
  liveReceivers?: LiveReceiverInfo[];
  remoteControlUrl?: string;
  wsRoomId?: string;
  onNotify?: (msg: string) => void;
  midiBindings: MidiBinding[];
  midiSupported: boolean;
  midiConnectedCount: number;
  lastMidiNote: number | null;
  onUpdateMidiBinding: (id: string, patch: Partial<MidiBinding>) => void;
  onResetMidiBindings?: () => void;
}

function formatCountdown(msLeft: number): string {
  const totalSec = Math.max(0, Math.ceil(msLeft / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const ShowDeckModal: React.FC<ShowDeckModalProps> = ({
  isOpen,
  onClose,
  scenes,
  activeSceneId,
  onSelectScene,
  playlistSettings,
  onUpdatePlaylist,
  studioMode,
  onToggleStudioMode,
  onTakeSnapshot,
  onTapTempo,
  tapBpm,
  bpm,
  onChangeBpm,
  detectedBpm = null,
  autoBpmSync = false,
  onToggleAutoBpmSync,
  onPanicReset,
  liveReceivers = [],
  remoteControlUrl = '',
  wsRoomId = '',
  onNotify,
  midiBindings,
  midiSupported,
  midiConnectedCount,
  lastMidiNote,
  onUpdateMidiBinding,
  onResetMidiBindings,
}) => {
  const [tab, setTab] = useState<'deck' | 'routing' | 'midi' | 'throw'>('deck');
  const [editingCueNotes, setEditingCueNotes] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedRemote, setCopiedRemote] = useState(false);
  const [beatProgress, setBeatProgress] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [listeningKeyForId, setListeningKeyForId] = useState<string | null>(null);
  const [learningMidiForId, setLearningMidiForId] = useState<string | null>(null);
  const prevMidiNoteRef = React.useRef<number | null>(lastMidiNote);

  // Throw calculator state
  const [throwRatio, setThrowRatio] = useState(1.2);
  const [distanceM, setDistanceM] = useState(3.2);
  const [aspect, setAspect] = useState<'16:9' | '16:10' | '4:3'>('16:9');
  const [lumens, setLumens] = useState(2500);

  const effectiveBpm = tapBpm ?? bpm ?? 120;
  const strobeMult = playlistSettings.strobeSpeedMult ?? 2;

  // Live Beat Countdown Ring + Auto-Blackout Timer ticker while modal is open
  useEffect(() => {
    if (!isOpen) return;
    let rafId = 0;
    const tick = () => {
      const now = Date.now();
      const beatMs = 60000 / Math.max(40, Math.min(240, effectiveBpm));
      setBeatProgress((now % beatMs) / beatMs);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    const secTimer = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearInterval(secTimer);
    };
  }, [isOpen, effectiveBpm]);

  // Generate QR code for Remote Phone Controller when Routing & QR tab is shown
  useEffect(() => {
    if (!isOpen || tab !== 'routing' || !remoteControlUrl) return;
    let cancelled = false;
    QRCode.toDataURL(remoteControlUrl, {
      margin: 2,
      width: 220,
      color: { dark: '#161424', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, remoteControlUrl, tab]);

  // Capture keyboard shortcut when a binding key slot is armed
  useEffect(() => {
    if (!listeningKeyForId) return;
    const handleCapture = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setListeningKeyForId(null);
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Delete') {
        onUpdateMidiBinding(listeningKeyForId, { key: undefined });
        setListeningKeyForId(null);
        onNotify?.('Cleared key');
        return;
      }
      const normalized = e.key === ' ' ? ' ' : e.key.length === 1 ? e.key.toLowerCase() : e.key;
      onUpdateMidiBinding(listeningKeyForId, { key: normalized });
      setListeningKeyForId(null);
      onNotify?.(`Bound ${e.key === ' ' ? 'Space' : e.key.toUpperCase()}`);
    };
    window.addEventListener('keydown', handleCapture, true);
    return () => window.removeEventListener('keydown', handleCapture, true);
  }, [listeningKeyForId, onNotify, onUpdateMidiBinding]);

  // MIDI Learn: capture next incoming MIDI note
  useEffect(() => {
    if (!learningMidiForId) {
      prevMidiNoteRef.current = lastMidiNote;
      return;
    }
    if (lastMidiNote !== null && lastMidiNote !== prevMidiNoteRef.current) {
      onUpdateMidiBinding(learningMidiForId, { midiNote: lastMidiNote });
      onNotify?.(`Learned MIDI #${lastMidiNote}`);
      setLearningMidiForId(null);
      prevMidiNoteRef.current = lastMidiNote;
    }
  }, [lastMidiNote, learningMidiForId, onNotify, onUpdateMidiBinding]);

  const throwResult = useMemo(() => {
    const ratio = aspect === '16:9' ? 16 / 9 : aspect === '16:10' ? 16 / 10 : 4 / 3;
    const widthM = distanceM / Math.max(throwRatio, 0.2);
    const heightM = widthM / ratio;
    const areaM2 = widthM * heightM;
    const diagIn = Math.hypot(widthM, heightM) * 39.3701;
    const lux = lumens / Math.max(areaM2, 0.05);
    return { widthM, heightM, diagIn, lux };
  }, [throwRatio, distanceM, aspect, lumens]);

  if (!isOpen) return null;

  const activeSceneIdx = Math.max(
    0,
    scenes.findIndex((s) => s.id === activeSceneId),
  );
  const countdownLeftMs =
    playlistSettings.countdownTargetAt && playlistSettings.countdownTargetAt > nowMs
      ? playlistSettings.countdownTargetAt - nowMs
      : 0;
  const routes = playlistSettings.projectorRoutes ?? {};
  const showLocked = Boolean(playlistSettings.showLocked);

  const updateRoute = (key: string, patch: Partial<ProjectorRouteConfig>) => {
    const cur = routes[key] ?? { sceneId: 'follow', blackout: false };
    onUpdatePlaylist({
      projectorRoutes: {
        ...routes,
        [key]: { ...cur, ...patch },
      },
    });
  };

  const setCountdownMinutes = (mins: number | null) => {
    if (!mins) {
      onUpdatePlaylist({ countdownTargetAt: null });
      return;
    }
    onUpdatePlaylist({ countdownTargetAt: Date.now() + mins * 60_000 });
    onNotify?.(`Timer ${mins}m`);
  };

  const ringRadius = 18;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCirc * (1 - beatProgress);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-3 pt-[max(12px,env(safe-area-inset-top))] pb-[max(12px,env(safe-area-inset-bottom))] sm:p-4 touch-manipulation"
      onPointerDown={(e) => {
        (e.currentTarget as HTMLDivElement).dataset.bd = e.target === e.currentTarget ? '1' : '0';
      }}
      onClick={(e) => {
        if (!showLocked && e.target === e.currentTarget && (e.currentTarget as HTMLDivElement).dataset.bd === '1') {
          onClose();
        }
        (e.currentTarget as HTMLDivElement).dataset.bd = '0';
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="flex max-h-[min(88dvh,calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-24px))] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#1e1b2e] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-white">Live Show Deck</h2>
            <button
              type="button"
              onClick={() => onUpdatePlaylist({ showLocked: !showLocked })}
              title="Lock stage drags and accidental edits during live show"
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                showLocked
                  ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                  : 'border-white/10 bg-[#161424] text-[#9E99B8] hover:text-white'
              }`}
            >
              {showLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
              {showLocked ? 'Show Lock ON' : 'Show Lock'}
            </button>
          </div>
          <div className="flex items-center gap-2">
            {onPanicReset && (
              <button
                type="button"
                onClick={onPanicReset}
                title="Clear blackout, strobe, whiteout, solo and reset speed to 1.0x"
                className="flex items-center gap-1 rounded-lg border border-rose-400/45 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25"
              >
                <RotateCcw className="h-3 w-3" />
                Panic Reset
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close deck"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/5 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-white/[0.08] px-4 py-2 sm:px-5">
          <button
            type="button"
            onClick={() => setTab('deck')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
              tab === 'deck' ? 'bg-[#8B7CF6] text-white' : 'bg-[#161424] text-[#9E99B8] hover:text-white'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            Show Deck
          </button>
          <button
            type="button"
            onClick={() => setTab('routing')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
              tab === 'routing' ? 'bg-[#8B7CF6] text-white' : 'bg-[#161424] text-[#9E99B8] hover:text-white'
            }`}
          >
            <QrCode className="h-3.5 w-3.5" />
            Routing &amp; QR
          </button>
          <button
            type="button"
            onClick={() => setTab('midi')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
              tab === 'midi' ? 'bg-[#8B7CF6] text-white' : 'bg-[#161424] text-[#9E99B8] hover:text-white'
            }`}
          >
            <Keyboard className="h-3.5 w-3.5" />
            MIDI &amp; Keys
          </button>
          <button
            type="button"
            onClick={() => setTab('throw')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
              tab === 'throw' ? 'bg-[#8B7CF6] text-white' : 'bg-[#161424] text-[#9E99B8] hover:text-white'
            }`}
          >
            <Calculator className="h-3.5 w-3.5" />
            Throw
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {tab === 'deck' && (
            <div className="space-y-4">
              {/* Setlist / Cue Progress Header */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">
                    Cue Sheet · {activeSceneIdx + 1} / {scenes.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingCueNotes((v) => !v)}
                    className={`rounded-lg px-2 py-1 text-[11px] font-medium ${
                      editingCueNotes ? 'bg-[#8B7CF6] text-white' : 'bg-[#161424] text-[#9E99B8] hover:text-white'
                    }`}
                  >
                    {editingCueNotes ? 'Done Notes' : 'Edit Cue Notes'}
                  </button>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-[#161424]">
                  <div
                    className="h-full rounded-full bg-[#34D399] transition-all duration-300"
                    style={{
                      width: `${scenes.length > 0 ? ((activeSceneIdx + 1) / scenes.length) * 100 : 100}%`,
                    }}
                  />
                </div>
              </div>

              {/* Live Scene Pads + Optional Cue Notes */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {scenes.map((sc, i) => {
                  const active = sc.id === activeSceneId;
                  const note = playlistSettings.cueNotes?.[sc.id] ?? '';
                  return (
                    <div
                      key={sc.id}
                      className={`flex flex-col rounded-2xl border p-3 transition-colors ${
                        active
                          ? 'border-[#34D399] bg-[#34D399]/15 text-white'
                          : 'border-white/10 bg-[#161424] text-[#F1EFFA] hover:border-white/25'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectScene(sc.id)}
                        className="flex min-h-[48px] w-full flex-col items-start justify-between text-left"
                      >
                        <span className="font-mono text-[10px] text-[#9E99B8]">CUE {i + 1}</span>
                        <span className="w-full truncate text-sm font-semibold">{sc.name}</span>
                      </button>
                      {editingCueNotes ? (
                        <input
                          type="text"
                          value={note}
                          maxLength={40}
                          placeholder="Cue note (e.g. Drop)"
                          onChange={(e) =>
                            onUpdatePlaylist({
                              cueNotes: {
                                ...(playlistSettings.cueNotes ?? {}),
                                [sc.id]: e.target.value,
                              },
                            })
                          }
                          className="mt-2 w-full rounded-lg border border-white/15 bg-[#242136] px-2 py-1 text-[11px] text-white placeholder-[#A8A3C4] focus:border-[#8B7CF6] focus:outline-none"
                        />
                      ) : note ? (
                        <span className="mt-1 truncate text-[10px] text-[#34D399]">{note}</span>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {/* Hold-to-Flash Strobe / Whiteout / Blackout Momentary Pads */}
              <div className="space-y-2 rounded-2xl border border-white/10 bg-[#161424] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
                    Momentary Performance Pads
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-[#9E99B8]">Strobe Rate:</span>
                    {([1, 2, 4, 8] as const).map((mult) => (
                      <button
                        key={mult}
                        type="button"
                        onClick={() => onUpdatePlaylist({ strobeSpeedMult: mult })}
                        className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          strobeMult === mult
                            ? 'bg-[#22D3EE] text-[#0f0d1a]'
                            : 'bg-[#242136] text-[#9E99B8] hover:text-white'
                        }`}
                      >
                        {mult}×
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      onUpdatePlaylist({ strobeActive: true });
                    }}
                    onPointerUp={() => onUpdatePlaylist({ strobeActive: false })}
                    onPointerLeave={() => {
                      if (playlistSettings.strobeActive) onUpdatePlaylist({ strobeActive: false });
                    }}
                    onPointerCancel={() => {
                      if (playlistSettings.strobeActive) onUpdatePlaylist({ strobeActive: false });
                    }}
                    className={`flex min-h-[60px] touch-none select-none flex-col items-center justify-center gap-1 rounded-xl border py-2 text-xs font-semibold transition-transform active:scale-95 ${
                      playlistSettings.strobeActive
                        ? 'border-[#22D3EE] bg-[#22D3EE]/25 text-white'
                        : 'border-white/10 bg-[#242136] text-white hover:border-[#22D3EE]/60'
                    }`}
                  >
                    <Zap className="h-4 w-4 text-[#22D3EE]" />
                    <span>Hold Strobe</span>
                  </button>

                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      onUpdatePlaylist({ whiteoutActive: true });
                    }}
                    onPointerUp={() => onUpdatePlaylist({ whiteoutActive: false })}
                    onPointerLeave={() => {
                      if (playlistSettings.whiteoutActive) onUpdatePlaylist({ whiteoutActive: false });
                    }}
                    onPointerCancel={() => {
                      if (playlistSettings.whiteoutActive) onUpdatePlaylist({ whiteoutActive: false });
                    }}
                    className={`flex min-h-[60px] touch-none select-none flex-col items-center justify-center gap-1 rounded-xl border py-2 text-xs font-semibold transition-transform active:scale-95 ${
                      playlistSettings.whiteoutActive
                        ? 'border-white bg-white text-[#0f0d1a]'
                        : 'border-white/10 bg-[#242136] text-white hover:border-white/40'
                    }`}
                  >
                    <Sun className="h-4 w-4 text-amber-300" />
                    <span>Hold Whiteout</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePlaylist({ masterBlackout: !playlistSettings.masterBlackout })
                    }
                    className={`flex min-h-[60px] flex-col items-center justify-center gap-1 rounded-xl border py-2 text-xs font-semibold ${
                      playlistSettings.masterBlackout
                        ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                        : 'border-white/10 bg-[#242136] text-white hover:border-rose-400/60'
                    }`}
                  >
                    <EyeOff className="h-4 w-4 text-rose-400" />
                    <span>{playlistSettings.masterBlackout ? 'Blackout ON' : 'Blackout'}</span>
                  </button>
                </div>
              </div>

              {/* Beat Countdown Ring, Tap Tempo & Mic Auto-BPM */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#161424] p-3.5">
                <div className="flex items-center gap-3">
                  <div className="relative flex h-12 w-12 items-center justify-center">
                    <svg className="h-12 w-12 -rotate-90" viewBox="0 0 44 44">
                      <circle
                        cx="22"
                        cy="22"
                        r={ringRadius}
                        fill="none"
                        stroke="rgba(255,255,255,0.1)"
                        strokeWidth="3.5"
                      />
                      <circle
                        cx="22"
                        cy="22"
                        r={ringRadius}
                        fill="none"
                        stroke="#34D399"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        strokeDasharray={ringCirc}
                        strokeDashoffset={ringDashOffset}
                      />
                    </svg>
                    <span className="absolute font-mono text-[11px] font-bold text-white">
                      {effectiveBpm}
                    </span>
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Tempo · {effectiveBpm} BPM
                    </div>
                    <div className="text-[11px] text-[#9E99B8]">
                      {detectedBpm ? `Mic Auto-BPM: ${detectedBpm}` : 'Tap in time or enable Auto-BPM'}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {detectedBpm && onChangeBpm && !autoBpmSync && (
                    <button
                      type="button"
                      onClick={() => onChangeBpm(detectedBpm)}
                      className="rounded-lg border border-white/15 bg-[#242136] px-2.5 py-1.5 text-[11px] font-semibold text-[#34D399] hover:bg-white/10"
                    >
                      Sync {detectedBpm}
                    </button>
                  )}
                  {onToggleAutoBpmSync && (
                    <button
                      type="button"
                      onClick={onToggleAutoBpmSync}
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                        autoBpmSync
                          ? 'bg-[#34D399] text-[#161424]'
                          : 'bg-[#242136] text-[#9E99B8] hover:text-white'
                      }`}
                    >
                      {autoBpmSync ? 'Auto-BPM ON' : 'Auto-BPM'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onTapTempo}
                    className="flex items-center gap-1 rounded-lg bg-[#8B7CF6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7c6cf0]"
                  >
                    <Activity className="h-3.5 w-3.5" />
                    Tap
                  </button>
                </div>
              </div>

              {/* Quick Actions & Global Speed */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={onToggleStudioMode}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#161424] py-2.5 text-xs font-semibold text-white hover:border-[#34D399]"
                >
                  <Play className="h-3.5 w-3.5" />
                  {studioMode === 'play' ? 'Play Mode' : 'Fit Mode'}
                </button>
                <button
                  type="button"
                  onClick={onTakeSnapshot}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#161424] py-2.5 text-xs font-semibold text-white hover:border-white/30"
                >
                  <Camera className="h-3.5 w-3.5 text-[#34D399]" />
                  Snapshot PNG
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePlaylist({ stageHealthVisible: !playlistSettings.stageHealthVisible })
                  }
                  className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold ${
                    playlistSettings.stageHealthVisible
                      ? 'border-[#34D399]/60 bg-[#34D399]/15 text-[#34D399]'
                      : 'border-white/10 bg-[#161424] text-[#9E99B8] hover:text-white'
                  }`}
                >
                  <Activity className="h-3.5 w-3.5" />
                  Stage Strip
                </button>
              </div>

              {/* Auto-Blackout Countdown Scheduler + Global Speed */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-white/10 bg-[#161424] p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-[#9E99B8]">
                      <Clock className="h-3.5 w-3.5 text-[#8B7CF6]" />
                      Auto-Blackout Timer
                    </span>
                    <span className="font-mono font-semibold text-white">
                      {countdownLeftMs > 0 ? formatCountdown(countdownLeftMs) : 'Off'}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {([null, 5, 10, 15, 30] as const).map((mins) => (
                      <button
                        key={String(mins)}
                        type="button"
                        onClick={() => setCountdownMinutes(mins)}
                        className={`rounded-lg py-1.5 text-[11px] font-semibold ${
                          (mins === null && !countdownLeftMs)
                            ? 'bg-[#8B7CF6] text-white'
                            : 'bg-[#242136] text-[#9E99B8] hover:text-white'
                        }`}
                      >
                        {mins ? `${mins}m` : 'Off'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#161424] p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#9E99B8]">Global Visual Speed</span>
                    <span className="font-mono text-white">
                      {playlistSettings.globalSpeed.toFixed(2)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={3}
                    step={0.05}
                    value={playlistSettings.globalSpeed}
                    onChange={(e) =>
                      onUpdatePlaylist({ globalSpeed: parseFloat(e.target.value) })
                    }
                    className="studio-slider w-full"
                  />
                </div>
              </div>
            </div>
          )}

          {tab === 'routing' && (
            <div className="space-y-4">
              {/* Multi-Output Screen Routing per Projector */}
              <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#161424] p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-semibold text-white">
                      Multi-Output Projector Routing
                    </h3>
                    <p className="text-[11px] text-[#9E99B8]">
                      Send distinct scenes or independent blackout to each connected projector screen.
                    </p>
                  </div>
                  <span className="rounded-lg bg-[#242136] px-2 py-1 font-mono text-[11px] text-[#34D399]">
                    {liveReceivers.length} active
                  </span>
                </div>

                {liveReceivers.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/10 bg-[#242136]/50 p-4 text-center text-xs text-[#9E99B8]">
                    No secondary projectors connected yet. Open Projector Output on another tab or device to assign per-screen scenes.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {liveReceivers.map((rx) => {
                      const routeKey = rx.screenId || rx.id;
                      const cfg = routes[routeKey] ?? { sceneId: 'follow', blackout: false };
                      return (
                        <div
                          key={routeKey}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#242136] p-3"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <Monitor className="h-4 w-4 shrink-0 text-[#8B7CF6]" />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-white">
                                {rx.name}
                              </div>
                              <div className="font-mono text-[10px] text-[#9E99B8]">
                                {rx.transport.toUpperCase()} · {routeKey.slice(0, 14)}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <select
                              value={cfg.sceneId}
                              onChange={(e) => updateRoute(routeKey, { sceneId: e.target.value })}
                              className="rounded-lg border border-white/15 bg-[#161424] px-2.5 py-1.5 text-xs text-white focus:border-[#8B7CF6] focus:outline-none"
                            >
                              <option value="follow">Follow Active Scene</option>
                              {scenes.map((sc, idx) => (
                                <option key={sc.id} value={sc.id}>
                                  Cue {idx + 1}: {sc.name}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => updateRoute(routeKey, { blackout: !cfg.blackout })}
                              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                                cfg.blackout
                                  ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                                  : 'border-white/10 bg-[#161424] text-[#9E99B8] hover:text-white'
                              }`}
                            >
                              <EyeOff className="h-3.5 w-3.5" />
                              {cfg.blackout ? 'Blackout' : 'Live'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Remote Phone Controller QR Quick Mode */}
              <div className="flex flex-col items-center gap-4 rounded-2xl border border-white/10 bg-[#161424] p-4 sm:flex-row">
                <div className="flex h-40 w-40 shrink-0 items-center justify-center rounded-2xl bg-white p-2 shadow-inner">
                  {qrDataUrl ? (
                    <img src={qrDataUrl} alt="Phone Remote QR code" className="h-full w-full" />
                  ) : (
                    <QrCode className="h-12 w-12 text-[#161424]" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
                  <div className="flex items-center justify-center gap-2 sm:justify-start">
                    <Smartphone className="h-4 w-4 text-[#34D399]" />
                    <h3 className="text-sm font-semibold text-white">
                      Remote Phone Controller (QR Mode)
                    </h3>
                  </div>
                  <p className="text-xs leading-relaxed text-[#9E99B8]">
                    Scan with any phone on the same Wi-Fi to trigger scenes, Hold Strobe, Whiteout, Blackout, and Tap Tempo wirelessly in room{' '}
                    <span className="font-mono text-white">{wsRoomId || 'STUDIO'}</span>.
                  </p>
                  {remoteControlUrl && (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={remoteControlUrl}
                        className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#242136] px-2.5 py-1.5 font-mono text-[11px] text-[#d5d0eb]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(remoteControlUrl).then(() => {
                            setCopiedRemote(true);
                            onNotify?.('Copied remote URL');
                            window.setTimeout(() => setCopiedRemote(false), 1800);
                          }).catch(() => {});
                        }}
                        className="flex shrink-0 items-center gap-1 rounded-xl bg-[#8B7CF6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7c6cf0]"
                      >
                        {copiedRemote ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedRemote ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'midi' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#161424] p-3 text-xs text-[#9E99B8]">
                <div>
                  {midiSupported ? (
                    <span>
                      Web MIDI ready · {midiConnectedCount} controller(s) connected
                      {lastMidiNote !== null ? ` · Last note: #${lastMidiNote}` : ''}
                    </span>
                  ) : (
                    <span>Web MIDI unavailable here — click any Key button to map keyboard shortcuts.</span>
                  )}
                </div>
                {onResetMidiBindings && (
                  <button
                    type="button"
                    onClick={() => {
                      onResetMidiBindings();
                      setListeningKeyForId(null);
                      setLearningMidiForId(null);
                      onNotify?.('Reset shortcut deck');
                    }}
                    className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#242136] px-2.5 py-1 text-[11px] font-semibold text-[#d5d0eb] hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset Defaults
                  </button>
                )}
              </div>
              <div className="space-y-2">
                {midiBindings.map((b) => {
                  const isListeningKey = listeningKeyForId === b.id;
                  const isLearningMidi = learningMidiForId === b.id;
                  const keyLabel =
                    b.key === ' '
                      ? 'SPACE'
                      : b.key
                        ? b.key.toUpperCase()
                        : 'NONE';
                  return (
                    <div
                      key={b.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#161424] px-3 py-2.5 text-xs"
                    >
                      <span className="font-medium text-white">{b.label}</span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setLearningMidiForId(null);
                            setListeningKeyForId(isListeningKey ? null : b.id);
                          }}
                          title="Click then press any key (Backspace to clear)"
                          className={`min-w-[74px] rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                            isListeningKey
                              ? 'border-[#34D399] bg-[#34D399]/20 text-[#34D399] animate-pulse'
                              : 'border-white/15 bg-[#242136] text-white hover:border-[#8B7CF6]'
                          }`}
                        >
                          {isListeningKey ? 'Press Key...' : `Key: ${keyLabel}`}
                        </button>
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            max={127}
                            placeholder="-"
                            value={b.midiNote ?? ''}
                            onChange={(e) =>
                              onUpdateMidiBinding(b.id, {
                                midiNote: e.target.value === '' ? undefined : Number(e.target.value),
                              })
                            }
                            aria-label={`MIDI note for ${b.label}`}
                            className="h-7 w-12 rounded border border-white/15 bg-[#242136] text-center font-mono text-white"
                          />
                          {midiSupported && (
                            <button
                              type="button"
                              onClick={() => {
                                setListeningKeyForId(null);
                                prevMidiNoteRef.current = lastMidiNote;
                                setLearningMidiForId(isLearningMidi ? null : b.id);
                              }}
                              className={`rounded-lg border px-2 py-1 text-[10px] font-semibold ${
                                isLearningMidi
                                  ? 'border-amber-400 bg-amber-500/20 text-amber-200 animate-pulse'
                                  : 'border-white/10 bg-[#242136] text-[#9E99B8] hover:text-white'
                              }`}
                            >
                              {isLearningMidi ? 'Hit Pad...' : 'Learn'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'throw' && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1.5 rounded-xl border border-white/10 bg-[#161424] p-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#9E99B8]">Throw Ratio</span>
                    <span className="font-mono text-white">{throwRatio.toFixed(2)}:1</span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={2.5}
                    step={0.05}
                    value={throwRatio}
                    onChange={(e) => setThrowRatio(parseFloat(e.target.value))}
                    className="studio-slider w-full"
                  />
                </label>

                <label className="space-y-1.5 rounded-xl border border-white/10 bg-[#161424] p-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#9E99B8]">Distance to Wall</span>
                    <span className="font-mono text-white">{distanceM.toFixed(1)} m</span>
                  </div>
                  <input
                    type="range"
                    min={0.8}
                    max={15}
                    step={0.1}
                    value={distanceM}
                    onChange={(e) => setDistanceM(parseFloat(e.target.value))}
                    className="studio-slider w-full"
                  />
                </label>

                <label className="space-y-1.5 rounded-xl border border-white/10 bg-[#161424] p-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#9E99B8]">Projector Brightness</span>
                    <span className="font-mono text-white">{lumens} ANSI lm</span>
                  </div>
                  <input
                    type="range"
                    min={200}
                    max={12000}
                    step={100}
                    value={lumens}
                    onChange={(e) => setLumens(parseInt(e.target.value, 10))}
                    className="studio-slider w-full"
                  />
                </label>

                <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#161424] p-3 text-xs">
                  <span className="text-[#9E99B8]">Aspect Ratio</span>
                  <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                    {(['16:9', '16:10', '4:3'] as const).map((a) => (
                      <button
                        key={a}
                        type="button"
                        onClick={() => setAspect(a)}
                        className={`rounded-lg py-1.5 font-mono text-[11px] ${
                          aspect === a ? 'bg-[#8B7CF6] text-white' : 'bg-[#242136] text-[#9E99B8]'
                        }`}
                      >
                        {a}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-2xl border border-white/10 bg-[#161424] p-3.5 text-center">
                  <div className="text-[11px] text-[#9E99B8]">Image Size</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-white">
                    {throwResult.widthM.toFixed(2)} × {throwResult.heightM.toFixed(2)} m
                  </div>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#161424] p-3.5 text-center">
                  <div className="text-[11px] text-[#9E99B8]">Diagonal</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-[#34D399]">
                    {Math.round(throwResult.diagIn)}&quot;
                  </div>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#161424] p-3.5 text-center">
                  <div className="text-[11px] text-[#9E99B8]">Est. Brightness</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-[#8B7CF6]">
                    {Math.round(throwResult.lux)} lux
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-[#9E99B8]">
                Tip: Aim for 150+ lux for dimly lit indoor walls, or 400+ lux when ambient room lights are on.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
