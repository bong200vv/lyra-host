import net from "node:net";
import { getHostBaseDomain } from "@/lib/env";

export type HostnameValidationErrorCode =
  | "INVALID_HOSTNAME"
  | "RESERVED_HOSTNAME"
  | "SELF_DOMAIN_NOT_ALLOWED";

export interface HostnameValidationResult {
  valid: boolean;
  normalized: string;
  code?: HostnameValidationErrorCode;
  error?: string;
}

const CONTROL_OR_SPACE_RE = /[\u0000-\u001f\u007f\s]/;
const FORBIDDEN_HOST_CHARS_RE = /[:/?#@*_\[\]%\\]/;
const LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const ALPHA_TLD_RE = /^[a-z]{2,63}$/;
const PUNYCODE_TLD_RE = /^xn--[a-z0-9](?:[a-z0-9-]{0,57}[a-z0-9])?$/;

const BLOCKED_EXACT_HOSTS = new Set<string>([
  "localhost",
  "localhost.localdomain",
  "localdomain",
]);

const BLOCKED_SUFFIXES = [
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

/**
 * Strict RFC 1123 / 1035 custom domain hostname validator.
 * Allows RFC 2606 example.* domains for testing; rejects IP literals, localhost,
 * internal TLDs, and the platform HOST_BASE_DOMAIN / its subdomains.
 */
export function validateCustomHostname(
  raw: string,
  baseDomain?: string,
): HostnameValidationResult {
  if (typeof raw !== "string") {
    return {
      valid: false,
      normalized: "",
      code: "INVALID_HOSTNAME",
      error: "Hostname must be a string.",
    };
  }

  if (raw.length === 0 || CONTROL_OR_SPACE_RE.test(raw)) {
    return {
      valid: false,
      normalized: "",
      code: "INVALID_HOSTNAME",
      error: "Hostname must not be empty or contain spaces or control characters.",
    };
  }

  const normalized = raw.trim().toLowerCase();

  if (
    normalized.includes("://") ||
    FORBIDDEN_HOST_CHARS_RE.test(normalized)
  ) {
    return {
      valid: false,
      normalized,
      code: "INVALID_HOSTNAME",
      error:
        "Enter a bare hostname without protocol, port, path, or wildcard (e.g. showcase.example.com).",
    };
  }

  if (
    normalized.startsWith(".") ||
    normalized.endsWith(".") ||
    normalized.includes("..")
  ) {
    return {
      valid: false,
      normalized,
      code: "INVALID_HOSTNAME",
      error:
        "Hostname must not start with, end with, or contain consecutive dots.",
    };
  }

  if (net.isIP(normalized) !== 0) {
    return {
      valid: false,
      normalized,
      code: "INVALID_HOSTNAME",
      error: "IP addresses cannot be configured as custom domains.",
    };
  }

  if (normalized.length < 4 || normalized.length > 253) {
    return {
      valid: false,
      normalized,
      code: "INVALID_HOSTNAME",
      error: "Hostname must be between 4 and 253 characters long.",
    };
  }

  const labels = normalized.split(".");
  if (labels.length < 2) {
    return {
      valid: false,
      normalized,
      code: "INVALID_HOSTNAME",
      error: "Hostname must include a domain name and valid top-level domain.",
    };
  }

  for (const label of labels) {
    if (label.length < 1 || label.length > 63 || !LABEL_RE.test(label)) {
      return {
        valid: false,
        normalized,
        code: "INVALID_HOSTNAME",
        error:
          "Each hostname label must be 1-63 characters using lowercase letters, digits, and interior hyphens.",
      };
    }
  }

  const tld = labels[labels.length - 1];
  if (!ALPHA_TLD_RE.test(tld) && !PUNYCODE_TLD_RE.test(tld)) {
    return {
      valid: false,
      normalized,
      code: "INVALID_HOSTNAME",
      error: "Hostname must end with a valid top-level domain.",
    };
  }

  if (
    BLOCKED_EXACT_HOSTS.has(normalized) ||
    BLOCKED_SUFFIXES.some((suffix) => normalized.endsWith(suffix))
  ) {
    return {
      valid: false,
      normalized,
      code: "RESERVED_HOSTNAME",
      error: "Local, loopback, and internal hostnames cannot be connected.",
    };
  }

  const platformDomain = (baseDomain ?? getHostBaseDomain())
    .trim()
    .toLowerCase()
    .replace(/\.+$/, "");

  if (
    platformDomain &&
    (normalized === platformDomain ||
      normalized.endsWith(`.${platformDomain}`))
  ) {
    return {
      valid: false,
      normalized,
      code: "SELF_DOMAIN_NOT_ALLOWED",
      error: `Custom domains cannot use ${platformDomain} or its subdomains. Configure a project slug instead.`,
    };
  }

  return {
    valid: true,
    normalized,
  };
}
