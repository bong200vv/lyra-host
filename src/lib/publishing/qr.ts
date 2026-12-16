import { escapeXml, sanitizeColor } from "@/lib/anime-art/sanitize";

/**
 * Pure-TypeScript ISO/IEC 18004 QR Code encoder (Byte mode, ECC Level M, Versions 1-15).
 * Zero Node.js imports, zero external dependencies, 100% deterministic and Client-Component safe.
 */

export interface QrMatrix {
  version: number;
  size: number;
  mask: number;
  quietZone: number;
  modules: boolean[][];
}

export interface QrSvgOptions {
  quietZone?: number;
  darkColor?: string;
  lightColor?: string;
  ariaLabel?: string;
}

interface QrVersionSpec {
  version: number;
  size: number;
  totalCodewords: number;
  dataCodewords: number;
  maxBytePayload: number;
  ecPerBlock: number;
  g1Blocks: number;
  g1Data: number;
  g2Blocks: number;
  g2Data: number;
  alignmentCenters: readonly number[];
}

const DEFAULT_QUIET_ZONE = 4;

/**
 * ISO/IEC 18004 ECC Level M specification for Versions 1 through 15 (up to 412 UTF-8 bytes).
 */
const QR_VERSION_SPECS: readonly QrVersionSpec[] = [
  { version: 1, size: 21, totalCodewords: 26, dataCodewords: 16, maxBytePayload: 14, ecPerBlock: 10, g1Blocks: 1, g1Data: 16, g2Blocks: 0, g2Data: 0, alignmentCenters: [] },
  { version: 2, size: 25, totalCodewords: 44, dataCodewords: 28, maxBytePayload: 26, ecPerBlock: 16, g1Blocks: 1, g1Data: 28, g2Blocks: 0, g2Data: 0, alignmentCenters: [6, 18] },
  { version: 3, size: 29, totalCodewords: 70, dataCodewords: 44, maxBytePayload: 42, ecPerBlock: 26, g1Blocks: 1, g1Data: 44, g2Blocks: 0, g2Data: 0, alignmentCenters: [6, 22] },
  { version: 4, size: 33, totalCodewords: 100, dataCodewords: 64, maxBytePayload: 62, ecPerBlock: 18, g1Blocks: 2, g1Data: 32, g2Blocks: 0, g2Data: 0, alignmentCenters: [6, 26] },
  { version: 5, size: 37, totalCodewords: 134, dataCodewords: 86, maxBytePayload: 84, ecPerBlock: 24, g1Blocks: 2, g1Data: 43, g2Blocks: 0, g2Data: 0, alignmentCenters: [6, 30] },
  { version: 6, size: 41, totalCodewords: 172, dataCodewords: 108, maxBytePayload: 106, ecPerBlock: 16, g1Blocks: 4, g1Data: 27, g2Blocks: 0, g2Data: 0, alignmentCenters: [6, 34] },
  { version: 7, size: 45, totalCodewords: 196, dataCodewords: 124, maxBytePayload: 122, ecPerBlock: 18, g1Blocks: 4, g1Data: 31, g2Blocks: 0, g2Data: 0, alignmentCenters: [6, 22, 38] },
  { version: 8, size: 49, totalCodewords: 242, dataCodewords: 154, maxBytePayload: 152, ecPerBlock: 22, g1Blocks: 2, g1Data: 38, g2Blocks: 2, g2Data: 39, alignmentCenters: [6, 24, 42] },
  { version: 9, size: 53, totalCodewords: 292, dataCodewords: 182, maxBytePayload: 180, ecPerBlock: 22, g1Blocks: 3, g1Data: 36, g2Blocks: 2, g2Data: 37, alignmentCenters: [6, 26, 46] },
  { version: 10, size: 57, totalCodewords: 346, dataCodewords: 216, maxBytePayload: 213, ecPerBlock: 26, g1Blocks: 4, g1Data: 43, g2Blocks: 1, g2Data: 44, alignmentCenters: [6, 28, 50] },
  { version: 11, size: 61, totalCodewords: 404, dataCodewords: 254, maxBytePayload: 251, ecPerBlock: 30, g1Blocks: 1, g1Data: 50, g2Blocks: 4, g2Data: 51, alignmentCenters: [6, 30, 54] },
  { version: 12, size: 65, totalCodewords: 466, dataCodewords: 290, maxBytePayload: 287, ecPerBlock: 22, g1Blocks: 6, g1Data: 36, g2Blocks: 2, g2Data: 37, alignmentCenters: [6, 32, 58] },
  { version: 13, size: 69, totalCodewords: 532, dataCodewords: 334, maxBytePayload: 331, ecPerBlock: 22, g1Blocks: 8, g1Data: 37, g2Blocks: 1, g2Data: 38, alignmentCenters: [6, 34, 62] },
  { version: 14, size: 73, totalCodewords: 581, dataCodewords: 365, maxBytePayload: 362, ecPerBlock: 24, g1Blocks: 4, g1Data: 40, g2Blocks: 5, g2Data: 41, alignmentCenters: [6, 26, 46, 66] },
  { version: 15, size: 77, totalCodewords: 655, dataCodewords: 415, maxBytePayload: 412, ecPerBlock: 24, g1Blocks: 5, g1Data: 41, g2Blocks: 5, g2Data: 42, alignmentCenters: [6, 26, 48, 70] },
];

