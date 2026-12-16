const DEFAULT_SAFE_COLOR = "#c50516";

const FORBIDDEN_COLOR_FRAGMENTS = [
  "<",
  ">",
  '"',
  "'",
  ";",
  "\\",
  "/*",
  "*/",
  "\n",
  "\r",
  "url(",
  "expression(",
];

const FORBIDDEN_COLOR_CONTROL_RE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const RGB_CHANNEL = "(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)";
const ALPHA_VALUE = "(?:0(?:\\.\\d{1,3})?|1(?:\\.0{1,3})?)";
const RGB_COLOR_RE = new RegExp(
  `^rgb\\( *${RGB_CHANNEL} *, *${RGB_CHANNEL} *, *${RGB_CHANNEL} *\\)$`,
  "i",
);
const RGBA_COLOR_RE = new RegExp(
  `^rgba\\( *${RGB_CHANNEL} *, *${RGB_CHANNEL} *, *${RGB_CHANNEL} *, *${ALPHA_VALUE} *\\)$`,
  "i",
);

const OKLCH_COLOR_RE =
  /^oklch\( *(?:0(?:\.\d{1,4})?|1(?:\.0{1,4})?|\d{1,2}(?:\.\d{1,2})?%|100%) +(?:0(?:\.\d{1,4})?) +(?:\d{1,3}(?:\.\d{1,2})?)(?: *\/ *(?:0(?:\.\d{1,4})?|1(?:\.0{1,4})?|\d{1,2}%|100%))? *\)$/i;

const SAFE_PREFIX_RE = /^[a-zA-Z][a-zA-Z0-9_-]{0,24}$/;

function isValidSafeColor(value: string): boolean {
  if (!value || value.length > 48 || FORBIDDEN_COLOR_CONTROL_RE.test(value)) {
    return false;
  }
  const lower = value.toLowerCase();
  for (const fragment of FORBIDDEN_COLOR_FRAGMENTS) {
    if (lower.includes(fragment)) {
      return false;
    }
  }
  return (
    HEX_COLOR_RE.test(value) ||
    RGB_COLOR_RE.test(value) ||
    RGBA_COLOR_RE.test(value) ||
    OKLCH_COLOR_RE.test(value)
  );
}

/**
 * Strictly validates an SVG/CSS color value against hex, rgb/rgba, or oklch allowlists.
 * Rejects XSS/attribute breakouts, CSS injection, url(), and malformed inputs.
 */
export function sanitizeColor(
  input: string | null | undefined,
  fallback = DEFAULT_SAFE_COLOR,
): string {
  const safeFallback =
    typeof fallback === "string" && isValidSafeColor(fallback.trim())
      ? fallback.trim()
      : DEFAULT_SAFE_COLOR;

  if (typeof input !== "string") {
    return safeFallback;
  }

  const trimmed = input.trim();
  if (!isValidSafeColor(trimmed)) {
    return safeFallback;
  }

  return trimmed;
}

/**
 * Drops unpaired UTF-16 high/low surrogates while preserving valid surrogate pairs.
 */
function stripUnpairedSurrogates(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 < input.length) {
        const next = input.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          out += input[i] + input[i + 1];
          i += 1;
          continue;
        }
      }
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) {
      continue;
    }
    out += input[i];
  }
  return out;
}

/**
 * Strips lone UTF-16 surrogates, XML 1.0 illegal control/non-characters, and
 * truncates strictly by Unicode code points (never splitting surrogate pairs).
 */
export function sanitizeXmlText(
  input: string | null | undefined,
  maxLength = 160,
): string {
  if (typeof input !== "string") {
    return "";
  }
  const cleaned = stripUnpairedSurrogates(input)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/[\ufffe\uffff]/g, "")
    .trim();

  return Array.from(cleaned)
    .slice(0, Math.max(1, maxLength))
    .join("");
}

/**
 * Escapes arbitrary user-supplied strings for safe XML/SVG text and attribute interpolation.
 */
export function escapeXml(
  input: string | null | undefined,
  maxLength = 160,
): string {
  const cleaned = sanitizeXmlText(input, maxLength);

  return cleaned
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Pure-JS 32-bit FNV-1a hash (100% isomorphic between Node SSR and Browser CSR).
 */
export function fnv1aHash32(seed: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Generates a collision-resistant, deterministic XML ID safe for SVG <defs>.
 */
export function makeDeterministicId(prefix: string, seed: string): string {
  const cleanPrefix =
    typeof prefix === "string" && SAFE_PREFIX_RE.test(prefix.trim())
      ? prefix.trim()
      : "lyra";
  const hex = fnv1aHash32(`${cleanPrefix}:${seed}`)
    .toString(16)
    .padStart(8, "0");
  return `${cleanPrefix}-${hex}`;
}

/**
 * Encodes an SVG string into a UTF-8 safe data URI (supports Japanese kanji and Unicode).
 */
export function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function parseSixDigitHex(
  hex: string,
): { r: number; g: number; b: number } | null {
  if (!/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(hex)) {
    return null;
  }
  const body =
    hex.length === 4
      ? `${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
      : hex.slice(1);
  return {
    r: Number.parseInt(body.slice(0, 2), 16),
    g: Number.parseInt(body.slice(2, 4), 16),
    b: Number.parseInt(body.slice(4, 6), 16),
  };
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function toHex(r: number, g: number, b: number): string {
  return `#${clampByte(r).toString(16).padStart(2, "0")}${clampByte(g)
    .toString(16)
    .padStart(2, "0")}${clampByte(b).toString(16).padStart(2, "0")}`;
}

/**
 * Computes cel-shaded highlight (delta > 0) or cool-slate shadow (delta < 0)
 * for 3/6-digit hex colors. For rgb/oklch/8-digit hex inputs, returns the sanitized
 * color so callers can rely on translucent cel shadow/highlight overlays.
 */
export function shiftHexLuminance(
  color: string,
  delta: number,
  fallbackHex = DEFAULT_SAFE_COLOR,
): string {
  const safe = sanitizeColor(color, fallbackHex);
  const rgb = parseSixDigitHex(safe);
  if (!rgb) {
    return safe;
  }

  const amount = Math.max(-0.85, Math.min(0.85, delta));
  if (amount >= 0) {
    return toHex(
      rgb.r + (255 - rgb.r) * amount,
      rgb.g + (255 - rgb.g) * amount,
      rgb.b + (255 - rgb.b) * amount,
    );
  }

  // Blend toward deep cool sumi-indigo shadow (#101728) for authentic anime cel shading
  const shadowMix = Math.abs(amount);
  return toHex(
    rgb.r + (16 - rgb.r) * shadowMix,
    rgb.g + (23 - rgb.g) * shadowMix,
    rgb.b + (40 - rgb.b) * shadowMix,
  );
}
