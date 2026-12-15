// 100% on-device, CSP-safe pure TypeScript + HTML5 2D Canvas OCR for Vietlott paper tickets & SMS/app screenshots.
// No external CDN downloads, no WASM eval, no getUserMedia — runs purely on <input type="file" accept="image/*"> bitmaps.

import {
  isSystemBetGame,
  parsePick,
  parsePicks,
  parseSmsDate,
  parseSmsDrawId,
  parseSmsDrawRange,
  parseSmsGame,
  parseSmsStake,
  parseSystemPick,
  pickToInputText,
  systemPickToPick,
} from './app.ts';
import type { GameCode, Pick } from './picks.ts';

export interface GrayImage {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface BinaryImage {
  width: number;
  height: number;
  /** 1 = foreground ink, 0 = background paper */
  data: Uint8Array;
}

export interface GlyphTemplate {
  char: string;
  /** 16x24 normalized foreground mask (0 or 1, length 384) */
  bitmap: Uint8Array;
  aspect: number;
  holes: number;
  topHoles: number;
  botHoles: number;
}

export type OcrRotation = 0 | 90 | 180 | 270;

export interface OcrScanResult {
  rawText: string;
  game: GameCode | null;
  picks: Pick[];
  inputText: string;
  drawId: number | null;
  drawCount: number;
  drawDate: { date: string; ti?: number } | null;
  stake: number | null;
  confidence: number;
  engine: 'native' | 'canvas';
  rotation?: OcrRotation;
}

const NORM_W = 16;
const NORM_H = 24;

// Crisp 5x7 pixel font for digits & ticket keywords/row labels (works in Node unit tests without browser canvas)
const FONT_5X7: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  ':': ['00000', '00100', '00100', '00000', '00100', '00100', '00000'],
  '#': ['01010', '11111', '01010', '01010', '11111', '01010', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '00100', '00100'],
};

// Narrow 5x9 condensed thermal POS receipt font variants commonly printed on Vietlott paper tickets
const THERMAL_FONT_5X9: Record<string, string[]> = {
  '0': [
    '01110',
    '10001',
    '10011',
    '10101',
    '10101',
    '10101',
    '11001',
    '10001',
    '01110',
  ],
  '1': [
    '00100',
    '01100',
    '10100',
    '00100',
    '00100',
    '00100',
    '00100',
    '00100',
    '11111',
  ],
  '2': [
    '01110',
    '10001',
    '00001',
    '00010',
    '00100',
    '01000',
    '10000',
    '10000',
    '11111',
  ],
  '3': [
    '01110',
    '10001',
    '00001',
    '00001',
    '00110',
    '00001',
    '00001',
    '10001',
    '01110',
  ],
  '4': [
    '00010',
    '00110',
    '01010',
    '01010',
    '10010',
    '11111',
    '00010',
    '00010',
    '00010',
  ],
  '5': [
    '11111',
    '10000',
    '10000',
    '11110',
    '00001',
    '00001',
    '00001',
    '10001',
    '01110',
  ],
  '6': [
    '01110',
    '10001',
    '10000',
    '10000',
    '11110',
    '10001',
    '10001',
    '10001',
    '01110',
  ],
  '7': [
    '11111',
    '10001',
    '00001',
    '00010',
    '00100',
    '00100',
    '01000',
    '01000',
    '01000',
  ],
  '8': [
    '01110',
    '10001',
    '10001',
    '10001',
    '01110',
    '10001',
    '10001',
    '10001',
    '01110',
  ],
  '9': [
    '01110',
    '10001',
    '10001',
    '10001',
    '01111',
    '00001',
    '00001',
    '10001',
    '01110',
  ],
  A: [
    '00100',
    '01010',
    '10001',
    '10001',
    '10001',
    '11111',
    '10001',
    '10001',
    '10001',
  ],
  B: [
    '11110',
    '10001',
    '10001',
    '10001',
    '11110',
    '10001',
    '10001',
    '10001',
    '11110',
  ],
  C: [
    '01110',
    '10001',
    '10000',
    '10000',
    '10000',
    '10000',
    '10000',
    '10001',
    '01110',
  ],
  D: [
    '11100',
    '10010',
    '10001',
    '10001',
    '10001',
    '10001',
    '10001',
    '10010',
    '11100',
  ],
  E: [
    '11111',
    '10000',
    '10000',
    '10000',
    '11110',
    '10000',
    '10000',
    '10000',
    '11111',
  ],
  F: [
    '11111',
    '10000',
    '10000',
    '10000',
    '11110',
    '10000',
    '10000',
    '10000',
    '10000',
  ],
};

/** Converts RGBA pixel buffer to luminance GrayImage (ITU-R BT.601). */
export function rgbaToGrayscale(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): GrayImage {
  const data = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < data.length; i++, p += 4) {
    data[i] = Math.round(
      0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2],
    );
  }
  return { width, height, data };
}

/** Computes the local box mean from a prebuilt summed-area table `sat`. */
/**
 * 2%/98% percentile histogram stretching with gamma 0.85 for thermal receipt contrast.
 * Expands optical dynamic range of faint dot-matrix print and brightens paper background.
 */
export function enhanceThermalContrast(gray: GrayImage): GrayImage {
  const { width: w, height: h, data } = gray;
  const n = data.length;
  if (w === 0 || h === 0 || n === 0) {
    return { width: w, height: h, data: new Uint8Array(0) };
  }

  // 1. Build intensity histogram
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) {
    hist[data[i]]++;
  }

  // 2. Identify 2% and 98% percentile cutoffs
  const lowCount = Math.floor(n * 0.02);
  const highCount = Math.floor(n * 0.98);

  let pLow = 0;
  let acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= lowCount) {
      pLow = v;
      break;
    }
  }

  let pHigh = 255;
  acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= highCount) {
      pHigh = v;
      break;
    }
  }

  // 3. Guard against uniform black/white frame (avoid divide-by-zero / NaN)
  if (pHigh <= pLow) {
    return { width: w, height: h, data: new Uint8Array(data) };
  }

  // 4. Precompute 256-element LUT with gamma 0.85
  const lut = new Uint8Array(256);
  const span = pHigh - pLow;
  for (let v = 0; v < 256; v++) {
    const clamped = Math.min(Math.max(v, pLow), pHigh);
    const norm = (clamped - pLow) / span;
    lut[v] = Math.round(norm ** 0.85 * 255);
  }

  // 5. Apply LUT to data
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = lut[data[i]];
  }
  return { width: w, height: h, data: out };
}

