import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  EyeOff,
  Lock,
  Radio,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Sun,
  Unlock,
  Zap,
} from 'lucide-react';
import { ScenePreset, ShowPlaylistSettings } from '../types/studio';
import { PROJECTOR_SYNC_CHANNEL } from '../hooks/useProjectorSync';

interface RemoteStateSnapshot {
  scenes: Array<{ id: string; name: string; cueNote?: string }>;
  activeSceneId: string;
  bpm: number;
  playlistSettings: ShowPlaylistSettings;
}

interface RemoteControlViewProps {
  roomId: string;
  serverUrl?: string;
}

export const RemoteControlView: React.FC<RemoteControlViewProps> = ({ roomId, serverUrl }) => {
  const [wsStatus, setWsStatus] = useState<'connecting' | 'connected' | 'offline'>('connecting');
  const [remoteState, setRemoteState] = useState<RemoteStateSnapshot | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const chRef = useRef<BroadcastChannel | null>(null);

  const resolvedWsUrl = useMemo(() => {
    if (serverUrl && (serverUrl.startsWith('ws://') || serverUrl.startsWith('wss://'))) {
      return serverUrl;
    }
    if (typeof window === 'undefined') return '';
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws/projector`;
  }, [serverUrl]);

  const sendAction = useCallback((payload: Record<string, unknown>) => {
    const packet = JSON.stringify({ type: 'REMOTE_ACTION', room: roomId, ...payload });
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(packet);
      } catch {
        // ignore closed socket
      }
    }
    try {
      chRef.current?.postMessage({ type: 'REMOTE_ACTION', room: roomId, ...payload });
    } catch {
      // ignore broadcast errors
    }
  }, [roomId]);

  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: number | null = null;
    let reconnectAttempts = 0;
    const MAX_RECONNECT_ATTEMPTS = 8;

    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(PROJECTOR_SYNC_CHANNEL);
      chRef.current = ch;
      ch.onmessage = (ev) => {
        const msg = ev.data as {
          type?: string;
          payload?: {
            project?: { scenes?: ScenePreset[]; activeSceneId?: string };
            bpm?: number;
            playlistSettings?: ShowPlaylistSettings;
          };
        };
        if (msg?.type === 'STATE_UPDATE' && msg.payload?.project) {
          const p = msg.payload.project;
          const playlist = msg.payload.playlistSettings;
          setRemoteState({
            scenes: (p.scenes ?? []).map((s) => ({
              id: s.id,
              name: s.name,
              cueNote: playlist?.cueNotes?.[s.id],
            })),
            activeSceneId: p.activeSceneId ?? p.scenes?.[0]?.id ?? 'scene_1',
            bpm: msg.payload.bpm ?? 120,
            playlistSettings: playlist ?? {
              autoAdvance: false,
              intervalSec: 12,
              crossfadeMs: 500,
              masterBlackout: false,
              globalSpeed: 1,
            },
          });
        }
      };
    }

    const connect = () => {
      if (cancelled || !resolvedWsUrl) return;
      setWsStatus('connecting');
      try {
        const target = new URL(resolvedWsUrl);
        target.searchParams.set('room', roomId);
        target.searchParams.set('role', 'controller');
        target.searchParams.set('name', 'Phone Remote');

        const ws = new WebSocket(target.toString());
        wsRef.current = ws;

        ws.onopen = () => {
          if (cancelled || wsRef.current !== ws) return;
          reconnectAttempts = 0;
          setWsStatus('connected');
          try {
            ws.send(JSON.stringify({ type: 'REMOTE_ACTION', room: roomId, action: 'REQUEST_STATE' }));
          } catch {
            // ignore
          }
        };

        ws.onmessage = (ev) => {
          if (cancelled) return;
          try {
            const msg = JSON.parse(String(ev.data)) as {
              type?: string;
              action?: string;
              state?: RemoteStateSnapshot;
              payload?: {
                project?: { scenes?: ScenePreset[]; activeSceneId?: string };
                bpm?: number;
                playlistSettings?: ShowPlaylistSettings;
              };
            };
            if (msg.type === 'REMOTE_ACTION' && msg.action === 'REMOTE_STATE' && msg.state) {
              setRemoteState(msg.state);
            } else if (msg.type === 'STATE_UPDATE' && msg.payload?.project) {
              const p = msg.payload.project;
              const playlist = msg.payload.playlistSettings;
              setRemoteState({
                scenes: (p.scenes ?? []).map((s) => ({
                  id: s.id,
                  name: s.name,
                  cueNote: playlist?.cueNotes?.[s.id],
                })),
                activeSceneId: p.activeSceneId ?? p.scenes?.[0]?.id ?? 'scene_1',
                bpm: msg.payload.bpm ?? 120,
                playlistSettings: playlist ?? {
                  autoAdvance: false,
                  intervalSec: 12,
                  crossfadeMs: 500,
                  masterBlackout: false,
                  globalSpeed: 1,
                },
              });
            }
          } catch {
            // ignore malformed packet
          }
        };

        ws.onerror = () => {
          if (!cancelled) setWsStatus('offline');
        };

        ws.onclose = () => {
          if (cancelled) return;
          wsRef.current = null;
          setWsStatus('offline');
          if (reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
            const delayMs = Math.min(15000, 1500 * Math.pow(1.6, reconnectAttempts));
            reconnectAttempts += 1;
            reconnectTimer = window.setTimeout(connect, delayMs);
          }
        };
      } catch {
        setWsStatus('offline');
      }
    };

    connect();
    try {
      chRef.current?.postMessage({ type: 'REMOTE_ACTION', room: roomId, action: 'REQUEST_STATE' });
    } catch {
      // ignore
    }

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      try {
        wsRef.current?.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
      chRef.current?.close();
      chRef.current = null;
    };
  }, [resolvedWsUrl, roomId]);

  const pl = remoteState?.playlistSettings ?? {
    autoAdvance: false,
    intervalSec: 12,
    crossfadeMs: 500,
    masterBlackout: false,
    globalSpeed: 1,
  };

  return (
    <div className="flex min-h-[100dvh] w-full flex-col bg-[#0f0d1a] text-white select-none">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-white/10 bg-[#161424] px-4 pb-3 pt-[max(12px,env(safe-area-inset-top))]">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#8B7CF6]/20 text-[#8B7CF6]">
            <Radio className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-bold leading-tight">Phone Show Remote</div>
            <div className="flex items-center gap-1.5 text-[11px] text-[#9E99B8]">
              <span
                className={`h-2 w-2 rounded-full ${
                  wsStatus === 'connected'
                    ? 'bg-[#34D399]'
                    : wsStatus === 'connecting'
                      ? 'bg-amber-400'
                      : 'bg-rose-400'
                }`}
              />
              <span>Room {roomId}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => sendAction({ action: 'TOGGLE_LOCK' })}
            className={`flex items-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-semibold ${
              pl.showLocked
                ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                : 'border-white/10 bg-[#242136] text-[#9E99B8]'
            }`}
          >
            {pl.showLocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
            {pl.showLocked ? 'Locked' : 'Unlocked'}
          </button>
          <button
            type="button"
            onClick={() => sendAction({ action: 'REQUEST_STATE' })}
            aria-label="Refresh remote state"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#242136] text-[#9E99B8] hover:text-white"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="flex-1 space-y-4 overflow-y-auto p-4 pb-8">
        {/* Hold-to-flash Momentary & Blackout Pads */}
        <section className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
            Momentary Performance Pads
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                sendAction({ action: 'STROBE_SET', value: true });
              }}
              onPointerUp={() => sendAction({ action: 'STROBE_SET', value: false })}
              onPointerLeave={() => sendAction({ action: 'STROBE_SET', value: false })}
              onPointerCancel={() => sendAction({ action: 'STROBE_SET', value: false })}
              className={`flex min-h-[82px] touch-none flex-col items-center justify-center gap-1.5 rounded-2xl border p-3 text-xs font-bold transition-transform active:scale-95 ${
                pl.strobeActive
                  ? 'border-[#22D3EE] bg-[#22D3EE]/25 text-white shadow-lg shadow-[#22D3EE]/20'
                  : 'border-white/15 bg-[#1b1829] text-[#d5d0eb]'
              }`}
            >
              <Zap className="h-5 w-5 text-[#22D3EE]" />
              <span>Hold Strobe</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                sendAction({ action: 'WHITEOUT_SET', value: true });
              }}
              onPointerUp={() => sendAction({ action: 'WHITEOUT_SET', value: false })}
              onPointerLeave={() => sendAction({ action: 'WHITEOUT_SET', value: false })}
              onPointerCancel={() => sendAction({ action: 'WHITEOUT_SET', value: false })}
              className={`flex min-h-[82px] touch-none flex-col items-center justify-center gap-1.5 rounded-2xl border p-3 text-xs font-bold transition-transform active:scale-95 ${
                pl.whiteoutActive
                  ? 'border-white bg-white text-[#0f0d1a]'
                  : 'border-white/15 bg-[#1b1829] text-[#d5d0eb]'
              }`}
            >
              <Sun className="h-5 w-5 text-amber-300" />
              <span>Hold Whiteout</span>
            </button>

            <button
              type="button"
              onClick={() => sendAction({ action: 'TOGGLE_BLACKOUT' })}
              className={`flex min-h-[82px] flex-col items-center justify-center gap-1.5 rounded-2xl border p-3 text-xs font-bold transition-transform active:scale-95 ${
                pl.masterBlackout
                  ? 'border-rose-500 bg-rose-500/25 text-rose-100'
                  : 'border-white/15 bg-[#1b1829] text-[#d5d0eb]'
              }`}
            >
              <EyeOff className="h-5 w-5 text-rose-400" />
              <span>{pl.masterBlackout ? 'Blackout ON' : 'Blackout'}</span>
            </button>
          </div>
        </section>

        {/* Tempo & Global Speed */}
        <section className="space-y-3 rounded-2xl border border-white/10 bg-[#161424] p-4">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => sendAction({ action: 'TAP_TEMPO' })}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#8B7CF6] py-3.5 text-sm font-bold text-white active:scale-95"
            >
              <Activity className="h-4 w-4" />
              Tap Tempo ({remoteState?.bpm ?? 120} BPM)
            </button>
            <button
              type="button"
              onClick={() => sendAction({ action: 'PANIC_RESET' })}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-400/50 bg-rose-500/15 px-3.5 py-3.5 text-xs font-bold text-rose-200 active:scale-95"
            >
              <RotateCcw className="h-4 w-4" />
              Panic Reset
            </button>
          </div>
          <label className="block space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#9E99B8]">Global Speed</span>
              <span className="font-mono font-semibold text-white">
                {pl.globalSpeed.toFixed(2)}×
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={3}
              step={0.05}
              value={pl.globalSpeed}
              onChange={(e) =>
                sendAction({ action: 'SET_SPEED', value: parseFloat(e.target.value) })
              }
              className="studio-slider w-full"
            />
          </label>
        </section>

        {/* Scene Cues */}
        <section className="space-y-2">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
            <span>Scene Cue Deck</span>
            <span>{remoteState?.scenes.length ?? 0} cues</span>
          </div>
          {remoteState && remoteState.scenes.length > 0 ? (
            <div className="grid grid-cols-2 gap-2.5">
              {remoteState.scenes.map((sc, idx) => {
                const active = sc.id === remoteState.activeSceneId;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => sendAction({ action: 'SELECT_SCENE', sceneId: sc.id })}
                    className={`flex min-h-[76px] flex-col items-start justify-between rounded-2xl border p-3.5 text-left transition-transform active:scale-95 ${
                      active
                        ? 'border-[#34D399] bg-[#34D399]/18 text-white'
                        : 'border-white/10 bg-[#1b1829] text-[#F1EFFA]'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="font-mono text-[10px] text-[#9E99B8]">CUE {idx + 1}</span>
                      {active && <Sparkles className="h-3.5 w-3.5 text-[#34D399]" />}
                    </div>
                    <div className="w-full truncate text-sm font-semibold">{sc.name}</div>
                    {sc.cueNote && (
                      <div className="w-full truncate text-[10px] text-[#9E99B8]">{sc.cueNote}</div>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-white/10 bg-[#161424] p-5 text-center text-xs text-[#9E99B8]">
              Waiting for Studio controller in room <span className="font-mono text-white">{roomId}</span>...
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
