import dns from "node:dns";
import net from "node:net";
import { ProviderError } from "./types";

export interface DnsRecord {
  address: string;
  family: number;
}

export type DnsLookupFn = (hostname: string) => Promise<DnsRecord[]>;

export interface SsrfGuardDeps {
  lookup?: DnsLookupFn;
}

const BLOCKED_EXACT_HOSTS = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
]);

const BLOCKED_HOST_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".localdomain",
  ".home.arpa",
];

function defaultDnsLookup(hostname: string): Promise<DnsRecord[]> {
  return dns.promises.lookup(hostname, { all: true, verbatim: true });
}

function parseIpv4ToUint32(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) {
    return null;
  }
  let acc = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }
    const num = Number(part);
    if (num < 0 || num > 255) {
      return null;
    }
    acc = ((acc << 8) | num) >>> 0;
  }
  return acc >>> 0;
}

function inIpv4Cidr(ipNum: number, base: number, prefixBits: number): boolean {
  const mask = prefixBits === 0 ? 0 : (~0 << (32 - prefixBits)) >>> 0;
  return (ipNum & mask) === (base & mask);
}

export function isBlockedIpv4Uint32(ipNum: number): boolean {
  const blockedRanges: ReadonlyArray<[number, number]> = [
    [0x00000000, 8], // 0.0.0.0/8 unspecified
    [0x0a000000, 8], // 10.0.0.0/8 RFC 1918
    [0x64400000, 10], // 100.64.0.0/10 CGNAT
    [0x7f000000, 8], // 127.0.0.0/8 loopback
    [0xa9fe0000, 16], // 169.254.0.0/16 link-local & cloud metadata
    [0xac100000, 12], // 172.16.0.0/12 RFC 1918
    [0xc0000000, 24], // 192.0.0.0/24 IETF protocol
    [0xc0000200, 24], // 192.0.2.0/24 TEST-NET-1
    [0xc0a80000, 16], // 192.168.0.0/16 RFC 1918
    [0xc6120000, 15], // 198.18.0.0/15 benchmarking
    [0xc6336400, 24], // 198.51.100.0/24 TEST-NET-2
    [0xcb007100, 24], // 203.0.113.0/24 TEST-NET-3
    [0xe0000000, 4], // 224.0.0.0/4 multicast
    [0xf0000000, 4], // 240.0.0.0/4 reserved & broadcast 255.255.255.255
  ];

  for (const [base, prefix] of blockedRanges) {
    if (inIpv4Cidr(ipNum, base, prefix)) {
      return true;
    }
  }
  return false;
}

/**
 * Expands any valid IPv6 literal (including :: compression and optional dotted-IPv4 tail)
 * into an exact 8-element array of 16-bit unsigned integers.
 */