function satMean(
  sat: Float64Array,
  w: number,
  h: number,
  x: number,
  y: number,
  radius: number,
): number {
  const x0 = Math.max(0, x - radius);
  const x1 = Math.min(w - 1, x + radius);
  const y0 = Math.max(0, y - radius);
  const y1 = Math.min(h - 1, y + radius);
  const area = (x1 - x0 + 1) * (y1 - y0 + 1);
  const sum =
    sat[(y1 + 1) * (w + 1) + (x1 + 1)] -
    sat[y0 * (w + 1) + (x1 + 1)] -
    sat[(y1 + 1) * (w + 1) + x0] +
    sat[y0 * (w + 1) + x0];
  return sum / area;
}

/** Adaptive dual-window integral-image thresholding; resilient to hand shadows and dark-mode UI screenshots. */
export function binarizeGrayscale(img: GrayImage): BinaryImage {
  const { width: w, height: h, data } = img;
  const raw = new Uint8Array(w * h);
  if (w === 0 || h === 0) return { width: w, height: h, data: raw };

  // Estimate background luminance using image border samples
  let borderSum = 0;
  let borderCount = 0;
  for (let x = 0; x < w; x += Math.max(1, Math.floor(w / 40))) {
    borderSum += data[x] + data[(h - 1) * w + x];
    borderCount += 2;
  }
  for (let y = 0; y < h; y += Math.max(1, Math.floor(h / 40))) {
    borderSum += data[y * w] + data[y * w + (w - 1)];
    borderCount += 2;
  }
  const borderMean = borderCount > 0 ? borderSum / borderCount : 255;
  const invert = borderMean < 115;

  // Build normalized luminance & integral sum table
  const norm = new Uint8Array(w * h);
  const sat = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const v = invert ? 255 - data[idx] : data[idx];
      norm[idx] = v;
      rowSum += v;
      sat[(y + 1) * (w + 1) + (x + 1)] = sat[y * (w + 1) + (x + 1)] + rowSum;
    }
  }

  const rSmall = Math.max(5, Math.min(12, Math.round(Math.min(w, h) / 48)));
  const rMed = Math.max(7, Math.min(28, Math.round(Math.min(w, h) / 22)));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const px = norm[idx];
      const meanMed = satMean(sat, w, h, x, y, rMed);
      const meanSmall = satMean(sat, w, h, x, y, rSmall);
      const sharpDrop =
        meanSmall - px >= Math.max(9, meanSmall * 0.115) &&
        meanMed - px >= Math.max(9, meanMed * 0.09);
      const broadDrop =
        px < meanMed * 0.88 &&
        meanMed - px >= 16 &&
        (meanSmall - px >= 6 || px <= 65);
      if (sharpDrop || broadDrop) {
        raw[idx] = 1;
      }
    }
  }

  // Strip isolated 1px noise specks outside glyph components
  if (w < 20 || h < 20) return { width: w, height: h, data: raw };
  const out = new Uint8Array(raw);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (!raw[idx]) continue;
      const neighbors =
        raw[idx - w - 1] +
        raw[idx - w] +
        raw[idx - w + 1] +
        raw[idx - 1] +
        raw[idx + 1] +
        raw[idx + w - 1] +
        raw[idx + w] +
        raw[idx + w + 1];
      if (neighbors === 0) out[idx] = 0;
    }
  }
  return { width: w, height: h, data: out };
}

/** Corrects camera tilt up to ±maxDeg using row-projection variance maximization. */
export function deskewBinaryImage(bin: BinaryImage, maxDeg = 10): BinaryImage {
  const { width: w, height: h, data } = bin;
  if (w < 30 || h < 20) return bin;

  // Stride only X (keep Y unstrided) so 0 deg never suffers row-parity aliasing spikes.
  const xStep = Math.max(1, Math.floor(w / 240));
  const yStep = h > 900 ? 2 : 1;
  const pts: number[] = [];
  for (let y = 0; y < h; y += yStep) {
    const base = y * w;
    for (let x = 0; x < w; x += xStep) {
      if (data[base + x]) pts.push(x, y);
    }
  }
  if (pts.length < 50) return bin;

  const cx = w / 2;
  const cy = h / 2;
  const pad = Math.ceil((w + h) * Math.sin((maxDeg * Math.PI) / 180)) + 4;
  const hist = new Float64Array(h + pad * 2);

  const scoreAngle = (deg: number): number => {
    hist.fill(0);
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    for (let i = 0; i < pts.length; i += 2) {
      const yr = (pts[i] - cx) * sin + (pts[i + 1] - cy) * cos + cy + pad;
      const lo = Math.floor(yr);
      const frac = yr - lo;
      if (lo >= 0 && lo + 1 < hist.length) {
        hist[lo] += 1 - frac;
        hist[lo + 1] += frac;
      }
    }
    let energy = 0;
    for (let i = 0; i < hist.length; i++) {
      const v = hist[i];
      if (v > 0) energy += v * v;
    }
    return energy;
  };

  const zeroScore = scoreAngle(0);
  let coarseBest = 0;
  let bestScore = zeroScore;
  for (let deg = -maxDeg; deg <= maxDeg; deg += 2) {
    const s = deg === 0 ? zeroScore : scoreAngle(deg);
    if (s > bestScore) {
      bestScore = s;
      coarseBest = deg;
    }
  }

  let bestDeg = coarseBest;
  const fineStart = Math.max(-maxDeg, coarseBest - 1.5);
  const fineEnd = Math.min(maxDeg, coarseBest + 1.5);
  for (let deg = fineStart; deg <= fineEnd + 1e-6; deg += 0.5) {
    const s = Math.abs(deg) < 1e-6 ? zeroScore : scoreAngle(deg);
    if (s > bestScore) {
      bestScore = s;
      bestDeg = deg;
    }
  }

  if (Math.abs(bestDeg) < 0.5 || bestScore <= zeroScore * 1.05) {
    return bin;
  }

  const rad = (bestDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const out = new Uint8Array(w * h);
  for (let dy = 0; dy < h; dy++) {
    const ry = dy - cy;
    for (let dx = 0; dx < w; dx++) {
      const rx = dx - cx;
      const sx = Math.round(rx * cos + ry * sin + cx);
      const sy = Math.round(-rx * sin + ry * cos + cy);
      if (sx >= 0 && sx < w && sy >= 0 && sy < h) {
        out[dy * w + dx] = data[sy * w + sx];
      }
    }
  }
  return { width: w, height: h, data: out };
}

/** Bridges 1px perforated gaps in dot-matrix thermal printer receipts without merging neighboring chars. */
export function bridgeThermalDots(bin: BinaryImage): BinaryImage {
  const { width: w, height: h, data } = bin;
  const out = new Uint8Array(data);
  if (w < 5 || h < 5) return { width: w, height: h, data: out };

  for (let y = 1; y < h - 1; y++) {
    const base = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = base + x;
      if (data[idx]) continue;
      if (data[idx - w] && data[idx + w]) {
        out[idx] = 1;
        continue;
      }
      if (data[idx - 1] && data[idx + 1]) {
        let localInk = 0;
        const ny0 = Math.max(0, y - 2);
        const ny1 = Math.min(h - 1, y + 2);
        for (let ny = ny0; ny <= ny1; ny++) {
          const nBase = ny * w;
          localInk +=
            data[nBase + x - 1] + data[nBase + x] + data[nBase + x + 1];
        }
        if (localInk <= 7) out[idx] = 1;
      }
    }
  }
  return { width: w, height: h, data: out };
}

