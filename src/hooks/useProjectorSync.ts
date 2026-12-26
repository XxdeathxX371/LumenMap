import { useCallback, useEffect, useRef, useState } from 'react';
import { isValidWsUrl } from '../utils/nativeProjector';

export type ProjectorSyncStatus = 'idle' | 'connecting' | 'offline' | 'connected';

export const PROJECTOR_SYNC_CHANNEL = 'lumenmap_live_sync_v1';
export const PROJECTOR_SYNC_STORAGE_KEY = 'lumenmap_live_sync_state_v1';

export function getRoomSnapshotKey(roomCode: string): string {
  return `lumenmap_live_sync_room_${roomCode}`;
}

export interface UseProjectorSyncOptions<TPacket> {
  enabled: boolean;
  relayUrl?: string;
  enableWebSocket?: boolean;
  onPacket: (packet: TPacket, source: 'storage' | 'broadcast' | 'websocket') => void;
  onAudioFrame?: (frame: unknown) => void;
  onVideoClock?: (clocks: Record<string, { anchorTimeSec: number; anchorEpochMs: number; syncNonce?: number }>) => void;
  onRemoteDisconnect?: () => void;
}

export interface UseProjectorSyncResult {
  status: ProjectorSyncStatus;
  hasState: boolean;
  lastSyncedAt: number | null;
  transport: 'none' | 'storage' | 'broadcast' | 'websocket';
  error: string | null;
  retry: () => void;
}

/**
 * Receiver-side synchronization hook for `?projector=1&room=...`:
 * 1. Hydrates immediately from localStorage snapshot on cold load.
 * 2. Listens to same-origin BroadcastChannel (and storage events) with heartbeat.
 * 3. Connects to the configured WebSocket relay URL if valid (`ws://` or `wss://`).
 */
