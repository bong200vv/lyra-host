const INTERNAL_BASE_ORIGIN = "http://lyra.internal";
const CONTROL_CHAR_REGEX = /[\u0000-\u001f\u007f]/;

/**
 * Strictly validates an internal post-auth redirect target.
 * Rejects protocol-relative URLs, backslash bypasses (`/\evil.example`),
 * ASCII control characters (which WHATWG URL parsers strip before parsing),
 * and any cross-origin URL, always falling back to "/".
 */
export function resolveSafeRedirect(nextPath?: string | null): string {
  if (typeof nextPath !== "string" || nextPath.length === 0) {
    return "/";
  }

  if (CONTROL_CHAR_REGEX.test(nextPath)) {
    return "/";
  }

  if (
    !nextPath.startsWith("/") ||
    nextPath.startsWith("//") ||
    nextPath.includes("\\")
  ) {
    return "/";
  }

  try {
    const parsed = new URL(nextPath, INTERNAL_BASE_ORIGIN);
    if (
      parsed.origin !== INTERNAL_BASE_ORIGIN ||
      parsed.protocol !== "http:" ||
      parsed.host !== "lyra.internal" ||
      parsed.username !== "" ||
      parsed.password !== ""
    ) {
      return "/";
    }

    if (
      !parsed.pathname.startsWith("/") ||
      parsed.pathname.startsWith("//") ||
      parsed.pathname.includes("\\")
    ) {
      return "/";
    }

    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/";
  }
}