export interface CharBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  spaceBefore: boolean;
}

export interface LineSegmentation {
  y0: number;
  y1: number;
  chars: CharBox[];
}

/** Segments a binary image into ordered text lines and bounding boxes per character. */
export function segmentLinesAndChars(bin: BinaryImage): LineSegmentation[] {
  const { width: w, height: h, data } = bin;
  if (w === 0 || h === 0) return [];

  const rowInk = new Int32Array(h);
  for (let y = 0; y < h; y++) {
    let c = 0;
    const base = y * w;
    for (let x = 0; x < w; x++) c += data[base + x];
    rowInk[y] = c;
  }

  // Detect horizontal line bands while ignoring full-width divider lines
  const rawBands: { y0: number; y1: number }[] = [];
  let inBand = false;
  let bStart = 0;
  for (let y = 0; y < h; y++) {
    const active = rowInk[y] >= 2 && (w < 80 || rowInk[y] < w * 0.85);
    if (active && !inBand) {
      inBand = true;
      bStart = y;
    } else if (!active && inBand) {
      inBand = false;
      rawBands.push({ y0: bStart, y1: y - 1 });
    }
  }
  if (inBand) rawBands.push({ y0: bStart, y1: h - 1 });

  // Merge 1px gaps caused by punctuation / diacritics / broken scans
  const bands: { y0: number; y1: number }[] = [];
  for (const b of rawBands) {
    const prev = bands[bands.length - 1];
    if (prev && b.y0 - prev.y1 <= 2) {
      prev.y1 = b.y1;
    } else {
      bands.push({ ...b });
    }
  }

  const lines: LineSegmentation[] = [];
  for (const b of bands) {
    const lineH = b.y1 - b.y0 + 1;
    if (lineH < 5) continue;

    // Column ink histogram within band
    const colInk = new Int32Array(w);
    for (let x = 0; x < w; x++) {
      let c = 0;
      for (let y = b.y0; y <= b.y1; y++) {
        c += data[y * w + x];
      }
      colInk[x] = c;
    }

    const colRuns: { x0: number; x1: number }[] = [];
    let inCol = false;
    let cStart = 0;
    for (let x = 0; x < w; x++) {
      if (colInk[x] > 0 && !inCol) {
        inCol = true;
        cStart = x;
      } else if (colInk[x] === 0 && inCol) {
        inCol = false;
        colRuns.push({ x0: cStart, x1: x - 1 });
      }
    }
    if (inCol) colRuns.push({ x0: cStart, x1: w - 1 });

    // Split touching glyph runs whose width > 1.35 * lineH at local minimum ink valley
    const splitRuns: { x0: number; x1: number }[] = [];
    const queue = [...colRuns];
    while (queue.length > 0) {
      const run = queue.shift();
      if (!run) break;
      const rw = run.x1 - run.x0 + 1;
      if (rw > Math.max(8, lineH * 1.35)) {
        const margin = Math.max(2, Math.floor(rw * 0.25));
        let bestX = -1;
        let bestInk = Infinity;
        for (let x = run.x0 + margin; x <= run.x1 - margin; x++) {
          if (colInk[x] < bestInk) {
            bestInk = colInk[x];
            bestX = x;
          }
        }
        if (
          bestX > run.x0 &&
          bestX < run.x1 &&
          bestInk <= Math.max(2, lineH * 0.35)
        ) {
          queue.unshift({ x0: bestX + 1, x1: run.x1 });
          queue.unshift({ x0: run.x0, x1: bestX - 1 });
          continue;
        }
      }
      splitRuns.push(run);
    }

    // Tighten y-bounds per character box & drop noise specks
    const tightBoxes: Omit<CharBox, 'spaceBefore'>[] = [];
    for (const run of splitRuns) {
      let minY = b.y1;
      let maxY = b.y0;
      let inkCount = 0;
      for (let y = b.y0; y <= b.y1; y++) {
        for (let x = run.x0; x <= run.x1; x++) {
          if (data[y * w + x]) {
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
            inkCount++;
          }
        }
      }
      const bw = run.x1 - run.x0 + 1;
      const bh = maxY - minY + 1;
      if (inkCount < 3 || (bw <= 1 && bh <= 2)) continue;
      // Ignore tall vertical borders
      if (
        bw <= 2 &&
        bh > lineH * 0.9 &&
        inkCount >= bh - 1 &&
        splitRuns.length > 2
      ) {
        // Could be '1' or border; only drop if it sits at far edge and touches full image border
        if (run.x0 <= 2 || run.x1 >= w - 3) continue;
      }
      tightBoxes.push({ x0: run.x0, y0: minY, x1: run.x1, y1: maxY });
    }
    if (tightBoxes.length === 0) continue;

    // Median character width helps decide inter-word spaces cleanly
    const widths = tightBoxes
      .map((box) => box.x1 - box.x0 + 1)
      .sort((a, b) => a - b);
    const medW = widths[Math.floor(widths.length / 2)] || 6;
    const spaceThreshold = Math.max(3, medW * 0.45);

    const chars: CharBox[] = tightBoxes.map((box, idx) => {
      const gap = idx === 0 ? 0 : box.x0 - tightBoxes[idx - 1].x1 - 1;
      return { ...box, spaceBefore: idx > 0 && gap >= spaceThreshold };
    });
    lines.push({ y0: b.y0, y1: b.y1, chars });
  }

  return lines;
}

