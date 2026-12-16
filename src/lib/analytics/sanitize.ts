/**
 * Sanitizes referrer URLs by rejecting non-HTTP(S) schemes and stripping
 * credentials, query strings, and fragments so secrets/PII never enter analytics.
 */
export function sanitizeReferrer(raw?: string | null): string {
  if (typeof raw !== "string") {
    return "";
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return "";
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return "";
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return "";
  }

  const origin = parsed.origin;
  const pathname = parsed.pathname || "/";
  const formatted = pathname === "/" ? origin : `${origin}${pathname}`;
  return formatted.slice(0, 200);
}

/**
 * Normalizes a UTM source token into a safe lowercase identifier (max 64 chars).
 */
export function sanitizeUtmSource(raw?: string | null): string {
  if (typeof raw !== "string") {
    return "";
  }
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "")
    .slice(0, 64);
  return cleaned;
}