export function useProjectorSync<TPacket>(
  roomCode: string,
  options: UseProjectorSyncOptions<TPacket>,
): UseProjectorSyncResult {
  const { enabled, relayUrl, enableWebSocket = true, onPacket, onAudioFrame, onVideoClock, onRemoteDisconnect } = options;

  const [status, setStatus] = useState<ProjectorSyncStatus>('idle');
  const [hasState, setHasState] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [transport, setTransport] = useState<'none' | 'storage' | 'broadcast' | 'websocket'>('none');
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const onPacketRef = useRef(onPacket);
  const onAudioRef = useRef(onAudioFrame);
  const onClockRef = useRef(onVideoClock);
  const onDisconnectRef = useRef(onRemoteDisconnect);
  onPacketRef.current = onPacket;
  onAudioRef.current = onAudioFrame;
  onClockRef.current = onVideoClock;
  onDisconnectRef.current = onRemoteDisconnect;

  const retry = useCallback(() => {
    setRetryNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let heartbeatTimer: number | null = null;
    let attempts = 0;

    const markPacket = (pkt: TPacket, source: 'storage' | 'broadcast' | 'websocket') => {
      if (cancelled) return;
      setHasState(true);
      setLastSyncedAt(Date.now());
      setTransport((prev) => (prev === 'websocket' && source !== 'websocket' ? prev : source));
      if (source === 'broadcast' || source === 'websocket') {
        setStatus('connected');
        setError(null);
      }
      onPacketRef.current(pkt, source);
    };

    // 1. Immediate cold-load snapshot hydration from localStorage
    let hydratedFromStorage = false;
    try {
      const roomKey = roomCode ? getRoomSnapshotKey(roomCode) : '';
      const raw =
        (roomKey && localStorage.getItem(roomKey)) ||
        localStorage.getItem(PROJECTOR_SYNC_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as TPacket;
        if (parsed && typeof parsed === 'object') {
          hydratedFromStorage = true;
          markPacket(parsed, 'storage');
        }
      }
    } catch {
      // ignore corrupted snapshot
    }

    // 2. BroadcastChannel sync (same-origin tabs / popup windows)
    const receiverId = (() => {
      if (typeof window !== 'undefined') {
        const param = new URLSearchParams(window.location.search).get('screenId');
        if (param && param.trim()) return param.trim().slice(0, 48);
        try {
          const saved = sessionStorage.getItem('lumenmap_screen_id');
          if (saved) return saved;
        } catch {
          // ignore
        }
      }
      return `rx_${Math.random().toString(36).slice(2, 10)}`;
    })();
    const receiverName =
      typeof window !== 'undefined' && window.location.search.includes('native=1')
        ? 'HDMI Projector (Native)'
        : 'Projector Window';

    const ch =
      typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel(PROJECTOR_SYNC_CHANNEL)
        : null;

    if (ch) {
      ch.onmessage = (ev) => {
        const msg = ev.data as {
          type?: string;
          room?: string;
          payload?: TPacket;
          frame?: unknown;
          clocks?: Record<string, { anchorTimeSec: number; anchorEpochMs: number; syncNonce?: number }>;
        };
        if (msg?.room && roomCode && msg.room !== roomCode) return;
        if (msg?.type === 'STATE_UPDATE' && msg.payload) {
          markPacket(msg.payload, 'broadcast');
        } else if (msg?.type === 'AUDIO_FRAME' && msg.frame) {
          onAudioRef.current?.(msg.frame);
        } else if (msg?.type === 'VIDEO_SYNC_CLOCK' && msg.clocks) {
          onClockRef.current?.(msg.clocks);
        } else if (msg?.type === 'CONTROLLER_DISCONNECT') {
          setStatus('offline');
          onDisconnectRef.current?.();
        }
      };

      const sendHello = () => {
        try {
          ch.postMessage({ type: 'PROJECTOR_HELLO', id: receiverId, name: receiverName, room: roomCode });
          ch.postMessage({ type: 'REQUEST_SYNC', id: receiverId, name: receiverName, room: roomCode });
        } catch {
          // ignore
        }
      };
      sendHello();
      heartbeatTimer = window.setInterval(() => {
        try {
          ch.postMessage({ type: 'PROJECTOR_PONG', id: receiverId, name: receiverName, room: roomCode });
        } catch {
          // ignore
        }
      }, 3000);
    }

    // Cross-tab localStorage event fallback
    const onStorage = (ev: StorageEvent) => {
      if (
        (ev.key === PROJECTOR_SYNC_STORAGE_KEY || (roomCode && ev.key === getRoomSnapshotKey(roomCode))) &&
        ev.newValue
      ) {
        try {
          const parsed = JSON.parse(ev.newValue) as TPacket;
          if (parsed && typeof parsed === 'object') {
            markPacket(parsed, 'storage');
          }
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', onStorage);

    // 3. Optional WebSocket room sync (ONLY when a reachable ws:// or wss:// relay URL is configured)
    const trimmedRelay = (relayUrl ?? '').trim();
    const hasValidRelay = Boolean(trimmedRelay) && isValidWsUrl(trimmedRelay);
    const hasValidRoom = /^[a-zA-Z0-9_-]{6,32}$/.test(roomCode);

    const openSocket = () => {
      if (cancelled || !hasValidRelay || !hasValidRoom) return;
      setStatus('connecting');
      setError(null);
      try {
        const target = new URL(trimmedRelay);
        target.searchParams.set('room', roomCode);
        target.searchParams.set('role', 'receiver');
        target.searchParams.set('name', receiverName);

        ws = new WebSocket(target.toString());

        ws.onopen = () => {
          if (cancelled || !ws) return;
          attempts = 0;
          setStatus('connected');
          setError(null);
          try {
            ws.send(JSON.stringify({ type: 'PROJECTOR_HELLO', name: receiverName }));
            ws.send(JSON.stringify({ type: 'REQUEST_SYNC' }));
          } catch {
            // ignore
          }
        };

        ws.onmessage = (ev) => {
          if (cancelled) return;
          try {
            const msg = JSON.parse(String(ev.data)) as {
              type?: string;
              payload?: TPacket;
              frame?: unknown;
              clocks?: Record<string, { anchorTimeSec: number; anchorEpochMs: number; syncNonce?: number }>;
            };
            if (msg.type === 'STATE_UPDATE' && msg.payload) {
              markPacket(msg.payload, 'websocket');
            } else if (msg.type === 'AUDIO_FRAME' && msg.frame) {
              onAudioRef.current?.(msg.frame);
            } else if (msg.type === 'VIDEO_SYNC_CLOCK' && msg.clocks) {
              onClockRef.current?.(msg.clocks);
            } else if (msg.type === 'DISCONNECTED_BY_CONTROLLER') {
              setStatus('offline');
              onDisconnectRef.current?.();
            }
          } catch {
            // ignore malformed relay packet
          }
        };

        ws.onerror = () => {
          if (cancelled) return;
          setStatus('offline');
          setError('Could not reach relay server.');
        };

        ws.onclose = () => {
          if (cancelled) return;
          ws = null;
          setStatus((prev) => (prev === 'connected' ? 'offline' : prev));
          if (attempts < 4) {
            attempts += 1;
            reconnectTimer = window.setTimeout(openSocket, Math.min(12_000, attempts * 2_500));
          } else {
            setStatus('offline');
          }
        };
      } catch {
        setStatus('offline');
        setError('Invalid relay WebSocket URL.');
      }
    };

    if (!enableWebSocket) {
      if (!hasValidRelay) {
        setStatus(trimmedRelay ? 'offline' : 'idle');
        setError(trimmedRelay ? 'Invalid relay URL. Use ws:// or wss://.' : 'No relay configured');
      } else {
        setStatus('idle');
        setError(null);
      }
    } else if (hasValidRelay && hasValidRoom) {
      openSocket();
    } else if (!hydratedFromStorage) {
      setStatus(trimmedRelay ? 'offline' : 'idle');
      setError(trimmedRelay ? 'Invalid relay URL. Use ws:// or wss://.' : 'No relay configured');
    } else {
      setStatus('offline');
      setError('No relay configured — showing local snapshot.');
    }

    const onBye = () => {
      try {
        ch?.postMessage({ type: 'PROJECTOR_BYE', id: receiverId, room: roomCode });
      } catch {
        // ignore
      }
    };
    window.addEventListener('pagehide', onBye);
    window.addEventListener('beforeunload', onBye);

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
      onBye();
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pagehide', onBye);
      window.removeEventListener('beforeunload', onBye);
      if (ws) {
        try {
          ws.close(1000, 'Unmount');
        } catch {
          // ignore
        }
      }
      ch?.close();
    };
  }, [enabled, enableWebSocket, relayUrl, roomCode, retryNonce]);

  return { status, hasState, lastSyncedAt, transport, error, retry };
}