/** Counts enclosed background loops inside a 16x24 glyph crop (split into top/bottom halves too). */
function countEnclosedHoles(bitmap: Uint8Array): {
  total: number;
  top: number;
  bot: number;
} {
  // Pad by 1px border of 0 so edge-touching regions flood-fill to exterior
  const pw = NORM_W + 2;
  const ph = NORM_H + 2;
  const visited = new Uint8Array(pw * ph);

  const isBg = (px: number, py: number) => {
    if (px === 0 || py === 0 || px === pw - 1 || py === ph - 1) return true;
    return bitmap[(py - 1) * NORM_W + (px - 1)] === 0;
  };

  const q: number[] = [0];
  visited[0] = 1;
  while (q.length > 0) {
    const cur = q.pop();
    if (cur === undefined) break;
    const cx = cur % pw;
    const cy = Math.floor(cur / pw);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= pw || ny >= ph) continue;
      const ni = ny * pw + nx;
      if (!visited[ni] && isBg(nx, ny)) {
        visited[ni] = 1;
        q.push(ni);
      }
    }
  }

  let total = 0;
  let top = 0;
  let bot = 0;
  for (let py = 1; py < ph - 1; py++) {
    for (let px = 1; px < pw - 1; px++) {
      const pi = py * pw + px;
      if (!visited[pi] && isBg(px, py)) {
        let size = 0;
        let sumY = 0;
        const cq: number[] = [pi];
        visited[pi] = 1;
        while (cq.length > 0) {
          const cur = cq.pop();
          if (cur === undefined) break;
          const cx = cur % pw;
          const cy = Math.floor(cur / pw);
          size++;
          sumY += cy - 1;
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 1 || ny < 1 || nx >= pw - 1 || ny >= ph - 1) continue;
            const ni = ny * pw + nx;
            if (!visited[ni] && isBg(nx, ny)) {
              visited[ni] = 1;
              cq.push(ni);
            }
          }
        }
        if (size >= 3) {
          total++;
          if (sumY / size < NORM_H / 2) top++;
          else bot++;
        }
      }
    }
  }
  return { total, top, bot };
}

/** Resamples any cropped glyph rectangle into a normalized 16x24 foreground mask. */
export function normalizeGlyph(
  bin: BinaryImage,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): GlyphTemplate {
  const srcW = Math.max(1, x1 - x0 + 1);
  const srcH = Math.max(1, y1 - y0 + 1);
  const bitmap = new Uint8Array(NORM_W * NORM_H);

  for (let dy = 0; dy < NORM_H; dy++) {
    const sy0 = y0 + Math.floor((dy * srcH) / NORM_H);
    const sy1 = Math.max(sy0, y0 + Math.floor(((dy + 1) * srcH) / NORM_H) - 1);
    for (let dx = 0; dx < NORM_W; dx++) {
      const sx0 = x0 + Math.floor((dx * srcW) / NORM_W);
      const sx1 = Math.max(
        sx0,
        x0 + Math.floor(((dx + 1) * srcW) / NORM_W) - 1,
      );
      let hits = 0;
      let total = 0;
      for (let sy = sy0; sy <= Math.min(y1, sy1); sy++) {
        for (let sx = sx0; sx <= Math.min(x1, sx1); sx++) {
          hits += bin.data[sy * bin.width + sx];
          total++;
        }
      }
      bitmap[dy * NORM_W + dx] = hits * 2 >= total && hits > 0 ? 1 : 0;
    }
  }

  const hInfo = countEnclosedHoles(bitmap);
  return {
    char: '?',
    bitmap,
    aspect: srcW / srcH,
    holes: hInfo.total,
    topHoles: hInfo.top,
    botHoles: hInfo.bot,
  };
}

let cachedDefaultTemplates: GlyphTemplate[] | null = null;
let cachedBrowserTemplates: GlyphTemplate[] | null = null;

