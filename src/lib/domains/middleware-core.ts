import { NextResponse, type NextRequest } from "next/server";
import {
  renderEmbedBlockedHtml,
  renderPrivateForbiddenHtml,
} from "@/lib/publishing/error-html";

/**
 * Pure Edge-runtime middleware core (ZERO Node.js built-in imports).
 * Parity with src/lib/slugs.ts is enforced by tests/m3-middleware.test.ts.
 */

export const EDGE_RESERVED_SLUGS = [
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

export const EDGE_RESERVED_SLUG_SET: ReadonlySet<string> = new Set<string>(
  EDGE_RESERVED_SLUGS,
);

export const EDGE_SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])?$/;
export const EDGE_HANDLE_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/;

const SUBDOMAIN_BYPASS_PREFIXES = [
  "/_next/",
  "/api/",
  "/fonts/",
  "/skill/",
] as const;

const SUBDOMAIN_BYPASS_EXACT = new Set<string>([
  "/favicon.ico",
  "/icon.svg",
  "/sitemap.xml",
  "/robots.txt",
  "/llms.txt",
]);

const HOST_CONTROL_OR_SPACE_RE = /[\u0000-\u001f\u007f\s]/;
const VIEWER_OR_EMBED_RE = /^\/(s|embed)\/([^/]+)\/?$/;
const HANDLE_PATH_RE = /^\/@([^/]+)\/?$/;

export interface AccessCheckDecision {
  exists: boolean;
  status:
    | "not_found"
    | "ok"
    | "paused"
    | "private_denied"
    | "gate_locked"
    | "embed_denied";
  httpStatus: 200 | 403 | 404;
  allowEmbed: boolean;
  noIndex: boolean;
}

export interface MiddlewareDeps {
  baseDomain?: string;
  fetchAccessCheck?: (
    req: NextRequest,
    route: "s" | "embed",
    slug: string,
  ) => Promise<AccessCheckDecision | null>;
}

export function isValidEdgeSlug(candidate: string): boolean {
  return (
    candidate.length >= 3 &&
    candidate.length <= 48 &&
    !candidate.includes("--") &&
    EDGE_SLUG_REGEX.test(candidate)
  );
}

export function isValidEdgeHandle(candidate: string): boolean {
  return (
    candidate.length >= 3 &&
    candidate.length <= 32 &&
    !candidate.includes("--") &&
    EDGE_HANDLE_REGEX.test(candidate) &&
    !EDGE_RESERVED_SLUG_SET.has(candidate)
  );
}

export function normalizeHostHeader(raw: string | null): string | null {
  if (!raw || typeof raw !== "string") {
    return null;
  }
  const first = raw.split(",")[0]?.trim().toLowerCase() ?? "";
  if (!first || HOST_CONTROL_OR_SPACE_RE.test(first)) {
    return null;
  }

  // Handle bracketed IPv6 e.g. [::1]:3000 -> [::1]
  if (first.startsWith("[")) {
    const endBracket = first.indexOf("]");
    if (endBracket === -1) {
      return null;
    }
    return first.slice(0, endBracket + 1);
  }

  // Strip optional :port and trailing DNS root dot(s)
  const withoutPort = first.replace(/:\d+$/, "");
  const cleaned = withoutPort.replace(/\.+$/, "");
  return cleaned.length > 0 ? cleaned : null;
}

export function getEdgeHostBaseDomain(override?: string): string {
  const raw =
    override ??
    process.env.HOST_BASE_DOMAIN ??
    process.env.NEXT_PUBLIC_HOST_BASE_DOMAIN ??
    "lyra.host";

  const cleaned = raw
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/^\.+/, "")
    .replace(/\/+.*$/, "")
    .replace(/:\d+$/, "")
    .replace(/\.+$/, "")
    .toLowerCase();

  return cleaned || "lyra.host";
}

function matchSubdomainFromHost(host: string, base: string): string | null {
  if (host === base) {
    return null;
  }
  const suffix = `.${base}`;
  if (!host.endsWith(suffix)) {
    return null;
  }
  const label = host.slice(0, -suffix.length);
  if (!label || label.includes(".")) {
    return null;
  }
  if (EDGE_RESERVED_SLUG_SET.has(label) || !isValidEdgeSlug(label)) {
    return null;
  }
  return label;
}

/**
 * Extracts a single-label, non-reserved project slug from Host (priority)
 * or X-Forwarded-Host (fallback behind reverse proxies).
 */
