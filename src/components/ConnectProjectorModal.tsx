import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import {
  Cable,
  Cast,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  HelpCircle,
  Maximize2,
  Monitor,
  QrCode,
  Radio,
  RefreshCw,
  Search,
  Smartphone,
  Tv,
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
  wirelessScanSupported?: boolean;
  audioSyncActive?: boolean;
  videoSyncActive?: boolean;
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
  wirelessScanSupported = true,
  audioSyncActive = false,
  videoSyncActive = false,
}) => {
  const [currentView, setCurrentView] = useState<ConnectModalView>(initialView);
  const [guidePlatform, setGuidePlatform] = useState<'android' | 'ios' | 'pc'>('android');
  const [copied, setCopied] = useState(false);
  const [copiedDeviceNote, setCopiedDeviceNote] = useState<string | null>(null);
  const [cablesExpanded, setCablesExpanded] = useState(false);
  const [advancedRelayOpen, setAdvancedRelayOpen] = useState(false);
  const [detectingScreens, setDetectingScreens] = useState(false);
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
    if (isOpen && (wsStatus === 'error' || wsReconnectInfo?.attempting || (isNativeApk && !wsServerUrl))) {
      setAdvancedRelayOpen(true);
    }
  }, [isOpen, isNativeApk, wsReconnectInfo?.attempting, wsServerUrl, wsStatus]);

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

  const effectiveFeedUrl = (() => {
    if (selectedHost === 'current') return projectorFeedUrl;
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
      !(isNativeApk && !relayConfigured),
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

  const secondaryScreens = detectedScreens.filter((s) => !s.isPrimary);

  const handleCopyUrl = (urlToCopy: string) => {
    onCopyProjectorUrl(urlToCopy);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDetect = async () => {
    setDetectingScreens(true);
    try {
      await onDetectScreens();
    } finally {
      setDetectingScreens(false);
    }
  };

  const handleWsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConnectWsRelay(serverInput.trim(), roomInput.trim());
  };

  const lanIpChanged = Boolean(qrLanSnapshot && currentLanSig && qrLanSnapshot !== currentLanSig);

  const renderStatusDot = (active: boolean) => (
    <span
      className={`h-2.5 w-2.5 rounded-full transition-colors ${
        active ? 'bg-[#34D399] ring-2 ring-[#34D399]/40' : 'bg-[#948FB0]'
      }`}
      aria-hidden="true"
    />
  );

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-sm touch-manipulation"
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
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#161424] text-[#F1EFFA] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ======================================================== */}
        {/* VIEW: WIRED (USB-C to HDMI / Multi-Screen)               */}
        {/* ======================================================== */}
        {currentView === 'wired' && (
          <div className="flex flex-col h-full overflow-hidden">
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] px-4">
              <button
                type="button"
                onClick={() => setCurrentView('overview')}
                aria-label="Back to overview"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-[#9E99B8] touch-manipulation transition-colors hover:bg-white/5 hover:text-white active:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
              <div className="flex items-center gap-2">
                {renderStatusDot(wiredConnected)}
                <span className={`text-xs font-semibold ${wiredConnected ? 'text-[#34D399]' : 'text-white'}`}>
                  {wiredConnected ? 'Wired Feed Live' : 'Wired Setup'}
                </span>
              </div>
              <div className="w-9" />
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div>
                <h2 className="text-lg font-bold text-white tracking-tight">
                  Connect via HDMI / USB-C Cable
                </h2>
                <p className="mt-0.5 text-xs text-[#9E99B8]">
                  Uses real OS extended displays or Android dual-screen presentation. Status turns green only when a live receiver responds.
                </p>
              </div>

              {/* Native Android Dual-Screen Display Status (when running inside Capacitor APK with Kotlin bridge) */}
              {nativeDualScreenAvailable && (
                <div
                  className={`rounded-2xl border p-4 space-y-1.5 ${
                    nativeDisplay?.connected
                      ? 'border-[#34D399]/50 bg-[#34D399]/10'
                      : 'border-white/[0.08] bg-[#242136]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <Smartphone className={`h-4 w-4 ${nativeDisplay?.connected ? 'text-[#34D399]' : 'text-[#9E99B8]'}`} />
                    <span className={nativeDisplay?.connected ? 'text-[#34D399]' : 'text-white'}>
                      {nativeDisplay?.connected
                        ? `HDMI Projector Attached: ${nativeDisplay.name || 'External Display'}`
                        : 'Android Dual-Screen Ready — Waiting for USB-C HDMI Cable'}
                    </span>
                  </div>
                  {nativeDisplay?.connected && nativeDisplay.width && nativeDisplay.height && (
                    <p className="text-[11px] text-[#d5d0eb] tabular-nums">
                      Native output resolution: {nativeDisplay.width} × {nativeDisplay.height}
                    </p>
                  )}
                </div>
              )}

              {/* Step 1: Detect Real OS Screens */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#242136] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Monitor className="h-4 w-4 text-[#9E99B8]" />
                    <span className="text-sm font-semibold text-white">Connected OS Displays</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleDetect}
                    disabled={!screenDetectionSupported || detectingScreens}
                    className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#161424] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:border-[#8B7CF6]/70 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3 w-3 ${detectingScreens ? 'animate-spin' : ''}`} />
                    {screenDetectionSupported ? 'Detect Displays' : 'Not Supported'}
                  </button>
                </div>

                {screenDetailsError && (
                  <div className="flex items-start justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 text-[11px] text-amber-200 leading-relaxed">
                    <span>{screenDetailsError}</span>
                    {onDismissScreenDetailsError && (
                      <button
                        type="button"
                        onClick={onDismissScreenDetailsError}
                        aria-label="Dismiss display permission notice"
                        className="shrink-0 rounded-md p-1 hover:bg-white/10"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {detectedScreens.length === 0 ? (
                  <p className="text-xs text-[#9E99B8] leading-relaxed">
                    {screenDetectionSupported
                      ? 'Plug in your HDMI projector as an extended display, then click Detect Displays to grant screen placement access.'
                      : 'Multi-screen detection is unavailable in this mobile WebView/browser. Connect via USB-C HDMI, OS Screen Cast, or open a Room Code relay link below.'}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {detectedScreens.map((scr) => (
                      <div
                        key={scr.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#161424] px-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-white">
                            {scr.label}
                          </div>
                          <div className="text-[11px] text-[#9E99B8] tabular-nums">
                            {scr.width} × {scr.height} · {scr.isPrimary ? 'Primary screen' : 'Extended / Projector'}
                          </div>
                        </div>
                        {!scr.isPrimary && (
                          <button
                            type="button"
                            onClick={() => {
                              onLaunchProjectorWindow?.(scr);
                              onClose();
                            }}
                            className="shrink-0 rounded-lg bg-[#6855D6] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#5B48C4]"
                          >
                            Send Feed
                          </button>
                        )}
                      </div>
                    ))}
                    {secondaryScreens.length === 0 && (
                      <p className="text-[11px] text-amber-300">
                        Only 1 display detected. Set Windows (Win+P → Extend) or macOS Displays to Extend mode for an HDMI projector.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Cable guide */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#242136] p-4 space-y-2.5">
                <div className="flex items-start gap-3">
                  <Cable className="mt-0.5 h-4 w-4 shrink-0 text-[#9E99B8]" />
                  <p className="text-xs text-[#d5d0eb] leading-relaxed">
                    Connect USB-C (DisplayPort Alt Mode) on Android or HDMI on PC/Mac to your projector, then switch the projector input to HDMI.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCablesExpanded(!cablesExpanded)}
                  className="flex items-center gap-1.5 text-xs font-semibold text-[#8B7CF6] hover:underline"
                >
                  <span>Explore compatible cables</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${cablesExpanded ? 'rotate-180' : ''}`}
                  />
                </button>
                {cablesExpanded && (
                  <ul className="list-disc pl-4 space-y-1 rounded-xl border border-white/[0.06] bg-[#161424] p-3 text-xs text-[#9E99B8]">
                    <li><strong className="text-white">Android:</strong> USB-C to HDMI 4K60 cable with DisplayPort Alt Mode (Galaxy S, Pixel 8+, Motorola Ready For).</li>
                    <li><strong className="text-white">PD Hub:</strong> USB-C hub with HDMI + Power Delivery keeps your phone charged during live sets.</li>
                    <li><strong className="text-white">Apple:</strong> USB-C Digital AV Multiport Adapter or Lightning Digital AV Adapter.</li>
                    <li><strong className="text-white">PC / Mac:</strong> Standard HDMI 2.0/2.1 or DisplayPort-to-HDMI cable.</li>
                  </ul>
                )}
              </div>

              {/* Launch Actions */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    if (isEmbeddedPreview) {
                      setShowIframeNotice(true);
                      return;
                    }
                    onLaunchProjectorWindow?.();
                    onClose();
                  }}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#6855D6] text-sm font-semibold text-white transition-colors hover:bg-[#5B48C4]"
                >
                  <ExternalLink className="h-4 w-4" />
                  Open Projector Window (?projector=1)
                </button>

                {showIframeNotice && isEmbeddedPreview ? (
                  <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 space-y-2 text-[11px] text-amber-200 leading-relaxed">
                    <p>
                      Browser popups inside the embedded preview cannot open a second display window. Open the standalone app URL in its own tab (or run locally / via APK) to launch the live projector window.
                    </p>
                    {hasShareableFeedUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          onCopyProjectorUrl(effectiveFeedUrl);
                          setCopied(true);
                          window.setTimeout(() => setCopied(false), 1800);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/40 bg-[#161424] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:border-[#8B7CF6]"
                      >
                        {copied ? <Check className="h-3.5 w-3.5 text-[#34D399]" /> : <Copy className="h-3.5 w-3.5" />}
                        {copied ? 'Feed URL Copied' : 'Copy Feed URL'}
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-center text-[#9E99B8]">
                    Opens a synchronized projector receiver displaying room status until live frames arrive.
                  </p>
                )}
              </div>

              {/* Local Single-Screen Preview / Mirror Tools */}
              <div className="space-y-2.5 border-t border-white/[0.08] pt-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
                    Single-Screen & Preview Modes
                  </div>
                  <span className="text-[10px] font-medium text-[#9E99B8]">
                    Manual / Local
                  </span>
                </div>
                <p className="text-[11px] text-[#9E99B8] leading-snug">
                  Available anytime for HDMI mirror cables and layout rehearsal — never marks the projector connected.
                </p>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onStartBlackoutMode();
                      onClose();
                    }}
                    className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#242136] px-3 py-2.5 text-xs font-semibold text-white hover:border-[#8B7CF6]/60"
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
                    className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#242136] px-3 py-2.5 text-xs font-semibold text-white hover:border-[#8B7CF6]/60"
                  >
                    <Monitor className="h-3.5 w-3.5 text-[#8B7CF6]" />
                    Split Preview
                  </button>
                </div>

                <div className="space-y-2.5">
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-[#9E99B8]">Split Orientation</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['auto', 'landscape', 'portrait'] as const).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => onChangeSecondaryOrientation(opt)}
                          className={`min-h-[38px] rounded-lg border py-1.5 text-xs font-semibold capitalize ${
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
                          className={`min-h-[40px] rounded-lg border py-1.5 text-xs font-semibold capitalize ${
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

              <button
                type="button"
                onClick={onDisconnectProjector}
                disabled={!wiredConnected}
                className="w-full min-h-[44px] rounded-xl border border-rose-500/40 bg-rose-500/10 py-2.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:border-white/10 disabled:bg-[#242136]/60 disabled:text-[#948FB0]"
              >
                {wiredConnected ? 'Disconnect Live Projector Feed' : 'Disconnect (No Wired Feed Connected)'}
              </button>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setCurrentView('guide')}
                  className="text-xs font-medium text-[#9E99B8] hover:text-white"
                >
                  Connection Guide
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentView('wireless')}
                  className="text-xs font-medium text-[#8B7CF6] hover:underline"
                >
                  Switch to Wireless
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
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] px-5">
              <button
                type="button"
                onClick={() => setCurrentView('overview')}
                aria-label="Back to overview"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[#9E99B8] transition-colors hover:bg-white/5 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>

              <div className="flex items-center gap-2 text-xs font-semibold">
                {renderStatusDot(wirelessConnected)}
                <span className={wirelessConnected ? 'text-[#34D399]' : 'text-[#9E99B8]'}>
                  {wirelessConnected ? 'Receiver Connected' : 'No Wireless Receiver'}
                </span>
              </div>

              <div className="w-9" />
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div>
                <h2 className="text-lg font-bold text-white tracking-tight">
                  Wireless Projector Sync
                </h2>
                <p className="mt-0.5 text-xs text-[#9E99B8]">
                  Stream live scene updates through the real WebSocket relay server or cast natively to Android TV / Google TV.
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

                <p className="text-xs text-[#9E99B8] leading-relaxed">
                  {wirelessScanSupported
                    ? 'Scans real nearby displays via local Wi-Fi SSDP/DIAL & mDNS (when running locally) and native Android discovery on the APK. No simulated devices.'
                    : 'Local mDNS/SSDP scanning is unavailable in this mobile WebView/APK without the native discovery bridge. Use OS Screen Cast, USB-C HDMI, or Room Code relay below.'}
                </p>

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={!wirelessScanSupported && wirelessScan.status !== 'scanning'}
                    onClick={wirelessScan.status === 'scanning' ? onCancelWirelessScan : onScanWirelessProjectors}
                    className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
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
                      className="min-h-11 shrink-0 whitespace-nowrap rounded-xl border border-white/15 bg-[#161424] px-3 text-[11px] font-semibold text-[#d5d0eb] hover:border-[#8B7CF6]/70"
                    >
                      Cast Settings
                    </button>
                  )}
                </div>

                {wirelessScan.message && (
                  <p
                    className={`rounded-lg border px-3 py-2 text-[11px] leading-relaxed ${
                      wirelessScan.status === 'error'
                        ? 'border-rose-500/35 bg-rose-500/10 text-rose-300'
                        : wirelessScan.localNetworkReachable === false
                          ? 'border-amber-400/30 bg-amber-500/10 text-amber-200'
                          : wirelessScan.devices.length > 0
                            ? 'border-[#34D399]/35 bg-[#34D399]/10 text-[#6EE7B7]'
                            : 'border-white/[0.08] bg-[#161424] text-[#9E99B8]'
                    }`}
                  >
                    {wirelessScan.message}
                  </p>
                )}

                {wirelessScan.devices.length > 0 && (
                  <div className="space-y-2">
                    {wirelessScan.devices.map((dev: DiscoveredWirelessDevice) => (
                      <div
                        key={dev.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#161424] px-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-white">
                            {dev.name}
                          </div>
                          <div className="text-[11px] text-[#9E99B8] tabular-nums truncate">
                            {dev.protocolLabel}
                            {dev.reachableHint ? ` · ${dev.reachableHint}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (dev.source === 'native_android' && nativeWirelessScanAvailable && !dev.address) {
                              onOpenNativeDisplaySettings();
                              return;
                            }
                            if (presentationSupported && dev.protocolLabel.toLowerCase().includes('cast')) {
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
                          className="shrink-0 min-h-[36px] rounded-lg border border-white/15 bg-[#242136] px-3 py-1.5 text-[11px] font-semibold text-white hover:border-[#8B7CF6]"
                        >
                          {presentationSupported && dev.protocolLabel.toLowerCase().includes('cast')
                            ? 'Cast'
                            : dev.source === 'native_android' && !dev.address
                              ? 'Open Picker'
                              : 'Copy IP'}
                        </button>
                      </div>
                    ))}
                    {copiedDeviceNote && (
                      <p className="rounded-lg border border-[#8B7CF6]/35 bg-[#8B7CF6]/10 px-3 py-2 text-[11px] text-[#e0dcff] leading-relaxed">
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

                {lanAddresses.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-[#9E99B8]">Address:</span>
                    <button
                      type="button"
                      onClick={() => setSelectedHost('current')}
                      className={`min-h-[34px] rounded-lg border px-2.5 py-1 font-mono ${
                        selectedHost === 'current'
                          ? 'border-[#8B7CF6] bg-[#6855D6] text-white'
                          : 'border-white/10 bg-[#161424] text-[#9E99B8] hover:text-white'
                      }`}
                    >
                      Current Host
                    </button>
                    {lanAddresses.map((ip) => (
                      <button
                        key={ip}
                        type="button"
                        onClick={() => setSelectedHost(ip)}
                        className={`min-h-[34px] rounded-lg border px-2.5 py-1 font-mono ${
                          selectedHost === ip
                            ? 'border-[#8B7CF6] bg-[#6855D6] text-white'
                            : 'border-white/10 bg-[#161424] text-[#9E99B8] hover:text-white'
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
                        className="flex-1 bg-transparent font-mono text-[11px] text-[#d5d0eb] focus:outline-none truncate"
                      />
                      <button
                        type="button"
                        onClick={() => handleCopyUrl(effectiveFeedUrl)}
                        className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg bg-[#242136] px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10"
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
                          <p className="text-[11px] text-[#9E99B8] leading-relaxed">
                            Scan with a phone, tablet, or smart projector on the same Wi-Fi to join room <span className="font-mono text-white">{wsRoomId}</span>.
                          </p>
                        </div>
                      </button>
                    )}
                    {qrError && <p className="text-[11px] text-rose-300">{qrError}</p>}
                  </>
                ) : (
                  <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2.5 text-[11px] text-amber-200 leading-relaxed">
                    <span className="font-semibold text-white">No relay configured.</span>{' '}
                    {isNativeApk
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
                              ? 'text-rose-400'
                              : 'text-[#948FB0]'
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
                              : wsStatus === 'error'
                                ? 'Offline'
                                : 'Offline'}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 text-[#9E99B8] transition-transform ${
                        advancedRelayOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                </button>

                {advancedRelayOpen && (
                  <form onSubmit={handleWsSubmit} className="space-y-3 border-t border-white/[0.06] p-4">
                    {wsError && (
                      <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300">
                        {wsError}
                      </div>
                    )}

                    <div className="space-y-2">
                      <div>
                        <label htmlFor="ws-server-url" className="block text-[11px] text-[#9E99B8] mb-1">
                          Relay WebSocket URL (LAN ws:// or tunnel wss://)
                        </label>
                        <input
                          id="ws-server-url"
                          type="text"
                          value={serverInput}
                          onChange={(e) => setServerInput(e.target.value)}
                          placeholder="ws://<lan-ip>:8080/ws/projector or wss://<tunnel>/ws/projector"
                          className={`w-full rounded-lg border bg-[#161424] px-3 py-2.5 font-mono text-xs text-white placeholder-[#948FB0] focus:outline-none ${
                            relayInputValid
                              ? 'border-white/10 focus:border-[#8B7CF6]'
                              : 'border-rose-500/60 focus:border-rose-400'
                          }`}
                        />
                        <p className="mt-1 text-[10px] leading-relaxed text-[#948FB0]">
                          Run <span className="font-mono text-[#d5d0eb]">node server/relay.js</span> on your PC for LAN <span className="font-mono">ws://</span>, or paste a <span className="font-mono">wss://</span> tunnel URL.
                        </p>
                        {!relayInputValid && (
                          <p className="mt-1 text-[10px] text-rose-300">
                            URL must start with ws:// or wss://.
                          </p>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <div className="flex-1">
                          <label htmlFor="ws-room-id" className="block text-[11px] text-[#9E99B8] mb-1">
                            Room Code (4–32 chars)
                          </label>
                          <input
                            id="ws-room-id"
                            type="text"
                            value={roomInput}
                            onChange={(e) => setRoomInput(e.target.value)}
                            className="w-full rounded-lg border border-white/10 bg-[#161424] px-3 py-2.5 font-mono text-xs text-white focus:border-[#8B7CF6] focus:outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={onRegenerateRoomId}
                          className="mt-5 min-h-[40px] shrink-0 rounded-lg border border-white/10 bg-[#161424] px-3 py-2 text-[11px] font-semibold text-[#9E99B8] hover:text-white"
                          title="Generate new room code"
                        >
                          New Code
                        </button>
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="submit"
                        className="min-h-[42px] flex-1 rounded-xl bg-[#6855D6] py-2 text-xs font-semibold text-white hover:bg-[#5B48C4]"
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
                          className="min-h-[42px] rounded-xl border border-white/10 bg-[#161424] px-4 py-2 text-xs font-semibold text-[#9E99B8] hover:text-white"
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
                  onClick={() => setCurrentView('guide')}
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
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] px-5">
              <div className="flex items-center gap-2.5">
                <div
                  className={`flex h-8 w-8 items-center justify-center rounded-full border-2 transition-colors ${
                    projectorConnected ? 'border-[#34D399]/60' : 'border-[#948FB0]/60'
                  }`}
                >
                  {renderStatusDot(projectorConnected)}
                </div>
                <h2 className="text-base font-bold text-white tracking-tight">
                  Connect Your Projector
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[#9E99B8] transition-colors hover:bg-white/5 hover:text-white"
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
                    <div className="text-xs text-[#948FB0]">
                      {wiredConnected ? 'Live HDMI / window feed active' : 'HDMI or USB-C DisplayPort Alt Mode'}
                    </div>
                  </div>
                </div>
                <ChevronRight className={`h-5 w-5 ${wiredConnected ? 'text-[#34D399]' : 'text-[#948FB0]'}`} />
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
                        : 'bg-white/5 border border-white/5 text-[#9E99B8]'
                    }`}
                  >
                    <Wifi className="h-6 w-6" />
                  </div>
                  <div>
                    <div className="text-base font-bold text-white">Wireless</div>
                    <div className="text-xs text-[#948FB0]">
                      {wirelessConnected ? 'Live cast / WebSocket receiver active' : 'WebSocket relay, QR link, or Cast'}
                    </div>
                  </div>
                </div>
                <ChevronRight className={`h-5 w-5 ${wirelessConnected ? 'text-[#34D399]' : 'text-[#948FB0]'}`} />
              </button>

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
                  I don't have a projector
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* VIEW: CONNECTION GUIDE                                   */}
        {/* ======================================================== */}
        {currentView === 'guide' && (
          <div className="flex flex-col h-full overflow-hidden">
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] px-5">
              <h2 className="text-base font-bold text-white">Connection Guide</h2>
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
              <h3 className="text-lg font-bold text-white tracking-tight">
                Connect to a Real Physical Projector
              </h3>

              <div className="flex rounded-xl bg-[#242136] p-1 border border-white/[0.08]">
                {(['android', 'ios', 'pc'] as const).map((plat) => (
                  <button
                    key={plat}
                    type="button"
                    onClick={() => setGuidePlatform(plat)}
                    className={`flex-1 rounded-lg py-2 text-xs font-semibold transition-colors ${
                      guidePlatform === plat
                        ? 'bg-[#6855D6] text-white'
                        : 'text-[#9E99B8] hover:text-white'
                    }`}
                  >
                    {plat === 'android' ? 'Android' : plat === 'ios' ? 'iPhone / iPad' : 'PC / Mac'}
                  </button>
                ))}
              </div>

              <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#242136] p-4 text-xs text-[#d5d0eb] leading-relaxed">
                {guidePlatform === 'android' && (
                  <ul className="list-disc pl-4 space-y-2">
                    <li>Plug a USB-C to HDMI (DisplayPort Alt Mode) adapter into your Android phone/tablet and projector.</li>
                    <li>For true dual-screen output (controls on phone, clean feed on projector), copy the provided <span className="font-mono text-white">android-native/*.kt</span> files into your Capacitor Android project before building the APK.</li>
                    <li>Without the native Kotlin files, use <strong>Mirror Blackout</strong> for single-screen USB-C mirroring.</li>
                  </ul>
                )}
                {guidePlatform === 'ios' && (
                  <ul className="list-disc pl-4 space-y-2">
                    <li>Use the USB-C Digital AV Adapter (iPhone 15+/USB-C iPad) or Lightning Digital AV Adapter.</li>
                    <li>Switch the projector input to HDMI and launch <strong>Mirror Blackout</strong> or open the QR feed URL via Safari on a smart projector.</li>
                  </ul>
                )}
                {guidePlatform === 'pc' && (
                  <ul className="list-disc pl-4 space-y-2">
                    <li>Plug your projector into HDMI/DisplayPort and set OS display mode to <strong>Extend</strong> (<span className="font-mono text-white">Win + P</span> on Windows).</li>
                    <li>Open <strong>Wired → Detect Displays</strong>, then click <strong>Send Feed</strong> on the projector screen.</li>
                    <li>For Wi-Fi smart projectors on the same LAN, open <strong>Wireless</strong>, pick your LAN IP, and scan the QR code from the projector browser.</li>
                  </ul>
                )}
              </div>

              <button
                type="button"
                onClick={() => setCurrentView('overview')}
                className="flex h-11 w-full items-center justify-center rounded-2xl bg-[#6855D6] text-xs font-semibold text-white hover:bg-[#5B48C4]"
              >
                Back to Connection Options
              </button>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* VIEW: NO PROJECTOR                                       */}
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
                    <h3 className="text-sm font-bold text-white">Map & test without hardware</h3>
                    <p className="text-xs text-[#9E99B8]">No fake connection indicator will turn green.</p>
                  </div>
                </div>
                <div className="space-y-2 text-xs text-[#d5d0eb]">
                  <div className="rounded-xl border border-white/[0.06] bg-[#161424] p-3">
                    <div className="font-semibold text-white">1. Split Preview Mode</div>
                    <p className="mt-1 text-[#9E99B8]">
                      Preview the warped pure-black output right beside the editor.
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/[0.06] bg-[#161424] p-3">
                    <div className="font-semibold text-white">2. Any TV or Second Browser Tab</div>
                    <p className="mt-1 text-[#9E99B8]">
                      Open <span className="font-mono text-white">?projector=1</span> on a second monitor, TV, or phone to test real live sync over BroadcastChannel or WebSocket.
                    </p>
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