// GF(256) lookup tables with ISO/IEC 18004 primitive polynomial 0x11D (x^8 + x^4 + x^3 + x^2 + 1)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) {
      x ^= 0x11d;
    }
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) {
    return 0;
  }
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

const RS_GENERATOR_CACHE = new Map<number, Uint8Array>();

function getRsGenerator(degree: number): Uint8Array {
  const cached = RS_GENERATOR_CACHE.get(degree);
  if (cached) {
    return cached;
  }
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  RS_GENERATOR_CACHE.set(degree, poly);
  return poly;
}

function computeRsRemainder(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = getRsGenerator(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ rem[0];
    for (let j = 0; j < ecCount - 1; j += 1) {
      rem[j] = rem[j + 1];
    }
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j += 1) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

function selectVersion(byteLength: number): QrVersionSpec {
  for (const spec of QR_VERSION_SPECS) {
    if (byteLength <= spec.maxBytePayload) {
      return spec;
    }
  }
  throw new Error(
    `QR payload (${byteLength} UTF-8 bytes) exceeds maximum supported length of 412 bytes.`,
  );
}

function encodeDataCodewords(
  bytes: Uint8Array,
  spec: QrVersionSpec,
): Uint8Array {
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >>> i) & 1);
    }
  };

  // Byte mode indicator = 0100
  pushBits(0b0100, 4);
  // Character count indicator: 8 bits for V1-V9, 16 bits for V10-V15
  pushBits(bytes.length, spec.version <= 9 ? 8 : 16);

  for (let i = 0; i < bytes.length; i += 1) {
    pushBits(bytes[i], 8);
  }

  const totalDataBits = spec.dataCodewords * 8;
  const terminatorLen = Math.min(4, totalDataBits - bits.length);
  pushBits(0, terminatorLen);

  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const data = new Uint8Array(spec.dataCodewords);
  let byteIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) {
      b = (b << 1) | bits[i + j];
    }
    data[byteIdx] = b;
    byteIdx += 1;
  }

  let padToggle = true;
  while (byteIdx < spec.dataCodewords) {
    data[byteIdx] = padToggle ? 0xec : 0x11;
    padToggle = !padToggle;
    byteIdx += 1;
  }

  return data;
}

function buildFinalCodewords(
  dataCodewords: Uint8Array,
  spec: QrVersionSpec,
): Uint8Array {
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;

  for (let b = 0; b < spec.g1Blocks; b += 1) {
    const block = dataCodewords.subarray(offset, offset + spec.g1Data);
    offset += spec.g1Data;
    dataBlocks.push(block);
    ecBlocks.push(computeRsRemainder(block, spec.ecPerBlock));
  }

  for (let b = 0; b < spec.g2Blocks; b += 1) {
    const block = dataCodewords.subarray(offset, offset + spec.g2Data);
    offset += spec.g2Data;
    dataBlocks.push(block);
    ecBlocks.push(computeRsRemainder(block, spec.ecPerBlock));
  }

  const maxDataLen = Math.max(spec.g1Data, spec.g2Data);
  const out = new Uint8Array(spec.totalCodewords);
  let outIdx = 0;

  for (let col = 0; col < maxDataLen; col += 1) {
    for (let b = 0; b < dataBlocks.length; b += 1) {
      if (col < dataBlocks[b].length) {
        out[outIdx] = dataBlocks[b][col];
        outIdx += 1;
      }
    }
  }

  for (let col = 0; col < spec.ecPerBlock; col += 1) {
    for (let b = 0; b < ecBlocks.length; b += 1) {
      out[outIdx] = ecBlocks[b][col];
      outIdx += 1;
    }
  }

  return out;
}

