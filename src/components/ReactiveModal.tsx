import React, { useState } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Mic,
  MicOff,
  Minus,
  Plus,
  RefreshCw,
  Usb,
  Waves,
  X,
} from 'lucide-react';
import { AudioReactiveSettings, LfoChannel, MidiBinding } from '../types/studio';
import { AudioLevels } from '../hooks/useAudioReactive';

interface ReactiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  bpm: number;
  onChangeBpm: (bpm: number) => void;
  onTapTempo: () => void;
  audioActive: boolean;
  audioError: string | null;
  audioLevelsRef: React.RefObject<AudioLevels>;
  audioSettings: AudioReactiveSettings;
  onStartMic: () => void;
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
  onChangeBpm,
  onTapTempo,
  audioActive,
  audioError,
  audioLevelsRef,
  audioSettings,
  onStartMic,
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
  const [view, setView] = useState<ReactiveView>('home');
  const [learningId, setLearningId] = useState<string | null>(null);
  const [, forceTick] = useState(0);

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

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 touch-manipulation"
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
        className="flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#161424] shadow-2xl"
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
                    if (audioActive) {
                      onStopAudio();
                      onUpdateAudioSettings({ enabled: false });
                    } else {
                      onUpdateAudioSettings({ enabled: true });
                      onStartMic();
                    }
                  }}
                  className={`flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition-colors ${
                    audioActive
                      ? 'border-[#34D399]/60 bg-[#34D399]/10'
                      : 'border-white/[0.06] bg-[#242136] hover:border-white/20'
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                      audioActive ? 'bg-[#34D399]/20 text-[#34D399]' : 'bg-[#8B7CF6]/20 text-[#8B7CF6]'
                    }`}
                  >
                    {audioActive ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
                  </div>
                  <div className="flex-1">
                    <div className="text-sm font-semibold text-white">Audio Input</div>
                    <div className="text-xs text-[#9E99B8]">
                      {audioActive ? 'Microphone listening live — tap to stop' : 'Tap to enable microphone'}
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-[#9E99B8]" />
                </button>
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
  );
};
