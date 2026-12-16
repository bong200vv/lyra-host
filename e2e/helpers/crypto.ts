import crypto from "node:crypto";

export interface ParsedLyraSignature {
  timestamp: string;
  signatureHex: string;
}

const SIGNATURE_REGEX = /^t=(\d+),v1=([a-f0-9]{64})$/;

export function parseLyraSignatureHeader(
  headerValue: string,
): ParsedLyraSignature | null {
  const trimmed = headerValue.trim();
  const match = SIGNATURE_REGEX.exec(trimmed);
  if (!match?.[1] || !match[2]) {
    return null;
  }
  return {
    timestamp: match[1],
    signatureHex: match[2],
  };
}

export function computeLyraWebhookSignature(
  secret: string,
  timestamp: string | number,
  rawBody: string,
): string {
  const ts = String(timestamp);
  const digest = crypto
    .createHmac("sha256", secret)
    .update(`${ts}.${rawBody}`)
    .digest("hex");
  return `t=${ts},v1=${digest}`;
}

export function verifyLyraWebhookSignature(
  secret: string,
  rawBody: string,
  signatureHeader: string,
): boolean {
  const parsed = parseLyraSignatureHeader(signatureHeader);
  if (!parsed) {
    return false;
  }

  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(`${parsed.timestamp}.${rawBody}`)
    .digest("hex");

  const expectedBuf = Buffer.from(expectedHex, "hex");
  const actualBuf = Buffer.from(parsed.signatureHex, "hex");
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}
