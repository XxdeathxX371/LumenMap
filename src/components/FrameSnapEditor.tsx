import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Pause,
  Play,
  X,
} from 'lucide-react';
import {
  DecodedGifTimeline,
  decodeGifTimelineFromBlob,
  findGifFrameAtTime,
  formatTimeSec,
} from '../utils/frameSnapper';

interface FrameSnapEditorProps {
  title: string;
  kind: 'gif' | 'video';
  blob: Blob;
  fileName: string;
  onUseSnappedImage: (objectUrl: string, fileName: string, file: File) => void;
  onSaveSnappedToLibrary?: (file: File, title: string, blob: Blob) => Promise<void>;
  onCancel: () => void;
}

export const FrameSnapEditor: React.FC<FrameSnapEditorProps> = ({
  title,
  kind,
  blob,
  fileName,
  onUseSnappedImage,
  onSaveSnappedToLibrary,
  onCancel,
}) => {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoBlobUrl = useMemo(() => (kind === 'video' ? URL.createObjectURL(blob) : ''), [blob, kind]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [gifTimeline, setGifTimeline] = useState<DecodedGifTimeline | null>(null);
  const [durationSec, setDurationSec] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [dimensions, setDimensions] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [snapping, setSnapping] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (videoBlobUrl) {
        URL.revokeObjectURL(videoBlobUrl);
      }
    };
  }, [videoBlobUrl]);

  // Decode GIF frames on mount when kind === 'gif'
  useEffect(() => {
    if (kind !== 'gif') return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    decodeGifTimelineFromBlob(blob)
      .then((tl) => {
        if (cancelled) return;
        setGifTimeline(tl);
        setDurationSec(tl.totalDurationSec);
        setDimensions({ w: tl.width, h: tl.height });
        setCurrentTime(0);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : 'Could not decode GIF frames.');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [blob, kind]);

  const gifThumbs = useMemo(() => {
    if (!gifTimeline || gifTimeline.frames.length === 0) return [];
    const total = gifTimeline.frames.length;
    const count = Math.min(7, total);
    const out: Array<{ idx: number; timeSec: number; dataUrl: string }> = [];
    for (let i = 0; i < count; i++) {
      const idx = count === 1 ? 0 : Math.round((i / (count - 1)) * (total - 1));
      const frame = gifTimeline.frames[idx];
      if (!frame) continue;
      const thumbC = document.createElement('canvas');
      thumbC.width = 96;
      thumbC.height = 56;
      const tctx = thumbC.getContext('2d');
      if (tctx) {
        tctx.drawImage(frame.canvas, 0, 0, thumbC.width, thumbC.height);
        out.push({ idx, timeSec: frame.timeSec, dataUrl: thumbC.toDataURL('image/jpeg', 0.75) });
      }
    }
    return out;
  }, [gifTimeline]);

  // Draw active GIF frame onto preview canvas
  useEffect(() => {
    if (kind !== 'gif' || !gifTimeline || gifTimeline.frames.length === 0) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const { frame } = findGifFrameAtTime(gifTimeline, currentTime);
    if (!frame) return;
    if (canvas.width !== gifTimeline.width || canvas.height !== gifTimeline.height) {
      canvas.width = gifTimeline.width;
      canvas.height = gifTimeline.height;
    }
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(frame.canvas, 0, 0);
    }
  }, [currentTime, gifTimeline, kind]);

  // GIF playback loop
  useEffect(() => {
    if (kind !== 'gif' || !isPlaying || !gifTimeline || gifTimeline.totalDurationSec <= 0) return;
    let raf = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      setCurrentTime((prev) => {
        const next = prev + dt;
        return next >= gifTimeline.totalDurationSec ? 0 : next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [gifTimeline, isPlaying, kind]);

  const drawVideoFrameToCanvas = useCallback(() => {
    const vid = videoRef.current;
    const canvas = previewCanvasRef.current;
    if (!vid || !canvas || vid.videoWidth <= 0 || vid.videoHeight <= 0) return;
    if (canvas.width !== vid.videoWidth || canvas.height !== vid.videoHeight) {
      canvas.width = vid.videoWidth;
      canvas.height = vid.videoHeight;
    }
    const ctx = canvas.getContext('2d');
    ctx?.drawImage(vid, 0, 0, canvas.width, canvas.height);
  }, []);

  useEffect(() => {
    if (kind === 'video' && !loading && !loadError) {
      drawVideoFrameToCanvas();
    }
  }, [drawVideoFrameToCanvas, kind, loadError, loading]);

  // Keep preview canvas updated smoothly while video is playing
  useEffect(() => {
    if (kind !== 'video' || !isPlaying) return;
    let raf = 0;
    const tick = () => {
      const vid = videoRef.current;
      if (vid) {
        setCurrentTime(vid.currentTime || 0);
        drawVideoFrameToCanvas();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [drawVideoFrameToCanvas, isPlaying, kind]);

  const seekToTime = (nextSec: number) => {
    const maxD = Math.max(0.05, durationSec);
    const clamped = Math.max(0, Math.min(maxD, nextSec));
    setCurrentTime(clamped);
    if (kind === 'video' && videoRef.current) {
      try {
        videoRef.current.currentTime = clamped;
      } catch {
        // ignore seek before ready
      }
    }
  };

  const stepFrame = (dir: -1 | 1) => {
    setIsPlaying(false);
    if (kind === 'video' && videoRef.current) {
      videoRef.current.pause();
    }
    if (kind === 'gif' && gifTimeline && gifTimeline.frames.length > 0) {
      const { frameIndex } = findGifFrameAtTime(gifTimeline, currentTime);
      const nextIdx = Math.max(0, Math.min(gifTimeline.frames.length - 1, frameIndex + dir));
      const target = gifTimeline.frames[nextIdx];
      if (target) setCurrentTime(target.timeSec);
      return;
    }
    seekToTime(currentTime + dir * 0.1);
  };

  const togglePlayback = () => {
    if (kind === 'video' && videoRef.current) {
      const vid = videoRef.current;
      if (isPlaying) {
        vid.pause();
        setIsPlaying(false);
      } else {
        if (vid.currentTime >= Math.max(0, (vid.duration || durationSec) - 0.05)) {
          vid.currentTime = 0;
        }
        void vid.play();
        setIsPlaying(true);
      }
      return;
    }
    setIsPlaying((v) => !v);
  };

  const captureCurrentPng = async (): Promise<{ blob: Blob; file: File; name: string }> => {
    const exportCanvas = document.createElement('canvas');
    if (kind === 'gif' && gifTimeline && gifTimeline.frames.length > 0) {
      const { frame } = findGifFrameAtTime(gifTimeline, currentTime);
      exportCanvas.width = gifTimeline.width;
      exportCanvas.height = gifTimeline.height;
      exportCanvas.getContext('2d')?.drawImage(frame.canvas, 0, 0);
    } else if (kind === 'video' && videoRef.current && videoRef.current.videoWidth > 0) {
      const vid = videoRef.current;
      exportCanvas.width = vid.videoWidth;
      exportCanvas.height = vid.videoHeight;
      exportCanvas.getContext('2d')?.drawImage(vid, 0, 0, exportCanvas.width, exportCanvas.height);
    } else if (previewCanvasRef.current) {
      exportCanvas.width = previewCanvasRef.current.width;
      exportCanvas.height = previewCanvasRef.current.height;
      exportCanvas.getContext('2d')?.drawImage(previewCanvasRef.current, 0, 0);
    }

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      exportCanvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Could not capture frame image.'))),
        'image/png',
      );
    });
    const baseStem =
      (fileName || title || 'snapped_frame')
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .slice(0, 36) || 'snapped_frame';
    const stamp = currentTime.toFixed(1).replace('.', 'p');
    const outName = `${baseStem}_${stamp}s.png`;
    const file = new File([pngBlob], outName, { type: 'image/png' });
    return { blob: pngBlob, file, name: outName };
  };

  const handleConfirmSnap = async (saveOnly: boolean) => {
    if (snapping || loading || loadError) return;
    setIsPlaying(false);
    if (kind === 'video' && videoRef.current) {
      videoRef.current.pause();
    }
    setSnapping(true);
    try {
      const { blob: pngBlob, file, name } = await captureCurrentPng();
      if (saveOnly && onSaveSnappedToLibrary) {
        await onSaveSnappedToLibrary(file, `${title} (${formatTimeSec(currentTime)})`, pngBlob);
        setSavedNotice(`Saved "${name}" to Visuals.`);
      } else {
        const objectUrl = URL.createObjectURL(pngBlob);
        onUseSnappedImage(objectUrl, name, file);
      }
    } catch {
      setLoadError('Could not snap that frame. Try another moment.');
    } finally {
      setSnapping(false);
    }
  };

  const currentGifIdx = useMemo(() => {
    if (!gifTimeline) return 0;
    return findGifFrameAtTime(gifTimeline, currentTime).frameIndex;
  }, [currentTime, gifTimeline]);

  return (
    <div
      className="fixed inset-0 z-[80] flex flex-col justify-end bg-black/75 backdrop-blur-xs sm:items-center sm:justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Snap frame as image"
      onClick={onCancel}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-white/15 bg-[#161424] text-[#F1EFFA] shadow-2xl sm:rounded-3xl"
      >
        {/* Header */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] px-4 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={onCancel}
              aria-label="Back to search results"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-white hover:bg-white/12"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-white">Snap Frame as Image</h3>
              <p className="truncate text-[11px] text-[#9E99B8]">{title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close frame editor"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#9E99B8] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Hidden video source for video frame capture */}
        {kind === 'video' && (
          <video
            ref={videoRef}
            src={videoBlobUrl}
            muted
            playsInline
            loop
            preload="auto"
            className="hidden"
            onLoadedMetadata={(e) => {
              const vid = e.currentTarget;
              const d = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 1;
              setDurationSec(d);
              setDimensions({ w: vid.videoWidth, h: vid.videoHeight });
              try {
                vid.currentTime = Math.min(0.05, d * 0.1);
              } catch {
                // ignore
              }
            }}
            onLoadedData={() => {
              setLoading(false);
              drawVideoFrameToCanvas();
            }}
            onSeeked={() => {
              drawVideoFrameToCanvas();
            }}
            onError={() => {
              setLoading(false);
              setLoadError('Could not load this video for frame capture.');
            }}
          />
        )}

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {savedNotice && (
            <div className="rounded-xl border border-[#34D399]/40 bg-[#34D399]/10 px-3 py-2 text-xs text-[#d4fceb]">
              {savedNotice}
            </div>
          )}

          {/* Live Frame Preview Stage */}
          <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-black">
            <canvas
              ref={previewCanvasRef}
              className={loading || loadError ? 'hidden' : 'h-full w-full object-contain'}
            />
            {loading && (
              <div className="flex flex-col items-center gap-2 text-xs text-[#9E99B8]">
                <Loader2 className="h-6 w-6 animate-spin text-[#8B7CF6]" />
                <span>Preparing {kind === 'gif' ? 'GIF frames' : 'video timeline'}...</span>
              </div>
            )}
            {loadError && !loading && (
              <div className="p-4 text-center text-xs text-rose-300">{loadError}</div>
            )}

            {!loading && !loadError && dimensions.w > 0 && (
              <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-lg bg-black/75 px-2 py-1 font-mono text-[10px] text-[#d5d0eb]">
                {dimensions.w}×{dimensions.h}
              </span>
            )}
            {!loading && !loadError && (
              <span className="pointer-events-none absolute right-2.5 top-2.5 rounded-lg bg-black/75 px-2 py-1 font-mono text-[11px] font-semibold tabular-nums text-[#34D399]">
                {formatTimeSec(currentTime)} / {formatTimeSec(durationSec)}
              </span>
            )}
          </div>

          {/* Scrubber & Step Controls */}
          {!loading && !loadError && (
            <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#242136] p-3.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#d5d0eb]">
                  {kind === 'gif' && gifTimeline
                    ? `Frame ${currentGifIdx + 1} of ${gifTimeline.frames.length}`
                    : 'Choose Duration Point'}
                </span>
                <span className="font-mono text-[11px] tabular-nums text-white">
                  {formatTimeSec(currentTime)}
                </span>
              </div>

              <input
                type="range"
                min={0}
                max={Math.max(0.1, durationSec)}
                step={0.01}
                value={Math.min(currentTime, Math.max(0.1, durationSec))}
                aria-label="Scrub duration to pick image frame"
                onChange={(e) => {
                  setIsPlaying(false);
                  if (kind === 'video' && videoRef.current) {
                    videoRef.current.pause();
                  }
                  seekToTime(parseFloat(e.target.value));
                }}
                className="studio-slider w-full"
              />

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => stepFrame(-1)}
                  className="flex h-9 items-center gap-1 rounded-xl border border-white/10 bg-[#161424] px-3 text-xs font-medium text-white hover:border-[#8B7CF6]"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>{kind === 'gif' ? 'Prev' : '-0.1s'}</span>
                </button>

                <button
                  type="button"
                  onClick={togglePlayback}
                  className="flex h-9 items-center gap-1.5 rounded-xl bg-[#6855D6] px-4 text-xs font-semibold text-white hover:bg-[#5B48C4]"
                >
                  {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span>{isPlaying ? 'Pause' : 'Play'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => stepFrame(1)}
                  className="flex h-9 items-center gap-1 rounded-xl border border-white/10 bg-[#161424] px-3 text-xs font-medium text-white hover:border-[#8B7CF6]"
                >
                  <span>{kind === 'gif' ? 'Next' : '+0.1s'}</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {/* Quick-jump filmstrip for GIFs */}
              {gifThumbs.length > 1 && (
                <div className="grid grid-cols-7 gap-1 pt-1">
                  {gifThumbs.map((th) => {
                    const active = Math.abs(th.timeSec - currentTime) < 0.08;
                    return (
                      <button
                        key={th.idx}
                        type="button"
                        onClick={() => {
                          setIsPlaying(false);
                          seekToTime(th.timeSec);
                        }}
                        className={`overflow-hidden rounded-lg border transition-all ${
                          active
                            ? 'border-[#34D399] ring-1 ring-[#34D399]'
                            : 'border-white/10 opacity-80 hover:opacity-100'
                        }`}
                      >
                        <img src={th.dataUrl} alt="" className="aspect-video w-full object-cover" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-white/[0.08] bg-[#14111d] px-4 py-3 sm:px-5">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[40px] rounded-xl border border-white/10 bg-[#242136] px-4 text-xs font-semibold text-[#d5d0eb] hover:text-white"
          >
            Cancel
          </button>
          {onSaveSnappedToLibrary && (
            <button
              type="button"
              disabled={loading || Boolean(loadError) || snapping}
              onClick={() => void handleConfirmSnap(true)}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#34D399]/40 bg-[#34D399]/10 px-3.5 text-xs font-semibold text-[#34D399] hover:bg-[#34D399]/20 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Save to Visuals</span>
            </button>
          )}
          <button
            type="button"
            disabled={loading || Boolean(loadError) || snapping}
            onClick={() => void handleConfirmSnap(false)}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#6855D6] px-4 text-xs font-semibold text-white hover:bg-[#5B48C4] disabled:opacity-50"
          >
            {snapping ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
            <span>Snap &amp; Use Image</span>
          </button>
        </footer>
      </div>
    </div>
  );
};
