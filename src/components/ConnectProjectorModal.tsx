import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import {
  Cable,
  Cast,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  HelpCircle,
  Maximize2,
  Monitor,
  QrCode,
  Radio,
  RefreshCw,
  Search,
  Smartphone,
  Tv,
  Video,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  DetectedScreenInfo,
  DiscoveredWirelessDevice,
  LiveReceiverInfo,
  NativeDisplayInfo,
  OutputViewMode,
  SecondaryDisplayOrientation,
  SecondaryProjectorPosition,
  WirelessScanState,
  WsRelayStatus,
} from '../types/studio';

export type ConnectModalView =
  | 'overview'
  | 'wired'
  | 'wireless'
  | 'guide'
  | 'no_projector'
  | 'qr';

interface ConnectProjectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  outputViewMode: OutputViewMode;
  secondaryOrientation: SecondaryDisplayOrientation;
  secondaryProjectorPosition: SecondaryProjectorPosition;
  onChangeSecondaryOrientation: (orientation: SecondaryDisplayOrientation) => void;
  onChangeSecondaryProjectorPosition: (pos: SecondaryProjectorPosition) => void;
  onOpenSecondaryWindow: () => void;
  onLaunchProjectorWindow?: (screen?: DetectedScreenInfo) => void;
  onStartBlackoutMode: () => void;
  onResetOutputToEditor: () => void;
  projectorFeedUrl: string;
  lanAddresses: string[];
  serverPort: number;
  liveReceivers: LiveReceiverInfo[];
  detectedScreens: DetectedScreenInfo[];
  onDetectScreens: () => Promise<void>;
  screenDetectionSupported: boolean;
  nativeDisplay: NativeDisplayInfo | null;
  nativeDualScreenAvailable: boolean;
  presentationSupported: boolean;
  presentationConnected: boolean;
  onStartPresentationCast: () => void;
  onCopyProjectorUrl: (url?: string) => void;
  initialView?: ConnectModalView;
  projectorConnected: boolean;
  wiredConnected: boolean;
  wirelessConnected: boolean;
  onDisconnectProjector: () => void;
  wsRoomId: string;
  wsServerUrl: string;
  wsStatus: WsRelayStatus;
  wsError: string | null;
  onConnectWsRelay: (serverUrl: string, roomId: string) => void;
  onDisconnectWsRelay: () => void;
  onRegenerateRoomId: () => void;
  wirelessScan: WirelessScanState;
  onScanWirelessProjectors: () => void;
  onCancelWirelessScan: () => void;
  nativeWirelessScanAvailable: boolean;
  onOpenNativeDisplaySettings: () => void;
  isEmbeddedPreview: boolean;
  screenDetailsError?: string | null;
  onDismissScreenDetailsError?: () => void;
  wsReconnectInfo?: { attempting: boolean; attempt: number; nextRetrySec: number } | null;
  isNativeApk?: boolean;
  isDesktopApp?: boolean;
  platformKind?: 'windows-desktop' | 'android-native' | 'web';
  networkLoopbackOnly?: boolean;
  wirelessScanSupported?: boolean;
  audioSyncActive?: boolean;
  videoSyncActive?: boolean;
}

function formatAspectRatio(width: number, height: number): string {
  if (!width || !height || width <= 0 || height <= 0) return '';
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const d = gcd(Math.round(width), Math.round(height));
  const rw = Math.round(width / d);
  const rh = Math.round(height / d);
  if (rw > 40 || rh > 40) return (width / height).toFixed(2) + ':1';
  return `${rw}:${rh}`;
}

