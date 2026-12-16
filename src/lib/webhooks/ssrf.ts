import dns from "node:dns";
import net from "node:net";
import { AuthError } from "@/lib/auth/errors";
import {
  expandIpv6Hextets,
  isPublicIpAddress,
  type DnsLookupFn,
  type DnsRecord,
} from "@/lib/providers/ssrf";
import type {
  WebhookHostGuardResult,
  WebhookUrlValidationResult,
} from "./types";

const MAX_WEBHOOK_URL_LENGTH = 2048;

const BLOCKED_EXACT_HOSTS = new Set([
  "localhost",
  "localhost.localdomain",
  "localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
  "kubernetes.default",
  "kubernetes.default.svc",
  "host.docker.internal",
  "gateway.docker.internal",
]);

const BLOCKED_HOST_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".localdomain",
  ".home.arpa",
  ".arpa",
  ".lan",
  ".home",
  ".corp",
  ".intranet",
] as const;

const DNS_LABEL_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const NUMERIC_TLD_REGEX = /^\d+$/;

function stripIpv6Brackets(hostname: string): string {
  if (hostname.startsWith("[") && hostname.endsWith("]")) {
    return hostname.slice(1, -1);
  }
  return hostname;
}

/**
 * Blocks deprecated 6to4 IPv4 relay anycast range 192.88.99.0/24 in addition
 * to the comprehensive RFC 1918/loopback/link-local/CGNAT/reserved CIDRs in
 * `isPublicIpAddress`.
 */
function isDeprecated6to4Ipv4(ip: string): boolean {
  const parts = ip.split(".");
  if (parts.length !== 4) {
    return false;
  }
  return parts[0] === "192" && parts[1] === "88" && parts[2] === "99";
}

export function isPublicWebhookIp(ip: string): boolean {
  const trimmed = ip.trim();
  if (!isPublicIpAddress(trimmed)) {
    return false;
  }
  const ipVersion = net.isIP(trimmed);
  if (ipVersion === 4 && isDeprecated6to4Ipv4(trimmed)) {
    return false;
  }
  if (ipVersion === 6) {
    const h = expandIpv6Hextets(trimmed);
    if (
      !h ||
      (h[0] === 0 &&
        h[1] === 0 &&
        h[2] === 0 &&
        h[3] === 0 &&
        h[4] === 0 &&
        h[5] === 0xffff &&
        h[6] === 0xc058 &&
        (h[7] >>> 8) === 0x63)
    ) {
      return false;
    }
  }
  return true;
}

