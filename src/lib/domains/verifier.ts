import dns from "node:dns/promises";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { customDomains, type CustomDomainRow } from "@/db/schema";
import { AuthError } from "@/lib/auth/errors";
import { emitPublishWebhookEvent } from "@/lib/publishing/webhook-bridge";
import type {
  CustomDomainDiagnostics,
  CustomDomainStatus,
  SslStatus,
} from "@/lib/types";
import {
  buildDnsInstructions,
  type CustomDomainDnsInstructions,
} from "./dns";

export interface DnsRecordCheckResult {
  type: "CNAME" | "TXT" | "CAA";
  host: string;
  expected: string;
  observed: string[];
  status: "verified" | "missing" | "mismatch" | "warning" | "error";
  valid: boolean;
  message: string;
  errorCode?: string | null;
}

export interface RichCustomDomainDiagnostics extends CustomDomainDiagnostics {
  summary: string;
  cname: DnsRecordCheckResult;
  txt: DnsRecordCheckResult;
  caa: DnsRecordCheckResult;
}

export interface CaaRecordLike {
  critical?: number;
  issue?: string;
  issuewild?: string;
  iodef?: string;
}

export interface CustomDomainDnsResolver {
  resolveCname(hostname: string): Promise<string[]>;
  resolveTxt(hostname: string): Promise<string[][]>;
  resolveCaa(hostname: string): Promise<CaaRecordLike[]>;
}

export interface VerifyCustomDomainOptions {
  resolver?: CustomDomainDnsResolver;
  timeoutMs?: number;
  baseDomain?: string;
  now?: Date;
}

export interface CustomDomainDto {
  id: string;
  projectId: string;
  workspaceId: string;
  hostname: string;
  verificationToken: string;
  status: CustomDomainStatus;
  sslStatus: SslStatus;
  lastCheckedAt: string | null;
  diagnostics: RichCustomDomainDiagnostics | CustomDomainDiagnostics | null;
  dnsInstructions: CustomDomainDnsInstructions;
  createdAt: string;
}

const DEFAULT_DNS_TIMEOUT_MS = 2500;
const ALLOWED_TLS_CAS = new Set<string>([
  "letsencrypt.org",
  "pki.goog",
  "digicert.com",
  "sectigo.com",
]);

const DEFAULT_RESOLVER: CustomDomainDnsResolver = {
  resolveCname: (hostname) => dns.resolveCname(hostname),
  resolveTxt: (hostname) => dns.resolveTxt(hostname),
  resolveCaa: (hostname) => dns.resolveCaa(hostname),
};

function getDnsErrorCode(err: unknown): string {
  if (err && typeof err === "object" && "code" in err) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === "string" && code.length > 0) {
      return code;
    }
  }
  return "DNS_ERROR";
}

function isDnsMissingCode(code: string): boolean {
  return code === "ENOTFOUND" || code === "ENODATA";
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const timeoutErr = new Error(
            `DNS lookup timed out after ${timeoutMs}ms.`,
          ) as NodeJS.ErrnoException;
          timeoutErr.code = "ETIMEOUT";
          reject(timeoutErr);
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

function safeParseDiagnosticsJson(
  raw: string | null,
): RichCustomDomainDiagnostics | CustomDomainDiagnostics | null {
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as
      | RichCustomDomainDiagnostics
      | CustomDomainDiagnostics;
  } catch {
    return null;
  }
}

export function serializeCustomDomainDto(
  row: CustomDomainRow,
  baseDomain?: string,
): CustomDomainDto {
  return {
    id: row.id,
    projectId: row.projectId,
    workspaceId: row.workspaceId,
    hostname: row.hostname,
    verificationToken: row.verificationToken,
    status: row.status,
    sslStatus: row.sslStatus,
    lastCheckedAt: row.lastCheckedAt,
    diagnostics: safeParseDiagnosticsJson(row.diagnosticsJson),
    dnsInstructions: buildDnsInstructions(
      row.hostname,
      row.verificationToken,
      baseDomain,
    ),
    createdAt: row.createdAt,
  };
}

function normalizeDnsTarget(value: string): string {
  return value.trim().toLowerCase().replace(/\.+$/, "");
}