export function extractSubdomainSlug(
  req: Pick<NextRequest, "headers">,
  baseDomain?: string,
): string | null {
  const base = getEdgeHostBaseDomain(baseDomain);
  const directHost = normalizeHostHeader(req.headers.get("host"));

  if (directHost) {
    if (directHost === base || directHost.endsWith(`.${base}`)) {
      return matchSubdomainFromHost(directHost, base);
    }
  }

  const forwardedHost = normalizeHostHeader(
    req.headers.get("x-forwarded-host"),
  );
  if (forwardedHost) {
    return matchSubdomainFromHost(forwardedHost, base);
  }

  return null;
}

export function extractHandleRewrite(pathname: string): string | null {
  const match = HANDLE_PATH_RE.exec(pathname);
  if (!match) {
    return null;
  }
  const candidate = match[1].toLowerCase();
  if (!isValidEdgeHandle(candidate)) {
    return null;
  }
  return candidate;
}

export function resolveInternalOrigin(req: NextRequest): string {
  const rawHostname = req.nextUrl.hostname.toLowerCase();
  const port = req.nextUrl.port || process.env.PORT || "3000";

  if (
    rawHostname === "127.0.0.1" ||
    rawHostname === "localhost" ||
    rawHostname === "0.0.0.0" ||
    rawHostname === "::" ||
    rawHostname === "[::]" ||
    rawHostname === "::1" ||
    rawHostname === "[::1]"
  ) {
    const normalizedHost =
      rawHostname === "::1" || rawHostname === "[::1]"
        ? "[::1]"
        : "127.0.0.1";
    return `http://${normalizedHost}:${port}`;
  }

  const configured =
    process.env.APP_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // fall back to req.nextUrl.origin
    }
  }

  return req.nextUrl.origin;
}

export function applyBaseSecurityHeaders(headers: Headers): void {
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function isSubdomainBypassPath(pathname: string): boolean {
  if (SUBDOMAIN_BYPASS_EXACT.has(pathname)) {
    return true;
  }
  return SUBDOMAIN_BYPASS_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix),
  );
}

async function defaultFetchAccessCheck(
  req: NextRequest,
  route: "s" | "embed",
  slug: string,
): Promise<AccessCheckDecision | null> {
  try {
    const origin = resolveInternalOrigin(req);
    const checkUrl = `${origin}/api/publish/access-check?route=${route}&slug=${encodeURIComponent(slug)}`;
    const forwardHeaders = new Headers();
    forwardHeaders.set("x-lyra-internal-check", "1");
    const cookie = req.headers.get("cookie");
    if (cookie) {
      forwardHeaders.set("cookie", cookie);
    }

    const res = await fetch(checkUrl, {
      method: "GET",
      headers: forwardHeaders,
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });

    if (!res.ok) {
      return null;
    }

    const data = (await res.json()) as Partial<AccessCheckDecision>;
    if (
      typeof data.exists !== "boolean" ||
      typeof data.status !== "string" ||
      (data.httpStatus !== 200 &&
        data.httpStatus !== 403 &&
        data.httpStatus !== 404) ||
      typeof data.allowEmbed !== "boolean" ||
      typeof data.noIndex !== "boolean"
    ) {
      return null;
    }

    return data as AccessCheckDecision;
  } catch {
    return null;
  }
}

function buildRewriteUrl(req: NextRequest, targetPathname: string): URL {
  return new URL(`${targetPathname}${req.nextUrl.search}`, req.nextUrl.origin);
}

function buildPassOrRewrite(
  req: NextRequest,
  rewritePathname: string | null,
): NextResponse {
  if (rewritePathname) {
    return NextResponse.rewrite(buildRewriteUrl(req, rewritePathname));
  }
  return NextResponse.next();
}

