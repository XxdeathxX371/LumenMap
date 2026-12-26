/// <reference lib="webworker" />

type AutoMaskRequest = {
  id: number;
  type: 'auto';
  origRgba: ArrayBuffer;
  width: number;
  height: number;
  tolerance: number;
  softEdge: number;
  includeInnerPockets: boolean;
};

type WandRequest = {
  id: number;
  type: 'wand';
  origRgba: ArrayBuffer;
  alphaMask: ArrayBuffer;
  width: number;
  height: number;
  startX: number;
  startY: number;
  tolerance: number;
};

type WorkerRequest = AutoMaskRequest | WandRequest;

export type BgRemoverWorkerResponse = {
  id: number;
  alphaMask: ArrayBuffer;
};

function colorDistSq(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number,
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114;
}

function computeAutoMask(
  origRgba: Uint8ClampedArray,
  width: number,
  height: number,
  tolerance: number,
  softEdge: number,
  includeInnerPockets: boolean,
): Uint8ClampedArray {
  const total = width * height;
  const mask = new Uint8ClampedArray(total);
  mask.fill(255);

  const binCounts = new Map<number, { count: number; rSum: number; gSum: number; bSum: number }>();
  const sampleBorder = (x: number, y: number) => {
    const p = (y * width + x) * 4;
    if ((origRgba[p + 3] ?? 255) < 64) return;
    const r = origRgba[p];
    const g = origRgba[p + 1];
    const b = origRgba[p + 2];
    const bin = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const entry = binCounts.get(bin);
    if (entry) {
      entry.count++;
      entry.rSum += r;
      entry.gSum += g;
      entry.bSum += b;
    } else {
      binCounts.set(bin, { count: 1, rSum: r, gSum: g, bSum: b });
    }
  };

  const stepX = Math.max(1, Math.floor(width / 160));
  const stepY = Math.max(1, Math.floor(height / 160));
  for (let x = 0; x < width; x += stepX) {
    sampleBorder(x, 0);
    sampleBorder(x, height - 1);
  }
  for (let y = 0; y < height; y += stepY) {
    sampleBorder(0, y);
    sampleBorder(width - 1, y);
  }

  const palette = Array.from(binCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)
    .map((b) => ({
      r: b.rSum / b.count,
      g: b.gSum / b.count,
      b: b.bSum / b.count,
    }));

  if (palette.length === 0) {
    for (let i = 0; i < total; i++) {
      mask[i] = origRgba[i * 4 + 3] ?? 255;
    }
    return mask;
  }

  const maxDist = Math.max(8, tolerance * 2.25);
  const hardThreshSq = maxDist * maxDist;
  const softThreshSq = (maxDist * (1 + softEdge * 0.14)) ** 2;

  const minPaletteDistSq = (idx: number): number => {
    const p = idx * 4;
    const r = origRgba[p];
    const g = origRgba[p + 1];
    const b = origRgba[p + 2];
    let best = Infinity;
    for (let k = 0; k < palette.length; k++) {
      const c = palette[k];
      const d = colorDistSq(r, g, b, c.r, c.g, c.b);
      if (d < best) best = d;
    }
    return best;
  };

  const removed = new Uint8Array(total);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let qHead = 0;
  let qTail = 0;

  const pushSeed = (idx: number) => {
    if (visited[idx]) return;
    const a = origRgba[idx * 4 + 3] ?? 255;
    if (a < 32 || minPaletteDistSq(idx) <= softThreshSq) {
      visited[idx] = 1;
      removed[idx] = 1;
      queue[qTail++] = idx;
    }
  };

  for (let x = 0; x < width; x++) {
    pushSeed(x);
    pushSeed((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    pushSeed(y * width);
    pushSeed(y * width + (width - 1));
  }

  const localDiffMaxSq = (maxDist * 0.55) ** 2;
  while (qHead < qTail) {
    const idx = queue[qHead++];
    const x = idx % width;
    const y = (idx - x) / width;
    const p = idx * 4;
    const cr = origRgba[p];
    const cg = origRgba[p + 1];
    const cb = origRgba[p + 2];

    const tryNeighbor = (nIdx: number) => {
      if (visited[nIdx]) return;
      const np = nIdx * 4;
      const na = origRgba[np + 3] ?? 255;
      if (na < 32) {
        visited[nIdx] = 1;
        removed[nIdx] = 1;
        queue[qTail++] = nIdx;
        return;
      }
      const dPal = minPaletteDistSq(nIdx);
      if (dPal <= hardThreshSq) {
        visited[nIdx] = 1;
        removed[nIdx] = 1;
        queue[qTail++] = nIdx;
        return;
      }
      if (dPal <= softThreshSq) {
        const dLocal = colorDistSq(cr, cg, cb, origRgba[np], origRgba[np + 1], origRgba[np + 2]);
        if (dLocal <= localDiffMaxSq) {
          visited[nIdx] = 1;
          removed[nIdx] = 1;
          queue[qTail++] = nIdx;
        }
      }
    };

    if (x > 0) tryNeighbor(idx - 1);
    if (x + 1 < width) tryNeighbor(idx + 1);
    if (y > 0) tryNeighbor(idx - width);
    if (y + 1 < height) tryNeighbor(idx + width);
  }

  if (includeInnerPockets) {
    for (let i = 0; i < total; i++) {
      if (!removed[i] && minPaletteDistSq(i) <= hardThreshSq * 0.72) {
        removed[i] = 1;
      }
    }
  }

  for (let i = 0; i < total; i++) {
    const origA = origRgba[i * 4 + 3] ?? 255;
    mask[i] = removed[i] || origA < 16 ? 0 : origA;
  }

  if (softEdge > 0) {
    const smoothed = new Uint8ClampedArray(mask);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        if (mask[i] === 0) continue;
        let bgNeighbors = 0;
        if (mask[i - 1] === 0) bgNeighbors++;
        if (mask[i + 1] === 0) bgNeighbors++;
        if (mask[i - width] === 0) bgNeighbors++;
        if (mask[i + width] === 0) bgNeighbors++;
        if (bgNeighbors > 0) {
          const factor = Math.max(0.25, 1 - bgNeighbors * 0.14 * Math.min(2, softEdge));
          smoothed[i] = Math.round(mask[i] * factor);
        }
      }
    }
    return smoothed;
  }

  return mask;
}

