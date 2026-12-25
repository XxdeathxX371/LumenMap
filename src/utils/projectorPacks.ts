import { encodeFramesToGifBlob } from './gifEncoder';

export type ProjectorPackCategory =
  | 'All Packs'
  | 'Laser & Neon'
  | 'Architecture'
  | 'Stage VJ'
  | 'Ambient';

export const PROJECTOR_PACK_CATEGORIES: ProjectorPackCategory[] = [
  'All Packs',
  'Laser & Neon',
  'Architecture',
  'Stage VJ',
  'Ambient',
];

export interface ProjectorLoopPackItem {
  id: string;
  name: string;
  pack: Exclude<ProjectorPackCategory, 'All Packs'>;
  subtitle: string;
  accent: string;
  drawFrame: (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => void;
}

const TAU = Math.PI * 2;

export const PROJECTOR_LOOP_PACKS: ProjectorLoopPackItem[] = [
  // ---- Laser & Neon ----
  {
    id: 'pack_laser_rings',
    name: 'Laser Pulse Rings',
    pack: 'Laser & Neon',
    subtitle: 'Concentric beam rings',
    accent: '#22D3EE',
    drawFrame: (ctx, w, h, t) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      const maxR = Math.hypot(cx, cy) * 0.95;
      for (let i = 0; i < 6; i++) {
        const p = (t + i / 6) % 1;
        const r = p * maxR;
        const alpha = Math.sin(p * Math.PI);
        ctx.strokeStyle = i % 2 === 0 ? `rgba(34,211,238,${alpha})` : `rgba(139,124,246,${alpha})`;
        ctx.lineWidth = Math.max(2, w * 0.015 * (1 - p * 0.5));
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, TAU);
        ctx.stroke();
      }
    },
  },
  {
    id: 'pack_sacred_mandala',
    name: 'Sacred Mandala',
    pack: 'Laser & Neon',
    subtitle: 'Rotating projection geometry',
    accent: '#8B7CF6',
    drawFrame: (ctx, w, h, t) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      const r = Math.min(w, h) * 0.42;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * TAU);
      for (let layer = 0; layer < 3; layer++) {
        const sides = 6;
        const lr = r * (0.45 + layer * 0.25);
        ctx.rotate((layer % 2 === 0 ? 1 : -1) * t * TAU * 0.5);
        ctx.strokeStyle = layer === 0 ? '#34D399' : layer === 1 ? '#8B7CF6' : '#22D3EE';
        ctx.lineWidth = Math.max(1.5, w * 0.011);
        ctx.beginPath();
        for (let i = 0; i <= sides; i++) {
          const a = (i / sides) * TAU;
          const px = Math.cos(a) * lr;
          const py = Math.sin(a) * lr;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.restore();
    },
  },
  {
    id: 'pack_laser_crossbeams',
    name: 'Laser Crossbeams',
    pack: 'Laser & Neon',
    subtitle: 'Sweeping stage beams',
    accent: '#34D399',
    drawFrame: (ctx, w, h, t) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const sweep = Math.sin(t * TAU);
      const rays = 8;
      ctx.lineWidth = Math.max(2, w * 0.012);
      for (let i = 0; i < rays; i++) {
        const frac = i / (rays - 1);
        const topX = frac * w;
        const botX = w - frac * w + sweep * w * 0.22;
        ctx.strokeStyle = i % 2 === 0 ? '#34D399' : '#22D3EE';
        ctx.beginPath();
        ctx.moveTo(topX, 0);
        ctx.lineTo(botX, h);
        ctx.stroke();
      }
    },
  },
  {
    id: 'pack_cyber_target',
    name: 'Cyber Horizon Grid',
    pack: 'Laser & Neon',
    subtitle: 'Perspective floor laser grid',
    accent: '#EC4899',
    drawFrame: (ctx, w, h, t) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const hy = h * 0.42;
      ctx.strokeStyle = '#EC4899';
      ctx.lineWidth = Math.max(1.5, w * 0.009);
      for (let i = -5; i <= 5; i++) {
        ctx.beginPath();
        ctx.moveTo(w / 2 + i * w * 0.04, hy);
        ctx.lineTo(w / 2 + i * w * 0.24, h);
        ctx.stroke();
      }
      for (let r = 0; r < 6; r++) {
        const p = (r / 6 + t) % 1;
        const y = hy + p * p * (h - hy);
        ctx.strokeStyle = `rgba(34,211,238,${0.35 + p * 0.65})`;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    },
  },

  // ---- Architecture ----
  {
    id: 'pack_window_trace',
    name: 'Window Edge Trace',
    pack: 'Architecture',
    subtitle: 'Traveling neon perimeter',
    accent: '#34D399',
    drawFrame: (ctx, w, h, t) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const pad = Math.min(w, h) * 0.08;
      const rw = w - pad * 2;
      const rh = h - pad * 2;
      ctx.strokeStyle = 'rgba(139,124,246,0.28)';
      ctx.lineWidth = Math.max(2, w * 0.015);
      ctx.strokeRect(pad, pad, rw, rh);

      const perim = 2 * (rw + rh);
      const segLen = perim * 0.28;
      const start = t * perim;
      const pointAt = (d: number): [number, number] => {
        const s = ((d % perim) + perim) % perim;
        if (s < rw) return [pad + s, pad];
        if (s < rw + rh) return [pad + rw, pad + (s - rw)];
        if (s < 2 * rw + rh) return [pad + rw - (s - rw - rh), pad + rh];
        return [pad, pad + rh - (s - 2 * rw - rh)];
      };
      ctx.strokeStyle = '#34D399';
      ctx.lineWidth = Math.max(3, w * 0.022);
      ctx.beginPath();
      const steps = 28;
      for (let i = 0; i <= steps; i++) {
        const [x, y] = pointAt(start + (i / steps) * segLen);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    },
  },
  {
    id: 'pack_arch_portal',
    name: 'Archway Portal',
    pack: 'Architecture',
    subtitle: 'Glowing doorway tunnel',
    accent: '#A855F7',
    drawFrame: (ctx, w, h, t) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 5; i++) {
        const p = (t + i / 5) % 1;
        const sc = 0.2 + p * 0.78;
        const bw = w * sc;
        const bh = h * sc;
        const x = (w - bw) / 2;
        const y = (h - bh) / 2;
        ctx.strokeStyle = i % 2 === 0 ? `rgba(168,85,247,${1 - p * 0.4})` : `rgba(56,189,248,${1 - p * 0.4})`;
        ctx.lineWidth = Math.max(2, w * 0.012);
        ctx.beginPath();
        ctx.moveTo(x, y + bh);
        ctx.lineTo(x, y + bw * 0.35);
        ctx.arc(w / 2, y + bw * 0.35, bw / 2, Math.PI, 0);
        ctx.lineTo(x + bw, y + bh);
        ctx.stroke();
      }
    },
  },
  {
    id: 'pack_rain_streaks',
    name: 'Neon Rain Streaks',
    pack: 'Architecture',
    subtitle: 'Vertical facade cascade',
    accent: '#38BDF8',
    drawFrame: (ctx, w, h, t) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const cols = 14;
      ctx.lineWidth = Math.max(2, w * 0.01);
      for (let i = 0; i < cols; i++) {
        const x = ((i + 0.5) / cols) * w;
        const offset = (i * 0.37) % 1;
        const y = ((t * 2 + offset) % 1.3 - 0.3) * h;
        const len = h * 0.28;
        const grad = ctx.createLinearGradient(x, y, x, y + len);
        grad.addColorStop(0, 'rgba(56,189,248,0)');
        grad.addColorStop(1, i % 3 === 0 ? '#34D399' : '#38BDF8');
        ctx.strokeStyle = grad;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + len);
        ctx.stroke();
      }
    },
  },
  {
    id: 'pack_strobe_corners',
    name: 'Strobe Brackets',
    pack: 'Architecture',
    subtitle: 'Sharp architectural corners',
    accent: '#F59E0B',
    drawFrame: (ctx, w, h, t) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const pulse = 0.5 + 0.5 * Math.sin(t * TAU * 2);
      const pad = Math.min(w, h) * (0.08 + pulse * 0.06);
      const arm = Math.min(w, h) * 0.22;
      ctx.strokeStyle = pulse > 0.5 ? '#F59E0B' : '#FFFFFF';
      ctx.lineWidth = Math.max(3, w * 0.02);
      const corners: Array<[number, number, number, number]> = [
        [pad, pad, 1, 1],
        [w - pad, pad, -1, 1],
        [w - pad, h - pad, -1, -1],
        [pad, h - pad, 1, -1],
      ];
      for (const [cx, cy, dx, dy] of corners) {
        ctx.beginPath();
        ctx.moveTo(cx + dx * arm, cy);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx, cy + dy * arm);
        ctx.stroke();
      }
    },
  },

  // ---- Stage VJ ----
  {
    id: 'pack_prism_tunnel',
    name: 'Prism Tunnel',
    pack: 'Stage VJ',
    subtitle: 'Spinning diamond vortex',
    accent: '#8B7CF6',
    drawFrame: (ctx, w, h, t) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      for (let i = 0; i < 6; i++) {
        const p = (t + i / 6) % 1;
        const r = p * Math.min(w, h) * 0.6;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(t * TAU + i * 0.35);
        ctx.strokeStyle = i % 2 === 0 ? '#8B7CF6' : '#EC4899';
        ctx.lineWidth = Math.max(2, w * 0.014);
        ctx.strokeRect(-r / 2, -r / 2, r, r);
        ctx.restore();
      }
    },
  },
  {
    id: 'pack_audio_bars',
    name: 'Stage Spectrum Bars',
    pack: 'Stage VJ',
    subtitle: 'Neon equalizer pulse',
    accent: '#34D399',
    drawFrame: (ctx, w, h, t) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const count = 12;
      const gap = w * 0.025;
      const bw = (w - gap * (count + 1)) / count;
      for (let i = 0; i < count; i++) {
        const phase = t * TAU + i * 0.7;
        const amp = 0.2 + 0.68 * (0.5 + 0.5 * Math.sin(phase) * Math.cos(t * TAU + i * 0.3));
        const bh = amp * h * 0.85;
        const x = gap + i * (bw + gap);
        const y = (h - bh) / 2;
        ctx.fillStyle = i % 2 === 0 ? '#34D399' : '#22D3EE';
        ctx.fillRect(x, y, bw, bh);
      }
    },
  },
  {
    id: 'pack_hex_matrix',
    name: 'Hexagon Matrix',
    pack: 'Stage VJ',
    subtitle: 'Rippling honeycomb cells',
    accent: '#22D3EE',
    drawFrame: (ctx, w, h, t) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const r = Math.min(w, h) * 0.11;
      const cols = 6;
      const rows = 4;
      ctx.lineWidth = Math.max(1.5, w * 0.009);
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const cx = ((col + (row % 2) * 0.5 + 0.4) / cols) * w;
          const cy = ((row + 0.5) / rows) * h;
          const wave = 0.5 + 0.5 * Math.sin(t * TAU + col * 0.8 + row * 0.9);
          ctx.strokeStyle = `rgba(34,211,238,${0.25 + wave * 0.75})`;
          ctx.beginPath();
          for (let k = 0; k <= 6; k++) {
            const a = (k / 6) * TAU + Math.PI / 6;
            const px = cx + Math.cos(a) * r * (0.65 + wave * 0.25);
            const py = cy + Math.sin(a) * r * (0.65 + wave * 0.25);
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
      }
    },
  },
  {
    id: 'pack_radar_sweep',
    name: 'Radar Scan',
    pack: 'Stage VJ',
    subtitle: 'Sweeping sonar beam',
    accent: '#34D399',
    drawFrame: (ctx, w, h, t) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      const maxR = Math.min(w, h) * 0.44;
      ctx.strokeStyle = 'rgba(52,211,153,0.35)';
      ctx.lineWidth = Math.max(1.5, w * 0.008);
      for (let i = 1; i <= 3; i++) {
        ctx.beginPath();
        ctx.arc(cx, cy, (maxR * i) / 3, 0, TAU);
        ctx.stroke();
      }
      const ang = t * TAU;
      for (let k = 0; k < 10; k++) {
        const a = ang - k * 0.08;
        ctx.strokeStyle = `rgba(52,211,153,${(1 - k / 10) * 0.9})`;
        ctx.lineWidth = Math.max(2, w * 0.015);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * maxR, cy + Math.sin(a) * maxR);
        ctx.stroke();
      }
    },
  },

  // ---- Ambient ----
  {
    id: 'pack_starfield_warp',
    name: 'Starfield Warp',
    pack: 'Ambient',
    subtitle: 'Deep space hyperspace',
    accent: '#F1EFFA',
    drawFrame: (ctx, w, h, t) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      const stars = 32;
      for (let i = 0; i < stars; i++) {
        const angle = (i * 2.39996) % TAU;
        const p = (t + (i % 10) / 10) % 1;
        const r1 = p * p * Math.hypot(cx, cy);
        const r2 = Math.min(1, p + 0.08) ** 2 * Math.hypot(cx, cy);
        ctx.strokeStyle = i % 4 === 0 ? '#22D3EE' : '#FFFFFF';
        ctx.lineWidth = Math.max(1.5, p * w * 0.012);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
        ctx.lineTo(cx + Math.cos(angle) * r2, cy + Math.sin(angle) * r2);
        ctx.stroke();
      }
    },
  },
  {
    id: 'pack_aurora_ribbon',
    name: 'Aurora Ribbon',
    pack: 'Ambient',
    subtitle: 'Flowing northern light wave',
    accent: '#34D399',
    drawFrame: (ctx, w, h, t) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const waves = 4;
      for (let wi = 0; wi < waves; wi++) {
        ctx.strokeStyle = wi % 2 === 0 ? '#34D399' : '#8B7CF6';
        ctx.lineWidth = Math.max(2, w * 0.014);
        ctx.beginPath();
        for (let x = 0; x <= w; x += 6) {
          const nx = x / w;
          const y =
            h * 0.5 +
            Math.sin(nx * TAU * 1.5 + t * TAU + wi * 0.7) * h * 0.22 +
            Math.cos(nx * TAU - t * TAU) * h * 0.08;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    },
  },
  {
    id: 'pack_holo_diamond',
    name: 'Holo Diamond Pulse',
    pack: 'Ambient',
    subtitle: 'Minimalist glowing prism',
    accent: '#22D3EE',
    drawFrame: (ctx, w, h, t) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      for (let i = 0; i < 4; i++) {
        const s = 0.35 + ((t + i / 4) % 1) * 0.55;
        const rx = (w * s) / 2;
        const ry = (h * s) / 2;
        ctx.strokeStyle = i % 2 === 0 ? '#22D3EE' : '#A855F7';
        ctx.lineWidth = Math.max(2, w * 0.014);
        ctx.beginPath();
        ctx.moveTo(cx, cy - ry);
        ctx.lineTo(cx + rx, cy);
        ctx.lineTo(cx, cy + ry);
        ctx.lineTo(cx - rx, cy);
        ctx.closePath();
        ctx.stroke();
      }
    },
  },
  {
    id: 'pack_particle_orbit',
    name: 'Orbiting Particles',
    pack: 'Ambient',
    subtitle: 'Bioluminescent swarm',
    accent: '#EC4899',
    drawFrame: (ctx, w, h, t) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      const n = 18;
      for (let i = 0; i < n; i++) {
        const a = t * TAU + (i / n) * TAU;
        const rad = Math.min(w, h) * (0.18 + 0.24 * Math.sin(t * TAU * 2 + i));
        const px = cx + Math.cos(a) * rad;
        const py = cy + Math.sin(a * 1.0) * rad * 0.72;
        ctx.fillStyle = i % 3 === 0 ? '#34D399' : i % 3 === 1 ? '#8B7CF6' : '#EC4899';
        ctx.beginPath();
        ctx.arc(px, py, Math.max(3, w * 0.022), 0, TAU);
        ctx.fill();
      }
    },
  },
];

