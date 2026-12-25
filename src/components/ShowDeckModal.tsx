import React, { useMemo, useState } from 'react';
import {
  Calculator,
  Camera,
  EyeOff,
  Keyboard,
  Lock,
  Play,
  Sliders,
  Unlock,
  X,
} from 'lucide-react';
import {
  MidiBinding,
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
  midiBindings: MidiBinding[];
  midiSupported: boolean;
  midiConnectedCount: number;
  lastMidiNote: number | null;
  onUpdateMidiBinding: (id: string, patch: Partial<MidiBinding>) => void;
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
  midiBindings,
  midiSupported,
  midiConnectedCount,
  lastMidiNote,
  onUpdateMidiBinding,
}) => {
  const [tab, setTab] = useState<'deck' | 'midi' | 'throw'>('deck');
  const [deckLocked, setDeckLocked] = useState(false);

  // Throw calculator state
  const [throwRatio, setThrowRatio] = useState(1.2);
  const [distanceM, setDistanceM] = useState(3.2);
  const [aspect, setAspect] = useState<'16:9' | '16:10' | '4:3'>('16:9');
  const [lumens, setLumens] = useState(2500);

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

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 touch-manipulation"
      onPointerDown={(e) => {
        (e.currentTarget as HTMLDivElement).dataset.bd = e.target === e.currentTarget ? '1' : '0';
      }}
      onClick={(e) => {
        if (!deckLocked && e.target === e.currentTarget && (e.currentTarget as HTMLDivElement).dataset.bd === '1') {
          onClose();
        }
        (e.currentTarget as HTMLDivElement).dataset.bd = '0';
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#1e1b2e] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-white">Live Show Deck & Tools</h2>
            <button
              type="button"
              onClick={() => setDeckLocked((v) => !v)}
              className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                deckLocked ? 'bg-amber-500/20 text-amber-300' : 'bg-[#161424] text-[#9E99B8]'
              }`}
            >
              {deckLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
              {deckLocked ? 'Locked' : 'Unlock'}
            </button>
          </div>
          {!deckLocked && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close deck"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/5 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-b border-white/[0.08] px-4 py-2 sm:px-5">
          <button
            type="button"
            onClick={() => setTab('deck')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
              tab === 'deck' ? 'bg-[#8B7CF6] text-white' : 'bg-[#161424] text-[#9E99B8]'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            Show Deck
          </button>
          <button
            type="button"
            onClick={() => setTab('midi')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
              tab === 'midi' ? 'bg-[#8B7CF6] text-white' : 'bg-[#161424] text-[#9E99B8]'
            }`}
          >
            <Keyboard className="h-3.5 w-3.5" />
            MIDI & Keys
          </button>
          <button
            type="button"
            onClick={() => setTab('throw')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
              tab === 'throw' ? 'bg-[#8B7CF6] text-white' : 'bg-[#161424] text-[#9E99B8]'
            }`}
          >
            <Calculator className="h-3.5 w-3.5" />
            Throw Calculator
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'deck' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {scenes.map((sc, i) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => onSelectScene(sc.id)}
                    className={`flex min-h-[72px] flex-col items-start justify-between rounded-2xl border p-3.5 text-left transition-colors ${
                      sc.id === activeSceneId
                        ? 'border-[#34D399] bg-[#34D399]/15 text-white'
                        : 'border-white/10 bg-[#161424] text-[#F1EFFA] hover:border-white/25'
                    }`}
                  >
                    <span className="font-mono text-[10px] text-[#9E99B8]">CUE {i + 1}</span>
                    <span className="text-sm font-semibold truncate w-full">{sc.name}</span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePlaylist({ masterBlackout: !playlistSettings.masterBlackout })
                  }
                  className={`flex items-center justify-center gap-1.5 rounded-xl border py-3 text-xs font-semibold ${
                    playlistSettings.masterBlackout
                      ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                      : 'border-white/10 bg-[#161424] text-white hover:border-rose-400/60'
                  }`}
                >
                  <EyeOff className="h-4 w-4" />
                  {playlistSettings.masterBlackout ? 'Blackout ON' : 'Blackout'}
                </button>
                <button
                  type="button"
                  onClick={onTapTempo}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#161424] py-3 text-xs font-semibold text-white hover:border-[#8B7CF6]"
                >
                  Tap {tapBpm ? `(${tapBpm} BPM)` : 'Tempo'}
                </button>
                <button
                  type="button"
                  onClick={onToggleStudioMode}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#161424] py-3 text-xs font-semibold text-white hover:border-[#34D399]"
                >
                  <Play className="h-3.5 w-3.5" />
                  {studioMode === 'play' ? 'Play Mode' : 'Fit Mode'}
                </button>
                <button
                  type="button"
                  onClick={onTakeSnapshot}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#161424] py-3 text-xs font-semibold text-white hover:border-white/30"
                >
                  <Camera className="h-3.5 w-3.5 text-[#34D399]" />
                  Snapshot PNG
                </button>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#161424] p-4 space-y-2">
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
          )}

          {tab === 'midi' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-white/10 bg-[#161424] p-3 text-xs text-[#9E99B8]">
                {midiSupported ? (
                  <span>
                    Web MIDI ready · {midiConnectedCount} controller(s) connected
                    {lastMidiNote !== null ? ` · Last note: #${lastMidiNote}` : ''}
                  </span>
                ) : (
                  <span>Web MIDI unavailable in this browser — keyboard triggers still work live.</span>
                )}
              </div>
              <div className="space-y-2">
                {midiBindings.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#161424] px-3 py-2.5 text-xs"
                  >
                    <span className="font-medium text-white">{b.label}</span>
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1 text-[#9E99B8]">
                        Key
                        <input
                          type="text"
                          maxLength={1}
                          value={(b.key ?? '').toUpperCase()}
                          onChange={(e) =>
                            onUpdateMidiBinding(b.id, {
                              key: e.target.value.toLowerCase().slice(0, 1) || undefined,
                            })
                          }
                          className="h-7 w-9 rounded border border-white/15 bg-[#242136] text-center font-mono uppercase text-white"
                        />
                      </label>
                      <label className="flex items-center gap-1 text-[#9E99B8]">
                        MIDI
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
                          className="h-7 w-14 rounded border border-white/15 bg-[#242136] text-center font-mono text-white"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'throw' && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="rounded-xl border border-white/10 bg-[#161424] p-3 text-xs space-y-1.5">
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

                <label className="rounded-xl border border-white/10 bg-[#161424] p-3 text-xs space-y-1.5">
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

                <label className="rounded-xl border border-white/10 bg-[#161424] p-3 text-xs space-y-1.5">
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

                <div className="rounded-xl border border-white/10 bg-[#161424] p-3 text-xs space-y-1.5">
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
                    {Math.round(throwResult.diagIn)}"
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