export function expandIpv6Hextets(rawIp: string): number[] | null {
  const ip = rawIp.trim().toLowerCase();
  if (!ip || ip.includes("%")) {
    return null;
  }

  let normalized = ip;
  const lastColon = normalized.lastIndexOf(":");
  if (lastColon !== -1 && normalized.slice(lastColon + 1).includes(".")) {
    const v4 = parseIpv4ToUint32(normalized.slice(lastColon + 1));
    if (v4 === null) {
      return null;
    }
    const hi = ((v4 >>> 16) & 0xffff).toString(16);
    const lo = (v4 & 0xffff).toString(16);
    normalized = `${normalized.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const doubleColonParts = normalized.split("::");
  if (doubleColonParts.length > 2) {
    return null;
  }

  const parseSegment = (segment: string): number[] | null => {
    if (segment === "") {
      return [];
    }
    const groups = segment.split(":");
    const out: number[] = [];
    for (const g of groups) {
      if (!/^[0-9a-f]{1,4}$/.test(g)) {
        return null;
      }
      out.push(Number.parseInt(g, 16));
    }
    return out;
  };

  if (doubleColonParts.length === 1) {
    const all = parseSegment(doubleColonParts[0]);
    if (!all || all.length !== 8) {
      return null;
    }
    return all;
  }

  const left = parseSegment(doubleColonParts[0]);
  const right = parseSegment(doubleColonParts[1]);
  if (!left || !right) {
    return null;
  }
  const missing = 8 - (left.length + right.length);
  if (missing < 1) {
    return null;
  }

  return [...left, ...Array<number>(missing).fill(0), ...right];
}

function isBlockedIpv6Hextets(h: number[]): boolean {
  const allZeroPrefix6 =
    h[0] === 0 &&
    h[1] === 0 &&
    h[2] === 0 &&
    h[3] === 0 &&
    h[4] === 0 &&
    h[5] === 0;

  // ::/128 unspecified, ::1/128 loopback, and deprecated ::/96 IPv4-compatible
  if (allZeroPrefix6) {
    return true;
  }

  // ::ffff:0:0/96 IPv4-mapped (catches ::ffff:127.0.0.1, ::ffff:7f00:1, ::ffff:a9fe:a9fe)
  if (
    h[0] === 0 &&
    h[1] === 0 &&
    h[2] === 0 &&
    h[3] === 0 &&
    h[4] === 0 &&
    h[5] === 0xffff
  ) {
    const embeddedV4 = (((h[6] & 0xffff) << 16) | (h[7] & 0xffff)) >>> 0;
    return isBlockedIpv4Uint32(embeddedV4);
  }

  // NAT64 well-known (64:ff9b::/96) and local-use (64:ff9b:1::/48)
  if (h[0] === 0x0064 && h[1] === 0xff9b) {
    return true;
  }

  // 6to4 (2002::/16) — inspect embedded IPv4
  if (h[0] === 0x2002) {
    const embeddedV4 = (((h[1] & 0xffff) << 16) | (h[2] & 0xffff)) >>> 0;
    if (isBlockedIpv4Uint32(embeddedV4)) {
      return true;
    }
  }

  // 100::/64 discard prefix
  if (h[0] === 0x0100 && h[1] === 0 && h[2] === 0 && h[3] === 0) {
    return true;
  }

  // 2001:db8::/32 documentation
  if (h[0] === 0x2001 && h[1] === 0x0db8) {
    return true;
  }

  // fc00::/7 Unique Local Address (ULA)
  if ((h[0] & 0xfe00) === 0xfc00) {
    return true;
  }

  // fe80::/10 link-local & fec0::/10 deprecated site-local
  if ((h[0] & 0xffc0) === 0xfe80 || (h[0] & 0xffc0) === 0xfec0) {
    return true;
  }

  // ff00::/8 multicast
  if ((h[0] & 0xff00) === 0xff00) {
    return true;
  }

  return false;
}

/**
 * Returns true ONLY if `ip` is a valid publicly routable IPv4 or IPv6 address.
 */
export function isPublicIpAddress(ip: string): boolean {
  const trimmed = ip.trim();
  const family = net.isIP(trimmed);
  if (family === 4) {
    const parsed = parseIpv4ToUint32(trimmed);
    return parsed !== null && !isBlockedIpv4Uint32(parsed);
  }
  if (family === 6) {
    const hextets = expandIpv6Hextets(trimmed);
    return hextets !== null && !isBlockedIpv6Hextets(hextets);
  }
  return false;
}

function stripIpv6Brackets(hostname: string): string {
  if (hostname.startsWith("[") && hostname.endsWith("]")) {
    return hostname.slice(1, -1);
  }
  return hostname;
}

function blockSsrf(reason: string): never {
  throw new ProviderError(reason, "SSRF_BLOCKED", 400, "byok");
}

/**
 * Strictly validates an external BYOK endpoint URL against SSRF bypasses,
 * including protocol checks, embedded credentials, hostname blocklists,
 * private IPv4/IPv6/mapped CIDRs, and DNS resolution to non-public IPs.
 */
export async function assertSafeExternalUrl(
  rawUrl: string,
  deps?: SsrfGuardDeps,
): Promise<URL> {
  if (typeof rawUrl !== "string") {
    blockSsrf("BYOK endpoint URL must be a string.");
  }

  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || /[\u0000-\u001f\u007f\s]/.test(trimmed)) {
    blockSsrf("BYOK endpoint URL is empty, too long, or contains invalid characters.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    blockSsrf("BYOK endpoint URL is not a valid URL.");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    blockSsrf(
      `BYOK endpoint protocol "${parsed.protocol}" is blocked. Only http: and https: are allowed.`,
    );
  }

  if (parsed.username !== "" || parsed.password !== "") {
    blockSsrf("BYOK endpoint URL must not include embedded credentials.");
  }

  const rawHost = stripIpv6Brackets(parsed.hostname).toLowerCase();
  if (!rawHost || rawHost.includes("%")) {
    blockSsrf("BYOK endpoint hostname is invalid.");
  }

  const normalizedHost = rawHost.replace(/\.+$/, "");
  if (!normalizedHost) {
    blockSsrf("BYOK endpoint hostname is empty.");
  }

  if (BLOCKED_EXACT_HOSTS.has(normalizedHost)) {
    blockSsrf(`BYOK endpoint host "${normalizedHost}" is blocked for security.`);
  }
  for (const suffix of BLOCKED_HOST_SUFFIXES) {
    if (normalizedHost.endsWith(suffix)) {
      blockSsrf(`BYOK endpoint host "${normalizedHost}" is blocked for security.`);
    }
  }

  // If the URL hostname is an IP literal (Node URL canonicalizes hex/octal/decimal/short IPv4)
  if (net.isIP(normalizedHost) !== 0) {
    if (!isPublicIpAddress(normalizedHost)) {
      blockSsrf(`BYOK endpoint IP "${normalizedHost}" is not publicly routable.`);
    }
    return parsed;
  }

  // Otherwise resolve DNS and require EVERY resolved record to be publicly routable
  const lookup = deps?.lookup ?? defaultDnsLookup;
  let records: DnsRecord[];
  try {
    records = await lookup(normalizedHost);
  } catch {
    blockSsrf(
      `Unable to resolve BYOK endpoint host "${normalizedHost}" to a public IP address.`,
    );
  }

  if (!Array.isArray(records) || records.length === 0) {
    blockSsrf(`BYOK endpoint host "${normalizedHost}" resolved to no IP addresses.`);
  }

  for (const record of records) {
    if (!record?.address || !isPublicIpAddress(record.address)) {
      blockSsrf(
        `BYOK endpoint host "${normalizedHost}" resolved to a non-public IP address and was blocked.`,
      );
    }
  }

  return parsed;
}
