import crypto from "node:crypto";
import { getSessionSecret } from "@/lib/env";

const ISO_COUNTRY_RE = /^[A-Z]{2}$/;
const IGNORED_COUNTRY_CODES = new Set<string>(["XX", "T1"]);

export function getUtcDayBucket(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Computes a daily-rotating privacy-first HMAC-SHA-256 visitor bucket.
 * Raw IP and User-Agent are never persisted or exposed.
 */
export function hashVisitor(
  ip: string,
  userAgent: string,
  dayBucket: string,
  secret?: string,
): string {
  const key = secret ?? getSessionSecret();
  return crypto
    .createHmac("sha256", key)
    .update(`lyra-visitor:v1:${dayBucket}:${ip}:${userAgent.slice(0, 200)}`)
    .digest("hex")
    .slice(0, 32);
}

/**
 * Computes a zero-PII daily bucket for visitors sending DNT: 1.
 * Never reads or hashes IP address or User-Agent.
 */
export function hashDntVisitor(dayBucket: string, secret?: string): string {
  const key = secret ?? getSessionSecret();
  const digest = crypto
    .createHmac("sha256", key)
    .update(`lyra-dnt:v1:${dayBucket}`)
    .digest("hex")
    .slice(0, 24);
  return `dnt_${digest}`;
}

export function extractClientIp(headers: Headers): string {
  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp) {
    return cfIp;
  }
  const xff = headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) {
      return first;
    }
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }
  return "0.0.0.0";
}

export function extractCountryCode(headers: Headers): string {
  const raw =
    headers.get("cf-ipcountry")?.trim() ||
    headers.get("x-vercel-ip-country")?.trim() ||
    "";
  const upper = raw.toUpperCase();
  if (!ISO_COUNTRY_RE.test(upper) || IGNORED_COUNTRY_CODES.has(upper)) {
    return "";
  }
  return upper;
}

export function isDntEnabled(headers: Headers): boolean {
  return headers.get("dnt")?.trim() === "1";
}
