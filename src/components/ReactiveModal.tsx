import React, { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Mic,
  MicOff,
  Minus,
  Music,
  Monitor,
  Plus,
  RefreshCw,
  Square,
  Trash2,
  Upload,
  Usb,
  Waves,
  X,
} from 'lucide-react';
import { AudioFrequencyBand, AudioReactiveSettings, LfoChannel, MidiBinding } from '../types/studio';
import { AudioLevels } from '../hooks/useAudioReactive';
import { saveVisualToLibrary } from '../utils/visualLibraryStorage';
import {
  isDesktopSystemAudioLoopbackAvailable,
  isNativeSystemAudioLoopbackAvailable,
} from '../utils/nativeProjector';
import {
  MilkdropPreset,
  deleteImportedMilkdropPreset,
  getActiveMilkdropPresetId,
  getAllMilkdropPresets,
  parseMilkdropPresetText,
  saveImportedMilkdropPreset,
  setActiveMilkdropPresetId,
} from '../utils/milkdropPreset';

interface ReactiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  bpm: number;
  detectedBpm?: number | null;
  onChangeBpm: (bpm: number) => void;
  onTapTempo: () => void;
  audioActive: boolean;
  audioSource?: 'mic' | 'file' | 'system' | null;
  audioFileName?: string | null;
  audioError: string | null;
  audioLevelsRef: React.RefObject<AudioLevels>;
  audioSettings: AudioReactiveSettings;
  onStartMic: () => void;
  onStartAudioFile?: (file: File) => void;
  onStartSystemAudio?: () => void;
  onStopAudio: () => void;
  onUpdateAudioSettings: (patch: Partial<AudioReactiveSettings>) => void;
  midiSupported: boolean;
  midiConnectedCount: number;
  lastMidiNote: number | null;
  midiBindings: MidiBinding[];
  onUpdateMidiBinding: (id: string, patch: Partial<MidiBinding>) => void;
  lfoChannels: LfoChannel[];
  onUpdateLfo: (id: string, patch: Partial<LfoChannel>) => void;
}

type ReactiveView = 'home' | 'midi' | 'lfo';

