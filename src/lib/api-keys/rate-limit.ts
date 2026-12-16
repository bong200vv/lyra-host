import type { NextResponse } from "next/server";

export const DEFAULT_RATE_LIMIT_MAX = 120;
export const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_TRACKED_BUCKETS = 2000;

export interface RateLimitConfig {
  max: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  resetAtEpochSeconds: number;
  retryAfterSeconds: number;
}

interface RateLimitBucket {
  count: number;
  resetAtMs: number;
}

const globalForRateLimit = globalThis as typeof globalThis & {
  __lyraApiRateLimitBuckets?: Map<string, RateLimitBucket>;
};

function getBucketsMap(): Map<string, RateLimitBucket> {
  if (!globalForRateLimit.__lyraApiRateLimitBuckets) {
    globalForRateLimit.__lyraApiRateLimitBuckets = new Map();
  }
  return globalForRateLimit.__lyraApiRateLimitBuckets;
}

function parsePositiveIntEnv(
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = process.env[key]?.trim();
  if (!raw || !/^\d+$/.test(raw)) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(parsed) || parsed < min) {
    return fallback;
  }
  return Math.min(parsed, max);
}

export function getRateLimitConfig(): RateLimitConfig {
  return {
    max: parsePositiveIntEnv(
      "LYRA_API_RATE_LIMIT_MAX",
      DEFAULT_RATE_LIMIT_MAX,
      1,
      100_000,
    ),
    windowMs: parsePositiveIntEnv(
      "LYRA_API_RATE_LIMIT_WINDOW_MS",
      DEFAULT_RATE_LIMIT_WINDOW_MS,
      100,
      86_400_000,
    ),
  };
}

function pruneExpiredBuckets(
  buckets: Map<string, RateLimitBucket>,
  nowMs: number,
): void {
  if (buckets.size <= MAX_TRACKED_BUCKETS) {
    return;
  }
  for (const [key, entry] of buckets.entries()) {
    if (entry.resetAtMs <= nowMs) {
      buckets.delete(key);
    }
  }
  // If still oversized after removing expired entries, trim oldest insertion order
  if (buckets.size > MAX_TRACKED_BUCKETS) {
    const excess = buckets.size - MAX_TRACKED_BUCKETS;
    let removed = 0;
    for (const key of buckets.keys()) {
      buckets.delete(key);
      removed += 1;
      if (removed >= excess) {
        break;
      }
    }
  }
}

export function consumeApiRateLimit(
  bucketKey: string,
  nowMs: number = Date.now(),
  overrideConfig?: Partial<RateLimitConfig>,
): RateLimitResult {
  const base = getRateLimitConfig();
  const limit = overrideConfig?.max ?? base.max;
  const windowMs = overrideConfig?.windowMs ?? base.windowMs;
  const buckets = getBucketsMap();

  pruneExpiredBuckets(buckets, nowMs);

  const existing = buckets.get(bucketKey);
  if (!existing || existing.resetAtMs <= nowMs) {
    if (existing) {
      buckets.delete(bucketKey);
    }
    const resetAtMs = nowMs + windowMs;
    buckets.set(bucketKey, { count: 1, resetAtMs });
    return {
      allowed: true,
      limit,
      remaining: Math.max(0, limit - 1),
      resetAtMs,
      resetAtEpochSeconds: Math.ceil(resetAtMs / 1000),
      retryAfterSeconds: 0,
    };
  }

  if (existing.count >= limit) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((existing.resetAtMs - nowMs) / 1000),
    );
    return {
      allowed: false,
      limit,
      remaining: 0,
      resetAtMs: existing.resetAtMs,
      resetAtEpochSeconds: Math.ceil(existing.resetAtMs / 1000),
      retryAfterSeconds,
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - existing.count),
    resetAtMs: existing.resetAtMs,
    resetAtEpochSeconds: Math.ceil(existing.resetAtMs / 1000),
    retryAfterSeconds: 0,
  };
}

export function applyRateLimitHeaders(
  res: NextResponse,
  info?: RateLimitResult | null,
): NextResponse {
  if (!info) {
    return res;
  }
  res.headers.set("X-RateLimit-Limit", String(info.limit));
  res.headers.set("X-RateLimit-Remaining", String(info.remaining));
  res.headers.set("X-RateLimit-Reset", String(info.resetAtEpochSeconds));
  if (!info.allowed) {
    res.headers.set(
      "Retry-After",
      String(Math.max(1, info.retryAfterSeconds)),
    );
  }
  return res;
}

export function resetRateLimitsForTests(): void {
  globalForRateLimit.__lyraApiRateLimitBuckets?.clear();
}
