import {
  DetectedScreenInfo,
  DiscoveredWirelessDevice,
  NativeDisplayInfo,
  NativeScanStateInfo,
  SyncedAudioFrame,
} from '../types/studio';

interface LumenMapAndroidBridge {
  sendProjectorState?: (json: string) => void;
  sendAudioFrame?: (json: string) => void;
  getExternalDisplayInfo?: () => string | null;
  getAllDisplays?: () => string | null;
  openProjectorOnDisplay?: (displayId: number) => boolean;
  dismissProjector?: () => void;
  startWirelessScan?: () => void;
  stopWirelessScan?: () => void;
  openWirelessDisplaySettings?: () => void;
  setKeepScreenOn?: (enabled: boolean) => void;
  fetchRemoteUrl?: (requestId: string, url: string, maxBytes: number) => void;
  startSystemAudioLoopback?: () => void;
  stopSystemAudioLoopback?: () => void;
  hasSystemAudioLoopback?: boolean;
  isDesktopApp?: boolean;
}

declare global {
  interface Window {
    LumenMapAndroidBridge?: LumenMapAndroidBridge;
    LumenMapDesktopBridge?: LumenMapAndroidBridge;
    __LUMENMAP_NATIVE_DISPLAY__?: NativeDisplayInfo;
    __LUMENMAP_LAST_NATIVE_STATE__?: string;
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
  }
}

function getDualScreenBridge(): LumenMapAndroidBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.LumenMapAndroidBridge ?? window.LumenMapDesktopBridge;
}

export const NATIVE_DISPLAY_EVENT = 'lumenmap:externalDisplayChanged';
export const NATIVE_STATE_EVENT = 'lumenmap:nativeState';
export const NATIVE_AUDIO_EVENT = 'lumenmap:nativeAudioFrame';
export const NATIVE_SCAN_EVENT = 'lumenmap:nativeScanResults';
export const NATIVE_SCAN_STATE_EVENT = 'lumenmap:nativeScanState';
export const NATIVE_FETCH_EVENT = 'lumenmap:nativeFetchResult';
export const NATIVE_LOOPBACK_AUDIO_EVENT = 'lumenmap:nativeLoopbackAudioFrame';
export const NATIVE_LOOPBACK_STATE_EVENT = 'lumenmap:nativeLoopbackState';

export type LumenMapPlatformKind = 'windows-desktop' | 'android-native' | 'web';

export function isDesktopNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.LumenMapDesktopBridge);
}

export function isCapacitorNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.LumenMapDesktopBridge) return false;
  return Boolean(
    window.LumenMapAndroidBridge ||
      window.Capacitor?.isNativePlatform?.() ||
      (window.location.protocol === 'https:' && window.location.hostname === 'localhost' && /Android|wv\)/i.test(navigator.userAgent)),
  );
}

export function getPlatformKind(): LumenMapPlatformKind {
  if (isDesktopNativeApp()) return 'windows-desktop';
  if (isCapacitorNativeApp()) return 'android-native';
  return 'web';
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
  return Boolean(getDualScreenBridge());
}

export function isNativeWirelessScanAvailable(): boolean {
  const bridge = getDualScreenBridge();
  return Boolean(bridge?.startWirelessScan);
}

export function startNativeWirelessScan(): boolean {
  const bridge = getDualScreenBridge();
  if (!bridge?.startWirelessScan) return false;
  try {
    bridge.startWirelessScan();
    return true;
  } catch {
    return false;
  }
}

export function stopNativeWirelessScan(): void {
  const bridge = getDualScreenBridge();
  if (!bridge?.stopWirelessScan) return;
  try {
    bridge.stopWirelessScan();
  } catch {
    // ignore
  }
}

export function openNativeWirelessDisplaySettings(): boolean {
  const bridge = getDualScreenBridge();
  if (!bridge?.openWirelessDisplaySettings) return false;
  try {
    bridge.openWirelessDisplaySettings();
    return true;
  } catch {
    return false;
  }
}