export const ReactiveModal: React.FC<ReactiveModalProps> = ({
  isOpen,
  onClose,
  bpm,
  detectedBpm = null,
  onChangeBpm,
  onTapTempo,
  audioActive,
  audioSource = null,
  audioFileName = null,
  audioError,
  audioLevelsRef,
  audioSettings,
  onStartMic,
  onStartAudioFile,
  onStartSystemAudio,
  onStopAudio,
  onUpdateAudioSettings,
  midiSupported,
  midiConnectedCount,
  lastMidiNote,
  midiBindings,
  onUpdateMidiBinding,
  lfoChannels,
  onUpdateLfo,
}) => {
  const audioFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const milkInputRef = React.useRef<HTMLInputElement | null>(null);
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const recordStreamRef = React.useRef<MediaStream | null>(null);
  const recordChunksRef = React.useRef<Blob[]>([]);
  const recordTimerRef = React.useRef<number | null>(null);
  const recordStopTimeoutRef = React.useRef<number | null>(null);
  const mountedRef = React.useRef(true);

  const [view, setView] = useState<ReactiveView>('home');
  const [learningId, setLearningId] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSecondsLeft, setRecordSecondsLeft] = useState(4);
  const [recordNotice, setRecordNotice] = useState<string | null>(null);
  const [recordError, setRecordError] = useState<string | null>(null);
  const [milkPresets, setMilkPresets] = useState<MilkdropPreset[]>(() => getAllMilkdropPresets());
  const [activeMilkId, setActiveMilkId] = useState<string>(() => getActiveMilkdropPresetId());
  const [milkNotice, setMilkNotice] = useState<string | null>(null);
  const [milkError, setMilkError] = useState<string | null>(null);
  const [, forceTick] = useState(0);

  const hasAndroidLoopback = isNativeSystemAudioLoopbackAvailable();
  const hasDesktopLoopback = isDesktopSystemAudioLoopbackAvailable();

  const clearRecordTimers = React.useCallback(() => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (recordStopTimeoutRef.current !== null) {
      window.clearTimeout(recordStopTimeoutRef.current);
      recordStopTimeoutRef.current = null;
    }
  }, []);

  const stopLiveRecording = React.useCallback(() => {
    clearRecordTimers();
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // ignore stop errors
      }
    }
  }, [clearRecordTimers]);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearRecordTimers();
      const rec = recorderRef.current;
      if (rec && rec.state !== 'inactive') {
        try {
          rec.ondataavailable = null;
          rec.onstop = null;
          rec.onerror = null;
          rec.stop();
        } catch {
          // ignore cleanup errors
        }
      }
      recordStreamRef.current?.getTracks().forEach((t) => t.stop());
      recordStreamRef.current = null;
    };
  }, [clearRecordTimers]);

  const handleStartLiveRecording = React.useCallback(() => {
    setRecordError(null);
    setRecordNotice(null);

    if (typeof MediaRecorder === 'undefined') {
      setRecordError('Recording is not supported in this browser.');
      return;
    }

    const canvases = Array.from(document.querySelectorAll('canvas'));
    const stageCanvas = canvases.sort((a, b) => b.width * b.height - a.width * a.height)[0] ?? null;
    if (!stageCanvas || typeof stageCanvas.captureStream !== 'function') {
      setRecordError('Stage canvas is not ready to record yet.');
      return;
    }

    let stream: MediaStream;
    try {
      stream = stageCanvas.captureStream(30);
    } catch {
      setRecordError('Could not capture the live stage canvas.');
      return;
    }

    const candidates = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
      'video/mp4',
    ];
    const mimeType = candidates.find((type) => {
      try {
        return MediaRecorder.isTypeSupported(type);
      } catch {
        return false;
      }
    });

    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_000_000 })
        : new MediaRecorder(stream);
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      setRecordError('Could not start video recorder on this device.');
      return;
    }

    recordStreamRef.current = stream;
    recordChunksRef.current = [];
    recorderRef.current = recorder;

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        recordChunksRef.current.push(ev.data);
      }
    };

    recorder.onerror = () => {
      clearRecordTimers();
      stream.getTracks().forEach((t) => t.stop());
      recordStreamRef.current = null;
      recorderRef.current = null;
      if (mountedRef.current) {
        setIsRecording(false);
        setRecordError('Recording stopped unexpectedly.');
      }
    };

    recorder.onstop = () => {
      clearRecordTimers();
      const chunks = recordChunksRef.current;
      recordChunksRef.current = [];
      stream.getTracks().forEach((t) => t.stop());
      recordStreamRef.current = null;
      recorderRef.current = null;

      const resolvedType = recorder.mimeType || mimeType || 'video/webm';
      const blob = new Blob(chunks, { type: resolvedType });

      if (!blob.size) {
        if (mountedRef.current) {
          setIsRecording(false);
          setRecordError('No frames were captured. Try keeping the stage visible.');
        }
        return;
      }

      const ext = resolvedType.includes('mp4') ? 'mp4' : 'webm';
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      void saveVisualToLibrary({
        name: `Visualizer Loop ${stamp.slice(11, 16)}`,
        kind: 'video',
        fileName: `visualizer-loop-${stamp}.${ext}`,
        blob,
        folderId: null,
        sourceLabel: 'Live Visualizer',
      }).then((saved) => {
        if (!mountedRef.current) return;
        setIsRecording(false);
        if (saved) {
          setRecordNotice(`Saved "${saved.name}" to your Visuals library.`);
        } else {
          setRecordError('Could not save the clip to your Visuals library.');
        }
      });
    };

    try {
      recorder.start(250);
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      recordStreamRef.current = null;
      recorderRef.current = null;
      setRecordError('Could not begin recording on this device.');
      return;
    }

    setIsRecording(true);
    setRecordSecondsLeft(4);
    const startedAt = Date.now();
    recordTimerRef.current = window.setInterval(() => {
      const remaining = Math.max(1, Math.ceil((4000 - (Date.now() - startedAt)) / 1000));
      if (mountedRef.current) {
        setRecordSecondsLeft(remaining);
      }
    }, 200);
    recordStopTimeoutRef.current = window.setTimeout(() => {
      stopLiveRecording();
    }, 4100);
  }, [clearRecordTimers, stopLiveRecording]);

  // Subtle live meter repaint while open and audio active
  React.useEffect(() => {
    if (!isOpen || !audioActive) return;
    const t = window.setInterval(() => forceTick((n) => (n + 1) % 1000), 90);
    return () => window.clearInterval(t);
  }, [audioActive, isOpen]);

  // Assign incoming MIDI note during Learn mode
  React.useEffect(() => {
    if (!learningId || lastMidiNote === null) return;
    onUpdateMidiBinding(learningId, { midiNote: lastMidiNote });
    setLearningId(null);
  }, [lastMidiNote, learningId, onUpdateMidiBinding]);

  if (!isOpen) return null;

  const lv = audioLevelsRef.current;
  const bassPct = audioActive ? Math.min(100, Math.round(lv.bass * audioSettings.sensitivity * 85)) : 8;
  const midPct = audioActive ? Math.min(100, Math.round(lv.mid * audioSettings.sensitivity * 85)) : 6;
  const trebPct = audioActive ? Math.min(100, Math.round(lv.treble * audioSettings.sensitivity * 85)) : 5;
  const miniBars = Array.from({ length: 24 }, (_, idx) => {
    if (!audioActive || !lv.spectrum) {
      return 14 + Math.round(10 * Math.abs(Math.sin(idx * 0.48)));
    }
    const binIdx = Math.min(lv.spectrum.length - 1, Math.floor((idx / 24) * lv.spectrum.length));
    return Math.max(8, Math.min(100, Math.round((lv.spectrum[binIdx] / 255) * 100 * audioSettings.sensitivity)));
  });

  return (
    <>
      <input
        ref={audioFileInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file && onStartAudioFile) {
            onUpdateAudioSettings({ enabled: true });
            onStartAudioFile(file);
          }
        }}
      />
      <input
        ref={milkInputRef}
        type="file"
        accept=".milk,.txt,text/plain"
        className="hidden"
        onClick={(e) => e.stopPropagation()}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setMilkError(null);
          setMilkNotice(null);
          try {
            const text = await file.text();
            const parsed = parseMilkdropPresetText(text, file.name);
            saveImportedMilkdropPreset(parsed);
            setMilkPresets(getAllMilkdropPresets());
            setActiveMilkId(parsed.id);
            setMilkNotice(`Imported "${parsed.name}". Select the Milkdrop (.milk) visual to run it.`);
          } catch (err) {
            setMilkError(err instanceof Error ? err.message : 'Could not import .milk preset.');
          }
        }}
      />
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 pt-[max(16px,env(safe-area-inset-top))] pb-[max(16px,env(safe-area-inset-bottom))] touch-manipulation"
      onPointerDown={(e) => {
        (e.currentTarget as HTMLDivElement).dataset.bd = e.target === e.currentTarget ? '1' : '0';
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && (e.currentTarget as HTMLDivElement).dataset.bd === '1') {
          onClose();
        }
        (e.currentTarget as HTMLDivElement).dataset.bd = '0';
      }}
    >
      <div
        className="flex max-h-[min(88dvh,calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-24px))] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#161424] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3.5">
          {view === 'home' ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Reactive hub"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-[#9E99B8] touch-manipulation hover:bg-white/10 hover:text-white active:bg-white/15"
            >
              <X className="h-5 w-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setView('home')}
              aria-label="Back to Reactive hub"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[#9E99B8] hover:bg-white/10 hover:text-white"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}
          <h2 className="text-base font-semibold text-white">
            {view === 'home' ? 'Reactive' : view === 'midi' ? 'MIDI' : 'LFO'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-sm font-semibold text-[#8B7CF6] hover:text-[#c4b5fd]"
          >
            Done
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {view === 'home' && (
            <>
              <section className="space-y-2">
                <div className="text-[11px] font-semibold tracking-wider text-[#9E99B8] uppercase">
                  Connections
                </div>
                <button
                  type="button"
                  onClick={() => setView('midi')}
                  className="flex w-full items-center gap-3 rounded-2xl border border-white/[0.06] bg-[#242136] p-3.5 text-left hover:border-[#8B7CF6]/60"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#8B7CF6]/20 text-[#8B7CF6]">
                    <Usb className="h-5 w-5" />
                  </div>
                  <div className="flex-1">
                    <div className="text-sm font-semibold text-white">MIDI</div>
                    <div className="text-xs text-[#9E99B8]">
                      {midiConnectedCount > 0
                        ? `${midiConnectedCount} controller connected`
                        : midiSupported
                          ? 'Connect a USB controller'
                          : 'Web MIDI unavailable in this browser'}
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-[#9E99B8]" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (audioActive && audioSource === 'mic') {
                      onStopAudio();
                      onUpdateAudioSettings({ enabled: false });
                    } else {
                      onUpdateAudioSettings({ enabled: true });
                      onStartMic();
                    }
                  }}
                  className={`flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition-colors ${
                    audioActive && audioSource === 'mic'
                      ? 'border-[#34D399]/60 bg-[#34D399]/10'
                      : 'border-white/[0.06] bg-[#242136] hover:border-white/20'
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                      audioActive && audioSource === 'mic' ? 'bg-[#34D399]/20 text-[#34D399]' : 'bg-[#8B7CF6]/20 text-[#8B7CF6]'
                    }`}
                  >
                    {audioActive && audioSource === 'mic' ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
                  </div>
                  <div className="flex-1">
                    <div className="text-sm font-semibold text-white">Microphone Input</div>
                    <div className="text-xs text-[#9E99B8]">
                      {audioActive && audioSource === 'mic'
                        ? 'Listening live — tap to stop'
                        : 'Sync bars & waves to music around you'}
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-[#9E99B8]" />
                </button>

                {onStartAudioFile && (
                  <button
                    type="button"
                    onClick={() => {
                      if (audioActive && audioSource === 'file') {
                        onStopAudio();
                        onUpdateAudioSettings({ enabled: false });
                      } else {
                        audioFileInputRef.current?.click();
                      }
                    }}
                    className={`flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition-colors ${
                      audioActive && audioSource === 'file'
                        ? 'border-[#34D399]/60 bg-[#34D399]/10'
                        : 'border-white/[0.06] bg-[#242136] hover:border-white/20'
                    }`}
                  >
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                        audioActive && audioSource === 'file' ? 'bg-[#34D399]/20 text-[#34D399]' : 'bg-[#22D3EE]/15 text-[#22D3EE]'
                      }`}
                    >
                      <Music className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-white">Play Audio File (MP3 / WAV)</div>
                      <div className="truncate text-xs text-[#9E99B8]">
                        {audioActive && audioSource === 'file'
                          ? `Playing: ${audioFileName ?? 'Track'} — tap to stop`
                          : 'Pick a song for crisp direct visualization'}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-[#9E99B8]" />
                  </button>
                )}

                {onStartSystemAudio && (
                  <button
                    type="button"
                    onClick={() => {
                      if (audioActive && audioSource === 'system') {
                        onStopAudio();
                        onUpdateAudioSettings({ enabled: false });
                      } else {
                        onUpdateAudioSettings({ enabled: true });
                        onStartSystemAudio();
                      }
                    }}
                    className={`${hasAndroidLoopback ? 'flex' : 'hidden sm:flex'} w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition-colors ${
                      audioActive && audioSource === 'system'
                        ? 'border-[#34D399]/60 bg-[#34D399]/10'
                        : 'border-white/[0.06] bg-[#242136] hover:border-white/20'
                    }`}
                  >
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                        audioActive && audioSource === 'system' ? 'bg-[#34D399]/20 text-[#34D399]' : 'bg-[#EC4899]/15 text-[#EC4899]'
                      }`}
                    >
                      <Monitor className="h-5 w-5" />
                    </div>
                    <div className="flex-1">
                      <div className="text-sm font-semibold text-white">
                        {hasAndroidLoopback
                          ? 'System Audio (Spotify / YouTube)'
                          : hasDesktopLoopback
                            ? 'Windows System Audio Loopback'
                            : 'Tab / System Audio'}
                      </div>
                      <div className="text-xs text-[#9E99B8]">
                        {audioActive && audioSource === 'system'
                          ? 'Syncing live system audio — tap to stop'
                          : hasAndroidLoopback
                            ? 'Capture internal phone playback — no mic needed'
                            : hasDesktopLoopback
                              ? 'Capture Spotify, YouTube & PC audio directly'
                              : 'Desktop browser: capture music from another tab'}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-[#9E99B8]" />
                  </button>
                )}
                {audioError && <p className="px-1 text-xs text-[#f87171]">{audioError}</p>}
              </section>

              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold tracking-wider text-[#9E99B8] uppercase">
                    Tempo
                  </span>
                  <span className="text-xs font-medium text-[#8B7CF6]">
                    {audioActive ? 'Audio Sync' : 'Manual BPM'}
                  </span>
                </div>
                <div className="rounded-2xl border border-white/[0.06] bg-[#242136] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <Activity className="h-6 w-6 text-[#8B7CF6]" />
                      <div>
                        <div className="text-xl font-bold text-white">{bpm} BPM</div>
                        <div className="text-[11px] text-[#9E99B8]">
                          Tap in time with your music
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onChangeBpm(Math.max(40, bpm - 1))}
                        aria-label="Decrease BPM"
                        className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.07] text-white hover:bg-white/15"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeBpm(Math.min(240, bpm + 1))}
                        aria-label="Increase BPM"
                        className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.07] text-white hover:bg-white/15"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onTapTempo}
                    className="w-full rounded-xl bg-white/[0.08] py-3 text-sm font-semibold tracking-wider text-white uppercase transition-colors hover:bg-[#8B7CF6]"
                  >
                    Tap Tempo
                  </button>
                  <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-white">
                        Mic Auto-BPM{detectedBpm ? `: ${detectedBpm} BPM` : ''}
                      </div>
                      <div className="text-[11px] text-[#9E99B8]">
                        {audioActive
                          ? detectedBpm
                            ? 'Detected from live beat transients'
                            : 'Listening for steady beat pulses...'
                          : 'Start Mic or Audio to detect BPM'}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {detectedBpm && !audioSettings.autoBpmSync && (
                        <button
                          type="button"
                          onClick={() => onChangeBpm(detectedBpm)}
                          className="rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/15"
                        >
                          Use {detectedBpm}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateAudioSettings({ autoBpmSync: !audioSettings.autoBpmSync })
                        }
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          audioSettings.autoBpmSync
                            ? 'bg-[#34D399] text-[#161424]'
                            : 'bg-white/10 text-[#9E99B8] hover:text-white'
                        }`}
                      >
                        {audioSettings.autoBpmSync ? 'Auto Sync' : 'Manual'}
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              <section className="space-y-2">
                <div className="text-[11px] font-semibold tracking-wider text-[#9E99B8] uppercase">
                  Manual & Modulators
                </div>
                <button
                  type="button"
                  onClick={() => setView('lfo')}
                  className="flex w-full items-center gap-3 rounded-2xl border border-white/[0.06] bg-[#242136] p-3.5 text-left hover:border-[#8B7CF6]/60"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#8B7CF6]/20 text-[#8B7CF6]">
                    <Waves className="h-5 w-5" />
                  </div>
                  <div className="flex-1">
                    <div className="text-sm font-semibold text-white">LFO</div>
                    <div className="text-xs text-[#9E99B8]">
                      4 oscillators · {lfoChannels.filter((l) => l.enabled).length} active
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-[#9E99B8]" />
                </button>
              </section>

              <section className="space-y-2">
                <div className="text-[11px] font-semibold tracking-wider text-[#9E99B8] uppercase">
                  Audio Bands
                </div>
                <div className="space-y-3 rounded-2xl border border-white/[0.06] bg-[#242136] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#d5d0eb]">
                      When silent
                    </span>
                    <div className="flex rounded-lg border border-white/10 bg-[#161424] p-0.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => onUpdateAudioSettings({ idleMode: 'preview' })}
                        className={`rounded-md px-2.5 py-1 transition-colors ${
                          (audioSettings.idleMode ?? 'preview') === 'preview'
                            ? 'bg-[#8B7CF6] text-white'
                            : 'text-[#9E99B8] hover:text-white'
                        }`}
                      >
                        Preview Wave
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateAudioSettings({ idleMode: 'flat' })}
                        className={`rounded-md px-2.5 py-1 transition-colors ${
                          audioSettings.idleMode === 'flat'
                            ? 'bg-[#8B7CF6] text-white'
                            : 'text-[#9E99B8] hover:text-white'
                        }`}
                      >
                        Stay Flat
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#d5d0eb]">Default Band</span>
                    <div className="flex rounded-lg border border-white/10 bg-[#161424] p-0.5 text-[11px] font-semibold">
                      {(['full', 'bass', 'mids', 'highs'] as AudioFrequencyBand[]).map((band) => (
                        <button
                          key={band}
                          type="button"
                          onClick={() => onUpdateAudioSettings({ audioBand: band })}
                          className={`rounded-md px-2 py-1 capitalize transition-colors ${
                            (audioSettings.audioBand ?? 'full') === band
                              ? 'bg-[#8B7CF6] text-white'
                              : 'text-[#9E99B8] hover:text-white'
                          }`}
                        >
                          {band}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex h-12 items-end gap-1 rounded-xl bg-[#161424] px-2.5 py-2">
                    {miniBars.map((pct, i) => (
                      <div
                        key={i}
                        className="flex-1 rounded-t-xs transition-all duration-75"
                        style={{
                          height: `${!audioActive && audioSettings.idleMode === 'flat' ? 6 : pct}%`,
                          background:
                            i < 8 ? '#34D399' : i < 16 ? '#22D3EE' : '#8B7CF6',
                          opacity: audioActive ? 1 : audioSettings.idleMode === 'flat' ? 0.35 : 0.45,
                        }}
                      />
                    ))}
                  </div>
                  {[
                    { label: 'Bass', freq: '60 Hz', pct: bassPct, color: '#34D399' },
                    { label: 'Middle', freq: '2 kHz', pct: midPct, color: '#8B7CF6' },
                    { label: 'Treble', freq: '8 kHz', pct: trebPct, color: '#22D3EE' },
                  ].map((b) => (
                    <div key={b.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5 font-medium text-white">
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: b.color }} />
                          {b.label}
                        </span>
                        <span className="text-[#9E99B8]">{b.freq}</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className="h-full rounded-full transition-all duration-100"
                          style={{ width: `${b.pct}%`, backgroundColor: b.color }}
                        />
                      </div>
                    </div>
                  ))}
                  <div className="border-t border-white/[0.08] pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-white">Save Live Visualizer Loop</div>
                        <div className="text-[11px] text-[#9E99B8]">
                          Captures a 4s clip from your stage into Visuals
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => (isRecording ? stopLiveRecording() : handleStartLiveRecording())}
                        className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                          isRecording
                            ? 'bg-[#ef4444] text-white hover:bg-[#dc2626]'
                            : 'bg-[#8B7CF6] text-white hover:bg-[#7c6cf0]'
                        }`}
                      >
                        {isRecording ? (
                          <>
                            <Square className="h-3.5 w-3.5 fill-current" />
                            Stop ({recordSecondsLeft}s)
                          </>
                        ) : (
                          <>
                            <Circle className="h-3.5 w-3.5 fill-current" />
                            Record 4s
                          </>
                        )}
                      </button>
                    </div>
                    {recordNotice && (
                      <div className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-[#34D399]">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>{recordNotice}</span>
                      </div>
                    )}
                    {recordError && (
                      <p className="mt-2 text-[11px] text-[#f87171]">{recordError}</p>
                    )}
                  </div>
                </div>
              </section>

              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold tracking-wider text-[#9E99B8] uppercase">
                    Milkdrop (.milk) Presets
                  </span>
                  <button
                    type="button"
                    onClick={() => milkInputRef.current?.click()}
                    className="flex items-center gap-1 rounded-lg bg-[#8B7CF6]/20 px-2.5 py-1 text-[11px] font-semibold text-[#c4b5fd] hover:bg-[#8B7CF6]/35"
                  >
                    <Upload className="h-3 w-3" />
                    Import .milk
                  </button>
                </div>
                <div className="space-y-1.5 rounded-2xl border border-white/[0.06] bg-[#242136] p-3">
                  <p className="px-1 text-[11px] text-[#9E99B8]">
                    Pick a classic feedback preset for any layer set to <span className="font-semibold text-white">Milkdrop (.milk)</span>. Imported files run in a safe math sandbox.
                  </p>
                  <div className="max-h-40 space-y-1 overflow-y-auto pt-1">
                    {milkPresets.map((preset) => {
                      const isSel = preset.id === activeMilkId;
                      return (
                        <div
                          key={preset.id}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition-colors ${
                            isSel
                              ? 'border-[#34D399]/60 bg-[#34D399]/10 text-white'
                              : 'border-white/[0.05] bg-[#161424] text-[#d5d0eb] hover:border-white/20'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setActiveMilkdropPresetId(preset.id);
                              setActiveMilkId(preset.id);
                              setMilkNotice(`Active Milkdrop preset: "${preset.name}".`);
                              setMilkError(null);
                            }}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="truncate font-semibold">{preset.name}</div>
                            <div className="truncate text-[10px] text-[#9E99B8]">
                              {preset.author ?? 'Preset'} · {preset.perFrameEquations.length} equations
                            </div>
                          </button>
                          {!preset.isBuiltin && (
                            <button
                              type="button"
                              aria-label={`Delete ${preset.name}`}
                              onClick={() => {
                                deleteImportedMilkdropPreset(preset.id);
                                setMilkPresets(getAllMilkdropPresets());
                                setActiveMilkId(getActiveMilkdropPresetId());
                                setMilkNotice(`Removed "${preset.name}".`);
                              }}
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-[#ef4444]/20 hover:text-[#f87171]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {milkNotice && (
                    <div className="px-1 pt-1 text-[11px] font-medium text-[#34D399]">{milkNotice}</div>
                  )}
                  {milkError && (
                    <div className="px-1 pt-1 text-[11px] text-[#f87171]">{milkError}</div>
                  )}
                </div>
              </section>
            </>
          )}

          {view === 'midi' && (
            <div className="space-y-4">
              <div className="space-y-2 rounded-2xl border border-white/[0.06] bg-[#242136] p-4">
                <div className="text-xs font-semibold tracking-wider text-[#9E99B8] uppercase">
                  USB MIDI
                </div>
                <p className="text-xs leading-relaxed text-[#d5d0eb]">
                  Connect a USB MIDI controller with a data cable or powered hub.
                </p>
                <div className="flex items-center justify-between pt-1 text-xs">
                  <span className="text-[#9E99B8]">
                    {midiConnectedCount > 0 ? `${midiConnectedCount} connected` : 'No USB controller connected'}
                  </span>
                  <span className="flex items-center gap-1 text-[#8B7CF6]">
                    <RefreshCw className="h-3.5 w-3.5" />
                    Auto-detect
                  </span>
                </div>
              </div>

              <div className="space-y-2 rounded-2xl border border-white/[0.06] bg-[#242136] p-4">
                <div className="text-xs font-semibold tracking-wider text-[#9E99B8] uppercase">
                  Live Input
                </div>
                <p className="text-xs text-[#d5d0eb]">
                  {lastMidiNote !== null
                    ? `Last received MIDI note: #${lastMidiNote}`
                    : 'Move a knob or press a pad to check the connection.'}
                </p>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold tracking-wider text-[#9E99B8] uppercase">
                  Global Buttons
                </div>
                {midiBindings.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between rounded-2xl border border-white/[0.06] bg-[#242136] p-3.5"
                  >
                    <div>
                      <div className="text-sm font-medium text-white">{b.label}</div>
                      <div className="text-xs text-[#8B7CF6]">
                        {learningId === b.id
                          ? 'Press a MIDI pad now...'
                          : b.midiNote !== undefined
                            ? `MIDI Note #${b.midiNote}`
                            : b.key
                              ? `Key: ${b.key}`
                              : 'Unassigned'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLearningId((cur) => (cur === b.id ? null : b.id))}
                      className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                        learningId === b.id
                          ? 'bg-[#34D399] text-[#161424]'
                          : 'bg-[#8B7CF6]/20 text-[#c4b5fd] hover:bg-[#8B7CF6]/35'
                      }`}
                    >
                      {learningId === b.id ? 'Cancel' : 'Learn'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {view === 'lfo' && (
            <div className="space-y-3">
              {lfoChannels.map((lfo) => (
                <div
                  key={lfo.id}
                  className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#242136] p-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">{lfo.name}</span>
                    <button
                      type="button"
                      onClick={() => onUpdateLfo(lfo.id, { enabled: !lfo.enabled })}
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        lfo.enabled ? 'bg-[#34D399] text-[#161424]' : 'bg-white/10 text-[#9E99B8]'
                      }`}
                    >
                      {lfo.enabled ? 'Active' : 'Off'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <select
                      value={lfo.wave}
                      onChange={(e) => onUpdateLfo(lfo.id, { wave: e.target.value as LfoChannel['wave'] })}
                      className="rounded-xl border border-white/10 bg-[#161424] px-2.5 py-2 text-white outline-none"
                    >
                      <option value="sine">Sine Wave</option>
                      <option value="triangle">Triangle</option>
                      <option value="square">Square</option>
                      <option value="saw">Sawtooth</option>
                    </select>
                    <select
                      value={lfo.target}
                      onChange={(e) => onUpdateLfo(lfo.id, { target: e.target.value as LfoChannel['target'] })}
                      className="rounded-xl border border-white/10 bg-[#161424] px-2.5 py-2 text-white outline-none"
                    >
                      <option value="opacity">Target: Opacity</option>
                      <option value="hue">Target: Hue</option>
                      <option value="zoom">Target: Zoom</option>
                      <option value="motion">Target: Motion</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-3 text-xs">
                    <span className="w-12 text-[#9E99B8]">Rate</span>
                    <input
                      type="range"
                      min={0.2}
                      max={4}
                      step={0.1}
                      value={lfo.rateHz}
                      onChange={(e) => onUpdateLfo(lfo.id, { rateHz: Number(e.target.value) })}
                      className="flex-1 accent-[#8B7CF6]"
                    />
                    <button
                      type="button"
                      onClick={() => onUpdateLfo(lfo.id, { syncBpm: !lfo.syncBpm })}
                      className={`rounded-lg px-2 py-1 text-[10px] font-semibold ${
                        lfo.syncBpm ? 'bg-[#8B7CF6] text-white' : 'bg-white/10 text-[#9E99B8]'
                      }`}
                    >
                      {lfo.syncBpm ? 'BPM' : `${lfo.rateHz.toFixed(1)}Hz`}
                    </button>
                  </div>

                  <div className="flex items-center gap-3 text-xs">
                    <span className="w-12 text-[#9E99B8]">Depth</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={lfo.depth}
                      onChange={(e) => onUpdateLfo(lfo.id, { depth: Number(e.target.value) })}
                      className="flex-1 accent-[#34D399]"
                    />
                    <span className="w-8 text-right font-semibold text-white">{lfo.depth}%</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
    </>
  );
};