export function renderPackItemToGifBlob(
  item: ProjectorLoopPackItem,
  width = 320,
  height = 180,
  frameCount = 24,
  delayCs = 5,
): Blob {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Canvas 2D unavailable');
  }
  const frames: ImageData[] = [];
  for (let i = 0; i < frameCount; i++) {
    item.drawFrame(ctx, width, height, i / frameCount);
    frames.push(ctx.getImageData(0, 0, width, height));
  }
  return encodeFramesToGifBlob(frames, width, height, delayCs);
}

// ---------- Online Projection Loops Search (Internet Archive CORS-open + Direct URL Downloader) ----------

export interface OnlineProjectorMediaItem {
  id: string;
  title: string;
  sourceLabel: string;
  kind: 'gif' | 'video' | 'image';
  previewUrl: string;
  downloadUrl: string;
  fileName: string;
  sizeBytes?: number;
}

export const ONLINE_PROJECTOR_TOPICS = [
  { id: 'vj', label: 'VJ Loops', query: '(vj OR "vj loops" OR "projection mapping")' },
  { id: 'laser', label: 'Laser & Neon', query: '(laser OR neon OR cyber)' },
  { id: 'fractal', label: 'Fractals', query: '(fractal OR mandala OR kaleidoscope)' },
  { id: 'tunnel', label: 'Tunnels', query: '(tunnel OR vortex OR spiral)' },
  { id: 'abstract', label: 'Abstract', query: '(abstract OR geometric OR plasma)' },
];