export const ConnectProjectorModal: React.FC<ConnectProjectorModalProps> = ({
  isOpen,
  onClose,
  outputViewMode,
  secondaryOrientation,
  secondaryProjectorPosition,
  onChangeSecondaryOrientation,
  onChangeSecondaryProjectorPosition,
  onOpenSecondaryWindow,
  onLaunchProjectorWindow,
  onStartBlackoutMode,
  onResetOutputToEditor,
  projectorFeedUrl,
  lanAddresses,
  serverPort,
  liveReceivers,
  detectedScreens,
  onDetectScreens,
  screenDetectionSupported,
  nativeDisplay,
  nativeDualScreenAvailable,
  presentationSupported,
  presentationConnected,
  onStartPresentationCast,
  onCopyProjectorUrl,
  initialView = 'overview',
  projectorConnected,
  wiredConnected,
  wirelessConnected,
  onDisconnectProjector,
  wsRoomId,
  wsServerUrl,
  wsStatus,
  wsError,
  onConnectWsRelay,
  onDisconnectWsRelay,
  onRegenerateRoomId,
  wirelessScan,
  onScanWirelessProjectors,
  onCancelWirelessScan,
  nativeWirelessScanAvailable,
  onOpenNativeDisplaySettings,
  isEmbeddedPreview,
  screenDetailsError,
  onDismissScreenDetailsError,
  wsReconnectInfo,
  isNativeApk = false,
  isDesktopApp = false,
  platformKind,
  networkLoopbackOnly = false,
  wirelessScanSupported = true,
  audioSyncActive = false,
  videoSyncActive = false,
}) => {
  const effectivePlatformKind: 'windows-desktop' | 'android-native' | 'web' =
    platformKind ?? (isDesktopApp ? 'windows-desktop' : isNativeApk ? 'android-native' : 'web');
  const isLocalOnlyApp = Boolean(isNativeApk || isDesktopApp || networkLoopbackOnly);

  const [currentView, setCurrentView] = useState<ConnectModalView>(initialView);
  const [guidePlatform, setGuidePlatform] = useState<'android' | 'ios' | 'pc'>(() =>
    effectivePlatformKind === 'android-native' ? 'android' : 'pc',
  );
  const [guideReturnView, setGuideReturnView] = useState<ConnectModalView>('overview');
  const [guideContentsOpen, setGuideContentsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedDeviceNote, setCopiedDeviceNote] = useState<string | null>(null);
  const [cablesExpanded, setCablesExpanded] = useState(false);
  const [detectingScreens, setDetectingScreens] = useState(false);
  const [advancedRelayOpen, setAdvancedRelayOpen] = useState(false);
  const [showIframeNotice, setShowIframeNotice] = useState(false);
  const [serverInput, setServerInput] = useState(wsServerUrl);
  const [roomInput, setRoomInput] = useState(wsRoomId);
  const [selectedHost, setSelectedHost] = useState<string>('current');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [qrLanSnapshot, setQrLanSnapshot] = useState<string>('');

  const currentLanSig = lanAddresses.join('|');
  const wasOpenRef = React.useRef(false);
  const backdropDownRef = React.useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setCurrentView(initialView);
      setGuideReturnView(initialView === 'wired' || initialView === 'wireless' ? initialView : 'overview');
      setGuideContentsOpen(false);
      setCablesExpanded(false);
      setShowIframeNotice(false);
      setCopiedDeviceNote(null);
      setServerInput(wsServerUrl);
      setRoomInput(wsRoomId);
      setQrLanSnapshot(currentLanSig);
    } else if (isOpen && wasOpenRef.current) {
      setServerInput((prev) => (prev === wsServerUrl ? prev : wsServerUrl));
      setRoomInput((prev) => (prev === wsRoomId ? prev : wsRoomId));
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialView, wsServerUrl, wsRoomId, currentLanSig]);

  useEffect(() => {
    if (isOpen && (wsStatus === 'error' || wsReconnectInfo?.attempting || (isLocalOnlyApp && !wsServerUrl))) {
      setAdvancedRelayOpen(true);
    }
  }, [isOpen, isLocalOnlyApp, wsReconnectInfo?.attempting, wsServerUrl, wsStatus]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const relayConfigured = Boolean(wsServerUrl && wsServerUrl.trim().length > 0);
  const relayInputValid = (() => {
    const trimmed = serverInput.trim();
    if (!trimmed) return true;
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'ws:' || parsed.protocol === 'wss:';
    } catch {
      return false;
    }
  })();

  const roomInputValid = /^[a-zA-Z0-9_-]{6,32}$/.test(roomInput.trim());

  const effectiveFeedUrl = (() => {
    if (selectedHost === 'current' || (isLocalOnlyApp && !relayConfigured)) return projectorFeedUrl;
    try {
      const protocol = typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'https:' : 'http:';
      const url = new URL(`${protocol}//${selectedHost}:${serverPort}/`);
      url.searchParams.set('projector', '1');
      url.searchParams.set('room', wsRoomId);
      if (relayConfigured) url.searchParams.set('server', wsServerUrl.trim());
      return url.toString();
    } catch {
      return projectorFeedUrl;
    }
  })();

  const hasShareableFeedUrl = Boolean(
    effectiveFeedUrl &&
      effectiveFeedUrl.startsWith('http') &&
      !(isLocalOnlyApp && !relayConfigured),
  );

  useEffect(() => {
    if (!isOpen || (currentView !== 'qr' && currentView !== 'wireless')) return;
    if (!hasShareableFeedUrl) {
      setQrDataUrl(null);
      setQrError(null);
      return;
    }
    let cancelled = false;
    setQrError(null);
    QRCode.toDataURL(effectiveFeedUrl, {
      width: 280,
      margin: 2,
      color: { dark: '#000000', light: '#FFFFFF' },
      errorCorrectionLevel: 'M',
    })
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setQrDataUrl(null);
          setQrError('Unable to generate QR code for this URL.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, currentView, effectiveFeedUrl, hasShareableFeedUrl]);

  if (!isOpen) return null;

  const handleCopyUrl = (urlToCopy: string) => {
    onCopyProjectorUrl(urlToCopy);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const scrollToGuideSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleWsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConnectWsRelay(serverInput.trim(), roomInput.trim());
  };

  const lanIpChanged = Boolean(qrLanSnapshot && currentLanSig && qrLanSnapshot !== currentLanSig);

  const handleRunDetectScreens = async () => {
    if (detectingScreens) return;
    setDetectingScreens(true);
    try {
      await onDetectScreens();
    } finally {
      setDetectingScreens(false);
    }
  };

  const renderStatusDot = (active: boolean) => (
    <span
      className={`h-2.5 w-2.5 shrink-0 rounded-full transition-colors ${
        active ? 'bg-[#34D399] ring-2 ring-[#34D399]/35' : 'bg-[#A8A3C4]'
      }`}
      aria-hidden="true"
    />
  );

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-3 pt-[max(12px,env(safe-area-inset-top))] pb-[max(12px,env(safe-area-inset-bottom))] sm:p-4 backdrop-blur-sm touch-manipulation"
      onPointerDown={(e) => {
        backdropDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && backdropDownRef.current) {
          onClose();
        }
        backdropDownRef.current = false;
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="flex max-h-[min(90dvh,calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-24px))] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#161424] text-[#F1EFFA] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ======================================================== */}
        {/* VIEW: WIRED (USB-C to HDMI Cable — Automatic / Plug-in)  */}
        {/* ======================================================== */}
        {currentView === 'wired' && (
          <div className="flex flex-col h-full overflow-hidden">
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] px-4">
              <button
                type="button"
                onClick={() => (initialView === 'wired' ? onClose() : setCurrentView('overview'))}
                aria-label={initialView === 'wired' ? 'Close' : 'Back to overview'}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#D5D0EB] touch-manipulation transition-colors hover:bg-white/5 hover:text-white active:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B7CF6]"
              >
                <X className="h-5 w-5" />
              </button>
              <div className="flex items-center gap-2 text-xs font-semibold">
                {renderStatusDot(wiredConnected)}
                <span className={wiredConnected ? 'text-[#34D399]' : 'text-[#A8A3C4]'}>
                  {wiredConnected ? 'HDMI Feed Live' : 'No Wired Output'}
                </span>
              </div>
              <div className="w-11" />
            </div>

            <div className="flex-1 overflow-y-auto px-5 pb-4 pt-4 space-y-5">
              <div>
                <h2 className="text-xl font-bold text-white tracking-tight leading-snug">
                  {effectivePlatformKind === 'android-native'
                    ? 'Connect using a USB-C to HDMI Cable'
                    : 'Connect an External Display / Projector'}
                </h2>
                <p className="mt-1 text-xs text-[#A8A3C4] leading-relaxed">
                  {effectivePlatformKind === 'windows-desktop'
                    ? 'Uses native Windows display enumeration to send the live projector feed straight to an extended HDMI, DisplayPort, or USB-C display.'
                    : effectivePlatformKind === 'android-native'
                      ? 'Uses Android DisplayManager and Presentation output to drive an attached USB-C DisplayPort Alt Mode projector automatically.'
                      : 'Uses the browser Window Management API to locate connected external displays and open a borderless projector window.'}
                </p>
              </div>

              {wiredConnected && (
                <div className="rounded-2xl border border-[#34D399]/45 bg-[#34D399]/10 p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#34D399]">
                      {effectivePlatformKind === 'android-native' ? (
                        <Smartphone className="h-4 w-4 shrink-0" />
                      ) : (
                        <Monitor className="h-4 w-4 shrink-0" />
                      )}
                      <span className="truncate">
                        {nativeDisplay?.connected
                          ? `Connected: ${nativeDisplay.name || 'HDMI Projector'}`
                          : 'Wired Projector Feed Live'}
                      </span>
                    </div>
                    {nativeDisplay?.connected && nativeDisplay.width && nativeDisplay.height && (
                      <p className="text-[11px] text-[#E5E2F5] tabular-nums pl-6">
                        Output: {nativeDisplay.width} × {nativeDisplay.height}
                        {formatAspectRatio(nativeDisplay.width, nativeDisplay.height)
                          ? ` (${formatAspectRatio(nativeDisplay.width, nativeDisplay.height)})`
                          : ''}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onDisconnectProjector}
                    className="min-h-[40px] shrink-0 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                  >
                    Disconnect
                  </button>
                </div>
              )}

              {/* Real Connected Displays Detection & Routing */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#242136] p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Monitor className="h-4 w-4 shrink-0 text-[#8B7CF6]" />
                    <span className="truncate text-sm font-semibold text-white">Connected Displays</span>
                  </div>
                  <span className="shrink-0 text-[11px] font-medium text-[#A8A3C4] tabular-nums">
                    {detectedScreens.length > 0 ? `${detectedScreens.length} detected` : 'Not scanned'}
                  </span>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleRunDetectScreens}
                    disabled={!screenDetectionSupported || detectingScreens}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#6855D6] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#5B48C4] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B7CF6]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${detectingScreens ? 'animate-spin' : ''}`} />
                    <span>
                      {detectingScreens
                        ? 'Detecting Displays…'
                        : !screenDetectionSupported
                          ? 'Display Detection Unavailable'
                          : 'Detect Displays'}
                    </span>
                  </button>
                  {onLaunchProjectorWindow && !nativeDualScreenAvailable && (
                    <button
                      type="button"
                      onClick={() => onLaunchProjectorWindow()}
                      className="min-h-[44px] shrink-0 rounded-xl border border-white/15 bg-[#161424] px-3.5 text-xs font-semibold text-[#E5E2F5] hover:border-[#8B7CF6]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B7CF6]"
                    >
                      Open Window
                    </button>
                  )}
                </div>

                {screenDetailsError && (
                  <div className="flex items-start justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2.5 text-[11px] text-amber-100 leading-relaxed">
                    <span>{screenDetailsError}</span>
                    {onDismissScreenDetailsError && (
                      <button
                        type="button"
                        onClick={onDismissScreenDetailsError}
                        aria-label="Dismiss message"
                        className="shrink-0 rounded-lg p-1 text-amber-200 hover:bg-white/10"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {detectedScreens.length === 0 ? (
                  <p className="text-xs text-[#A8A3C4] leading-relaxed">
                    {screenDetectionSupported
                      ? 'Tap Detect Displays to inspect attached monitors and projectors, then choose which screen receives the live output.'
                      : 'This browser does not support multi-screen enumeration. Use Open Window and drag it onto your projector display, or run the desktop .exe / Android .apk build.'}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {detectedScreens.map((screen) => {
                      const isActiveTarget = Boolean(
                        nativeDisplay?.connected &&
                          typeof screen.displayId === 'number' &&
                          nativeDisplay.displayId === screen.displayId,
                      );
                      const aspect = formatAspectRatio(screen.width, screen.height);
                      return (
                        <div
                          key={screen.id}
                          className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 ${
                            isActiveTarget
                              ? 'border-[#34D399]/50 bg-[#34D399]/10'
                              : 'border-white/[0.08] bg-[#161424]'
                          }`}
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="truncate text-xs font-semibold text-white">
                                {screen.label}
                              </span>
                              <span
                                className={`shrink-0 text-[10px] font-semibold uppercase tracking-wider ${
                                  screen.isPrimary ? 'text-[#A8A3C4]' : 'text-[#34D399]'
                                }`}
                              >
                                {screen.isPrimary ? 'Primary' : 'External'}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#B6B1CC] tabular-nums">
                              {screen.width} × {screen.height}
                              {aspect ? ` · ${aspect}` : ''}
                              {screen.refreshRate ? ` · ${Math.round(screen.refreshRate)} Hz` : ''}
                              {` · (${screen.left}, ${screen.top})`}
                            </div>
                          </div>

                          {isActiveTarget ? (
                            <button
                              type="button"
                              onClick={onDisconnectProjector}
                              className="min-h-[40px] shrink-0 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                            >
                              Stop
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onLaunchProjectorWindow?.(screen)}
                              disabled={!onLaunchProjectorWindow}
                              className={`min-h-[40px] shrink-0 rounded-xl px-3 text-xs font-semibold transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B7CF6] ${
                                screen.isPrimary
                                  ? 'border border-white/15 bg-[#242136] text-[#E5E2F5] hover:border-[#8B7CF6]/70'
                                  : 'bg-[#6855D6] text-white hover:bg-[#5B48C4]'
                              }`}
                            >
                              Project Here
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Cable & Input Setup Steps */}
              <div className="space-y-4">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#242136] text-[#E3E0F3]">
                    <Cable className="h-4 w-4" />
                  </div>
                  <div className="flex-1 space-y-2.5 pt-0.5">
                    <p className="text-xs text-[#E5E2F5] leading-relaxed">
                      {effectivePlatformKind === 'android-native'
                        ? 'Connect your Android device’s USB-C port to your projector’s HDMI input (DisplayPort Alt Mode required).'
                        : 'Connect an HDMI, DisplayPort, or USB-C-to-HDMI cable and set your OS display mode to Extend (Win + P on Windows).'}
                    </p>

                    <button
                      type="button"
                      onClick={() => setCablesExpanded(!cablesExpanded)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/12 bg-[#252836] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#303446] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B7CF6]"
                    >
                      <span>Explore compatible cables</span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 text-[#A8A3C4] transition-transform ${cablesExpanded ? 'rotate-180' : ''}`}
                      />
                    </button>

                    {cablesExpanded && (
                      <ul className="list-disc pl-4 space-y-1.5 rounded-2xl border border-white/[0.08] bg-[#1F1D2E] p-3.5 text-xs text-[#C6C1DE] leading-relaxed">
                        <li>
                          <strong className="text-white">Android:</strong> USB-C to HDMI adapter or cable with{' '}
                          <strong className="text-white">DisplayPort Alt Mode</strong> (most Samsung Galaxy, Pixel 8+, and recent flagships). Avoid charge-only USB-C cables.
                        </li>
                        <li>
                          <strong className="text-white">Charging + HDMI Hub:</strong> USB-C hub with HDMI + Power Delivery keeps your phone charged during shows.
                        </li>
                        <li>
                          <strong className="text-white">iPhone / iPad:</strong> USB-C to HDMI adapter (iPhone 15+ &amp; USB-C iPads) or Apple&apos;s Lightning Digital AV Adapter (iPhone 14 &amp; earlier).
                        </li>
                        <li>
                          <strong className="text-white">PC / Mac:</strong> Standard HDMI or USB-C / DisplayPort-to-HDMI cable.
                        </li>
                      </ul>
                    )}
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#242136] text-[#E3E0F3]">
                    <Video className="h-4 w-4" />
                  </div>
                  <p className="pt-2 text-xs text-[#E5E2F5] leading-relaxed">
                    Switch the projector input to HDMI if it doesn&apos;t show the signal automatically.
                  </p>
                </div>
              </div>
            </div>

            <div className="shrink-0 space-y-2.5 border-t border-white/[0.08] px-5 pb-5 pt-3">
              <button
                type="button"
                onClick={() => {
                  setGuideReturnView('wired');
                  setCurrentView('guide');
                }}
                className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-white/15 bg-[#1E1C2D] text-xs font-semibold text-white transition-colors hover:bg-[#28253B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B7CF6]"
              >
                View Connection Guide
              </button>

              <div className="flex items-center justify-center gap-4">
                <button
                  type="button"
                  onClick={() => {
                    onOpenSecondaryWindow();
                    onClose();
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 px-2 text-xs font-medium text-[#C4B5FD] transition-colors hover:text-white"
                >
                  <Monitor className="h-3.5 w-3.5" />
                  Split Preview
                </button>
                <span className="text-white/20" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setCurrentView('wireless')}
                  className="min-h-[40px] px-2 text-xs font-medium text-[#A8A3C4] transition-colors hover:text-white"
                >
                  Connect wirelessly instead
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* VIEW: WIRELESS (Real WebSocket Relay + Cast + Real QR)   */}
        {/* ======================================================== */}
        {currentView === 'wireless' && (
          <div className="flex flex-col h-full overflow-hidden">
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] px-4">
              <button
                type="button"
                onClick={() => setCurrentView('overview')}
                aria-label="Back to overview"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#D5D0EB] transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B7CF6]"
              >
                <X className="h-5 w-5" />
              </button>

              <div className="flex items-center gap-2 text-xs font-semibold">
                {renderStatusDot(wirelessConnected)}
                <span className={wirelessConnected ? 'text-[#34D399]' : 'text-[#A8A3C4]'}>
                  {wirelessConnected ? 'Receiver Connected' : 'No Wireless Receiver'}
                </span>
              </div>

              <div className="w-11" />
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div>
                <h2 className="text-lg font-bold text-white tracking-tight">
                  Wireless Projector Sync
                </h2>
                <p className="mt-0.5 text-xs text-[#A8A3C4]">
                  Discover real nearby displays on your Wi-Fi, open system Cast settings, or sync live over a WebSocket relay.
                </p>
              </div>

              {/* 1. Nearby Projector Scan (LAN SSDP/mDNS + Android Native + Cast) */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#242136] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Search className="h-4 w-4 text-[#8B7CF6]" />
                    <div className="text-sm font-semibold text-white">Scan Nearby Projectors</div>
                  </div>
                  <span className="text-[10px] font-medium text-[#9E99B8]">
                    {wirelessScan.status === 'scanning'
                      ? 'Scanning...'
                      : wirelessScan.devices.length > 0
                        ? `${wirelessScan.devices.length} found`
                        : 'Live Discovery'}
                  </span>
                </div>

                <p className="text-xs text-[#A8A3C4] leading-relaxed">
                  {effectivePlatformKind === 'windows-desktop'
                    ? 'Scans your local Wi-Fi via real SSDP/DIAL & mDNS multicast packets (allow Windows Firewall access on Private networks if prompted).'
                    : effectivePlatformKind === 'android-native'
                      ? 'Scans nearby wireless displays via Android NsdManager (mDNS) and MediaRouter. Requires local Wi-Fi permission on Android 13+.'
                      : wirelessScanSupported
                        ? 'Scans real nearby displays via local Wi-Fi SSDP/DIAL & mDNS when hosted locally. Hosted web sandboxes cannot send multicast packets.'
                        : 'Local mDNS/SSDP scanning is unavailable in this runtime. Use OS Screen Cast, HDMI, or Room Code relay below.'}
                </p>

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={!wirelessScanSupported && wirelessScan.status !== 'scanning'}
                    onClick={wirelessScan.status === 'scanning' ? onCancelWirelessScan : onScanWirelessProjectors}
                    className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B7CF6] ${
                      wirelessScan.status === 'scanning'
                        ? 'border border-amber-400/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'
                        : 'bg-[#6855D6] text-white hover:bg-[#5B48C4]'
                    }`}
                  >
                    {wirelessScan.status === 'scanning' ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" />
                        <span className="truncate">Scanning… (Tap to Stop)</span>
                      </>
                    ) : !wirelessScanSupported ? (
                      <>
                        <Search className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Discovery Unavailable</span>
                      </>
                    ) : (
                      <>
                        <Search className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Scan Projectors</span>
                      </>
                    )}
                  </button>

                  {nativeWirelessScanAvailable && (
                    <button
                      type="button"
                      onClick={onOpenNativeDisplaySettings}
                      className="min-h-[44px] shrink-0 whitespace-nowrap rounded-xl border border-white/15 bg-[#161424] px-3.5 text-xs font-semibold text-[#E5E2F5] hover:border-[#8B7CF6]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B7CF6]"
                    >
                      {effectivePlatformKind === 'windows-desktop' ? 'Windows Cast' : 'Cast Settings'}
                    </button>
                  )}
                </div>

                {wirelessScan.message && (
                  <p
                    className={`rounded-xl border px-3 py-2 text-[11px] leading-relaxed ${
                      wirelessScan.status === 'error'
                        ? 'border-rose-500/35 bg-rose-500/10 text-rose-200'
                        : wirelessScan.localNetworkReachable === false
                          ? 'border-amber-400/30 bg-amber-500/10 text-amber-100'
                          : wirelessScan.devices.length > 0
                            ? 'border-[#34D399]/35 bg-[#34D399]/10 text-[#6EE7B7]'
                            : 'border-white/[0.08] bg-[#161424] text-[#B6B1CC]'
                    }`}
                  >
                    {wirelessScan.message}
                  </p>
                )}

                {wirelessScan.devices.length > 0 && (
                  <div className="space-y-2">
                    {wirelessScan.devices.map((dev: DiscoveredWirelessDevice) => {
                      const isNativeOsPicker =
                        (dev.source === 'native_android' || dev.source === 'native_desktop') &&
                        nativeWirelessScanAvailable &&
                        !dev.address;
                      const isCastLike =
                        presentationSupported && dev.protocolLabel.toLowerCase().includes('cast');
                      return (
                        <div
                          key={dev.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#161424] px-3 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-white">
                              {dev.name}
                            </div>
                            <div className="text-[11px] text-[#A8A3C4] tabular-nums truncate">
                              {dev.protocolLabel}
                              {dev.reachableHint ? ` · ${dev.reachableHint}` : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (isNativeOsPicker) {
                                onOpenNativeDisplaySettings();
                                return;
                              }
                              if (isCastLike) {
                                onStartPresentationCast();
                                return;
                              }
                              if (dev.address) {
                                onCopyProjectorUrl(dev.reachableHint || dev.address);
                                setCopiedDeviceNote(
                                  `Copied ${dev.reachableHint || dev.address}. To project live, use Cast or open the receiver URL / QR below on the projector's browser.`,
                                );
                              }
                            }}
                            className="shrink-0 min-h-[40px] rounded-xl border border-white/15 bg-[#242136] px-3 py-1.5 text-xs font-semibold text-white hover:border-[#8B7CF6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B7CF6]"
                          >
                            {isCastLike
                              ? 'Cast'
                              : isNativeOsPicker
                                ? 'Open Picker'
                                : 'Copy IP'}
                          </button>
                        </div>
                      );
                    })}
                    {copiedDeviceNote && (
                      <p className="rounded-xl border border-[#8B7CF6]/35 bg-[#8B7CF6]/10 px-3 py-2 text-[11px] text-[#e0dcff] leading-relaxed">
                        {copiedDeviceNote}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* 2. Native Cast API */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#242136] p-4 space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <Cast className="h-4 w-4 text-[#9E99B8]" />
                  <div className="text-sm font-semibold text-white">Native Browser Cast</div>
                </div>
                <p className="text-xs text-[#9E99B8]">
                  {presentationSupported
                    ? 'Opens the browser Presentation API picker for Chromecast, Android TV, or Miracast receivers.'
                    : 'Not available in mobile WebViews or this browser. Use your device’s OS Screen Cast, USB-C HDMI, or Room Code relay below.'}
                </p>
                <button
                  type="button"
                  onClick={onStartPresentationCast}
                  disabled={!presentationSupported}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#161424] text-xs font-semibold text-white hover:border-[#8B7CF6]/70 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Cast className="h-3.5 w-3.5" />
                  {presentationSupported ? 'Cast to Projector Display' : 'Cast API Unavailable — Use OS Cast / HDMI'}
                </button>
              </div>

              {/* 3. Receiver URL & Real Scannable QR (Prominent + Tappable) */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#242136] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Tv className="h-4 w-4 shrink-0 text-[#9E99B8]" />
                    <span className="truncate text-sm font-semibold text-white">Open on Projector Browser</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCurrentView('qr')}
                    className="flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold text-[#c4b5fd] hover:bg-white/5 hover:underline"
                  >
                    <QrCode className="h-3.5 w-3.5 shrink-0" />
                    Full QR
                  </button>
                </div>

                {lanIpChanged && (
                  <p className="rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                    Your network address changed — re-scan the updated QR code on your projector device.
                  </p>
                )}

                {lanAddresses.length > 0 && !(isLocalOnlyApp && !relayConfigured) && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-[#A8A3C4]">Address:</span>
                    <button
                      type="button"
                      onClick={() => setSelectedHost('current')}
                      className={`min-h-[36px] rounded-xl border px-2.5 py-1 font-mono ${
                        selectedHost === 'current'
                          ? 'border-[#8B7CF6] bg-[#6855D6] text-white'
                          : 'border-white/10 bg-[#161424] text-[#B6B1CC] hover:text-white'
                      }`}
                    >
                      Current Host
                    </button>
                    {lanAddresses.map((ip) => (
                      <button
                        key={ip}
                        type="button"
                        onClick={() => setSelectedHost(ip)}
                        className={`min-h-[36px] rounded-xl border px-2.5 py-1 font-mono ${
                          selectedHost === ip
                            ? 'border-[#8B7CF6] bg-[#6855D6] text-white'
                            : 'border-white/10 bg-[#161424] text-[#B6B1CC] hover:text-white'
                        }`}
                      >
                        {ip}
                      </button>
                    ))}
                  </div>
                )}

                {hasShareableFeedUrl ? (
                  <>
                    <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#161424] p-2">
                      <input
                        type="text"
                        readOnly
                        value={effectiveFeedUrl}
                        aria-label="Projector receiver URL"
                        className="flex-1 bg-transparent font-mono text-[11px] text-[#E5E2F5] focus:outline-none truncate"
                      />
                      <button
                        type="button"
                        onClick={() => handleCopyUrl(effectiveFeedUrl)}
                        className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-[#242136] px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10"
                      >
                        {copied ? <Check className="h-3.5 w-3.5 text-[#34D399]" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copied ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>

                    {qrDataUrl && (
                      <button
                        type="button"
                        onClick={() => setCurrentView('qr')}
                        className="flex w-full items-center gap-3.5 rounded-xl border border-white/[0.06] bg-[#161424] p-3 text-left transition-colors hover:border-[#8B7CF6]/60"
                      >
                        <img
                          src={qrDataUrl}
                          alt="Scannable projector feed QR code"
                          className="h-28 w-28 shrink-0 rounded-lg bg-white p-1.5"
                        />
                        <div className="space-y-1">
                          <div className="text-xs font-semibold text-white">Tap QR to enlarge</div>
                          <p className="text-[11px] text-[#A8A3C4] leading-relaxed">
                            Scan with a phone, tablet, or smart projector on the same Wi-Fi to join room <span className="font-mono text-white">{wsRoomId}</span>.
                          </p>
                        </div>
                      </button>
                    )}
                    {qrError && <p className="text-[11px] text-rose-300">{qrError}</p>}
                  </>
                ) : (
                  <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2.5 text-[11px] text-amber-100 leading-relaxed">
                    <span className="font-semibold text-white">No relay configured.</span>{' '}
                    {effectivePlatformKind === 'windows-desktop'
                      ? 'The desktop app’s internal server only listens locally (127.0.0.1). Start node server/relay.js on your PC and enter its LAN ws:// URL below to share a QR link — or use Windows Cast (Win + K) / Wired HDMI.'
                      : effectivePlatformKind === 'android-native'
                        ? 'Android APK runs locally with no remote web server. Enter your PC LAN (ws://) or tunnel (wss://) relay URL below to generate a scannable room link — or use OS Screen Cast / HDMI.'
                        : 'Enter a reachable ws:// or wss:// relay URL below to share a live projector room link across devices.'}
                  </div>
                )}
              </div>

              {/* 4. Collapsible Advanced WebSocket Relay Settings */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#242136] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setAdvancedRelayOpen((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 p-4 text-left hover:bg-white/[0.02]"
                >
                  <div className="flex items-center gap-2">
                    {wsStatus === 'connected' ? (
                      <Radio className="h-4 w-4 text-[#34D399]" />
                    ) : (
                      <WifiOff className="h-4 w-4 text-[#9E99B8]" />
                    )}
                    <span className="text-sm font-semibold text-white">Advanced WebSocket Relay</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[11px] font-medium ${
                        wsStatus === 'connected'
                          ? 'text-[#34D399]'
                          : wsStatus === 'connecting' || wsReconnectInfo?.attempting
                            ? 'text-amber-300'
                            : wsStatus === 'error'
                              ? 'text-rose-300'
                              : 'text-[#A8A3C4]'
                      }`}
                    >
                      {wsStatus === 'connected'
                        ? 'Online'
                        : !relayConfigured
                          ? 'No relay configured'
                          : wsReconnectInfo?.attempting
                            ? `Retry in ${wsReconnectInfo.nextRetrySec}s`
                            : wsStatus === 'connecting'
                              ? 'Connecting...'
                              : 'Offline'}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 text-[#A8A3C4] transition-transform ${
                        advancedRelayOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                </button>

                {advancedRelayOpen && (
                  <form onSubmit={handleWsSubmit} className="space-y-3 border-t border-white/[0.06] p-4">
                    {wsError && (
                      <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
                        {wsError}
                      </div>
                    )}

                    <div className="space-y-2.5">
                      <div>
                        <label htmlFor="ws-server-url" className="block text-[11px] text-[#B6B1CC] mb-1">
                          Relay WebSocket URL (LAN ws:// or tunnel wss://)
                        </label>
                        <input
                          id="ws-server-url"
                          type="text"
                          value={serverInput}
                          onChange={(e) => setServerInput(e.target.value)}
                          placeholder="ws://<lan-ip>:8080/ws/projector or wss://<tunnel>/ws/projector"
                          className={`w-full rounded-xl border bg-[#161424] px-3 py-2.5 font-mono text-xs text-white placeholder-[#9E99B8] focus:outline-none ${
                            relayInputValid
                              ? 'border-white/10 focus:border-[#8B7CF6]'
                              : 'border-rose-500/60 focus:border-rose-400'
                          }`}
                        />
                        <p className="mt-1 text-[10px] leading-relaxed text-[#A8A3C4]">
                          Run <span className="font-mono text-[#E5E2F5]">node server/relay.js</span> on your PC for LAN <span className="font-mono">ws://</span>, or paste a <span className="font-mono">wss://</span> tunnel URL.
                        </p>
                        {!relayInputValid && (
                          <p className="mt-1 text-[10px] text-rose-300">
                            URL must start with ws:// or wss://.
                          </p>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <div className="flex-1">
                          <label htmlFor="ws-room-id" className="block text-[11px] text-[#B6B1CC] mb-1">
                            Room Code (6–32 chars)
                          </label>
                          <input
                            id="ws-room-id"
                            type="text"
                            value={roomInput}
                            onChange={(e) => setRoomInput(e.target.value)}
                            className={`w-full rounded-xl border bg-[#161424] px-3 py-2.5 font-mono text-xs text-white focus:outline-none ${
                              roomInputValid
                                ? 'border-white/10 focus:border-[#8B7CF6]'
                                : 'border-rose-500/60 focus:border-rose-400'
                            }`}
                          />
                          {!roomInputValid && (
                            <p className="mt-1 text-[10px] text-rose-300">
                              Use 6–32 letters, numbers, dashes, or underscores.
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={onRegenerateRoomId}
                          className="mt-5 min-h-[42px] shrink-0 rounded-xl border border-white/12 bg-[#161424] px-3 py-2 text-[11px] font-semibold text-[#D5D0EB] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B7CF6]"
                          title="Generate new room code"
                        >
                          New Code
                        </button>
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={!relayInputValid || !roomInputValid || !serverInput.trim()}
                        className="min-h-[44px] flex-1 rounded-xl bg-[#6855D6] py-2 text-xs font-semibold text-white hover:bg-[#5B48C4] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {wsStatus === 'connected'
                          ? 'Reconnect Relay'
                          : wsReconnectInfo?.attempting
                            ? 'Retry Now'
                            : 'Connect Relay'}
                      </button>
                      {(wsStatus !== 'disconnected' || wsReconnectInfo?.attempting) && (
                        <button
                          type="button"
                          onClick={onDisconnectWsRelay}
                          className="min-h-[44px] rounded-xl border border-white/12 bg-[#161424] px-4 py-2 text-xs font-semibold text-[#D5D0EB] hover:text-white"
                        >
                          Stop
                        </button>
                      )}
                    </div>
                  </form>
                )}
              </div>

              {/* 4. Real Live Connected Receivers List */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#242136] p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
                    Live Connected Receivers
                  </span>
                  <span className="text-[11px] text-[#9E99B8] tabular-nums">
                    {liveReceivers.length}
                  </span>
                </div>

                {liveReceivers.length === 0 ? (
                  <p className="text-xs text-[#9E99B8]">
                    No receivers connected yet. Status stays unlit until a real projector window, cast target, or WebSocket client checks in.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {liveReceivers.map((rec) => (
                      <div
                        key={`${rec.transport}_${rec.id}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#34D399]/35 bg-[#34D399]/10 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-white">{rec.name}</div>
                          <div className="text-[10px] text-[#34D399] uppercase tracking-wider">
                            {rec.transport} · Live
                          </div>
                        </div>
                        <span className="h-2 w-2 shrink-0 rounded-full bg-[#34D399]" />
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={onDisconnectProjector}
                      className="mt-1 w-full rounded-xl border border-rose-500/40 bg-rose-500/10 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                    >
                      Disconnect All Receivers
                    </button>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setGuideReturnView('wireless');
                    setCurrentView('guide');
                  }}
                  className="text-xs font-medium text-[#9E99B8] hover:text-white"
                >
                  Connection Guide
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentView('wired')}
                  className="text-xs font-medium text-[#8B7CF6] hover:underline"
                >
                  Switch to Wired HDMI
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* VIEW: OVERVIEW                                           */}
        {/* ======================================================== */}
        {currentView === 'overview' && (
          <div className="flex flex-col h-full overflow-hidden">
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] px-4">
              <div className="flex items-center gap-2.5 pl-1">
                {renderStatusDot(projectorConnected)}
                <h2 className="text-base font-bold text-white tracking-tight">
                  Connect Your Projector
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#D5D0EB] transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B7CF6]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
              <div
                className={`rounded-2xl border p-4 flex items-center justify-between gap-3 ${
                  projectorConnected
                    ? 'border-[#34D399]/50 bg-[#34D399]/10'
                    : 'border-white/[0.08] bg-[#242136]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
                    Live Status
                  </div>
                  <div
                    className={`mt-0.5 text-sm font-semibold truncate ${
                      projectorConnected ? 'text-[#34D399]' : 'text-white'
                    }`}
                  >
                    {projectorConnected
                      ? `Connected · ${liveReceivers.length || (presentationConnected ? 1 : 0)} live receiver${(liveReceivers.length || 1) === 1 ? '' : 's'}`
                      : 'Not Connected'}
                  </div>
                  {(audioSyncActive || videoSyncActive) && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] font-medium text-[#d5d0eb]">
                      {videoSyncActive && (
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[#34D399]">
                          Video Clock Locked
                        </span>
                      )}
                      {audioSyncActive && (
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[#c4b5fd]">
                          Audio Pulse Streaming
                        </span>
                      )}
                    </div>
                  )}
                </div>
                {projectorConnected && (
                  <button
                    type="button"
                    onClick={onDisconnectProjector}
                    className="shrink-0 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                  >
                    Disconnect
                  </button>
                )}
              </div>

              {/* Wired card — unlit unless a real wired/native/window receiver is live */}
              <button
                type="button"
                onClick={() => setCurrentView('wired')}
                className={`flex min-h-[68px] w-full items-center justify-between gap-4 rounded-2xl p-4 text-left touch-manipulation transition-colors ${
                  wiredConnected
                    ? 'border border-[#34D399]/60 bg-[#34D399]/15 text-white active:bg-[#34D399]/25'
                    : 'border border-white/[0.08] bg-[#242136] hover:bg-[#2e2a44] hover:border-white/20 active:bg-[#2e2a44] text-[#F1EFFA]'
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors ${
                      wiredConnected
                        ? 'bg-[#34D399] text-[#161424]'
                        : 'bg-white/5 border border-white/5 text-[#9E99B8]'
                    }`}
                  >
                    <Cable className="h-6 w-6" />
                  </div>
                  <div>
                    <div className="text-base font-bold text-white">Wired</div>
                    <div className="text-xs text-[#A8A3C4]">
                      {wiredConnected ? 'Live HDMI / window feed active' : 'HDMI or USB-C DisplayPort Alt Mode'}
                    </div>
                  </div>
                </div>
                <ChevronRight className={`h-5 w-5 ${wiredConnected ? 'text-[#34D399]' : 'text-[#A8A3C4]'}`} />
              </button>

              {/* Wireless card — unlit unless a real cast or WebSocket receiver is live */}
              <button
                type="button"
                onClick={() => setCurrentView('wireless')}
                className={`flex min-h-[68px] w-full items-center justify-between gap-4 rounded-2xl p-4 text-left touch-manipulation transition-colors ${
                  wirelessConnected
                    ? 'border border-[#34D399]/60 bg-[#34D399]/15 text-white active:bg-[#34D399]/25'
                    : 'border border-white/[0.08] bg-[#242136] hover:bg-[#2e2a44] hover:border-white/20 active:bg-[#2e2a44] text-[#F1EFFA]'
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors ${
                      wirelessConnected
                        ? 'bg-[#34D399] text-[#161424]'
                        : 'bg-white/5 border border-white/5 text-[#A8A3C4]'
                    }`}
                  >
                    <Wifi className="h-6 w-6" />
                  </div>
                  <div>
                    <div className="text-base font-bold text-white">Wireless</div>
                    <div className="text-xs text-[#A8A3C4]">
                      {wirelessConnected ? 'Live cast / WebSocket receiver active' : 'Discovery, OS Cast, or WebSocket relay'}
                    </div>
                  </div>
                </div>
                <ChevronRight className={`h-5 w-5 ${wirelessConnected ? 'text-[#34D399]' : 'text-[#A8A3C4]'}`} />
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    onOpenSecondaryWindow();
                    onClose();
                  }}
                  className={`flex items-center justify-center gap-2 rounded-2xl border px-3 py-3 text-xs font-semibold transition-colors ${
                    outputViewMode === 'split'
                      ? 'border-[#8B7CF6] bg-[#6855D6] text-white'
                      : 'border-white/[0.08] bg-[#242136] text-white hover:border-[#8B7CF6]/60'
                  }`}
                >
                  <Monitor className="h-4 w-4 text-[#8B7CF6]" />
                  Split Preview
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onStartBlackoutMode();
                    onClose();
                  }}
                  className="flex items-center justify-center gap-2 rounded-2xl border border-white/[0.08] bg-[#242136] px-3 py-3 text-xs font-semibold text-white transition-colors hover:border-[#8B7CF6]/60"
                >
                  <Maximize2 className="h-4 w-4 text-[#A78BFA]" />
                  Mirror Blackout
                </button>
              </div>

              {outputViewMode !== 'editor' && (
                <button
                  type="button"
                  onClick={() => {
                    onResetOutputToEditor();
                    onClose();
                  }}
                  className="w-full rounded-xl border border-white/10 bg-[#242136] px-3 py-2 text-xs font-medium text-[#9E99B8] hover:text-white"
                >
                  Return to Editor View
                </button>
              )}

              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => setCurrentView('no_projector')}
                  className="text-xs font-medium text-[#9E99B8] hover:text-white transition-colors"
                >
                  Split layout options &amp; rehearsal
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* VIEW: CONNECTION GUIDE (Matches Video Layout & Sections) */}
        {/* ======================================================== */}
        {currentView === 'guide' && (
          <div className="flex flex-col h-full overflow-hidden">
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] px-5">
              <div className="w-9" />
              <h2 className="text-sm font-semibold text-white">Connection Guide</h2>
              <button
                type="button"
                onClick={() => setCurrentView(guideReturnView)}
                aria-label="Close Connection Guide"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[#9E99B8] transition-colors hover:bg-white/5 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Top User Guide Intro */}
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-widest text-[#9E99B8]">
                  User Guide
                </div>
                <h3 className="mt-1 text-2xl font-bold text-white tracking-tight">
                  Connect a projector
                </h3>
                <p className="mt-2 text-xs text-[#C6C1DE] leading-relaxed">
                  Connect your Android, iPhone, iPad, or computer to a projector with an HDMI cable, screen mirroring, or wireless projector sync.
                </p>
              </div>

              {/* Quick Step Summary Card */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#1F1D2E] p-4 space-y-3">
                <div className="text-xs font-semibold text-white">Quick visual overview</div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl border border-white/[0.06] bg-[#161424] p-2.5 space-y-1">
                    <Cable className="mx-auto h-4 w-4 text-[#8B7CF6]" />
                    <div className="text-[11px] font-semibold text-white">1. Plug Cable</div>
                    <div className="text-[10px] text-[#9E99B8]">USB-C → HDMI</div>
                  </div>
                  <div className="rounded-xl border border-white/[0.06] bg-[#161424] p-2.5 space-y-1">
                    <Video className="mx-auto h-4 w-4 text-[#8B7CF6]" />
                    <div className="text-[11px] font-semibold text-white">2. HDMI Input</div>
                    <div className="text-[10px] text-[#9E99B8]">Select HDMI</div>
                  </div>
                  <div className="rounded-xl border border-white/[0.06] bg-[#161424] p-2.5 space-y-1">
                    <Check className="mx-auto h-4 w-4 text-[#34D399]" />
                    <div className="text-[11px] font-semibold text-white">3. Auto Live</div>
                    <div className="text-[10px] text-[#9E99B8]">Turns green</div>
                  </div>
                </div>
              </div>

              {/* Platform Segmented Tabs */}
              <div className="flex rounded-xl border border-white/[0.08] bg-[#242136] p-1">
                {([
                  { id: 'ios', label: 'iPhone / iPad' },
                  { id: 'android', label: 'Android' },
                  { id: 'pc', label: 'PC / Mac' },
                ] as const).map((plat) => (
                  <button
                    key={plat.id}
                    type="button"
                    onClick={() => setGuidePlatform(plat.id)}
                    className={`flex-1 rounded-lg py-2 text-xs font-semibold transition-colors ${
                      guidePlatform === plat.id
                        ? 'bg-[#6855D6] text-white shadow-sm'
                        : 'text-[#9E99B8] hover:text-white'
                    }`}
                  >
                    {plat.label}
                  </button>
                ))}
              </div>

              {/* 1. HDMI Cable */}
              <div id="guide-sec-hdmi" className="rounded-2xl border border-white/[0.08] bg-[#242136] p-4 space-y-3">
                <h4 className="text-sm font-bold text-white">
                  1. {guidePlatform === 'android' ? 'USB-C → HDMI cable' : 'HDMI cable'} (recommended — no lag)
                </h4>

                {guidePlatform === 'android' && (
                  <>
                    <ul className="list-disc pl-4 space-y-2 text-xs text-[#D5D0EB] leading-relaxed">
                      <li>
                        <strong className="text-white">USB-C → HDMI adapter</strong> or a{' '}
                        <strong className="text-white">USB-C-to-HDMI cable</strong>. Your phone or tablet must support video output over USB-C (DisplayPort Alt Mode); most Samsung Galaxy, Pixel 8+, and recent flagships do.
                      </li>
                      <li>
                        Plug in, switch the projector&apos;s input to HDMI. The app connects automatically — the projector button turns green.
                      </li>
                    </ul>
                    <div className="rounded-xl border border-[#8B7CF6]/35 bg-[#8B7CF6]/10 p-3 text-xs text-[#DFDAFF] leading-relaxed">
                      <strong className="text-white">Tip:</strong> If your phone offers a desktop mode (e.g. Samsung DeX) when you plug in, choose screen mirroring instead so LumenMap can take over the external display.
                    </div>
                  </>
                )}

                {guidePlatform === 'ios' && (
                  <ul className="list-disc pl-4 space-y-2 text-xs text-[#D5D0EB] leading-relaxed">
                    <li>
                      On Home, tap <strong className="text-white">Connect Projector → Wired</strong>. Check the adapter your device needs:
                    </li>
                    <li>
                      <strong className="text-white">USB-C iPhone/iPad:</strong> A USB-C → HDMI adapter (or USB-C-to-HDMI cable) for iPhone 15 and later and USB-C iPads. Any adapter that supports video out works.
                    </li>
                    <li>
                      <strong className="text-white">Lightning iPhone/iPad:</strong> Apple&apos;s Lightning Digital AV Adapter, for iPhone 5 through 14 and iPhone SE.
                    </li>
                    <li>
                      Plug the adapter into your device and an HDMI cable into the projector, then switch the projector input to HDMI.
                    </li>
                  </ul>
                )}

                {guidePlatform === 'pc' && (
                  <ul className="list-disc pl-4 space-y-2 text-xs text-[#D5D0EB] leading-relaxed">
                    <li>
                      Connect your computer to the projector with an HDMI or USB-C / DisplayPort-to-HDMI cable.
                    </li>
                    <li>
                      Set your OS display mode to <strong className="text-white">Extend</strong> (<span className="font-mono text-white">Win + P</span> on Windows or Displays → Extended on macOS).
                    </li>
                    <li>
                      Switch the projector input to HDMI and drag or open the projector feed onto the extended screen.
                    </li>
                  </ul>
                )}
              </div>

              {/* 2. Screen Mirroring */}
              <div id="guide-sec-mirror" className="rounded-2xl border border-white/[0.08] bg-[#242136] p-4 space-y-3">
                <h4 className="text-sm font-bold text-white">
                  2. {guidePlatform === 'ios' ? 'AirPlay / Screen mirroring' : 'Screen mirroring (Smart View / Miracast)'}
                </h4>

                {guidePlatform === 'android' && (
                  <ul className="list-disc pl-4 space-y-2 text-xs text-[#D5D0EB] leading-relaxed">
                    <li>
                      Open Quick Settings → <strong className="text-white">Smart View / Screen Mirroring</strong> (the name depends on your phone) → choose your projector or Miracast receiver. LumenMap takes over the mirrored screen with the projector output.
                    </li>
                    <li>
                      If it doesn&apos;t take over, disconnect and reconnect the mirroring, or select the mirroring input on the projector.
                    </li>
                  </ul>
                )}

                {guidePlatform === 'ios' && (
                  <ul className="list-disc pl-4 space-y-2 text-xs text-[#D5D0EB] leading-relaxed">
                    <li>
                      Open Control Center → <strong className="text-white">Screen Mirroring</strong> and choose your AirPlay projector or Apple TV.
                    </li>
                    <li>
                      Use <strong className="text-white">Mirror Blackout</strong> (under &quot;I don&apos;t have a projector&quot;) if you want clean full-screen projection while mirroring.
                    </li>
                  </ul>
                )}

                {guidePlatform === 'pc' && (
                  <ul className="list-disc pl-4 space-y-2 text-xs text-[#D5D0EB] leading-relaxed">
                    <li>
                      Use Windows Cast (<span className="font-mono text-white">Win + K</span>) or macOS AirPlay Display to connect to a Miracast or AirPlay projector, or cast directly from Chrome via <strong className="text-white">Wireless → Cast to Projector Display</strong>.
                    </li>
                  </ul>
                )}
              </div>

              {/* 3. Wireless Sync / Smart Projector */}
              <div id="guide-sec-wireless" className="rounded-2xl border border-white/[0.08] bg-[#242136] p-4 space-y-3">
                <h4 className="text-sm font-bold text-white">
                  3. Wireless Sync (Android TV / Google TV / Browser)
                </h4>
                <p className="text-xs text-[#D5D0EB] leading-relaxed">
                  Open <strong className="text-white">Wireless</strong> in LumenMap and scan the QR code (or open the receiver URL / Room Code) on your smart projector, Android TV browser, or second device on the same Wi-Fi.
                </p>
                <p className="text-xs text-[#D5D0EB] leading-relaxed">
                  Projector without Android TV or Google TV? Plug a laptop, second phone, or Chromecast/streaming stick with a browser into its HDMI port and open the receiver link there.
                </p>
                <button
                  type="button"
                  onClick={() => setCurrentView('wireless')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#8B7CF6] hover:underline"
                >
                  Wireless setup step by step →
                </button>
              </div>

              {/* Check the connection */}
              <div id="guide-sec-check" className="rounded-2xl border border-white/[0.08] bg-[#242136] p-4 space-y-2">
                <h4 className="text-sm font-bold text-white">Check the connection</h4>
                <p className="text-xs text-[#D5D0EB] leading-relaxed">
                  In Mapping and Play, the projector button at the top is unlit when nothing is connected (tap it to connect) and green when the projector is live. With a live connection, tap Disconnect to end the feed.
                </p>
              </div>

              {/* Not connecting? */}
              <div id="guide-sec-troubleshoot" className="rounded-2xl border border-white/[0.08] bg-[#242136] p-4 space-y-2.5">
                <h4 className="text-sm font-bold text-white">Not connecting?</h4>
                <ul className="list-disc pl-4 space-y-2 text-xs text-[#D5D0EB] leading-relaxed">
                  <li>Check the projector is on the right HDMI input.</li>
                  <li>
                    Try another cable/adapter — some &quot;charge only&quot; USB-C cables carry no video, and not every phone supports video out.
                  </li>
                  <li>
                    Wireless Room Sync needs both devices on the same Wi-Fi (or a reachable <span className="font-mono text-white">wss://</span> relay); Miracast doesn&apos;t, but the projector must support it (or use a dongle). Refresh the receiver page and re-scan the QR code if it stalls.
                  </li>
                </ul>
              </div>

              {/* Common questions */}
              <div id="guide-sec-faq" className="rounded-2xl border border-white/[0.08] bg-[#242136] p-4 space-y-3">
                <h4 className="text-sm font-bold text-white">Common questions</h4>

                <div className="space-y-1">
                  <div className="text-xs font-semibold text-white">
                    Which adapter does my phone need?
                  </div>
                  <p className="text-xs text-[#B6B1CC] leading-relaxed">
                    iPhone 15 and later and USB-C Android phones/iPads use a USB-C to HDMI adapter (with DisplayPort Alt Mode on Android). iPhone 14 and earlier (and iPhone SE) use Apple&apos;s Lightning Digital AV Adapter.
                  </p>
                </div>

                <div className="space-y-1">
                  <div className="text-xs font-semibold text-white">
                    The projector only shows the idle LumenMap screen — is that right?
                  </div>
                  <p className="text-xs text-[#B6B1CC] leading-relaxed">
                    Yes. That&apos;s the idle receiver screen and means you&apos;re connected. Open a project in Mapping or Play to send your shapes and visuals.
                  </p>
                </div>

                <div className="space-y-1">
                  <div className="text-xs font-semibold text-white">
                    Is a cable or wireless better?
                  </div>
                  <p className="text-xs text-[#B6B1CC] leading-relaxed">
                    A cable has no lag and the best picture, so it&apos;s best for music-synced shows. Screen mirroring and Wireless Sync are handy when a cable can&apos;t reach the projector.
                  </p>
                </div>
              </div>

              {/* Guide contents collapsible */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#242136] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setGuideContentsOpen((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-[#D5D0EB] hover:bg-white/[0.03]"
                >
                  <span className="flex items-center gap-2">
                    <ChevronRight
                      className={`h-3.5 w-3.5 transition-transform ${guideContentsOpen ? 'rotate-90' : ''}`}
                    />
                    Guide contents
                  </span>
                </button>
                {guideContentsOpen && (
                  <div className="border-t border-white/[0.06] px-4 py-2.5 grid grid-cols-2 gap-1.5 text-xs">
                    {[
                      { id: 'guide-sec-hdmi', label: '1. HDMI Cable' },
                      { id: 'guide-sec-mirror', label: '2. Screen Mirroring' },
                      { id: 'guide-sec-wireless', label: '3. Wireless Sync' },
                      { id: 'guide-sec-check', label: 'Check Connection' },
                      { id: 'guide-sec-troubleshoot', label: 'Not Connecting?' },
                      { id: 'guide-sec-faq', label: 'Common Questions' },
                    ].map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => scrollToGuideSection(item.id)}
                        className="rounded-lg px-2 py-1.5 text-left text-[#9E99B8] hover:bg-white/5 hover:text-white"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setCurrentView(guideReturnView)}
                className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#6855D6] text-xs font-semibold text-white hover:bg-[#5B48C4]"
              >
                Back
              </button>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* VIEW: NO PROJECTOR (Rehearsal / Single-Screen / Desktop) */}
        {/* ======================================================== */}
        {currentView === 'no_projector' && (
          <div className="flex flex-col h-full overflow-hidden">
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] px-5">
              <h2 className="text-base font-bold text-white">No Projector?</h2>
              <button
                type="button"
                onClick={() => setCurrentView('overview')}
                aria-label="Back"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[#9E99B8] hover:bg-white/5 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="rounded-2xl border border-white/[0.08] bg-[#242136] p-4 space-y-3">
                <div className="flex items-center gap-3">
                  <HelpCircle className="h-5 w-5 text-[#8B7CF6]" />
                  <div>
                    <h3 className="text-sm font-bold text-white">Map &amp; test without hardware</h3>
                    <p className="text-xs text-[#9E99B8]">No fake connection indicator will turn green.</p>
                  </div>
                </div>

                <div className="space-y-2.5 text-xs text-[#d5d0eb]">
                  <div className="rounded-xl border border-white/[0.06] bg-[#161424] p-3 space-y-3">
                    <div>
                      <div className="font-semibold text-white">Single-Screen Rehearsal</div>
                      <p className="mt-1 text-[#9E99B8]">
                        Preview the warped pure-black output side-by-side with <strong className="text-white">Split Preview</strong> or full-screen with <strong className="text-white">Mirror Blackout</strong>.
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onStartBlackoutMode();
                          onClose();
                        }}
                        className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#242136] px-3 py-2 text-xs font-semibold text-white hover:border-[#8B7CF6]/60"
                      >
                        <Maximize2 className="h-3.5 w-3.5 text-[#A78BFA]" />
                        Mirror Blackout
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onOpenSecondaryWindow();
                          onClose();
                        }}
                        className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#242136] px-3 py-2 text-xs font-semibold text-white hover:border-[#8B7CF6]/60"
                      >
                        <Monitor className="h-3.5 w-3.5 text-[#8B7CF6]" />
                        Split Preview
                      </button>
                    </div>

                    <div className="space-y-1.5 pt-1">
                      <div className="text-[11px] font-medium text-[#9E99B8]">Split Orientation</div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['auto', 'landscape', 'portrait'] as const).map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => onChangeSecondaryOrientation(opt)}
                            className={`rounded-lg border py-1 text-[11px] font-semibold capitalize ${
                              secondaryOrientation === opt
                                ? 'border-[#8B7CF6] bg-[#6855D6] text-white'
                                : 'border-white/10 bg-[#242136] text-[#9E99B8] hover:text-white'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-medium text-[#9E99B8]">Feed Side</div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(['right', 'left', 'top', 'bottom'] as const).map((pos) => (
                          <button
                            key={pos}
                            type="button"
                            onClick={() => onChangeSecondaryProjectorPosition(pos)}
                            className={`rounded-lg border py-1 text-[11px] font-semibold capitalize ${
                              secondaryProjectorPosition === pos
                                ? 'border-[#8B7CF6] bg-[#6855D6] text-white'
                                : 'border-white/10 bg-[#242136] text-[#9E99B8] hover:text-white'
                            }`}
                          >
                            {pos}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="flex h-11 w-full items-center justify-center rounded-2xl bg-[#6855D6] text-xs font-semibold text-white hover:bg-[#5B48C4]"
              >
                Continue in Editor
              </button>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* VIEW: REAL SCANNABLE QR CODE                             */}
        {/* ======================================================== */}
        {currentView === 'qr' && (
          <div className="flex flex-col h-full overflow-hidden">
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] px-5">
              <h2 className="text-base font-bold text-white">Projector Feed QR Code</h2>
              <button
                type="button"
                onClick={() => setCurrentView('wireless')}
                aria-label="Back"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[#9E99B8] hover:bg-white/5 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-center">
              <p className="text-xs text-[#9E99B8]">
                Scan on your smart projector, phone, or tablet to join room <span className="font-mono text-white">{wsRoomId}</span>.
              </p>

              {hasShareableFeedUrl ? (
                <>
                  <div className="mx-auto flex h-64 w-64 items-center justify-center rounded-2xl border border-white/10 bg-white p-4 shadow-2xl">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt="Scannable QR code for projector feed"
                        className="h-full w-full object-contain"
                      />
                    ) : qrError ? (
                      <p className="text-xs text-rose-600 px-4">{qrError}</p>
                    ) : (
                      <RefreshCw className="h-6 w-6 animate-spin text-slate-500" />
                    )}
                  </div>

                  <div className="rounded-xl border border-white/[0.08] bg-[#161424] p-3 font-mono text-xs text-[#d5d0eb] break-all">
                    {effectiveFeedUrl}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleCopyUrl(effectiveFeedUrl)}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#6855D6] text-xs font-semibold text-white hover:bg-[#5B48C4]"
                  >
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    <span>{copied ? 'Copied URL' : 'Copy Projector Feed URL'}</span>
                  </button>
                </>
              ) : (
                <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-5 text-xs text-amber-200 leading-relaxed">
                  No relay configured yet. Return to Wireless settings and enter a reachable <span className="font-mono text-white">ws://</span> or <span className="font-mono text-white">wss://</span> relay URL to generate a scannable projector QR code.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