/** Tight bounding box around all foreground ink pixels in a single-glyph BinaryImage. */
function tightInkBounds(
  bin: BinaryImage,
): { x0: number; y0: number; x1: number; y1: number } | null {
  const { width: w, height: h, data } = bin;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    const base = y * w;
    for (let x = 0; x < w; x++) {
      if (data[base + x]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return x1 >= x0 && y1 >= y0 ? { x0, y0, x1, y1 } : null;
}

function compilePixelFontTemplates(
  font: Record<string, string[]>,
): GlyphTemplate[] {
  const out: GlyphTemplate[] = [];
  const scale = 3;
  for (const [ch, rows] of Object.entries(font)) {
    const h = rows.length;
    const w = rows[0].length;
    const bw = w * scale;
    const bh = h * scale;
    const bin: BinaryImage = {
      width: bw,
      height: bh,
      data: new Uint8Array(bw * bh),
    };
    for (let ry = 0; ry < h; ry++) {
      for (let rx = 0; rx < w; rx++) {
        if (rows[ry][rx] === '1') {
          for (let sy = 0; sy < scale; sy++) {
            for (let sx = 0; sx < scale; sx++) {
              bin.data[(ry * scale + sy) * bw + (rx * scale + sx)] = 1;
            }
          }
        }
      }
    }
    const box = tightInkBounds(bin) ?? { x0: 0, y0: 0, x1: bw - 1, y1: bh - 1 };
    const norm = normalizeGlyph(bin, box.x0, box.y0, box.x1, box.y1);
    norm.char = ch;
    out.push(norm);
  }
  return out;
}

/** Renders crisp procedural 5x7 & condensed 5x9 thermal receipt font bitmaps for zero-DOM execution. */
export function getDefaultGlyphTemplates(): GlyphTemplate[] {
  if (cachedDefaultTemplates) return cachedDefaultTemplates;
  cachedDefaultTemplates = [
    ...compilePixelFontTemplates(FONT_5X7),
    ...compilePixelFontTemplates(THERMAL_FONT_5X9),
  ];
  return cachedDefaultTemplates;
}

/** Browser-only helper that captures normalized 16x24 glyphs from actual system/Arial/monospace fonts. */
export function getBrowserFontTemplates(): GlyphTemplate[] {
  if (cachedBrowserTemplates) return cachedBrowserTemplates;
  if (typeof document === 'undefined') return [];
  const charset = '0123456789ABCDEFGHIKLMNOPQRSTUVWXYZ/:#-.+';
  const fonts = [
    '700 28px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    '600 28px Arial, Helvetica, sans-serif',
    '700 28px ui-monospace, "Courier New", monospace',
  ];
  const out: GlyphTemplate[] = [];
  const canvas = document.createElement('canvas');
  canvas.width = 48;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];

  for (const font of fonts) {
    for (const ch of charset) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 48, 48);
      ctx.fillStyle = '#000000';
      ctx.font = font;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillText(ch, 24, 24);
      const imgData = ctx.getImageData(0, 0, 48, 48);
      const bin = binarizeGrayscale(rgbaToGrayscale(imgData.data, 48, 48));
      const c = tightInkBounds(bin);
      if (!c) continue;
      const tmpl = normalizeGlyph(bin, c.x0, c.y0, c.x1, c.y1);
      tmpl.char = ch;
      out.push(tmpl);
    }
  }
  cachedBrowserTemplates = out;
  return out;
}

/** Classifies a single normalized glyph against a bank of templates using IoU + topological loop penalties. */
export function classifyGlyph(
  glyph: GlyphTemplate,
  templates: GlyphTemplate[],
): { char: string; score: number } {
  let bestChar = '';
  let bestScore = -1;

  for (const t of templates) {
    // Aspect ratio filter for narrow punctuation ('/', '-', '.', ':', '1') vs wide glyphs
    const aspectRatio = Math.max(glyph.aspect, 0.1) / Math.max(t.aspect, 0.1);
    if (aspectRatio > 2.4 || aspectRatio < 0.42) continue;

    let inter = 0;
    let uni = 0;
    for (let i = 0; i < glyph.bitmap.length; i++) {
      const a = glyph.bitmap[i];
      const b = t.bitmap[i];
      if (a && b) inter++;
      if (a || b) uni++;
    }
    let score = uni > 0 ? inter / uni : 0;

    // Penalize aspect difference smoothly
    score -= Math.abs(Math.log(aspectRatio)) * 0.12;

    // Gentle topological reinforcement (0/D/O have 1 hole, 8/B have 2 holes, 6/9 have 1 top or bot hole)
    if (glyph.holes === t.holes) score += 0.06;
    if (glyph.topHoles === t.topHoles && glyph.botHoles === t.botHoles) {
      score += 0.04;
    }

    if (score > bestScore) {
      bestScore = score;
      bestChar = t.char;
    }
  }
  return { char: bestChar || '?', score: Math.max(0, bestScore) };
}

function recognizeSegmented(
  bin: BinaryImage,
  templates: GlyphTemplate[],
): { text: string; confidence: number; digits: number } {
  const lines = segmentLinesAndChars(bin);
  if (lines.length === 0) return { text: '', confidence: 0, digits: 0 };

  const textLines: string[] = [];
  let sumConf = 0;
  let charCount = 0;
  let digits = 0;

  for (const line of lines) {
    let lineStr = '';
    for (const c of line.chars) {
      if (c.spaceBefore && lineStr.length > 0) lineStr += ' ';
      const norm = normalizeGlyph(bin, c.x0, c.y0, c.x1, c.y1);
      const pred = classifyGlyph(norm, templates);
      lineStr += pred.char;
      sumConf += pred.score;
      charCount++;
      if (pred.char >= '0' && pred.char <= '9') digits++;
    }
    if (lineStr.trim()) textLines.push(lineStr.trim());
  }

  return {
    text: textLines.join('\n'),
    confidence: charCount > 0 ? sumConf / charCount : 0,
    digits,
  };
}

/** Runs deskew + segmented OCR (with thermal dot-matrix closing fallback) and returns text + confidence. */
export function recognizeBinaryImage(
  bin: BinaryImage,
  extraTemplates: GlyphTemplate[] = [],
): { text: string; confidence: number } {
  const templates = [...extraTemplates, ...getDefaultGlyphTemplates()];
  const deskewed = deskewBinaryImage(bin);
  const primary = recognizeSegmented(deskewed, templates);
  if (primary.confidence >= 0.68 && primary.digits >= 4) {
    return { text: primary.text, confidence: primary.confidence };
  }

  const bridged = recognizeSegmented(bridgeThermalDots(deskewed), templates);
  const best =
    bridged.confidence + Math.min(0.15, bridged.digits * 0.005) >
    primary.confidence + Math.min(0.15, primary.digits * 0.005)
      ? bridged
      : primary;
  return { text: best.text, confidence: best.confidence };
}

/** Repairs common OCR digit confusables in ball tokens while preserving explicit line markers A–F. */
function repairNumericLine(line: string): string {
  // Stitch split 2-digit numbers when isolated digits appear among 2-digit ball numbers (e.g. "03 14 2 3 37" -> "03 14 23 37")
  const stitched = line.replace(
    /(?<=(?:^|\s)\d{2}\s+)(\d)\s+(\d)(?=\s+\d{2}(?:\s|$))/g,
    '$1$2',
  );
  const tokens = stitched.trim().split(/\s+/);
  return tokens
    .map((tok, idx) => {
      // Preserve row marker A..F or DB/S if at start / short label
      if (idx === 0 && /^[A-FS]:?$/i.test(tok)) return tok.toUpperCase();
      if (
        /^(?:DB|ĐB|MAX|3D|PRO|POWER|MEGA|LOTTO|BINGO|KY|KỲ|NGAY)$/i.test(tok)
      ) {
        return tok.toUpperCase();
      }
      // If token looks mostly numeric or contains 2+ digit/confusable chars (excluding words), fix confusables
      if (/^[0-9OQDILZSBEG|]{2,4}$/i.test(tok) && /\d/.test(tok)) {
        return tok
          .replace(/[OQDoqd]/g, '0')
          .replace(/[Il|]/g, '1')
          .replace(/[Zz]/g, '2')
          .replace(/[Ss]/g, '5')
          .replace(/[B]/g, '8')
          .replace(/[G]/g, '6');
      }
      return tok;
    })
    .join(' ');
}