const BLOCKED_TITLE_RE = /\b(nsfw|nude|nudity|porn|xxx|stripper|strippers|erotic|sexy)\b/i;

export async function searchOnlineProjectorMedia(
  searchText: string,
  topicId: string,
  signal?: AbortSignal,
): Promise<OnlineProjectorMediaItem[]> {
  const trimmed = searchText.trim();
  const topic = ONLINE_PROJECTOR_TOPICS.find((t) => t.id === topicId) ?? ONLINE_PROJECTOR_TOPICS[0];
  const safeUserQuery = trimmed.replace(/[()":\\]/g, ' ').trim();
  const qClause = safeUserQuery
    ? `(${safeUserQuery.split(/\s+/).slice(0, 5).join(' AND ')})`
    : topic.query;

  const fullQuery = `${qClause} AND mediatype:(movies OR image) AND format:("Animated GIF")`;
  const searchUrl =
    `https://archive.org/advancedsearch.php?q=${encodeURIComponent(fullQuery)}` +
    `&fl[]=identifier,title,downloads&sort[]=downloads+desc&rows=12&output=json`;

  const res = await fetch(searchUrl, { signal });
  if (!res.ok) {
    throw new Error(`Archive search failed (${res.status})`);
  }
  const json = (await res.json()) as {
    response?: { docs?: Array<{ identifier?: string; title?: string; downloads?: number }> };
  };
  const docs = (json.response?.docs ?? []).filter(
    (d) => d.identifier && !BLOCKED_TITLE_RE.test(`${d.title ?? ''} ${d.identifier}`),
  );

  const items: OnlineProjectorMediaItem[] = [];
  const topDocs = docs.slice(0, 6);

  await Promise.all(
    topDocs.map(async (doc) => {
      const id = doc.identifier!;
      try {
        const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(id)}/files`, {
          signal,
        });
        if (!metaRes.ok) return;
        const metaJson = (await metaRes.json()) as {
          result?: Array<{ name?: string; format?: string; size?: string }>;
        };
        const files = metaJson.result ?? [];
        const gifFiles = files
          .filter(
            (f) =>
              f.name &&
              /\.gif$/i.test(f.name) &&
              !f.name.includes('__ia_thumb') &&
              !BLOCKED_TITLE_RE.test(f.name),
          )
          .slice(0, 3);

        for (const gf of gifFiles) {
          const fname = gf.name!;
          const encodedPath = fname.split('/').map(encodeURIComponent).join('/');
          const rawUrl = `https://archive.org/download/${encodeURIComponent(id)}/${encodedPath}`;
          const sizeBytes = gf.size ? parseInt(gf.size, 10) : undefined;
          if (sizeBytes && sizeBytes > 24 * 1024 * 1024) continue;
          const cleanName = fname.split('/').pop()?.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') || doc.title || id;
          items.push({
            id: `${id}:${fname}`,
            title: cleanName.slice(0, 60),
            sourceLabel: 'Internet Archive',
            kind: 'gif',
            previewUrl: rawUrl,
            downloadUrl: rawUrl,
            fileName: `${cleanName.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || 'projection_loop'}.gif`,
            sizeBytes,
          });
        }
      } catch {
        // skip individual unreachable collection metadata
      }
    }),
  );

  return items.slice(0, 18);
}