function extractRawAuthority(rawUrl: string): string {
  const schemeIdx = rawUrl.indexOf("://");
  if (schemeIdx === -1) {
    return "";
  }
  const rest = rawUrl.slice(schemeIdx + 3);
  const endIdx = rest.search(/[/?#]/);
  return endIdx === -1 ? rest : rest.slice(0, endIdx);
}

function isValidPublicDomainName(hostname: string): boolean {
  if (hostname.length === 0 || hostname.length > 253) {
    return false;
  }
  const labels = hostname.split(".");
  if (labels.length < 2) {
    return false;
  }
  for (const label of labels) {
    if (!DNS_LABEL_REGEX.test(label)) {
      return false;
    }
  }
  const tld = labels[labels.length - 1] ?? "";
  if (tld.length < 2 || NUMERIC_TLD_REGEX.test(tld)) {
    return false;
  }
  return true;
}

/**
 * Synchronous registration-time SSRF & URL validator.
 * Rejects private/loopback/metadata/link-local/ULA/non-HTTP(S) URLs while
 * allowing publicly routable domains including RFC 2606 hosts such as
 * `https://hooks.example.com/test`.
 */
export function validateWebhookUrl(rawUrl: unknown): WebhookUrlValidationResult {
  if (typeof rawUrl !== "string") {
    return {
      valid: false,
      code: "INVALID_WEBHOOK_URL",
      error: "Webhook URL must be a string.",
    };
  }

  if (/[\u0000-\u001f\u007f]/.test(rawUrl)) {
    return {
      valid: false,
      code: "SSRF_BLOCKED",
      error: "Webhook URL contains disallowed control characters.",
    };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      valid: false,
      code: "INVALID_WEBHOOK_URL",
      error: "Webhook URL is required.",
    };
  }

  if (trimmed.length > MAX_WEBHOOK_URL_LENGTH) {
    return {
      valid: false,
      code: "INVALID_WEBHOOK_URL",
      error: `Webhook URL must be at most ${MAX_WEBHOOK_URL_LENGTH} characters.`,
    };
  }

  if (/[\u0000-\u001f\u007f\s]/.test(trimmed) || trimmed.includes("\\")) {
    return {
      valid: false,
      code: "SSRF_BLOCKED",
      error: "Webhook URL contains disallowed whitespace, control characters, or backslashes.",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      code: "INVALID_WEBHOOK_URL",
      error: "Webhook URL is not a valid HTTP or HTTPS URL.",
    };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return {
      valid: false,
      code: "SSRF_BLOCKED",
      error: `Webhook URL protocol "${parsed.protocol}" is blocked. Only http: and https: are allowed.`,
    };
  }

  const rawAuthority = extractRawAuthority(trimmed);
  if (
    parsed.username !== "" ||
    parsed.password !== "" ||
    rawAuthority.includes("@")
  ) {
    return {
      valid: false,
      code: "SSRF_BLOCKED",
      error: "Webhook URL must not include embedded credentials or '@' in the host authority.",
    };
  }

  if (parsed.port === "0") {
    return {
      valid: false,
      code: "INVALID_WEBHOOK_URL",
      error: "Webhook URL port 0 is not allowed.",
    };
  }

  const rawHost = stripIpv6Brackets(parsed.hostname).toLowerCase();
  if (!rawHost || rawHost.includes("%")) {
    return {
      valid: false,
      code: "SSRF_BLOCKED",
      error: "Webhook URL hostname is invalid or contains a zone identifier.",
    };
  }

  const normalizedHost = rawHost.replace(/\.+$/, "");
  if (!normalizedHost) {
    return {
      valid: false,
      code: "INVALID_WEBHOOK_URL",
      error: "Webhook URL hostname cannot be empty.",
    };
  }

  if (BLOCKED_EXACT_HOSTS.has(normalizedHost)) {
    return {
      valid: false,
      code: "SSRF_BLOCKED",
      error: `Webhook target host "${normalizedHost}" is blocked for SSRF protection.`,
    };
  }

  for (const suffix of BLOCKED_HOST_SUFFIXES) {
    if (normalizedHost.endsWith(suffix)) {
      return {
        valid: false,
        code: "SSRF_BLOCKED",
        error: `Webhook target host "${normalizedHost}" is blocked for SSRF protection.`,
      };
    }
  }

  // Node WHATWG URL normalizes decimal (2130706433), hex (0x7f000001), octal
  // (0177.0.0.1), short IPv4 (127.1), and IPv4-mapped IPv6 literals before net.isIP.
  if (net.isIP(normalizedHost) !== 0) {
    if (!isPublicWebhookIp(normalizedHost)) {
      return {
        valid: false,
        code: "SSRF_BLOCKED",
        error: `Webhook target IP "${normalizedHost}" is not publicly routable.`,
      };
    }
    return {
      valid: true,
      normalizedUrl: parsed.toString(),
      parsed,
      hostname: normalizedHost,
    };
  }

  if (!normalizedHost.includes(".")) {
    return {
      valid: false,
      code: "SSRF_BLOCKED",
      error: `Webhook target host "${normalizedHost}" must be a fully qualified public domain.`,
    };
  }

  if (!isValidPublicDomainName(normalizedHost)) {
    return {
      valid: false,
      code: "INVALID_WEBHOOK_URL",
      error: `Webhook target host "${normalizedHost}" is not a valid public domain name.`,
    };
  }

  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    parsed,
    hostname: normalizedHost,
  };
}