export function getNativeDisplays(): DetectedScreenInfo[] | null {
  const bridge = getDualScreenBridge();
  if (!bridge?.getAllDisplays) return null;
  try {
    const raw = bridge.getAllDisplays();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx) => ({
        id: typeof item.id === 'string' ? item.id : `native_disp_${idx}`,
        displayId: typeof item.displayId === 'number' ? item.displayId : undefined,
        label: typeof item.label === 'string' ? item.label : `Display ${idx + 1}`,
        left: typeof item.left === 'number' ? item.left : 0,
        top: typeof item.top === 'number' ? item.top : 0,
        width: typeof item.width === 'number' ? item.width : 1920,
        height: typeof item.height === 'number' ? item.height : 1080,
        isPrimary: Boolean(item.isPrimary),
        refreshRate: typeof item.refreshRate === 'number' ? item.refreshRate : undefined,
        scaleFactor: typeof item.scaleFactor === 'number' ? item.scaleFactor : undefined,
        isNative: true,
      }));
  } catch {
    return null;
  }
}

export function openNativeProjectorOnDisplay(displayId: number): boolean {
  const bridge = getDualScreenBridge();
  if (!bridge?.openProjectorOnDisplay) return false;
  try {
    return Boolean(bridge.openProjectorOnDisplay(displayId));
  } catch {
    return false;
  }
}

export function setNativeKeepScreenOn(enabled: boolean): boolean {
  const bridge = getDualScreenBridge();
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
  const bridge = getDualScreenBridge();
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
            displays: Array.isArray(parsed.displays) ? parsed.displays : undefined,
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
  const bridge = getDualScreenBridge();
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
        displays: Array.isArray(detail.displays) ? detail.displays : undefined,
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
  const bridge = getDualScreenBridge();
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
    const allowedSources = new Set<DiscoveredWirelessDevice['source']>([
      'lan_ssdp',
      'lan_mdns',
      'native_android',
      'native_desktop',
      'cast',
    ]);
    const defaultSource: DiscoveredWirelessDevice['source'] = isDesktopNativeApp()
      ? 'native_desktop'
      : 'native_android';
    const sanitized: DiscoveredWirelessDevice[] = custom.detail
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx) => {
        const rawSrc = typeof item.source === 'string' ? item.source : '';
        const source = allowedSources.has(rawSrc as DiscoveredWirelessDevice['source'])
          ? (rawSrc as DiscoveredWirelessDevice['source'])
          : defaultSource;
        return {
          id: typeof item.id === 'string' ? item.id.slice(0, 128) : `native_${idx}`,
          name: typeof item.name === 'string' ? item.name.slice(0, 64) : 'Wireless Display',
          address: typeof item.address === 'string' ? item.address.slice(0, 64) : undefined,
          port: typeof item.port === 'number' ? item.port : undefined,
          source,
          protocolLabel:
            typeof item.protocolLabel === 'string' ? item.protocolLabel.slice(0, 40) : 'Wireless Display',
          reachableHint:
            typeof item.reachableHint === 'string' ? item.reachableHint.slice(0, 80) : undefined,
        };
      });
    onResults(sanitized);
  };
  window.addEventListener(NATIVE_SCAN_EVENT, handler);
  return () => {
    window.removeEventListener(NATIVE_SCAN_EVENT, handler);
  };
}

export function subscribeNativeScanState(
  onState: (state: NativeScanStateInfo) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const custom = ev as CustomEvent<Partial<NativeScanStateInfo> | undefined>;
    const detail = custom.detail;
    if (!detail || typeof detail.status !== 'string') return;
    if (
      detail.status === 'scanning' ||
      detail.status === 'done' ||
      detail.status === 'error' ||
      detail.status === 'unavailable'
    ) {
      onState({
        status: detail.status,
        message: typeof detail.message === 'string' ? detail.message : undefined,
        localNetworkReachable:
          typeof detail.localNetworkReachable === 'boolean'
            ? detail.localNetworkReachable
            : undefined,
      });
    }
  };
  window.addEventListener(NATIVE_SCAN_STATE_EVENT, handler);
  return () => {
    window.removeEventListener(NATIVE_SCAN_STATE_EVENT, handler);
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

interface NativeFetchDetail {
  requestId?: string;
  ok?: boolean;
  status?: number;
  contentType?: string;
  base64?: string;
  error?: string;
}

let nativeFetchSeq = 0;

export function isNativeRemoteFetchAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.LumenMapAndroidBridge?.fetchRemoteUrl);
}