export async function downloadRemoteMediaFile(urlStr: string): Promise<{
  blob: Blob;
  kind: 'gif' | 'video' | 'image';
  fileName: string;
}> {
  let parsed: URL;
  try {
    parsed = new URL(urlStr.trim());
  } catch {
    throw new Error('Enter a valid https:// or http:// image, GIF, or video link.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// or https:// media URLs are supported.');
  }

  let res: Response | null = null;
  try {
    res = await fetch(parsed.toString());
  } catch {
    res = null;
  }

  // Fallback to same-origin server proxy when running in web mode against non-CORS hosts (e.g. Wallhaven direct image links)
  if ((!res || !res.ok) && typeof window !== 'undefined' && !window.LumenMapAndroidBridge) {
    const proxyRes = await fetch(`/api/media-proxy?url=${encodeURIComponent(parsed.toString())}`);
    if (proxyRes.ok) {
      res = proxyRes;
    } else if (!res) {
      throw new Error('Could not download that link (blocked by host or offline).');
    }
  }

  if (!res || !res.ok) {
    throw new Error(`Download failed (${res ? res.status : 'network error'}).`);
  }

  const blob = await res.blob();
  const mime = (blob.type || '').toLowerCase();
  const lowerPath = parsed.pathname.toLowerCase();

  let kind: 'gif' | 'video' | 'image' = 'image';
  if (mime.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(lowerPath)) {
    kind = 'video';
  } else if (mime === 'image/gif' || lowerPath.endsWith('.gif')) {
    kind = 'gif';
  } else if (!mime.startsWith('image/') && !/\.(png|jpe?g|webp|bmp|avif)$/i.test(lowerPath)) {
    throw new Error('That link did not return a GIF, image, or video file. Use a direct image/GIF URL.');
  }

  const rawLeaf = parsed.pathname.split('/').pop() || '';
  const fallbackExt = kind === 'video' ? 'mp4' : kind === 'gif' ? 'gif' : 'png';
  const fileName = /\.[a-z0-9]{2,5}$/i.test(rawLeaf)
    ? rawLeaf.slice(0, 80)
    : `lumenmap_download.${fallbackExt}`;

  return { blob, kind, fileName };
}

