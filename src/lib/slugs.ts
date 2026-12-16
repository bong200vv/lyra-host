import crypto from "node:crypto";
import type { SlugValidationResult } from "./types";

export const RESERVED_SLUGS = [
  "www",
  "api",
  "app",
  "admin",
  "auth",
  "billing",
  "cdn",
  "docs",
  "explore",
  "login",
  "signup",
  "mail",
  "mcp",
  "play",
  "pricing",
  "privacy",
  "security",
  "settings",
  "s",
  "embed",
  "studio",
  "status",
  "static",
  "terms",
  "about",
  "u",
  "dashboard",
] as const;

export const RESERVED_SLUG_SET: ReadonlySet<string> = new Set<string>(RESERVED_SLUGS);
export const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])?$/;
export const HANDLE_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/;
export const SLUG_MIN_LENGTH = 3;
export const SLUG_MAX_LENGTH = 48;
export const HANDLE_MIN_LENGTH = 3;
export const HANDLE_MAX_LENGTH = 32;

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUG_SET.has(slug.trim().toLowerCase());
}

export function normalizeSlug(input: string, maxLength = SLUG_MAX_LENGTH): string {
  const cleaned = input
    .replace(/[đĐ]/g, "d")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");

  return cleaned.slice(0, maxLength).replace(/-+$/g, "");
}

export function validateSlug(raw: string): SlugValidationResult {
  const trimmed = raw.trim();
  const normalized = normalizeSlug(raw);

  if (trimmed.length < SLUG_MIN_LENGTH) {
    return {
      valid: false,
      normalized,
      code: "INVALID_FORMAT",
      error: `Slug must be at least ${SLUG_MIN_LENGTH} characters long.`,
    };
  }

  if (trimmed.length > SLUG_MAX_LENGTH) {
    return {
      valid: false,
      normalized,
      code: "INVALID_FORMAT",
      error: `Slug must be at most ${SLUG_MAX_LENGTH} characters long.`,
    };
  }

  if (trimmed.includes("--")) {
    return {
      valid: false,
      normalized,
      code: "INVALID_FORMAT",
      error: "Slug cannot contain consecutive hyphens.",
    };
  }

  if (!SLUG_REGEX.test(trimmed)) {
    return {
      valid: false,
      normalized,
      code: "INVALID_FORMAT",
      error:
        "Slug must use lowercase letters, numbers, and single hyphens, starting and ending with a letter or number.",
    };
  }

  if (isReservedSlug(trimmed)) {
    return {
      valid: false,
      normalized,
      code: "RESERVED_SLUG",
      error: `"${trimmed}" is a reserved route and cannot be used as a slug.`,
    };
  }

  return {
    valid: true,
    normalized: trimmed,
  };
}

export function normalizeHandle(input: string): string {
  return normalizeSlug(input.replace(/^@+/, ""), HANDLE_MAX_LENGTH);
}

export function validateHandle(raw: string): SlugValidationResult {
  const trimmed = raw.trim().replace(/^@+/, "");
  const normalized = normalizeHandle(raw);

  if (trimmed.length < HANDLE_MIN_LENGTH) {
    return {
      valid: false,
      normalized,
      code: "INVALID_FORMAT",
      error: `Handle must be at least ${HANDLE_MIN_LENGTH} characters long.`,
    };
  }

  if (trimmed.length > HANDLE_MAX_LENGTH) {
    return {
      valid: false,
      normalized,
      code: "INVALID_FORMAT",
      error: `Handle must be at most ${HANDLE_MAX_LENGTH} characters long.`,
    };
  }

  if (trimmed.includes("--")) {
    return {
      valid: false,
      normalized,
      code: "INVALID_FORMAT",
      error: "Handle cannot contain consecutive hyphens.",
    };
  }

  if (!HANDLE_REGEX.test(trimmed)) {
    return {
      valid: false,
      normalized,
      code: "INVALID_FORMAT",
      error:
        "Handle must use lowercase letters, numbers, and single hyphens, starting and ending with a letter or number.",
    };
  }

  if (isReservedSlug(trimmed)) {
    return {
      valid: false,
      normalized,
      code: "RESERVED_SLUG",
      error: `"${trimmed}" is a reserved route and cannot be used as a handle.`,
    };
  }

  return {
    valid: true,
    normalized: trimmed,
  };
}

export function deriveHandleFromName(
  displayName: string,
  fallbackEmail?: string,
): string {
  let candidate = normalizeHandle(displayName);
  if (candidate.length < HANDLE_MIN_LENGTH && fallbackEmail) {
    const localPart = fallbackEmail.split("@")[0] ?? "";
    candidate = normalizeHandle(localPart);
  }
  if (candidate.length < HANDLE_MIN_LENGTH) {
    candidate = normalizeHandle(
      candidate ? `creator-${candidate}` : "creator",
    );
  }
  if (isReservedSlug(candidate)) {
    candidate = normalizeHandle(`${candidate}-creator`);
  }
  return candidate;
}

function sliceBase(base: string, maxLen: number): string {
  if (maxLen < 1) {
    return "";
  }
  return base.slice(0, maxLen).replace(/-+$/g, "");
}

function buildSuffixedCandidate(
  base: string,
  suffix: string,
  maxLen: number,
): string {
  const head = sliceBase(base, maxLen - suffix.length);
  if (!head) {
    return "";
  }
  return `${head}${suffix}`;
}

export async function generateUniqueSlug(
  baseInput: string,
  exists: (candidate: string) => boolean | Promise<boolean>,
  fallbackPrefix = "showcase",
  maxLength = SLUG_MAX_LENGTH,
): Promise<string> {
  const effectiveMax = Math.max(
    SLUG_MIN_LENGTH,
    Math.min(SLUG_MAX_LENGTH, Math.floor(maxLength)),
  );

  const isValidCandidate = (candidate: string): boolean => {
    if (candidate.length > effectiveMax) {
      return false;
    }
    return effectiveMax <= HANDLE_MAX_LENGTH
      ? validateHandle(candidate).valid
      : validateSlug(candidate).valid;
  };

  let base = normalizeSlug(baseInput, effectiveMax);
  if (base.length < SLUG_MIN_LENGTH) {
    base = normalizeSlug(
      base ? `${fallbackPrefix}-${base}` : fallbackPrefix,
      effectiveMax,
    );
  }
  if (isReservedSlug(base)) {
    const reservedSuffix =
      fallbackPrefix === "creator" ? "-creator" : "-studio";
    const suffixed = buildSuffixedCandidate(base, reservedSuffix, effectiveMax);
    base = normalizeSlug(suffixed || `${base}${reservedSuffix}`, effectiveMax);
  }

  if (isValidCandidate(base) && !(await exists(base))) {
    return base;
  }

  for (let n = 2; n <= 20; n += 1) {
    const suffix = `-${n}`;
    const candidate = buildSuffixedCandidate(base, suffix, effectiveMax);
    if (isValidCandidate(candidate) && !(await exists(candidate))) {
      return candidate;
    }
  }

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const rand = crypto.randomBytes(3).toString("hex").slice(0, 5);
    const suffix = `-${rand}`;
    const candidate = buildSuffixedCandidate(base, suffix, effectiveMax);
    if (isValidCandidate(candidate) && !(await exists(candidate))) {
      return candidate;
    }
  }

  throw new Error("Unable to allocate a unique slug after retries.");
}

export async function generateUniqueHandle(
  baseInput: string,
  exists: (candidate: string) => boolean | Promise<boolean>,
): Promise<string> {
  return generateUniqueSlug(baseInput, exists, "creator", HANDLE_MAX_LENGTH);
}