function wandFloodErase(
  origRgba: Uint8ClampedArray,
  alphaMask: Uint8ClampedArray,
  width: number,
  height: number,
  startX: number,
  startY: number,
  tolerance: number,
): Uint8ClampedArray {
  const nextMask = new Uint8ClampedArray(alphaMask);
  const sx = Math.max(0, Math.min(width - 1, Math.round(startX)));
  const sy = Math.max(0, Math.min(height - 1, Math.round(startY)));
  const startIdx = sy * width + sx;
  const sp = startIdx * 4;
  const sr = origRgba[sp];
  const sg = origRgba[sp + 1];
  const sb = origRgba[sp + 2];

  const threshSq = Math.max(10, tolerance * 2.15) ** 2;
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let qHead = 0;
  let qTail = 0;

  visited[startIdx] = 1;
  queue[qTail++] = startIdx;

  while (qHead < qTail) {
    const idx = queue[qHead++];
    nextMask[idx] = 0;
    const x = idx % width;
    const y = (idx - x) / width;

    const visit = (nIdx: number) => {
      if (visited[nIdx]) return;
      visited[nIdx] = 1;
      const np = nIdx * 4;
      if (colorDistSq(sr, sg, sb, origRgba[np], origRgba[np + 1], origRgba[np + 2]) <= threshSq) {
        queue[qTail++] = nIdx;
      }
    };

    if (x > 0) visit(idx - 1);
    if (x + 1 < width) visit(idx + 1);
    if (y > 0) visit(idx - width);
    if (y + 1 < height) visit(idx + width);
  }

  return nextMask;
}

const ctx: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  const origRgba = new Uint8ClampedArray(msg.origRgba);
  let result: Uint8ClampedArray;
  if (msg.type === 'auto') {
    result = computeAutoMask(
      origRgba,
      msg.width,
      msg.height,
      msg.tolerance,
      msg.softEdge,
      msg.includeInnerPockets,
    );
  } else {
    const curMask = new Uint8ClampedArray(msg.alphaMask);
    result = wandFloodErase(
      origRgba,
      curMask,
      msg.width,
      msg.height,
      msg.startX,
      msg.startY,
      msg.tolerance,
    );
  }
  const transferBuffer: ArrayBuffer =
    result.buffer instanceof ArrayBuffer
      ? result.buffer
      : result.slice().buffer;
  const response: BgRemoverWorkerResponse = {
    id: msg.id,
    alphaMask: transferBuffer,
  };
  ctx.postMessage(response, [transferBuffer]);
};