async function checkCnameRecord(
  hostname: string,
  expectedTarget: string,
  resolver: CustomDomainDnsResolver,
  timeoutMs: number,
): Promise<DnsRecordCheckResult> {
  try {
    const rawRecords = await withTimeout(
      resolver.resolveCname(hostname),
      timeoutMs,
    );
    const observed = rawRecords.map(normalizeDnsTarget).filter(Boolean);
    if (observed.length === 0) {
      return {
        type: "CNAME",
        host: hostname,
        expected: expectedTarget,
        observed: [],
        status: "missing",
        valid: false,
        message: `No CNAME record found for ${hostname}. Point CNAME to ${expectedTarget}.`,
        errorCode: "ENODATA",
      };
    }
    const valid = observed.includes(normalizeDnsTarget(expectedTarget));
    return {
      type: "CNAME",
      host: hostname,
      expected: expectedTarget,
      observed,
      status: valid ? "verified" : "mismatch",
      valid,
      message: valid
        ? `CNAME record points to ${expectedTarget}.`
        : `CNAME record points to ${observed.join(", ")} instead of ${expectedTarget}.`,
      errorCode: null,
    };
  } catch (err) {
    const code = getDnsErrorCode(err);
    if (isDnsMissingCode(code)) {
      return {
        type: "CNAME",
        host: hostname,
        expected: expectedTarget,
        observed: [],
        status: "missing",
        valid: false,
        message: `CNAME record for ${hostname} was not found (${code}). Add CNAME pointing to ${expectedTarget}.`,
        errorCode: code,
      };
    }
    return {
      type: "CNAME",
      host: hostname,
      expected: expectedTarget,
      observed: [],
      status: "error",
      valid: false,
      message: `DNS lookup failed for CNAME ${hostname} (${code}).`,
      errorCode: code,
    };
  }
}

async function checkTxtRecord(
  txtHost: string,
  expectedValue: string,
  resolver: CustomDomainDnsResolver,
  timeoutMs: number,
): Promise<DnsRecordCheckResult> {
  try {
    const rawChunks = await withTimeout(resolver.resolveTxt(txtHost), timeoutMs);
    const observed = rawChunks
      .map((chunks) => chunks.join("").trim())
      .filter(Boolean);
    if (observed.length === 0) {
      return {
        type: "TXT",
        host: txtHost,
        expected: expectedValue,
        observed: [],
        status: "missing",
        valid: false,
        message: `No TXT verification record found at ${txtHost}.`,
        errorCode: "ENODATA",
      };
    }
    const valid = observed.includes(expectedValue);
    return {
      type: "TXT",
      host: txtHost,
      expected: expectedValue,
      observed,
      status: valid ? "verified" : "mismatch",
      valid,
      message: valid
        ? `Ownership TXT record verified at ${txtHost}.`
        : `TXT record at ${txtHost} does not match expected ownership token.`,
      errorCode: null,
    };
  } catch (err) {
    const code = getDnsErrorCode(err);
    if (isDnsMissingCode(code)) {
      return {
        type: "TXT",
        host: txtHost,
        expected: expectedValue,
        observed: [],
        status: "missing",
        valid: false,
        message: `TXT record at ${txtHost} was not found (${code}). Add "${expectedValue}".`,
        errorCode: code,
      };
    }
    return {
      type: "TXT",
      host: txtHost,
      expected: expectedValue,
      observed: [],
      status: "error",
      valid: false,
      message: `DNS lookup failed for TXT ${txtHost} (${code}).`,
      errorCode: code,
    };
  }
}

function formatCaaRecord(rec: CaaRecordLike): string {
  const flag = rec.critical ?? 0;
  if (typeof rec.issue === "string") {
    return `${flag} issue "${rec.issue}"`;
  }
  if (typeof rec.issuewild === "string") {
    return `${flag} issuewild "${rec.issuewild}"`;
  }
  if (typeof rec.iodef === "string") {
    return `${flag} iodef "${rec.iodef}"`;
  }
  return `${flag} unknown`;
}

async function checkCaaRecord(
  hostname: string,
  expectedRecommended: string,
  resolver: CustomDomainDnsResolver,
  timeoutMs: number,
): Promise<DnsRecordCheckResult> {
  try {
    const rawRecords = await withTimeout(
      resolver.resolveCaa(hostname),
      timeoutMs,
    );
    const observed = rawRecords.map(formatCaaRecord);
    const issueRecords = rawRecords.filter(
      (rec) => typeof rec.issue === "string",
    );

    // Per RFC 8659, absent CAA records permit automated TLS issuance
    if (issueRecords.length === 0) {
      return {
        type: "CAA",
        host: hostname,
        expected: expectedRecommended,
        observed,
        status: "verified",
        valid: true,
        message:
          "No restrictive CAA records found; automated TLS issuance is permitted.",
        errorCode: null,
      };
    }

    const authorizesAllowedCa = issueRecords.some((rec) => {
      const caDomain = (rec.issue ?? "").split(";")[0].trim().toLowerCase();
      return ALLOWED_TLS_CAS.has(caDomain);
    });

    if (authorizesAllowedCa) {
      return {
        type: "CAA",
        host: hostname,
        expected: expectedRecommended,
        observed,
        status: "verified",
        valid: true,
        message: "CAA records permit automated TLS certificate issuance.",
        errorCode: null,
      };
    }

    return {
      type: "CAA",
      host: hostname,
      expected: expectedRecommended,
      observed,
      status: "mismatch",
      valid: false,
      message:
        'Existing CAA records block automated TLS issuance. Add 0 issue "letsencrypt.org".',
      errorCode: null,
    };
  } catch (err) {
    const code = getDnsErrorCode(err);
    if (isDnsMissingCode(code)) {
      return {
        type: "CAA",
        host: hostname,
        expected: expectedRecommended,
        observed: [],
        status: "verified",
        valid: true,
        message:
          "No restrictive CAA records found; automated TLS issuance is permitted.",
        errorCode: null,
      };
    }
    return {
      type: "CAA",
      host: hostname,
      expected: expectedRecommended,
      observed: [],
      status: "error",
      valid: false,
      message: `DNS lookup failed for CAA ${hostname} (${code}).`,
      errorCode: code,
    };
  }
}

