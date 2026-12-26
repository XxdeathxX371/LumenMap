import React, { useEffect, useRef, useState } from 'react';
import { Check, Download, Sparkles, X } from 'lucide-react';

export type GeneratorPatternKind =
  | 'gradient'
  | 'stripes'
  | 'checker'
  | 'dots'
  | 'radial'
  | 'waves'
  | 'grid';

const PATTERN_OPTIONS: Array<{ id: GeneratorPatternKind; label: string }> = [
  { id: 'gradient', label: 'Gradient' },
  { id: 'stripes', label: 'Stripes' },
  { id: 'checker', label: 'Checker' },
  { id: 'dots', label: 'Dots' },
  { id: 'radial', label: 'Burst' },
  { id: 'waves', label: 'Waves' },
  { id: 'grid', label: 'Neon Grid' },
];

const QUICK_PALETTES: Array<{ label: string; a: string; b: string; bg: string }> = [
  { label: 'Cyber', a: '#8B7CF6', b: '#22D3EE', bg: '#0b0916' },
  { label: 'Emerald', a: '#34D399', b: '#0EA5E9', bg: '#071614' },
  { label: 'Sunset', a: '#F43F5E', b: '#F59E0B', bg: '#16080f' },
  { label: 'Mono', a: '#FFFFFF', b: '#94A3B8', bg: '#000000' },
  { label: 'Laser', a: '#22C55E', b: '#D946EF', bg: '#05050a' },
];

