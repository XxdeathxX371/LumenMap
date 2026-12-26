export interface DecodedGifFrame {
  timeSec: number;
  durationSec: number;
  canvas: HTMLCanvasElement;
}

export interface DecodedGifTimeline {
  width: number;
  height: number;
  totalDurationSec: number;
  frames: DecodedGifFrame[];
}

interface NativeImageDecoder {
  tracks: {
    ready: Promise<void>;
    selectedTrack: { frameCount: number } | null;
  };
  decode: (opts: { frameIndex: number }) => Promise<{
    image: {
      duration?: number | null;
      displayWidth?: number;
      displayHeight?: number;
      close: () => void;
    } & CanvasImageSource;
  }>;
  close?: () => void;
}

type ImageDecoderCtor = new (init: { data: ArrayBuffer; type: string }) => NativeImageDecoder;

const MAX_DECODED_GIF_FRAMES = 180;

function makeFrameCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, width);
  c.height = Math.max(1, height);
  return c;
}

function lzwDecodeGif(minCodeSize: number, data: Uint8Array, expectedPixels: number): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const endCode = clearCode + 1;
  const out = new Uint8Array(expectedPixels);

  let codeSize = minCodeSize + 1;
  let nextCode = endCode + 1;
  let codeMask = (1 << codeSize) - 1;

  const prefix = new Int32Array(4096);
  const suffix = new Uint8Array(4096);
  const stack = new Uint8Array(4096);

  const resetTable = () => {
    codeSize = minCodeSize + 1;
    nextCode = endCode + 1;
    codeMask = (1 << codeSize) - 1;
    for (let i = 0; i < clearCode; i++) {
      prefix[i] = -1;
      suffix[i] = i;
    }
  };
  resetTable();

  let bitPos = 0;
  const totalBits = data.length * 8;
  const readCode = (): number => {
    if (bitPos >= totalBits) return endCode;
    const byteIdx = bitPos >> 3;
    const bitOffset = bitPos & 7;
    const b0 = data[byteIdx] ?? 0;
    const b1 = data[byteIdx + 1] ?? 0;
    const b2 = data[byteIdx + 2] ?? 0;
    const combined = (b0 | (b1 << 8) | (b2 << 16)) >> bitOffset;
    bitPos += codeSize;
    return combined & codeMask;
  };

  let outIdx = 0;
  let prevCode = -1;
  let firstChar = 0;

  while (outIdx < expectedPixels) {
    const code = readCode();
    if (code === clearCode) {
      resetTable();
      prevCode = -1;
      continue;
    }
    if (code === endCode) break;

    let sp = 0;
    let cur = code;

    if (prevCode === -1) {
      if (cur < clearCode && outIdx < expectedPixels) {
        out[outIdx++] = suffix[cur];
      }
      prevCode = cur;
      firstChar = cur < clearCode ? suffix[cur] : 0;
      continue;
    }

    if (cur >= nextCode) {
      stack[sp++] = firstChar;
      cur = prevCode;
    }

    while (cur >= clearCode && sp < 4096) {
      stack[sp++] = suffix[cur];
      cur = prefix[cur];
    }
    firstChar = suffix[cur] ?? 0;
    stack[sp++] = firstChar;

    while (sp > 0 && outIdx < expectedPixels) {
      out[outIdx++] = stack[--sp];
    }

    if (nextCode < 4096) {
      prefix[nextCode] = prevCode;
      suffix[nextCode] = firstChar;
      nextCode++;
      if (nextCode > codeMask && codeSize < 12) {
        codeSize++;
        codeMask = (1 << codeSize) - 1;
      }
    }
    prevCode = code;
  }

  return out;
}