function createGrid(size: number): boolean[][] {
  return Array.from({ length: size }, () => Array<boolean>(size).fill(false));
}

function cloneGrid(grid: boolean[][]): boolean[][] {
  return grid.map((row) => row.slice());
}

function setFunctionModule(
  modules: boolean[][],
  isFunction: boolean[][],
  r: number,
  c: number,
  dark: boolean,
): void {
  if (r < 0 || c < 0 || r >= modules.length || c >= modules.length) {
    return;
  }
  modules[r][c] = dark;
  isFunction[r][c] = true;
}

function drawFinderPattern(
  modules: boolean[][],
  isFunction: boolean[][],
  topRow: number,
  leftCol: number,
): void {
  for (let dr = -1; dr <= 7; dr += 1) {
    for (let dc = -1; dc <= 7; dc += 1) {
      const r = topRow + dr;
      const c = leftCol + dc;
      if (r < 0 || c < 0 || r >= modules.length || c >= modules.length) {
        continue;
      }
      const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
      const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
      const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
      setFunctionModule(
        modules,
        isFunction,
        r,
        c,
        inOuter && (onBorder || inCenter),
      );
    }
  }
}

function drawAlignmentPattern(
  modules: boolean[][],
  isFunction: boolean[][],
  centerRow: number,
  centerCol: number,
): void {
  for (let dr = -2; dr <= 2; dr += 1) {
    for (let dc = -2; dc <= 2; dc += 1) {
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      setFunctionModule(
        modules,
        isFunction,
        centerRow + dr,
        centerCol + dc,
        dist !== 1,
      );
    }
  }
}

