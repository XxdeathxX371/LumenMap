import { DiscoveredWirelessDevice, NativeDisplayInfo, SyncedAudioFrame } from '../types/studio';

interface LumenMapAndroidBridge {
  sendProjectorState?: (json: string) => void;
  sendAudioFrame?: (json: string) => void;
  getExternalDisplayInfo?: () => string | null;
  dismissProjector?: () => void;
  startWirelessScan?: () => void;
  stopWirelessScan?: () => void;
  openWirelessDisplaySettings?: () => void;
  setKeepScreenOn?: (enabled: boolean) => void;
}

declare global {
  interface Window {
    LumenMapAndroidBridge?: LumenMapAndroidBridge;
    __LUMENMAP_NATIVE_DISPLAY__?: NativeDisplayInfo;
    __LUMENMAP_LAST_NATIVE_STATE__?: string;
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
  }
}

export const NATIVE_DISPLAY_EVENT = 'lumenmap:externalDisplayChanged';
export const NATIVE_STATE_EVENT = 'lumenmap:nativeState';
export const NATIVE_AUDIO_EVENT = 'lumenmap:nativeAudioFrame';
export const NATIVE_SCAN_EVENT = 'lumenmap:nativeScanResults';

export function isCapacitorNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.LumenMapAndroidBridge ||
      window.Capacitor?.isNativePlatform?.() ||
      (window.location.protocol === 'https:' && window.location.hostname === 'localhost' && /Android|wv\)/i.test(navigator.userAgent)),
  );
}

export function isEmbeddedPreviewFrame(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isNativeDualScreenAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.LumenMapAndroidBridge);
}

export function isNativeWirelessScanAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.LumenMapAndroidBridge?.startWirelessScan);
}

export function startNativeWirelessScan(): boolean {
  if (typeof window === 'undefined') return false;
  const bridge = window.LumenMapAndroidBridge;
  if (!bridge?.startWirelessScan) return false;
  try {
    bridge.startWirelessScan();
    return true;
  } catch {
    return false;
  }
}

export function stopNativeWirelessScan(): void {
  if (typeof window === 'undefined') return;
  try {
    window.LumenMapAndroidBridge?.stopWirelessScan?.();
  } catch {
    // ignore
  }
}

export function openNativeWirelessDisplaySettings(): boolean {
  if (typeof window === 'undefined') return false;
  const bridge = window.LumenMapAndroidBridge;
  if (!bridge?.openWirelessDisplaySettings) return false;
  try {
    bridge.openWirelessDisplaySettings();
    return true;
  } catch {
    return false;
  }
}

export function setNativeKeepScreenOn(enabled: boolean): boolean {
  if (typeof window === 'undefined') return false;
  const bridge = window.LumenMapAndroidBridge;
  if (!bridge?.setKeepScreenOn) return false;
  try {
    bridge.setKeepScreenOn(enabled);
    return true;
  } catch {
    return false;
  }
}

export function readNativeDisplayInfo(): NativeDisplayInfo | null {
  if (typeof window === 'undefined') return null;
  const bridge = window.LumenMapAndroidBridge;
  if (bridge?.getExternalDisplayInfo) {
    try {
      const raw = bridge.getExternalDisplayInfo();
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<NativeDisplayInfo>;
        if (typeof parsed.connected === 'boolean') {
          return {
            connected: parsed.connected,
            displayId: typeof parsed.displayId === 'number' ? parsed.displayId : undefined,
            name: typeof parsed.name === 'string' ? parsed.name : undefined,
            width: typeof parsed.width === 'number' ? parsed.width : undefined,
            height: typeof parsed.height === 'number' ? parsed.height : undefined,
          };
        }
      }
    } catch {
      // ignore malformed bridge JSON
    }
  }
  if (window.__LUMENMAP_NATIVE_DISPLAY__ && typeof window.__LUMENMAP_NATIVE_DISPLAY__.connected === 'boolean') {
    return window.__LUMENMAP_NATIVE_DISPLAY__;
  }
  return null;
}

export function sendNativeProjectorState(packet: unknown): boolean {
  if (typeof window === 'undefined') return false;
  const bridge = window.LumenMapAndroidBridge;
  if (!bridge?.sendProjectorState) return false;
  try {
    bridge.sendProjectorState(JSON.stringify(packet));
    return true;
  } catch {
    return false;
  }
}