function drawPattern(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  kind: GeneratorPatternKind,
  colorA: string,
  colorB: string,
  bgColor: string,
  scale: number,
  angleDeg: number,
  thickness: number,
) {
  ctx.save();
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, w, h);

  const cx = w / 2;
  const cy = h / 2;
  const rad = (angleDeg * Math.PI) / 180;
  const cell = Math.max(12, Math.round(140 / Math.max(0.5, scale)));
  const ratio = Math.max(0.1, Math.min(0.9, thickness / 100));

  if (kind === 'gradient') {
    const dx = Math.cos(rad) * (w * 0.5);
    const dy = Math.sin(rad) * (h * 0.5);
    const grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
    grad.addColorStop(0, bgColor);
    grad.addColorStop(0.5, colorA);
    grad.addColorStop(1, colorB);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (kind === 'stripes') {
    ctx.translate(cx, cy);
    ctx.rotate(rad);
    const diag = Math.hypot(w, h);
    const stripeW = cell * ratio;
    for (let x = -diag, i = 0; x < diag; x += cell, i++) {
      ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
      ctx.fillRect(x, -diag, stripeW, diag * 2);
    }
  } else if (kind === 'checker') {
    ctx.translate(cx, cy);
    ctx.rotate(rad);
    const diag = Math.hypot(w, h);
    let rIdx = 0;
    for (let y = -diag; y < diag; y += cell) {
      let cIdx = 0;
      for (let x = -diag; x < diag; x += cell) {
        if ((rIdx + cIdx) % 2 === 0) {
          ctx.fillStyle = (rIdx + cIdx) % 4 === 0 ? colorA : colorB;
          const pad = (1 - ratio) * cell * 0.35;
          ctx.fillRect(x + pad, y + pad, cell - pad * 2, cell - pad * 2);
        }
        cIdx++;
      }
      rIdx++;
    }
  } else if (kind === 'dots') {
    const radius = cell * 0.42 * ratio;
    let rIdx = 0;
    for (let y = cell * 0.5; y < h + cell; y += cell) {
      const offset = rIdx % 2 === 0 ? 0 : cell * 0.5;
      for (let x = -cell + offset; x < w + cell; x += cell) {
        ctx.fillStyle = (Math.round(x / cell) + rIdx) % 2 === 0 ? colorA : colorB;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      rIdx++;
    }
  } else if (kind === 'radial') {
    const rays = Math.max(4, Math.round(scale * 6));
    const maxR = Math.hypot(w, h);
    ctx.translate(cx, cy);
    ctx.rotate(rad);
    const step = (Math.PI * 2) / rays;
    for (let i = 0; i < rays; i++) {
      ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, maxR, i * step, i * step + step * ratio);
      ctx.closePath();
      ctx.fill();
    }
  } else if (kind === 'waves') {
    const rows = Math.max(3, Math.round(scale * 4));
    ctx.lineCap = 'round';
    for (let r = 0; r < rows; r++) {
      const baseY = ((r + 0.5) / rows) * h;
      const amp = (h / rows) * 0.42;
      const freq = (Math.PI * 2 * Math.max(1, scale * 0.8)) / w;
      const phase = (angleDeg / 45) + r * 0.65;
      ctx.strokeStyle = r % 2 === 0 ? colorA : colorB;
      ctx.lineWidth = Math.max(2, (h / rows) * 0.35 * ratio);
      ctx.beginPath();
      for (let x = 0; x <= w; x += 6) {
        const y = baseY + Math.sin(x * freq + phase) * amp;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (kind === 'grid') {
    ctx.strokeStyle = colorA;
    ctx.shadowColor = colorB;
    ctx.shadowBlur = 12;
    ctx.lineWidth = Math.max(1.5, cell * 0.14 * ratio);
    ctx.beginPath();
    for (let x = 0; x <= w; x += cell) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = 0; y <= h; y += cell) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
  }

  ctx.restore();
}

interface PatternGeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyImage: (dataUrl: string, name: string, file?: File) => void;
  onSaveToLibrary?: (blob: Blob, name: string) => Promise<void>;
}

export const PatternGeneratorModal: React.FC<PatternGeneratorModalProps> = ({
  isOpen,
  onClose,
  onApplyImage,
  onSaveToLibrary,
}) => {
  const [kind, setKind] = useState<GeneratorPatternKind>('gradient');
  const [colorA, setColorA] = useState('#8B7CF6');
  const [colorB, setColorB] = useState('#22D3EE');
  const [bgColor, setBgColor] = useState('#0b0916');
  const [scale, setScale] = useState(2.5);
  const [angle, setAngle] = useState(45);
  const [thickness, setThickness] = useState(55);
  const [saving, setSaving] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawPattern(ctx, canvas.width, canvas.height, kind, colorA, colorB, bgColor, scale, angle, thickness);
  }, [isOpen, kind, colorA, colorB, bgColor, scale, angle, thickness]);

  if (!isOpen) return null;

  const renderFullBlob = (): Promise<{ dataUrl: string; blob: Blob; file: File } | null> =>
    new Promise((resolve) => {
      const off = document.createElement('canvas');
      off.width = 1024;
      off.height = 576;
      const ctx = off.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      drawPattern(ctx, off.width, off.height, kind, colorA, colorB, bgColor, scale, angle, thickness);
      const dataUrl = off.toDataURL('image/png');
      off.toBlob((blob) => {
        if (!blob) {
          resolve(null);
          return;
        }
        const file = new File([blob], `pattern-${kind}-${Date.now()}.png`, { type: 'image/png' });
        resolve({ dataUrl, blob, file });
      }, 'image/png');
    });

  const handleApply = async () => {
    const out = await renderFullBlob();
    if (!out) return;
    onApplyImage(out.dataUrl, `Pattern · ${kind}`, out.file);
    onClose();
  };

  const handleSave = async () => {
    if (!onSaveToLibrary || saving) return;
    setSaving(true);
    try {
      const out = await renderFullBlob();
      if (out) {
        await onSaveToLibrary(out.blob, `Pattern ${kind}`);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Gradient & Pattern Generator"
    >
      <div
        className="lumen-spring-pop flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-[#242136] shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#8B7CF6]" />
            <h2 className="text-sm font-semibold text-white">Pattern Generator</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close pattern generator"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/5 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-5">
          {/* Live Preview */}
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-black shadow-inner">
            <canvas ref={canvasRef} width={640} height={360} className="aspect-[16/9] w-full block" />
          </div>

          {/* Pattern Type Chips */}
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
            {PATTERN_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setKind(opt.id)}
                className={`rounded-xl py-2 text-[10px] font-semibold transition-colors ${
                  kind === opt.id
                    ? 'bg-[#6855D6] text-white'
                    : 'bg-[#161424] text-[#9E99B8] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Quick Palettes */}
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_PALETTES.map((pal) => (
              <button
                key={pal.label}
                type="button"
                onClick={() => {
                  setColorA(pal.a);
                  setColorB(pal.b);
                  setBgColor(pal.bg);
                }}
                className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#161424] px-2.5 py-1 text-[10px] font-medium text-[#F1EFFA] hover:border-[#8B7CF6]"
              >
                <span className="flex">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: pal.a }} />
                  <span className="-ml-1 h-2.5 w-2.5 rounded-full" style={{ backgroundColor: pal.b }} />
                </span>
                {pal.label}
              </button>
            ))}
          </div>

          {/* Colors */}
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { label: 'Color A', value: colorA, set: setColorA },
                { label: 'Color B', value: colorB, set: setColorB },
                { label: 'Base', value: bgColor, set: setBgColor },
              ] as const
            ).map((c) => (
              <label
                key={c.label}
                className="flex items-center justify-between rounded-xl border border-white/10 bg-[#161424] px-2.5 py-2 text-[11px] text-[#9E99B8]"
              >
                <span>{c.label}</span>
                <input
                  type="color"
                  value={c.value}
                  onChange={(e) => c.set(e.target.value)}
                  className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
                />
              </label>
            ))}
          </div>

          {/* Sliders */}
          <div className="space-y-2.5">
            <label className="flex items-center gap-2 text-xs">
              <span className="w-16 text-[11px] text-[#9E99B8]">Scale</span>
              <input
                type="range"
                min={0.6}
                max={6}
                step={0.1}
                value={scale}
                onChange={(e) => setScale(parseFloat(e.target.value))}
                className="studio-slider flex-1"
              />
              <span className="w-10 text-right font-mono text-[10px] text-white">{scale.toFixed(1)}×</span>
            </label>
            <label className="flex items-center gap-2 text-xs">
              <span className="w-16 text-[11px] text-[#9E99B8]">Angle</span>
              <input
                type="range"
                min={0}
                max={360}
                step={5}
                value={angle}
                onChange={(e) => setAngle(parseFloat(e.target.value))}
                className="studio-slider flex-1"
              />
              <span className="w-10 text-right font-mono text-[10px] text-white">{Math.round(angle)}°</span>
            </label>
            <label className="flex items-center gap-2 text-xs">
              <span className="w-16 text-[11px] text-[#9E99B8]">Width</span>
              <input
                type="range"
                min={12}
                max={92}
                step={2}
                value={thickness}
                onChange={(e) => setThickness(parseFloat(e.target.value))}
                className="studio-slider studio-slider-emerald flex-1"
              />
              <span className="w-10 text-right font-mono text-[10px] text-white">{Math.round(thickness)}%</span>
            </label>
          </div>
        </div>

        <div className="flex items-center gap-2 border-t border-white/[0.08] px-5 py-3.5">
          {onSaveToLibrary && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#161424] px-3.5 text-xs font-semibold text-white hover:border-[#34D399]/70 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-[#34D399]" />
              {saving ? 'Saving…' : 'Save'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleApply()}
            className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#6855D6] px-4 text-xs font-semibold text-white hover:bg-[#5B48C4]"
          >
            <Check className="h-4 w-4" />
            Apply to Shape
          </button>
        </div>
      </div>
    </div>
  );
};