export async function searchOnlineProjectorMediaSources(
  searchText: string,
  sourceId: string,
  topicId: string,
  signal?: AbortSignal,
): Promise<OnlineProjectorMediaItem[]> {
  if (sourceId === 'wallhaven') {
    return searchWallhavenProjectorWallpapers(searchText, signal);
  }
  if (sourceId === 'unsplash') {
    return searchUnsplashProjectorWallpapers(searchText, signal);
  }
  return searchOnlineProjectorMedia(searchText, topicId, signal);
}

export async function searchWallhavenProjectorWallpapers(
  searchText: string,
  signal?: AbortSignal,
): Promise<OnlineProjectorMediaItem[]> {
  const q = searchText.trim() || 'cyberpunk neon tunnel abstract';
  const url = `https://wallhaven.cc/api/v1/search?q=${encodeURIComponent(q)}&sorting=random&purity=100`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Wallhaven search failed (${res.status})`);
  const json = (await res.json()) as {
    data?: Array<{ id?: string; path?: string; resolution?: string; file_size?: number; file_type?: string }>;
  };
  const list = json.data ?? [];
  const items: OnlineProjectorMediaItem[] = [];
  for (const item of list) {
    if (!item.path || !item.id) continue;
    const path = item.path;
    const ext = path.split('.').pop() || 'jpg';
    const fileName = `wallhaven_${item.id}.${ext}`;
    items.push({
      id: `wh_${item.id}`,
      title: `Wallhaven ${item.resolution || item.id}`,
      sourceLabel: 'Wallhaven',
      kind: ext === 'gif' ? 'gif' : 'image',
      previewUrl: path,
      downloadUrl: path,
      fileName,
      sizeBytes: item.file_size,
    });
  }
  return items.slice(0, 18);
}

export async function searchUnsplashProjectorWallpapers(
  searchText: string,
  signal?: AbortSignal,
): Promise<OnlineProjectorMediaItem[]> {
  const q = searchText.trim() || 'projection mapping neon abstract';
  const url = `https://unsplash.com/napi/search/photos?query=${encodeURIComponent(q)}&per_page=15`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Unsplash search failed (${res.status})`);
  const json = (await res.json()) as {
    results?: Array<{ id?: string; alt_description?: string; urls?: { regular?: string; full?: string }; user?: { name?: string } }>;
  };
  const results = json.results ?? [];
  const items: OnlineProjectorMediaItem[] = [];
  for (const r of results) {
    if (!r.urls?.regular || !r.id) continue;
    const dlUrl = r.urls.full || r.urls.regular;
    const title = r.alt_description ? r.alt_description.slice(0, 50) : `Unsplash ${r.user?.name || r.id}`;
    items.push({
      id: `uns_${r.id}`,
      title,
      sourceLabel: 'Unsplash',
      kind: 'image',
      previewUrl: r.urls.regular,
      downloadUrl: dlUrl,
      fileName: `unsplash_${r.id}.jpg`,
    });
  }
  return items.slice(0, 18);
}

