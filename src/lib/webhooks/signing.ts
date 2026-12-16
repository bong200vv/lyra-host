import crypto from "node:crypto";

export const WEBHOOK_SECRET_PREFIX = "whsec_";
export const WEBHOOK_SECRET_RANDOM_BYTES = 24;
export const DEFAULT_SIGNATURE_TOLERANCE_SECONDS = 300;

const SIGNATURE_HEX_REGEX = /^[0-9a-f]{64}$/;
const TIMESTAMP_DIGITS_REGEX = /^\d{1,15}$/;

export interface SignedWebhookPayload {
  timestamp: number;
  v1: string;
  signature: string;
}

export function generateWebhookSecret(): string {
  return `${WEBHOOK_SECRET_PREFIX}${crypto.randomBytes(WEBHOOK_SECRET_RANDOM_BYTES).toString("hex")}`;
}

/**
 * Produces a redacted preview (e.g. `whsec_••••a1b2`) so SSR HTML and list
 * endpoints never expose raw signing secrets.
 */
export function maskWebhookSecret(secret: string): string {
  const trimmed = secret.trim();
  if (!trimmed) {
    return `${WEBHOOK_SECRET_PREFIX}••••`;
  }
  const suffix = trimmed.length >= 4 ? trimmed.slice(-4) : trimmed;
  const prefix = trimmed.startsWith(WEBHOOK_SECRET_PREFIX)
    ? WEBHOOK_SECRET_PREFIX
    : trimmed.slice(0, Math.min(6, trimmed.length));
  return `${prefix}••••${suffix}`;
}

export function computeWebhookSignatureHex(
  secret: string,
  timestampSeconds: number,
  payloadJson: string,
): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`${timestampSeconds}.${payloadJson}`)
    .digest("hex");
}

/**
 * Signs raw JSON body with `HMAC-SHA256(secret, `${t}.${payloadJson}`)`
 * and formats `X-Lyra-Signature: t=<unix_seconds>,v1=<64-hex>`.
 */
export function signWebhookPayload(
  secret: string,
  payloadJson: string,
  timestampSeconds?: number,
): SignedWebhookPayload {
  const t =
    typeof timestampSeconds === "number" && Number.isFinite(timestampSeconds)
      ? Math.floor(timestampSeconds)
      : Math.floor(Date.now() / 1000);
  const v1 = computeWebhookSignatureHex(secret, t, payloadJson);
  return {
    timestamp: t,
    v1,
    signature: `t=${t},v1=${v1}`,
  };
}

export function parseLyraSignatureHeader(
  headerValue: string,
): { timestamp: number; v1: string } | null {
  if (typeof headerValue !== "string" || headerValue.trim().length === 0) {
    return null;
  }

  let timestampRaw: string | null = null;
  let v1Raw: string | null = null;

  for (const segment of headerValue.split(",")) {
    const trimmed = segment.trim();
    if (!trimmed) {
      continue;
    }
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) {
      return null;
    }
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (key === "t") {
      if (timestampRaw !== null) {
        return null;
      }
      timestampRaw = val;
    } else if (key === "v1") {
      if (v1Raw !== null) {
        return null;
      }
      v1Raw = val.toLowerCase();
    }
  }

  if (!timestampRaw || !v1Raw) {
    return null;
  }

  if (!TIMESTAMP_DIGITS_REGEX.test(timestampRaw)) {
    return null;
  }
  if (!SIGNATURE_HEX_REGEX.test(v1Raw)) {
    return null;
  }

  const timestamp = Number.parseInt(timestampRaw, 10);
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    return null;
  }

  return { timestamp, v1: v1Raw };
}

/**
 * Verifies `X-Lyra-Signature` against raw payload bytes using constant-time
 * comparison and optional replay-window tolerance (default 300s; pass 0 to
 * skip age checks).
 */
export function verifyWebhookSignature(
  secret: string,
  payloadJson: string,
  headerValue: string,
  toleranceSeconds = DEFAULT_SIGNATURE_TOLERANCE_SECONDS,
  nowSeconds?: number,
): boolean {
  if (!secret || typeof payloadJson !== "string") {
    return false;
  }

  const parsed = parseLyraSignatureHeader(headerValue);
  if (!parsed) {
    return false;
  }

  if (toleranceSeconds > 0) {
    const now =
      typeof nowSeconds === "number" && Number.isFinite(nowSeconds)
        ? Math.floor(nowSeconds)
        : Math.floor(Date.now() / 1000);
    if (Math.abs(now - parsed.timestamp) > toleranceSeconds) {
      return false;
    }
  }

  const expectedHex = computeWebhookSignatureHex(
    secret,
    parsed.timestamp,
    payloadJson,
  );
  const expectedBuf = Buffer.from(expectedHex, "utf8");
  const actualBuf = Buffer.from(parsed.v1, "utf8");

  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}