function decodeGifPureTs(buf: Uint8Array): DecodedGifTimeline {
  if (buf.length < 14 || buf[0] !== 0x47 || buf[1] !== 0x49 || buf[2] !== 0x46) {
    throw new Error('Not a valid GIF file.');
  }

  let pos = 6;
  const readU16 = () => {
    const v = (buf[pos] ?? 0) | ((buf[pos + 1] ?? 0) << 8);
    pos += 2;
    return v;
  };
  const readSubBlocks = (): Uint8Array => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (pos < buf.length) {
      const size = buf[pos++] ?? 0;
      if (size === 0) break;
      const slice = buf.subarray(pos, Math.min(buf.length, pos + size));
      chunks.push(slice);
      total += slice.length;
      pos += slice.length;
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.length;
    }
    return merged;
  };

  const width = readU16();
  const height = readU16();
  const packed = buf[pos++] ?? 0;
  pos += 2; // bgIndex, pixelAspect

  const hasGct = (packed & 0x80) !== 0;
  const gctSize = hasGct ? 1 << ((packed & 0x07) + 1) : 0;
  let globalColorTable: Uint8Array | null = null;
  if (hasGct) {
    globalColorTable = buf.subarray(pos, pos + gctSize * 3);
    pos += gctSize * 3;
  }

  const composite = makeFrameCanvas(width, height);
  const compCtx = composite.getContext('2d');
  if (!compCtx) throw new Error('Canvas unavailable');

  const compImage = compCtx.createImageData(width, height);
  const compData = compImage.data;
  let prevBackup: Uint8ClampedArray | null = null;

  let delayCs = 10;
  let disposal = 0;
  let hasTrans = false;
  let transIndex = 0;
  let timeSec = 0;

  const frames: DecodedGifFrame[] = [];

  while (pos < buf.length) {
    const block = buf[pos++];
    if (block === 0x3b) break; // trailer

    if (block === 0x21) {
      const label = buf[pos++];
      if (label === 0xf9) {
        const gceSize = buf[pos++] ?? 0;
        const gcePacked = buf[pos] ?? 0;
        disposal = (gcePacked >> 2) & 0x07;
        hasTrans = (gcePacked & 0x01) !== 0;
        delayCs = (buf[pos + 1] ?? 0) | ((buf[pos + 2] ?? 0) << 8);
        transIndex = buf[pos + 3] ?? 0;
        pos += gceSize;
        if (buf[pos] === 0) pos++;
      } else {
        readSubBlocks();
      }
      continue;
    }

    if (block === 0x2c) {
      const left = readU16();
      const top = readU16();
      const fw = readU16();
      const fh = readU16();
      const imgPacked = buf[pos++] ?? 0;
      const hasLct = (imgPacked & 0x80) !== 0;
      const interlaced = (imgPacked & 0x40) !== 0;
      const lctSize = hasLct ? 1 << ((imgPacked & 0x07) + 1) : 0;
      let colorTable = globalColorTable;
      if (hasLct) {
        colorTable = buf.subarray(pos, pos + lctSize * 3);
        pos += lctSize * 3;
      }

      const minCodeSize = buf[pos++] ?? 8;
      const lzwData = readSubBlocks();
      const indices = lzwDecodeGif(minCodeSize, lzwData, fw * fh);

      if (disposal === 3) {
        prevBackup = new Uint8ClampedArray(compData);
      }

      const passStarts = interlaced ? [0, 4, 2, 1] : [0];
      const passSteps = interlaced ? [8, 8, 4, 2] : [1];
      let srcIdx = 0;

      for (let p = 0; p < passStarts.length; p++) {
        for (let row = passStarts[p]; row < fh; row += passSteps[p]) {
          const dstY = top + row;
          for (let col = 0; col < fw; col++) {
            const cIdx = indices[srcIdx++] ?? 0;
            if (dstY < 0 || dstY >= height) continue;
            const dstX = left + col;
            if (dstX < 0 || dstX >= width) continue;
            if (hasTrans && cIdx === transIndex) continue;
            if (!colorTable) continue;
            const rgbBase = cIdx * 3;
            const outOffset = (dstY * width + dstX) * 4;
            compData[outOffset] = colorTable[rgbBase] ?? 0;
            compData[outOffset + 1] = colorTable[rgbBase + 1] ?? 0;
            compData[outOffset + 2] = colorTable[rgbBase + 2] ?? 0;
            compData[outOffset + 3] = 255;
          }
        }
      }

      compCtx.putImageData(compImage, 0, 0);

      const durationSec = Math.max(0.02, (delayCs < 2 ? 10 : delayCs) / 100);
      if (frames.length < MAX_DECODED_GIF_FRAMES) {
        const snap = makeFrameCanvas(width, height);
        const sctx = snap.getContext('2d');
        sctx?.drawImage(composite, 0, 0);
        frames.push({
          timeSec,
          durationSec,
          canvas: snap,
        });
      }
      timeSec += durationSec;

      // Apply disposal for next frame
      if (disposal === 2) {
        for (let y = top; y < Math.min(height, top + fh); y++) {
          for (let x = left; x < Math.min(width, left + fw); x++) {
            const o = (y * width + x) * 4;
            compData[o] = 0;
            compData[o + 1] = 0;
            compData[o + 2] = 0;
            compData[o + 3] = 0;
          }
        }
      } else if (disposal === 3 && prevBackup) {
        compData.set(prevBackup);
        prevBackup = null;
      }

      delayCs = 10;
      disposal = 0;
      hasTrans = false;
      continue;
    }

    // Unknown chunk: bail out cleanly if we already collected frames
    break;
  }

  return {
    width,
    height,
    totalDurationSec: Math.max(0.1, timeSec),
    frames,
  };
}