function detectGameFromText(
  text: string,
  picksFallback?: Pick[] | null,
): GameCode | null {
  if (/3D\s*PRO|MAX\s*3D\s*PRO|\b3DP\b/i.test(text)) return 'max3dpro';
  if (/3D\s*\+|3DC|\bMAX\s*3D\s*\+/i.test(text)) return 'max3dplus';
  const fromSms = parseSmsGame(text);
  if (fromSms) return fromSms;
  if (/MAX\s*3D|\b3D\b/i.test(text)) return 'max3d';
  if (/6\s*[/\\-]\s*55|\b655\b/i.test(text)) return 'power655';
  if (/6\s*[/\\-]\s*45|\b645\b/i.test(text)) return 'mega645';
  if (/5\s*[/\\-]\s*35|\b535\b/i.test(text)) return 'lotto535';
  if (/BINGO/i.test(text)) return 'bingo18';
  if (picksFallback && picksFallback.length > 0) {
    const first = picksFallback[0];
    if ('nums' in first) {
      if (first.special != null) return 'lotto535';
      return first.nums.some((n) => n > 45) ? 'power655' : 'mega645';
    }
    if ('a' in first) return 'max3dplus';
    if ('num' in first) return 'max3d';
    if ('bet' in first) return 'bingo18';
  }
  return null;
}

