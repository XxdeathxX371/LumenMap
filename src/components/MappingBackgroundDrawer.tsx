import React, { useRef, useState } from 'react';
import {
  Camera,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Image as ImageIcon,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  SwitchCamera,
  Upload,
  X,
} from 'lucide-react';
import { BackgroundSettings, CameraFacingMode } from '../types/studio';

interface MappingBackgroundDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  background: BackgroundSettings;
  cameraActive: boolean;
  cameraError: string | null;
  cameraFacingMode: CameraFacingMode;
  onChangeCameraFacingMode: (mode: CameraFacingMode) => void;
  onUpdateBackground: (patch: Partial<BackgroundSettings>) => void;
  onStartCamera: (overrideFacing?: CameraFacingMode) => void;
  onStopCamera: () => void;
  onFreezeCamera: () => void;
  onResumeCamera: () => void;
}

export const MappingBackgroundDrawer: React.FC<MappingBackgroundDrawerProps> = ({
  isOpen,
  onClose,
  background,
  cameraActive,
  cameraError,
  cameraFacingMode,
  onChangeCameraFacingMode,
  onUpdateBackground,
  onStartCamera,
  onStopCamera,
  onFreezeCamera,
  onResumeCamera,
}) => {
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [drawerHeightPct, setDrawerHeightPct] = useState(42); // 16..58 vh
  const dragRef = useRef<{ startY: number; startH: number } | null>(null);

  if (!isOpen) return null;

  const bgSize = background.zoom ?? 1;
  const panX = background.panX ?? 0;
  const panY = background.panY ?? 0;
  const fitMode = background.fitMode ?? 'cover';

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    dragRef.current = { startY: e.clientY, startH: drawerHeightPct };
    const onMove = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      const dy = dragRef.current.startY - ev.clientY;
      const vhDelta = (dy / Math.max(window.innerHeight, 400)) * 100;
      setDrawerHeightPct(Math.max(16, Math.min(58, Math.round(dragRef.current.startH + vhDelta))));
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handlePhotoUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onStopCamera();
        onUpdateBackground({
          source: 'photo',
          photoDataUrl: reader.result,
          editorOnlyVisible: true,
          isCameraFrozen: false,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleResetTransform = () => {
    onUpdateBackground({
      zoom: 1,
      panX: 0,
      panY: 0,
      flipX: false,
      flipY: false,
      fitMode: 'cover',
      opacity: 0.85,
    });
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      style={{ maxHeight: `${drawerHeightPct}vh` }}
      className="pb-safe pointer-events-auto absolute inset-x-0 bottom-0 z-[55] flex flex-col rounded-t-3xl border-t border-white/15 bg-[#1a172a]/96 shadow-2xl backdrop-blur-md transition-[max-height] duration-150 ease-out"
    >
      {/* Drag Handle + Header + Panel Height Slider */}
      <div
        onPointerDown={handleDragStart}
        className="flex shrink-0 cursor-ns-resize touch-none flex-col items-center px-4 pt-2 pb-2"
      >
        <div className="mb-2 h-1.5 w-12 rounded-full bg-white/25" />
        <div className="flex w-full items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#8B7CF6]/20 text-[#8B7CF6]">
              <Camera className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-xs font-semibold text-white">Mapping Background</h3>
              <p className="text-[10px] text-[#9E99B8]">Editor guide only — hidden on projector</p>
            </div>
          </div>

          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="flex items-center gap-1.5"
          >
            {/* Panel Open / Height Slider */}
            <label
              className="hidden items-center gap-1.5 rounded-xl border border-white/10 bg-[#242136] px-2 py-1 sm:flex"
              title="Adjust Mapping Background panel height"
            >
              <Maximize2 className="h-3 w-3 text-[#9E99B8]" />
              <input
                type="range"
                min={16}
                max={58}
                step={1}
                value={drawerHeightPct}
                onChange={(e) => setDrawerHeightPct(Number(e.target.value))}
                aria-label="Mapping background panel size"
                className="w-16 accent-[#8B7CF6]"
              />
            </label>

            <button
              type="button"
              onClick={() =>
                onUpdateBackground({ editorOnlyVisible: !background.editorOnlyVisible })
              }
              title={background.editorOnlyVisible ? 'Hide background' : 'Show background'}
              className={`flex h-8 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-medium transition-colors ${
                background.editorOnlyVisible && background.source !== 'none'
                  ? 'border-[#34D399]/50 bg-[#34D399]/15 text-[#34D399]'
                  : 'border-white/10 bg-[#242136] text-[#9E99B8]'
              }`}
            >
              {background.editorOnlyVisible ? (
                <Eye className="h-3.5 w-3.5" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" />
              )}
              <span>{background.editorOnlyVisible ? 'On' : 'Off'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close mapping background controls"
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/[0.08] text-white hover:bg-white/15"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-4">
        {/* Panel Height Slider (mobile friendly row) */}
        <label className="flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-[#242136]/80 px-3 py-2 text-xs sm:hidden">
          <Maximize2 className="h-3.5 w-3.5 shrink-0 text-[#9E99B8]" />
          <span className="w-20 shrink-0 text-[11px] font-medium text-[#d5d0eb]">Panel Size</span>
          <input
            type="range"
            min={16}
            max={58}
            step={1}
            value={drawerHeightPct}
            onChange={(e) => setDrawerHeightPct(Number(e.target.value))}
            aria-label="Mapping background panel size"
            className="studio-slider flex-1"
          />
          <span className="w-9 text-right font-mono text-[11px] text-white">{drawerHeightPct}%</span>
        </label>

        {/* Primary Background Size & Opacity Sliders */}
        <div className="space-y-2.5 rounded-2xl border border-white/[0.08] bg-[#242136] p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-white">Background Size & Blend</span>
            <button
              type="button"
              onClick={handleResetTransform}
              className="flex items-center gap-1 text-[11px] font-medium text-[#34D399] hover:underline"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          </div>

          <label className="flex items-center gap-2.5 text-xs">
            <span className="w-16 shrink-0 text-[11px] font-medium text-[#d5d0eb]">Size</span>
            <input
              type="range"
              min={0.25}
              max={3.0}
              step={0.01}
              value={bgSize}
              onChange={(e) => onUpdateBackground({ zoom: parseFloat(e.target.value) })}
              aria-label="Mapping background size"
              className="studio-slider flex-1"
            />
            <span className="w-12 text-right font-mono text-[11px] font-semibold tabular-nums text-white">
              {Math.round(bgSize * 100)}%
            </span>
          </label>

          <label className="flex items-center gap-2.5 text-xs">
            <span className="w-16 shrink-0 text-[11px] font-medium text-[#d5d0eb]">Opacity</span>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.02}
              value={background.opacity}
              onChange={(e) => onUpdateBackground({ opacity: parseFloat(e.target.value) })}
              aria-label="Mapping background opacity"
              className="studio-slider studio-slider-emerald flex-1"
            />
            <span className="w-12 text-right font-mono text-[11px] font-semibold tabular-nums text-white">
              {Math.round(background.opacity * 100)}%
            </span>
          </label>

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <label className="flex items-center gap-2 text-xs">
              <span className="w-8 shrink-0 text-[11px] text-[#9E99B8]">Pos X</span>
              <input
                type="range"
                min={-0.6}
                max={0.6}
                step={0.01}
                value={panX}
                onChange={(e) => onUpdateBackground({ panX: parseFloat(e.target.value) })}
                className="studio-slider flex-1"
              />
            </label>
            <label className="flex items-center gap-2 text-xs">
              <span className="w-8 shrink-0 text-[11px] text-[#9E99B8]">Pos Y</span>
              <input
                type="range"
                min={-0.6}
                max={0.6}
                step={0.01}
                value={panY}
                onChange={(e) => onUpdateBackground({ panY: parseFloat(e.target.value) })}
                className="studio-slider flex-1"
              />
            </label>
          </div>
        </div>

        {/* Source Picker: Camera / Upload Photo / Reference Wall / Clear */}
        <input
          ref={photoInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handlePhotoUpload(file);
            e.target.value = '';
          }}
        />

        <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#242136] px-2.5 py-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#d5d0eb]">
            <SwitchCamera className="h-3.5 w-3.5 text-[#34D399]" />
            <span>Camera Lens</span>
          </div>
          <div className="flex rounded-lg border border-white/10 bg-[#161424] p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => onChangeCameraFacingMode('environment')}
              className={`rounded-md px-3 py-1 transition-colors ${
                cameraFacingMode === 'environment'
                  ? 'bg-[#34D399] text-[#11101b]'
                  : 'text-[#9E99B8] hover:text-white'
              }`}
            >
              Rear
            </button>
            <button
              type="button"
              onClick={() => onChangeCameraFacingMode('user')}
              className={`rounded-md px-3 py-1 transition-colors ${
                cameraFacingMode === 'user'
                  ? 'bg-[#34D399] text-[#11101b]'
                  : 'text-[#9E99B8] hover:text-white'
              }`}
            >
              Front
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {!cameraActive ? (
            <button
              type="button"
              onClick={() => onStartCamera(cameraFacingMode)}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#242136] px-2.5 py-2.5 text-xs font-medium text-white hover:border-[#34D399]/60"
            >
              <Camera className="h-3.5 w-3.5 text-[#34D399]" />
              Live Camera
            </button>
          ) : (
            <button
              type="button"
              onClick={onStopCamera}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-400/50 bg-rose-500/15 px-2.5 py-2.5 text-xs font-medium text-rose-200"
            >
              <Camera className="h-3.5 w-3.5" />
              Stop Cam
            </button>
          )}

          <button
            type="button"
            onClick={() => photoInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#242136] px-2.5 py-2.5 text-xs font-medium text-white hover:border-[#8B7CF6]/60"
          >
            <Upload className="h-3.5 w-3.5 text-[#8B7CF6]" />
            Load Photo
          </button>

          <button
            type="button"
            onClick={() => {
              onStopCamera();
              onUpdateBackground({
                source: 'sample',
                editorOnlyVisible: true,
                isCameraFrozen: false,
              });
            }}
            className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2.5 text-xs font-medium ${
              background.source === 'sample'
                ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                : 'border-white/10 bg-[#242136] text-[#d5d0eb]'
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" />
            Sample Wall
          </button>

          <button
            type="button"
            onClick={() => {
              onStopCamera();
              onUpdateBackground({
                source: 'none',
                editorOnlyVisible: false,
                isCameraFrozen: false,
              });
            }}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#242136] px-2.5 py-2.5 text-xs font-medium text-[#9E99B8] hover:text-white"
          >
            Clear
          </button>
        </div>

        {cameraActive && (
          <button
            type="button"
            onClick={background.isCameraFrozen ? onResumeCamera : onFreezeCamera}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#34D399]/50 bg-[#34D399]/15 px-3 py-2 text-xs font-medium text-[#34D399]"
          >
            {background.isCameraFrozen ? (
              <>
                <Play className="h-3.5 w-3.5" />
                Resume Live Feed
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5" />
                Freeze Frame as Reference
              </>
            )}
          </button>
        )}

        {cameraError && (
          <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
            {cameraError}
          </p>
        )}

        {/* Framing: Cover / Fit + Flip H / Flip V */}
        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => onUpdateBackground({ fitMode: 'cover' })}
            className={`rounded-xl border py-2 text-[11px] font-medium ${
              fitMode === 'cover'
                ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                : 'border-white/10 bg-[#242136] text-[#9E99B8]'
            }`}
          >
            Fill / Cover
          </button>
          <button
            type="button"
            onClick={() => onUpdateBackground({ fitMode: 'contain' })}
            className={`rounded-xl border py-2 text-[11px] font-medium ${
              fitMode === 'contain'
                ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                : 'border-white/10 bg-[#242136] text-[#9E99B8]'
            }`}
          >
            Fit Whole
          </button>
          <button
            type="button"
            onClick={() => onUpdateBackground({ flipX: !background.flipX })}
            className={`flex items-center justify-center gap-1 rounded-xl border py-2 text-[11px] font-medium ${
              background.flipX
                ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                : 'border-white/10 bg-[#242136] text-[#9E99B8]'
            }`}
          >
            <FlipHorizontal2 className="h-3.5 w-3.5" />
            Flip H
          </button>
          <button
            type="button"
            onClick={() => onUpdateBackground({ flipY: !background.flipY })}
            className={`flex items-center justify-center gap-1 rounded-xl border py-2 text-[11px] font-medium ${
              background.flipY
                ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                : 'border-white/10 bg-[#242136] text-[#9E99B8]'
            }`}
          >
            <FlipVertical2 className="h-3.5 w-3.5" />
            Flip V
          </button>
        </div>
      </div>
    </div>
  );
};