function computeFormatBits(mask: number): number {
  // ECC Level M format indicator is 00 per ISO/IEC 18004 Table 25
  const data = (0b00 << 3) | (mask & 0x7);
  let rem = data << 10;
  for (let i = 4; i >= 0; i -= 1) {
    if ((rem >>> (i + 10)) & 1) {
      rem ^= 0x537 << i;
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function computeVersionBits(version: number): number {
  let rem = version << 12;
  for (let i = 5; i >= 0; i -= 1) {
    if ((rem >>> (i + 12)) & 1) {
      rem ^= 0x1f25 << i;
    }
  }
  return (version << 12) | rem;
}

function drawFormatInfo(
  modules: boolean[][],
  isFunction: boolean[][],
  mask: number,
): void {
  const size = modules.length;
  const bits = computeFormatBits(mask);

  // Top-left copy: bit 14 (MSB) down to bit 0 (LSB)
  const copy1: Array<[number, number]> = [
    [8, 0],
    [8, 1],
    [8, 2],
    [8, 3],
    [8, 4],
    [8, 5],
    [8, 7],
    [8, 8],
    [7, 8],
    [5, 8],
    [4, 8],
    [3, 8],
    [2, 8],
    [1, 8],
    [0, 8],
  ];

  // Bottom-left + top-right split copy: bit 14 down to bit 0
  const copy2: Array<[number, number]> = [
    [size - 1, 8],
    [size - 2, 8],
    [size - 3, 8],
    [size - 4, 8],
    [size - 5, 8],
    [size - 6, 8],
    [size - 7, 8],
    [8, size - 8],
    [8, size - 7],
    [8, size - 6],
    [8, size - 5],
    [8, size - 4],
    [8, size - 3],
    [8, size - 2],
    [8, size - 1],
  ];

  for (let idx = 0; idx < 15; idx += 1) {
    const bitPos = 14 - idx;
    const dark = ((bits >>> bitPos) & 1) === 1;
    const [r1, c1] = copy1[idx];
    const [r2, c2] = copy2[idx];
    setFunctionModule(modules, isFunction, r1, c1, dark);
    setFunctionModule(modules, isFunction, r2, c2, dark);
  }
}

function drawVersionInfo(
  modules: boolean[][],
  isFunction: boolean[][],
  version: number,
): void {
  if (version < 7) {
    return;
  }
  const size = modules.length;
  const bits = computeVersionBits(version);
  for (let i = 0; i < 18; i += 1) {
    const dark = ((bits >>> i) & 1) === 1;
    const a = Math.floor(i / 3);
    const b = size - 11 + (i % 3);
    setFunctionModule(modules, isFunction, a, b, dark);
    setFunctionModule(modules, isFunction, b, a, dark);
  }
}

function drawFunctionPatterns(
  modules: boolean[][],
  isFunction: boolean[][],
  spec: QrVersionSpec,
): void {
  const { size, version, alignmentCenters } = spec;

  // Timing patterns
  for (let i = 0; i < size; i += 1) {
    setFunctionModule(modules, isFunction, 6, i, i % 2 === 0);
    setFunctionModule(modules, isFunction, i, 6, i % 2 === 0);
  }

  // Three 7x7 finder patterns + 1-module white separators
  drawFinderPattern(modules, isFunction, 0, 0);
  drawFinderPattern(modules, isFunction, 0, size - 7);
  drawFinderPattern(modules, isFunction, size - 7, 0);

  // Alignment patterns (skip the three finder corners)
  const nAlign = alignmentCenters.length;
  for (let i = 0; i < nAlign; i += 1) {
    for (let j = 0; j < nAlign; j += 1) {
      const isCorner =
        (i === 0 && j === 0) ||
        (i === 0 && j === nAlign - 1) ||
        (i === nAlign - 1 && j === 0);
      if (isCorner) {
        continue;
      }
      drawAlignmentPattern(
        modules,
        isFunction,
        alignmentCenters[i],
        alignmentCenters[j],
      );
    }
  }

  // Dark module at (4 * version + 9, 8)
  setFunctionModule(modules, isFunction, 4 * version + 9, 8, true);

  // Reserve format info modules (populated accurately per mask later)
  drawFormatInfo(modules, isFunction, 0);

  // Version info (V7+)
  drawVersionInfo(modules, isFunction, version);
}

function placeDataCodewords(
  modules: boolean[][],
  isFunction: boolean[][],
  codewords: Uint8Array,
): void {
  const size = modules.length;
  let bitIndex = 0;
  const totalBits = codewords.length * 8;
  let upward = true;

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) {
      right = 5;
    }
    for (let step = 0; step < size; step += 1) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const c = right - dx;
        if (isFunction[r][c]) {
          continue;
        }
        let dark = false;
        if (bitIndex < totalBits) {
          const byteVal = codewords[bitIndex >>> 3];
          dark = ((byteVal >>> (7 - (bitIndex & 7))) & 1) === 1;
          bitIndex += 1;
        }
        modules[r][c] = dark;
      }
    }
    upward = !upward;
  }
}

function shouldMaskFlip(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return false;
  }
}

function applyMask(
  baseModules: boolean[][],
  isFunction: boolean[][],
  mask: number,
): boolean[][] {
  const size = baseModules.length;
  const candidate = cloneGrid(baseModules);
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (!isFunction[r][c] && shouldMaskFlip(mask, r, c)) {
        candidate[r][c] = !candidate[r][c];
      }
    }
  }
  drawFormatInfo(candidate, isFunction, mask);
  return candidate;
}

const FINDER_LIKE_A = [true, false, true, true, true, false, true, false, false, false, false];
const FINDER_LIKE_B = [false, false, false, false, true, false, true, true, true, false, true];

function matchesPatternAt(line: boolean[], offset: number, pattern: boolean[]): boolean {
  for (let i = 0; i < pattern.length; i += 1) {
    if (line[offset + i] !== pattern[i]) {
      return false;
    }
  }
  return true;
}