/** Parses raw recognized OCR text into structured game, picks, drawId, drawDate, stake, and editable inputText. */
export function extractTicketFromOcrText(
  rawText: string,
  fallbackGame?: GameCode,
): Omit<OcrScanResult, 'engine'> {
  const cleanedLines = rawText
    .split(/\r?\n/)
    .map((l) =>
      repairNumericLine(l.replace(/[,;]+/g, ' '))
        .replace(/\|+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean);
  const fullText = cleanedLines.join('\n');

  let game = detectGameFromText(fullText);
  const range = parseSmsDrawRange(fullText);
  const drawCount = range ? range.count : 1;
  const drawId =
    parseSmsDrawId(fullText) ??
    (range && range.startId > 0 ? range.startId : null);
  const drawDate = parseSmsDate(fullText);
  const stake = parseSmsStake(fullText);

  const unanchoredGames: GameCode[] = [
    'power655',
    'lotto535',
    'mega645',
    'max3dplus',
    'max3d',
    'max3dpro',
  ];
  const tryGames: GameCode[] = game
    ? game === 'max3d' && cleanedLines.some((l) => /\b\d{3}\s+\d{3}\b/.test(l))
      ? ['max3dplus', 'max3d']
      : game === 'max3d'
        ? ['max3d', 'max3dplus']
        : [game]
    : fallbackGame
      ? [fallbackGame, ...unanchoredGames.filter((x) => x !== fallbackGame)]
      : unanchoredGames;

  let picks: Pick[] = [];
  for (const candidateGame of tryGames) {
    const found: Pick[] = [];
    const seen = new Set<string>();

    // First try line-by-line extraction (ignores header/metadata lines cleanly)
    for (const line of cleanedLines) {
      // Skip lines that obviously only describe metadata (date/time/drawId/money without balls)
      const body = line
        .replace(/^[A-F]\s*[:.]?\s*/i, '')
        .replace(/\b(?:DB|ĐB|DAC BIET|SO DB)\b/gi, ' ');
      // Ignore pure draw/date lines
      if (
        /(?:k[ỳy]|#)\s*\d{3,6}/i.test(body) &&
        !/\b\d{2}\s+\d{2}\s+\d{2}/.test(body)
      ) {
        continue;
      }
      if (
        /^\s*\d{1,2}[/-]\d{1,2}[/-]20\d{2}/.test(body) &&
        !/\b\d{2}\s+\d{2}\s+\d{2}/.test(body)
      ) {
        continue;
      }
      const p = parsePick(candidateGame, body);
      if (p) {
        const key = pickToInputText(p);
        if (!seen.has(key)) {
          seen.add(key);
          found.push(p);
        }
      }
    }

    // Fallback to full SMS segment parser (handles multi-line/A..F SMS)
    if (found.length === 0) {
      const multi = parsePicks(candidateGame, fullText);
      if (multi && multi.length > 0) {
        for (const p of multi) {
          const key = pickToInputText(p);
          if (!seen.has(key)) {
            seen.add(key);
            found.push(p);
          }
        }
      }
    }

    if (found.length > 0) {
      picks = found;
      if (!game) {
        // Refine 6-ball range guess between power655 (1..55) and mega645 (1..45) using text clue or fallbackGame
        if (
          candidateGame === 'power655' &&
          fallbackGame === 'mega645' &&
          found.every((p) => 'nums' in p && p.nums.every((n) => n <= 45))
        ) {
          game = 'mega645';
        } else {
          game = candidateGame;
        }
      }
      break;
    }
  }

  // Try Vé Bao extraction when standard single/multi-line parsing found no line
  if (picks.length === 0) {
    const sysGames = (game ? [game] : tryGames).filter(isSystemBetGame);
    for (const candidateGame of sysGames) {
      for (const line of [...cleanedLines, fullText]) {
        const sys = parseSystemPick(candidateGame, line);
        if (sys?.ok) {
          picks = [systemPickToPick(sys.pick)];
          if (!game) game = candidateGame;
          break;
        }
      }
      if (picks.length > 0) break;
    }
  }

  return {
    rawText: fullText,
    game: game ?? detectGameFromText(fullText, picks) ?? fallbackGame ?? null,
    picks,
    inputText: picks.map((p) => pickToInputText(p)).join(' ; '),
    drawId,
    drawCount,
    drawDate,
    stake,
    confidence: picks.length > 0 ? 0.82 : 0,
  };
}

/** Draws an uploaded image Blob/Canvas onto an offscreen canvas with readable OCR dimensions. */
async function sourceToCanvas(
  source: Blob | HTMLCanvasElement,
): Promise<HTMLCanvasElement | null> {
  if (typeof document === 'undefined') return null;
  if ('getContext' in source && typeof source.getContext === 'function') {
    return source;
  }
  const url = URL.createObjectURL(source as Blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không mở được ảnh vé.'));
      el.src = url;
    });
    const maxDim = 1280;
    const minWidthTarget = 520;
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (w < minWidthTarget && w > 0) {
      const up = Math.min(2.5, minWidthTarget / w);
      w = Math.round(w * up);
      h = Math.round(h * up);
    }
    if (w > maxDim || h > maxDim) {
      const down = maxDim / Math.max(w, h);
      w = Math.round(w * down);
      h = Math.round(h * down);
    }
    const c = document.createElement('canvas');
    c.width = Math.max(1, w);
    c.height = Math.max(1, h);
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

interface BrowserTextDetector {
  detect(
    image: CanvasImageSource,
  ): Promise<{ rawValue: string; boundingBox?: { y: number; x: number } }[]>;
}

interface BrowserBarcodeDetector {
  detect(image: CanvasImageSource): Promise<{ rawValue?: string }[]>;
}

/** Rotates a grayscale image clockwise by 0, 90, 180, or 270 degrees. */
export function rotateGrayImage(img: GrayImage, deg: OcrRotation): GrayImage {
  if (deg === 0) return img;
  const { width: srcW, height: srcH, data } = img;
  if (deg === 180) {
    const out = new Uint8Array(srcW * srcH);
    for (let y = 0; y < srcH; y++) {
      const dstRow = (srcH - 1 - y) * srcW;
      const srcRow = y * srcW;
      for (let x = 0; x < srcW; x++) {
        out[dstRow + (srcW - 1 - x)] = data[srcRow + x];
      }
    }
    return { width: srcW, height: srcH, data: out };
  }
  const dstW = srcH;
  const dstH = srcW;
  const out = new Uint8Array(dstW * dstH);
  if (deg === 90) {
    for (let y = 0; y < srcH; y++) {
      const srcRow = y * srcW;
      const dstCol = srcH - 1 - y;
      for (let x = 0; x < srcW; x++) {
        out[x * dstW + dstCol] = data[srcRow + x];
      }
    }
    return { width: dstW, height: dstH, data: out };
  }
  // deg === 270 (90 CCW)
  for (let y = 0; y < srcH; y++) {
    const srcRow = y * srcW;
    for (let x = 0; x < srcW; x++) {
      out[(srcW - 1 - x) * dstW + y] = data[srcRow + x];
    }
  }
  return { width: dstW, height: dstH, data: out };
}

/** Rotates an offscreen canvas clockwise by 0, 90, 180, or 270 degrees. */
export function rotateCanvas(
  canvas: HTMLCanvasElement,
  deg: OcrRotation,
): HTMLCanvasElement {
  if (deg === 0 || typeof document === 'undefined') return canvas;
  const out = document.createElement('canvas');
  out.width = deg === 180 ? canvas.width : canvas.height;
  out.height = deg === 180 ? canvas.height : canvas.width;
  const ctx = out.getContext('2d');
  if (!ctx) return canvas;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return out;
}

/** Pure grayscale Canvas-OCR scanner with optional automatic 90/180/270-degree orientation fallback. */
export function scanGrayImage(
  gray: GrayImage,
  opts?: {
    fallbackGame?: GameCode;
    templates?: GlyphTemplate[];
    rotation?: OcrRotation;
    autoRotate?: boolean;
  },
): OcrScanResult {
  const templates = opts?.templates ?? [];
  const runAt = (deg: OcrRotation) => {
    const rotated = rotateGrayImage(gray, deg);
    const enhanced = enhanceThermalContrast(rotated);
    const bin = binarizeGrayscale(enhanced);
    const { text, confidence: recConf } = recognizeBinaryImage(bin, templates);
    const extracted = extractTicketFromOcrText(text, opts?.fallbackGame);
    const explicitGame = detectGameFromText(extracted.rawText) !== null;
    const res: OcrScanResult = {
      ...extracted,
      confidence:
        extracted.picks.length > 0
          ? Math.max(extracted.confidence, recConf)
          : recConf,
      engine: 'canvas',
      rotation: deg,
    };
    const score =
      res.picks.length === 0
        ? recConf * 0.1
        : 10 +
          recConf * 4 +
          (explicitGame ? 3 : 0) +
          (res.drawId != null ? 1 : 0) +
          (res.drawDate != null ? 1 : 0) +
          Math.min(res.picks.length, 6) * 0.25;
    return { res, recConf, explicitGame, score };
  };

  const initialDeg: OcrRotation = opts?.rotation ?? 0;
  const first = runAt(initialDeg);
  if (
    opts?.autoRotate === false ||
    (first.res.picks.length > 0 &&
      first.recConf >= 0.72 &&
      (first.explicitGame ||
        first.res.drawId !== null ||
        first.res.drawDate !== null))
  ) {
    return first.res;
  }

  let best = first;
  const isLandscape = gray.width > gray.height * 1.15;
  const order: OcrRotation[] = (
    isLandscape ? [90, 270, 180, 0] : [180, 90, 270, 0]
  ) as OcrRotation[];
  for (const deg of order) {
    if (deg === initialDeg) continue;
    const cand = runAt(deg);
    if (cand.score > best.score) {
      best = cand;
    }
    if (
      cand.explicitGame &&
      cand.recConf >= 0.78 &&
      cand.res.picks.length >= 1
    ) {
      break;
    }
  }
  return best.res;
}

/** Browser-side on-device ticket scanner: uses native BarcodeDetector/TextDetector when present, with pure-TS Canvas OCR and 90/180/270 auto-rotation fallback. */
export async function scanTicketImage(
  source: Blob | HTMLCanvasElement,
  opts?: {
    fallbackGame?: GameCode;
    preferCanvas?: boolean;
    rotation?: OcrRotation;
    autoRotate?: boolean;
  },
): Promise<OcrScanResult> {
  const initialDeg: OcrRotation = opts?.rotation ?? 0;
  const canvas = await sourceToCanvas(source);
  if (!canvas) {
    return {
      rawText: '',
      game: opts?.fallbackGame ?? null,
      picks: [],
      inputText: '',
      drawId: null,
      drawCount: 1,
      drawDate: null,
      stake: null,
      confidence: 0,
      engine: 'canvas',
      rotation: initialDeg,
    };
  }

  const activeCanvas = rotateCanvas(canvas, initialDeg);
  let barcodeHint: Omit<OcrScanResult, 'engine'> | null = null;

  // Try optional BarcodeDetector first when supported (captures metadata or full encoded ticket strings)
  const BarcodeDetectorApi = (
    globalThis as { BarcodeDetector?: new () => BrowserBarcodeDetector }
  ).BarcodeDetector;
  if (!opts?.preferCanvas && typeof BarcodeDetectorApi === 'function') {
    try {
      const bd = new BarcodeDetectorApi();
      const codes = await bd.detect(activeCanvas);
      if (Array.isArray(codes) && codes.length > 0) {
        const raw = codes
          .map((c) => c.rawValue ?? '')
          .filter(Boolean)
          .join('\n');
        if (raw) {
          const extracted = extractTicketFromOcrText(raw, opts?.fallbackGame);
          if (extracted.picks.length > 0) {
            return {
              ...extracted,
              engine: 'native',
              confidence: 0.95,
              rotation: initialDeg,
            };
          }
          barcodeHint = extracted;
        }
      }
    } catch {
      // Ignore unsupported formats or runtime BarcodeDetector errors
    }
  }

  const mergeHint = (res: OcrScanResult): OcrScanResult => {
    if (!barcodeHint) return res;
    return {
      ...res,
      game: res.game ?? barcodeHint.game,
      drawId: res.drawId ?? barcodeHint.drawId,
      drawDate: res.drawDate ?? barcodeHint.drawDate,
      stake: res.stake ?? barcodeHint.stake,
    };
  };

  // Try native browser TextDetector when available (zero-weight hardware OCR on supported Chromium builds)
  const TextDetectorApi = (
    globalThis as { TextDetector?: new () => BrowserTextDetector }
  ).TextDetector;
  if (!opts?.preferCanvas && typeof TextDetectorApi === 'function') {
    const orientOrder: OcrRotation[] =
      opts?.autoRotate === false
        ? [initialDeg]
        : [
            initialDeg,
            ...([90, 270, 180, 0] as OcrRotation[]).filter(
              (d) => d !== initialDeg,
            ),
          ];
    try {
      const detector = new TextDetectorApi();
      let bestNative: OcrScanResult | null = null;
      for (const deg of orientOrder) {
        const testCanvas =
          deg === initialDeg ? activeCanvas : rotateCanvas(canvas, deg);
        const blocks = await detector.detect(testCanvas);
        if (Array.isArray(blocks) && blocks.length > 0) {
          const sorted = blocks
            .slice()
            .sort(
              (a, b) =>
                (a.boundingBox?.y ?? 0) - (b.boundingBox?.y ?? 0) ||
                (a.boundingBox?.x ?? 0) - (b.boundingBox?.x ?? 0),
            );
          const joined = sorted.map((b) => b.rawValue).join('\n');
          const extracted = extractTicketFromOcrText(
            joined,
            opts?.fallbackGame,
          );
          if (extracted.picks.length > 0) {
            const candidate: OcrScanResult = {
              ...extracted,
              engine: 'native',
              confidence: 0.92,
              rotation: deg,
            };
            if (
              opts?.autoRotate === false ||
              detectGameFromText(extracted.rawText) !== null
            ) {
              return mergeHint(candidate);
            }
            if (
              !bestNative ||
              candidate.picks.length > bestNative.picks.length
            ) {
              bestNative = candidate;
            }
          }
        }
      }
      if (bestNative) {
        return mergeHint(bestNative);
      }
    } catch {
      // Fallback transparently to canvas OCR below
    }
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return mergeHint({
      rawText: '',
      game: opts?.fallbackGame ?? null,
      picks: [],
      inputText: '',
      drawId: null,
      drawCount: 1,
      drawDate: null,
      stake: null,
      confidence: 0,
      engine: 'canvas',
      rotation: initialDeg,
    });
  }
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const gray = rgbaToGrayscale(imgData.data, canvas.width, canvas.height);
  return mergeHint(
    scanGrayImage(gray, {
      fallbackGame: opts?.fallbackGame,
      templates: getBrowserFontTemplates(),
      rotation: initialDeg,
      autoRotate: opts?.autoRotate,
    }),
  );
}

/** Synchronous on-device OCR for an already-cropped HTMLCanvasElement. */
export function scanTicketCanvas(
  canvas: HTMLCanvasElement,
  opts?: {
    fallbackGame?: GameCode;
    rotation?: OcrRotation;
    autoRotate?: boolean;
  },
): OcrScanResult {
  const initialDeg: OcrRotation = opts?.rotation ?? 0;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      rawText: '',
      game: opts?.fallbackGame ?? null,
      picks: [],
      inputText: '',
      drawId: null,
      drawCount: 1,
      drawDate: null,
      stake: null,
      confidence: 0,
      engine: 'canvas',
      rotation: initialDeg,
    };
  }
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const gray = rgbaToGrayscale(imgData.data, canvas.width, canvas.height);
  return scanGrayImage(gray, {
    fallbackGame: opts?.fallbackGame,
    templates: getBrowserFontTemplates(),
    rotation: initialDeg,
    autoRotate: opts?.autoRotate,
  });
}

/** Converts a captured camera HTMLCanvasElement into an in-memory File so crop/rotate recovery tools work seamlessly. */
export function canvasToOcrFile(
  canvas: HTMLCanvasElement,
  fileName = 'camera-ticket.png',
): Promise<File | null> {
  return new Promise((resolve) => {
    try {
      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob((blob) => {
          if (!blob) {
            resolve(null);
            return;
          }
          resolve(
            new File([blob], fileName, {
              type: blob.type || 'image/png',
            }),
          );
        }, 'image/png');
        return;
      }
      resolve(null);
    } catch {
      resolve(null);
    }
  });
}