export function nativeAndroidFetchRaw(
  url: string,
  maxBytes: number,
  signal?: AbortSignal,
): Promise<{ bytes: Uint8Array; contentType: string; status: number }> {
  return new Promise((resolve, reject) => {
    const bridge = typeof window !== 'undefined' ? window.LumenMapAndroidBridge : undefined;
    if (!bridge?.fetchRemoteUrl) {
      reject(new Error('Native Android fetch unavailable'));
      return;
    }
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    const requestId = `nf_${Date.now()}_${++nativeFetchSeq}`;
    let settled = false;

    const cleanup = () => {
      window.removeEventListener(NATIVE_FETCH_EVENT, onResult);
      signal?.removeEventListener('abort', onAbort);
      window.clearTimeout(timer);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Download timed out'));
    }, 25000);

    const onResult = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeFetchDetail | undefined>).detail;
      if (!detail || detail.requestId !== requestId || settled) return;
      settled = true;
      cleanup();
      if (!detail.ok || typeof detail.base64 !== 'string') {
        reject(new Error(detail.error || `Download failed (${detail.status || 0})`));
        return;
      }
      try {
        const binary = atob(detail.base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        resolve({
          bytes,
          contentType: detail.contentType || 'application/octet-stream',
          status: detail.status || 200,
        });
      } catch {
        reject(new Error('Could not decode downloaded data'));
      }
    };

    window.addEventListener(NATIVE_FETCH_EVENT, onResult);
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      bridge.fetchRemoteUrl(requestId, url, maxBytes);
    } catch {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error('Native download bridge failed'));
      }
    }
  });
}

export async function nativeAndroidFetchBlob(
  url: string,
  maxBytes = 20 * 1024 * 1024,
  signal?: AbortSignal,
): Promise<Blob> {
  const { bytes, contentType } = await nativeAndroidFetchRaw(url, maxBytes, signal);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], { type: contentType });
}

export async function nativeAndroidFetchJson<T>(
  url: string,
  signal?: AbortSignal,
): Promise<T> {
  const { bytes } = await nativeAndroidFetchRaw(url, 2 * 1024 * 1024, signal);
  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text) as T;
}

export function isNativeSystemAudioLoopbackAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.LumenMapAndroidBridge?.startSystemAudioLoopback);
}

export function isDesktopSystemAudioLoopbackAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.LumenMapDesktopBridge?.hasSystemAudioLoopback);
}

export function startNativeSystemAudioLoopback(): boolean {
  if (typeof window === 'undefined') return false;
  const bridge = window.LumenMapAndroidBridge;
  if (!bridge?.startSystemAudioLoopback) return false;
  try {
    bridge.startSystemAudioLoopback();
    return true;
  } catch {
    return false;
  }
}

export function stopNativeSystemAudioLoopback(): void {
  if (typeof window === 'undefined') return;
  try {
    window.LumenMapAndroidBridge?.stopSystemAudioLoopback?.();
  } catch {
    // ignore
  }
}

export function subscribeNativeLoopbackAudio(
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
      // ignore malformed loopback frame
    }
  };
  window.addEventListener(NATIVE_LOOPBACK_AUDIO_EVENT, handler);
  return () => window.removeEventListener(NATIVE_LOOPBACK_AUDIO_EVENT, handler);
}

export function subscribeNativeLoopbackState(
  onState: (state: { active: boolean; error?: string }) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const custom = ev as CustomEvent<string | { active?: boolean; error?: string } | undefined>;
    if (!custom.detail) return;
    try {
      const parsed =
        typeof custom.detail === 'string'
          ? (JSON.parse(custom.detail) as { active?: boolean; error?: string })
          : custom.detail;
      if (typeof parsed?.active === 'boolean') {
        onState({ active: parsed.active, error: parsed.error });
      }
    } catch {
      // ignore malformed state event
    }
  };
  window.addEventListener(NATIVE_LOOPBACK_STATE_EVENT, handler);
  return () => window.removeEventListener(NATIVE_LOOPBACK_STATE_EVENT, handler);
}