export async function handleMiddleware(
  req: NextRequest,
  deps?: MiddlewareDeps,
): Promise<NextResponse> {
  const pathname = req.nextUrl.pathname;

  // Step 0: Internal access-check bypass (zero recursion)
  if (
    pathname === "/api/publish/access-check" ||
    req.headers.get("x-lyra-internal-check") === "1"
  ) {
    return NextResponse.next();
  }

  // Step 1: Subdomain routing (<slug>.<HOST_BASE_DOMAIN>)
  const subdomainSlug = extractSubdomainSlug(req, deps?.baseDomain);
  let rewritePathname: string | null = null;

  if (subdomainSlug && !isSubdomainBypassPath(pathname)) {
    if (pathname === "/") {
      rewritePathname = `/s/${subdomainSlug}`;
    } else if (pathname === "/embed" || pathname === "/embed/") {
      rewritePathname = `/embed/${subdomainSlug}`;
    }
  }

  // Step 2: Main-domain rewrites (/mcp and /@handle)
  if (rewritePathname === null) {
    if (pathname === "/mcp" || pathname === "/mcp/") {
      const res = NextResponse.rewrite(buildRewriteUrl(req, "/api/mcp"));
      applyBaseSecurityHeaders(res.headers);
      res.headers.set("X-Frame-Options", "SAMEORIGIN");
      return res;
    }

    const handle = extractHandleRewrite(pathname);
    if (handle) {
      const res = NextResponse.rewrite(buildRewriteUrl(req, `/u/${handle}`));
      applyBaseSecurityHeaders(res.headers);
      res.headers.set("X-Frame-Options", "SAMEORIGIN");
      return res;
    }
  }

  // Step 3: Detect hosted viewer (/s/[slug]) or embed (/embed/[slug])
  const effectivePathname = rewritePathname ?? pathname;
  const routeMatch = VIEWER_OR_EMBED_RE.exec(effectivePathname);

  if (!routeMatch) {
    const res = buildPassOrRewrite(req, rewritePathname);
    applyBaseSecurityHeaders(res.headers);
    res.headers.set("X-Frame-Options", "SAMEORIGIN");
    return res;
  }

  const routeKind = routeMatch[1] as "s" | "embed";
  const slug = decodeURIComponentSafe(routeMatch[2]).trim().toLowerCase();

  const checkFn = deps?.fetchAccessCheck ?? defaultFetchAccessCheck;
  let decision: AccessCheckDecision | null = null;
  try {
    decision = await checkFn(req, routeKind, slug);
  } catch {
    decision = null;
  }

  // Step 4A: Embed policy (/embed/[slug])
  if (routeKind === "embed") {
    if (
      !decision ||
      decision.httpStatus === 403 ||
      (decision.exists && !decision.allowEmbed)
    ) {
      const headers = new Headers();
      applyBaseSecurityHeaders(headers);
      headers.set("X-Frame-Options", "DENY");
      headers.set("Content-Security-Policy", "frame-ancestors 'none'");
      headers.set("X-Robots-Tag", "noindex, nofollow");
      headers.set("Cache-Control", "no-store");

      if (req.method === "HEAD") {
        return new NextResponse(null, { status: 403, headers });
      }

      headers.set("Content-Type", "text/html; charset=utf-8");
      const reason =
        decision?.status === "embed_denied" ? "embed_disabled" : "restricted";
      return new NextResponse(renderEmbedBlockedHtml(reason), {
        status: 403,
        headers,
      });
    }

    if (decision.status === "not_found") {
      const res = buildPassOrRewrite(req, rewritePathname);
      applyBaseSecurityHeaders(res.headers);
      res.headers.set("X-Frame-Options", "DENY");
      res.headers.set("Content-Security-Policy", "frame-ancestors 'none'");
      res.headers.set("X-Robots-Tag", "noindex, nofollow");
      return res;
    }

    // Allowed embed: explicitly omit X-Frame-Options and allow framing
    const res = buildPassOrRewrite(req, rewritePathname);
    applyBaseSecurityHeaders(res.headers);
    res.headers.delete("X-Frame-Options");
    res.headers.set("Content-Security-Policy", "frame-ancestors *");
    if (decision.noIndex) {
      res.headers.set("X-Robots-Tag", "noindex, nofollow");
    }
    return res;
  }

  // Step 4B: Hosted viewer policy (/s/[slug])
  if (decision && decision.httpStatus === 403) {
    const headers = new Headers();
    applyBaseSecurityHeaders(headers);
    headers.set("X-Frame-Options", "SAMEORIGIN");
    headers.set("X-Robots-Tag", "noindex, nofollow");
    headers.set("Cache-Control", "private, no-store");

    if (req.method === "HEAD") {
      return new NextResponse(null, { status: 403, headers });
    }

    headers.set("Content-Type", "text/html; charset=utf-8");
    return new NextResponse(renderPrivateForbiddenHtml(slug), {
      status: 403,
      headers,
    });
  }

  const res = buildPassOrRewrite(req, rewritePathname);
  applyBaseSecurityHeaders(res.headers);
  res.headers.set("X-Frame-Options", "SAMEORIGIN");
  if (decision?.noIndex) {
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return res;
}
