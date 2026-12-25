// Lightweight pure-TypeScript animated GIF89a encoder with infinite loop support.
// Uses a 6x6x6 RGB cube + 16 grayscale palette (232 colors) and pure black at index 0
// so `#000000` projector backgrounds stay crisp and exact with zero banding.

const PALETTE_SIZE = 256;

function buildProjectorPalette(): Uint8Array {
  const pal = new Uint8Array(PALETTE_SIZE * 3);
  // Index 0: Pure projector black (#000000)
  pal[0] = 0;
  pal[1] = 0;
  pal[2] = 0;

  let idx = 1;
  // 6x6x6 uniform color cube (216 colors, indices 1..216)
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        if (r === 0 && g === 0 && b === 0) continue; // already at index 0
        pal[idx * 3] = Math.round((r * 255) / 5);
        pal[idx * 3 + 1] = Math.round((g * 255) / 5);
        pal[idx * 3 + 2] = Math.round((b * 255) / 5);
        idx++;
      }
    }
  }

  // Remaining slots: pure white + vibrant accent grays/whites up to 256
  while (idx < PALETTE_SIZE) {
    const t = Math.round(((idx - 215) * 255) / (PALETTE_SIZE - 215));
    pal[idx * 3] = t;
    pal[idx * 3 + 1] = t;
    pal[idx * 3 + 2] = t;
    idx++;
  }
  return pal;
}

const SHARED_PALETTE = buildProjectorPalette();

// Precompute fast 5-bit-per-channel LUT -> palette index (32x32x32 = 32768 bytes)
const COLOR_LUT = (() => {
  const lut = new Uint8Array(32 * 32 * 32);
  for (let r5 = 0; r5 < 32; r5++) {
    const r = (r5 << 3) | (r5 >> 2);
    for (let g5 = 0; g5 < 32; g5++) {
      const g = (g5 << 3) | (g5 >> 2);
      for (let b5 = 0; b5 < 32; b5++) {
        const b = (b5 << 3) | (b5 >> 2);
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < PALETTE_SIZE; i++) {
          const dr = r - SHARED_PALETTE[i * 3];
          const dg = g - SHARED_PALETTE[i * 3 + 1];
          const db = b - SHARED_PALETTE[i * 3 + 2];
          const dist = dr * dr + dg * dg + db * db;
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = i;
            if (dist === 0) break;
          }
        }
        lut[(r5 << 10) | (g5 << 5) | b5] = bestIdx;
      }
    }
  }
  return lut;
})();

function quantizeFrame(rgba: Uint8ClampedArray): Uint8Array {
  const len = rgba.length >> 2;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    const p = i << 2;
    const a = rgba[p + 3];
    if (a < 16) {
      out[i] = 0;
      continue;
    }
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    if (r < 5 && g < 5 && b < 5) {
      out[i] = 0;
      continue;
    }
    out[i] = COLOR_LUT[((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)];
  }
  return out;
}

function lzwEncode(indices: Uint8Array, minCodeSize: number): number[] {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const outBytes: number[] = [];

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  const dict = new Map<number, number>();

  let bitBuf = 0;
  let bitCount = 0;

  const emit = (code: number) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      outBytes.push(bitBuf & 0xff);
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  const resetDict = () => {
    dict.clear();
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  emit(clearCode);
  let prefix = indices[0] ?? 0;

  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 12) | k;
    const existing = dict.get(key);
    if (existing !== undefined) {
      prefix = existing;
    } else {
      emit(prefix);
      if (nextCode < 4096) {
        dict.set(key, nextCode++);
        if (nextCode > 1 << codeSize && codeSize < 12) {
          codeSize++;
        }
      } else {
        emit(clearCode);
        resetDict();
      }
      prefix = k;
    }
  }

  emit(prefix);
  emit(eoiCode);
  if (bitCount > 0) {
    outBytes.push(bitBuf & 0xff);
  }
  return outBytes;
}

export function encodeFramesToGifBlob(
  frames: ImageData[],
  width: number,
  height: number,
  delayCs = 5,
): Blob {
  const bytes: number[] = [];
  const pushStr = (s: string) => {
    for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i));
  };
  const pushU16 = (v: number) => {
    bytes.push(v & 0xff, (v >> 8) & 0xff);
  };

  // GIF89a Header
  pushStr('GIF89a');
  // Logical Screen Descriptor
  pushU16(width);
  pushU16(height);
  bytes.push(0xf7, 0x00, 0x00); // Global color table: 256 colors (7+1=8 bits), bg=0

  // Global Color Table
  for (let i = 0; i < SHARED_PALETTE.length; i++) {
    bytes.push(SHARED_PALETTE[i]);
  }

  // Netscape 2.0 Application Extension (infinite loop)
  bytes.push(0x21, 0xff, 0x0b);
  pushStr('NETSCAPE2.0');
  bytes.push(0x03, 0x01);
  pushU16(0); // loop forever
  bytes.push(0x00);

  const minCodeSize = 8;

  for (const frame of frames) {
    // Graphic Control Extension
    bytes.push(0x21, 0xf9, 0x04, 0x04); // dispose=do not dispose (overwrites full frame)
    pushU16(delayCs); // delay in 1/100s
    bytes.push(0x00, 0x00);

    // Image Descriptor
    bytes.push(0x2c);
    pushU16(0);
    pushU16(0);
    pushU16(width);
    pushU16(height);
    bytes.push(0x00); // no local color table

    // Image Data
    bytes.push(minCodeSize);
    const indexed = quantizeFrame(frame.data);
    const compressed = lzwEncode(indexed, minCodeSize);
    for (let offset = 0; offset < compressed.length; offset += 255) {
      const chunkLen = Math.min(255, compressed.length - offset);
      bytes.push(chunkLen);
      for (let j = 0; j < chunkLen; j++) {
        bytes.push(compressed[offset + j]);
      }
    }
    bytes.push(0x00); // block terminator
  }

  // GIF Trailer
  bytes.push(0x3b);
  return new Blob([new Uint8Array(bytes)], { type: 'image/gif' });
}