export async function verifyCustomDomain(
  domainId: string,
  options: VerifyCustomDomainOptions = {},
): Promise<{
  domain: CustomDomainDto;
  diagnostics: RichCustomDomainDiagnostics;
  dnsInstructions: CustomDomainDnsInstructions;
}> {
  const db = getDb();
  const row = db
    .select()
    .from(customDomains)
    .where(eq(customDomains.id, domainId))
    .get();

  if (!row) {
    throw new AuthError("Custom domain not found", 404, "DOMAIN_NOT_FOUND");
  }

  const resolver = options.resolver ?? DEFAULT_RESOLVER;
  const timeoutMs =
    typeof options.timeoutMs === "number" && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_DNS_TIMEOUT_MS;
  const checkedAt = (options.now ?? new Date()).toISOString();
  const dnsInstructions = buildDnsInstructions(
    row.hostname,
    row.verificationToken,
    options.baseDomain,
  );

  const [cname, txt, caa] = await Promise.all([
    checkCnameRecord(
      row.hostname,
      dnsInstructions.cnameTarget,
      resolver,
      timeoutMs,
    ),
    checkTxtRecord(
      dnsInstructions.txtHost,
      dnsInstructions.txtValue,
      resolver,
      timeoutMs,
    ),
    checkCaaRecord(
      row.hostname,
      dnsInstructions.caaRecommended,
      resolver,
      timeoutMs,
    ),
  ]);

  const issues: string[] = [];
  if (!cname.valid) {
    issues.push(cname.message);
  }
  if (!txt.valid) {
    issues.push(txt.message);
  }
  if (!caa.valid) {
    issues.push(caa.message);
  }

  const hasMismatchOrError =
    cname.status === "mismatch" ||
    cname.status === "error" ||
    txt.status === "mismatch" ||
    txt.status === "error" ||
    caa.status === "mismatch" ||
    caa.status === "error";

  let nextStatus: CustomDomainStatus;
  let nextSslStatus: SslStatus;
  let summary: string;

  if (cname.valid && txt.valid && caa.valid) {
    nextStatus = "verified";
    nextSslStatus = "active";
    summary =
      "DNS records verified. Custom domain routing and TLS are active.";
  } else if (hasMismatchOrError) {
    nextStatus = "error";
    nextSslStatus = "pending";
    summary = `DNS verification failed: ${issues.join(" ")}`;
  } else {
    nextStatus = "pending";
    nextSslStatus = "pending";
    summary =
      "Waiting for DNS propagation: add the required CNAME and TXT records and re-verify.";
  }

  const diagnostics: RichCustomDomainDiagnostics = {
    checkedAt,
    cnameExpected: dnsInstructions.cnameTarget,
    cnameObserved: cname.observed[0] ?? null,
    cnameValid: cname.valid,
    txtHost: dnsInstructions.txtHost,
    txtExpected: dnsInstructions.txtValue,
    txtObserved: txt.observed[0] ?? null,
    txtValid: txt.valid,
    caaValid: caa.valid,
    issues,
    summary,
    cname,
    txt,
    caa,
  };

  const updated = db
    .update(customDomains)
    .set({
      status: nextStatus,
      sslStatus: nextSslStatus,
      lastCheckedAt: checkedAt,
      diagnosticsJson: JSON.stringify(diagnostics),
    })
    .where(eq(customDomains.id, row.id))
    .returning()
    .get();

  if (!updated) {
    throw new AuthError("Custom domain not found.", 404, "DOMAIN_NOT_FOUND");
  }

  if (updated.status === "verified") {
    await emitPublishWebhookEvent(updated.workspaceId, "domain.verified", {
      domainId: updated.id,
      projectId: updated.projectId,
      hostname: updated.hostname,
      sslStatus: updated.sslStatus,
      verifiedAt: checkedAt,
    });
  }

  return {
    domain: serializeCustomDomainDto(updated, options.baseDomain),
    diagnostics,
    dnsInstructions,
  };
}