function scorePenalty(modules: boolean[][]): number {
  const size = modules.length;
  let penalty = 0;

  // N1: Adjacent modules in row/column with same color (>= 5)
  for (let r = 0; r < size; r += 1) {
    let runColor = modules[r][0];
    let runLen = 1;
    for (let c = 1; c < size; c += 1) {
      if (modules[r][c] === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) {
          penalty += 3 + (runLen - 5);
        }
        runColor = modules[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) {
      penalty += 3 + (runLen - 5);
    }
  }

  for (let c = 0; c < size; c += 1) {
    let runColor = modules[0][c];
    let runLen = 1;
    for (let r = 1; r < size; r += 1) {
      if (modules[r][c] === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) {
          penalty += 3 + (runLen - 5);
        }
        runColor = modules[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) {
      penalty += 3 + (runLen - 5);
    }
  }

  // N2: 2x2 blocks of same color
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const color = modules[r][c];
      if (
        modules[r][c + 1] === color &&
        modules[r + 1][c] === color &&
        modules[r + 1][c + 1] === color
      ) {
        penalty += 3;
      }
    }
  }

  // N3: Finder-like 1:1:3:1:1 patterns with 4 light modules on either side
  for (let r = 0; r < size; r += 1) {
    const row = modules[r];
    for (let c = 0; c <= size - 11; c += 1) {
      if (
        matchesPatternAt(row, c, FINDER_LIKE_A) ||
        matchesPatternAt(row, c, FINDER_LIKE_B)
      ) {
        penalty += 40;
      }
    }
  }

  const colBuf = new Array<boolean>(size);
  for (let c = 0; c < size; c += 1) {
    for (let r = 0; r < size; r += 1) {
      colBuf[r] = modules[r][c];
    }
    for (let r = 0; r <= size - 11; r += 1) {
      if (
        matchesPatternAt(colBuf, r, FINDER_LIKE_A) ||
        matchesPatternAt(colBuf, r, FINDER_LIKE_B)
      ) {
        penalty += 40;
      }
    }
  }

  // N4: Dark module balance around 50%
  let darkCount = 0;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (modules[r][c]) {
        darkCount += 1;
      }
    }
  }
  const total = size * size;
  const k = Math.floor(Math.abs(darkCount * 20 - total * 10) / total);
  penalty += k * 10;

  return penalty;
}

/**
 * Encodes a UTF-8 string into an ISO/IEC 18004 QR Code matrix (Byte mode, ECC Level M).
 */
export function encodeQrMatrix(text: string): QrMatrix {
  if (typeof text !== "string" || text.length === 0) {
    throw new Error("QR input text must be a non-empty string.");
  }

  const bytes = new TextEncoder().encode(text);
  const spec = selectVersion(bytes.length);
  const dataCodewords = encodeDataCodewords(bytes, spec);
  const finalCodewords = buildFinalCodewords(dataCodewords, spec);

  const baseModules = createGrid(spec.size);
  const isFunction = createGrid(spec.size);

  drawFunctionPatterns(baseModules, isFunction, spec);
  placeDataCodewords(baseModules, isFunction, finalCodewords);

  let bestMask = 0;
  let bestScore = Number.POSITIVE_INFINITY;
  let bestModules = baseModules;

  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = applyMask(baseModules, isFunction, mask);
    const score = scorePenalty(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestMask = mask;
      bestModules = candidate;
    }
  }

  return {
    version: spec.version,
    size: spec.size,
    mask: bestMask,
    quietZone: DEFAULT_QUIET_ZONE,
    modules: bestModules,
  };
}

/**
 * Builds compact horizontal run-length SVG path commands for a QR matrix.
 */
export function buildQrSvgPath(matrix: QrMatrix, quietZone = matrix.quietZone): string {
  const parts: string[] = [];
  for (let r = 0; r < matrix.size; r += 1) {
    const row = matrix.modules[r];
    let c = 0;
    while (c < matrix.size) {
      if (!row[c]) {
        c += 1;
        continue;
      }
      const start = c;
      while (c < matrix.size && row[c]) {
        c += 1;
      }
      const len = c - start;
      parts.push(`M${start + quietZone} ${r + quietZone}h${len}v1h-${len}z`);
    }
  }
  return parts.join("");
}

/**
 * Generates a deterministic, self-contained, crisp square QR Code SVG string.
 * Zero external image URLs, zero gradients, XML-escaped aria-label.
 */
export function generateQrSvg(url: string, options: QrSvgOptions = {}): string {
  const matrix = encodeQrMatrix(url);
  const quietZone =
    typeof options.quietZone === "number" &&
    Number.isInteger(options.quietZone) &&
    options.quietZone >= 0 &&
    options.quietZone <= 12
      ? options.quietZone
      : DEFAULT_QUIET_ZONE;

  const dark = sanitizeColor(options.darkColor, "#141824");
  const light = sanitizeColor(options.lightColor, "#ffffff");
  const total = matrix.size + quietZone * 2;
  const label = escapeXml(options.ariaLabel ?? `QR code for ${url}`, 200);
  const pathData = buildQrSvgPath(matrix, quietZone);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="100%" height="100%" role="img" aria-label="${label}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${light}"/><path d="${pathData}" fill="${dark}"/></svg>`;
}
