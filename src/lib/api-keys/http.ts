import { NextResponse } from "next/server";
import { AuthError, toErrorResponse } from "@/lib/auth/errors";
import { StorageError } from "@/lib/storage/types";
import { applyRateLimitHeaders, type RateLimitResult } from "./rate-limit";

export class RateLimitError extends AuthError {
  readonly rateLimit: RateLimitResult;

  constructor(rateLimit: RateLimitResult, message?: string) {
    const retryAfter = Math.max(1, rateLimit.retryAfterSeconds);
    super(
      message ??
        `API rate limit exceeded (${rateLimit.limit} requests per window). Retry after ${retryAfter}s.`,
      429,
      "RATE_LIMIT_EXCEEDED",
      {
        retryAfter,
        limit: rateLimit.limit,
        remaining: 0,
        resetAt: new Date(rateLimit.resetAtMs).toISOString(),
      },
    );
    this.name = "RateLimitError";
    this.rateLimit = rateLimit;
  }
}

export class V1ApiError extends AuthError {
  readonly rateLimit: RateLimitResult | null;

  constructor(
    message: string,
    status = 400,
    code = "API_ERROR",
    details?: Record<string, unknown>,
    rateLimit?: RateLimitResult | null,
  ) {
    super(message, status, code, details);
    this.name = "V1ApiError";
    this.rateLimit = rateLimit ?? null;
  }
}

export function v1Json(
  body: unknown,
  init?: ResponseInit,
  rateLimit?: RateLimitResult | null,
): NextResponse {
  const res = NextResponse.json(body, init);
  return applyRateLimitHeaders(res, rateLimit);
}

export function toV1ErrorResponse(
  error: unknown,
  rateLimit?: RateLimitResult | null,
): NextResponse {
  if (error instanceof RateLimitError) {
    const retryAfter = Math.max(1, error.rateLimit.retryAfterSeconds);
    const res = NextResponse.json(
      {
        error: error.message,
        code: "RATE_LIMIT_EXCEEDED",
        retryAfter,
        limit: error.rateLimit.limit,
        remaining: 0,
        resetAt: new Date(error.rateLimit.resetAtMs).toISOString(),
      },
      { status: 429 },
    );
    return applyRateLimitHeaders(res, error.rateLimit);
  }

  const effectiveRateLimit =
    error instanceof V1ApiError && error.rateLimit
      ? error.rateLimit
      : rateLimit;

  if (error instanceof StorageError) {
    const res = NextResponse.json(
      {
        error: error.message,
        code: error.code,
        ...(error.details ? { details: error.details } : {}),
      },
      { status: error.status },
    );
    return applyRateLimitHeaders(res, effectiveRateLimit);
  }

  const res = toErrorResponse(error);
  return applyRateLimitHeaders(res, effectiveRateLimit);
}