export function subscribeNativeDisplayChanges(
  onChange: (info: NativeDisplayInfo) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};

  const initial = readNativeDisplayInfo();
  if (initial) onChange(initial);

  const handler = (ev: Event) => {
    const custom = ev as CustomEvent<Partial<NativeDisplayInfo> | undefined>;
    const detail = custom.detail;
    if (detail && typeof detail.connected === 'boolean') {
      onChange({
        connected: detail.connected,
        displayId: typeof detail.displayId === 'number' ? detail.displayId : undefined,
        name: typeof detail.name === 'string' ? detail.name : undefined,
        width: typeof detail.width === 'number' ? detail.width : undefined,
        height: typeof detail.height === 'number' ? detail.height : undefined,
      });
    } else {
      const next = readNativeDisplayInfo();
      onChange(next ?? { connected: false });
    }
  };

  window.addEventListener(NATIVE_DISPLAY_EVENT, handler);
  return () => {
    window.removeEventListener(NATIVE_DISPLAY_EVENT, handler);
  };
}

export function sendNativeAudioFrame(frame: SyncedAudioFrame): boolean {
  if (typeof window === 'undefined') return false;
  const bridge = window.LumenMapAndroidBridge;
  if (!bridge?.sendAudioFrame) return false;
  try {
    bridge.sendAudioFrame(JSON.stringify(frame));
    return true;
  } catch {
    return false;
  }
}

export function subscribeNativeProjectorState(
  onState: (rawJson: string) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  if (typeof window.__LUMENMAP_LAST_NATIVE_STATE__ === 'string' && window.__LUMENMAP_LAST_NATIVE_STATE__.length > 0) {
    onState(window.__LUMENMAP_LAST_NATIVE_STATE__);
  }
  const handler = (ev: Event) => {
    const custom = ev as CustomEvent<string | undefined>;
    if (typeof custom.detail === 'string' && custom.detail.length > 0) {
      onState(custom.detail);
    }
  };
  window.addEventListener(NATIVE_STATE_EVENT, handler);
  return () => {
    window.removeEventListener(NATIVE_STATE_EVENT, handler);
  };
}

export function subscribeNativeAudioFrames(
  onFrame: (frame: SyncedAudioFrame) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const custom = ev as CustomEvent<string | SyncedAudioFrame | undefined>;
    if (!custom.detail) return;
    try {
      const parsed =
        typeof custom.detail === 'string'
          ? (JSON.parse(custom.detail) as SyncedAudioFrame)
          : custom.detail;
      if (parsed && typeof parsed.bass === 'number') {
        onFrame(parsed);
      }
    } catch {
      // ignore malformed native audio frame
    }
  };
  window.addEventListener(NATIVE_AUDIO_EVENT, handler);
  return () => {
    window.removeEventListener(NATIVE_AUDIO_EVENT, handler);
  };
}

export function subscribeNativeScanResults(
  onResults: (devices: DiscoveredWirelessDevice[]) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const custom = ev as CustomEvent<unknown>;
    if (!Array.isArray(custom.detail)) return;
    const sanitized: DiscoveredWirelessDevice[] = custom.detail
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx) => ({
        id: typeof item.id === 'string' ? item.id.slice(0, 128) : `native_${idx}`,
        name: typeof item.name === 'string' ? item.name.slice(0, 64) : 'Wireless Display',
        address: typeof item.address === 'string' ? item.address.slice(0, 64) : undefined,
        port: typeof item.port === 'number' ? item.port : undefined,
        source: 'native_android' as const,
        protocolLabel:
          typeof item.protocolLabel === 'string' ? item.protocolLabel.slice(0, 40) : 'Android Wireless',
        reachableHint:
          typeof item.reachableHint === 'string' ? item.reachableHint.slice(0, 80) : undefined,
      }));
    onResults(sanitized);
  };
  window.addEventListener(NATIVE_SCAN_EVENT, handler);
  return () => {
    window.removeEventListener(NATIVE_SCAN_EVENT, handler);
  };
}

export function isValidWsUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    return parsed.protocol === 'ws:' || parsed.protocol === 'wss:';
  } catch {
    return false;
  }
}