export async function decodeGifTimelineFromBlob(blob: Blob): Promise<DecodedGifTimeline> {
  const arrBuf = await blob.arrayBuffer();
  const Ctor = (window as unknown as { ImageDecoder?: ImageDecoderCtor }).ImageDecoder;

  if (Ctor) {
    try {
      const decoder = new Ctor({ data: arrBuf.slice(0), type: 'image/gif' });
      await decoder.tracks.ready;
      const track = decoder.tracks.selectedTrack;
      const rawCount = Math.max(1, track?.frameCount ?? 1);
      const step = rawCount > MAX_DECODED_GIF_FRAMES ? Math.ceil(rawCount / MAX_DECODED_GIF_FRAMES) : 1;

      const frames: DecodedGifFrame[] = [];
      let timeSec = 0;
      let width = 1;
      let height = 1;

      for (let i = 0; i < rawCount; i++) {
        const res = await decoder.decode({ frameIndex: i });
        const img = res.image;
        const fw = Math.max(1, img.displayWidth ?? 1);
        const fh = Math.max(1, img.displayHeight ?? 1);
        width = fw;
        height = fh;
        const rawDurUs = typeof img.duration === 'number' && img.duration > 0 ? img.duration : 100_000;
        const durationSec = Math.max(0.02, rawDurUs / 1_000_000);

        if (i % step === 0 || i === rawCount - 1) {
          const canvas = makeFrameCanvas(fw, fh);
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, fw, fh);
          frames.push({
            timeSec,
            durationSec: durationSec * step,
            canvas,
          });
        }
        img.close();
        timeSec += durationSec;
      }
      decoder.close?.();

      if (frames.length > 0) {
        return {
          width,
          height,
          totalDurationSec: Math.max(0.1, timeSec),
          frames,
        };
      }
    } catch {
      // Fallback to pure-TS GIF decoder
    }
  }

  return decodeGifPureTs(new Uint8Array(arrBuf));
}

export function findGifFrameAtTime(timeline: DecodedGifTimeline, timeSec: number): {
  frameIndex: number;
  frame: DecodedGifFrame;
} {
  const frames = timeline.frames;
  if (frames.length <= 1) {
    return { frameIndex: 0, frame: frames[0] };
  }
  const clamped = Math.max(0, Math.min(timeline.totalDurationSec, timeSec));
  let chosen = 0;
  for (let i = 0; i < frames.length; i++) {
    if (frames[i].timeSec <= clamped + 0.0001) {
      chosen = i;
    } else {
      break;
    }
  }
  return { frameIndex: chosen, frame: frames[chosen] };
}

export function formatTimeSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00.0';
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${mins}:${whole.toString().padStart(2, '0')}.${tenths}`;
}