export function assertValidWebhookUrl(rawUrl: unknown): {
  normalizedUrl: string;
  parsed: URL;
  hostname: string;
} {
  const result = validateWebhookUrl(rawUrl);
  if (!result.valid) {
    throw new AuthError(result.error, 400, result.code);
  }
  return {
    normalizedUrl: result.normalizedUrl,
    parsed: result.parsed,
    hostname: result.hostname,
  };
}

function defaultDnsLookup(hostname: string): Promise<DnsRecord[]> {
  return dns.promises.lookup(hostname, { all: true, verbatim: true });
}

async function lookupWithTimeout(
  lookup: DnsLookupFn,
  hostname: string,
  timeoutMs: number,
): Promise<DnsRecord[]> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`DNS lookup timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([lookup(hostname), timeoutPromise]);
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

/**
 * Delivery-time DNS rebinding guard.
 * Distinguishes between SSRF-blocked private resolutions (`ssrf_blocked`) and
 * unreachable/RFC 2606 DNS failures (`dns_error`) so the dispatcher always
 * aborts `fetch()` safely and persists a signed `webhook_deliveries` audit row.
 */
export async function resolveAndGuardWebhookHost(
  parsedUrl: URL,
  options?: {
    lookup?: DnsLookupFn;
    timeoutMs?: number;
  },
): Promise<WebhookHostGuardResult> {
  const rawHost = stripIpv6Brackets(parsedUrl.hostname).toLowerCase();
  const normalizedHost = rawHost.replace(/\.+$/, "");

  if (!normalizedHost || rawHost.includes("%")) {
    return {
      allowed: false,
      kind: "ssrf_blocked",
      reason: "Webhook hostname is invalid or contains a zone identifier.",
    };
  }

  if (BLOCKED_EXACT_HOSTS.has(normalizedHost)) {
    return {
      allowed: false,
      kind: "ssrf_blocked",
      reason: `Webhook target host "${normalizedHost}" is blocked for SSRF protection.`,
    };
  }

  for (const suffix of BLOCKED_HOST_SUFFIXES) {
    if (normalizedHost.endsWith(suffix)) {
      return {
        allowed: false,
        kind: "ssrf_blocked",
        reason: `Webhook target host "${normalizedHost}" is blocked for SSRF protection.`,
      };
    }
  }

  if (net.isIP(normalizedHost) !== 0) {
    if (!isPublicWebhookIp(normalizedHost)) {
      return {
        allowed: false,
        kind: "ssrf_blocked",
        reason: `Webhook target IP "${normalizedHost}" is not publicly routable.`,
      };
    }
    return {
      allowed: true,
      resolvedIps: [normalizedHost],
    };
  }

  const lookup = options?.lookup ?? defaultDnsLookup;
  const dnsTimeoutMs = Math.max(
    100,
    Math.min(options?.timeoutMs ?? 1500, 1500),
  );

  let records: DnsRecord[];
  try {
    records = await lookupWithTimeout(lookup, normalizedHost, dnsTimeoutMs);
  } catch (err) {
    const code =
      err && typeof err === "object" && "code" in err && typeof err.code === "string"
        ? err.code
        : null;
    const message = err instanceof Error ? err.message : "DNS resolution failed";
    return {
      allowed: false,
      kind: "dns_error",
      reason: code
        ? `DNS lookup failed for "${normalizedHost}" (${code}).`
        : `DNS lookup failed for "${normalizedHost}": ${message}`,
    };
  }

  if (!Array.isArray(records) || records.length === 0) {
    return {
      allowed: false,
      kind: "dns_error",
      reason: `DNS lookup returned no addresses for "${normalizedHost}".`,
    };
  }

  const resolvedIps: string[] = [];
  for (const record of records) {
    const address = record?.address?.trim() ?? "";
    if (!address || !isPublicWebhookIp(address)) {
      return {
        allowed: false,
        kind: "ssrf_blocked",
        reason: `Webhook host "${normalizedHost}" resolved to non-public IP "${address || "unknown"}" and was blocked before delivery.`,
      };
    }
    resolvedIps.push(address);
  }

  return {
    allowed: true,
    resolvedIps,
  };
}
