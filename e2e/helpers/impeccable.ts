import { spawnSync } from "node:child_process";
import path from "node:path";
import { resolveChromiumExecutable } from "./chromium";

const REPO_ROOT = path.resolve(__dirname, "..", "..");
const IMPECCABLE_BIN = path.join(
  REPO_ROOT,
  ".agent",
  "skills",
  "impeccable",
  "scripts",
  "impeccable",
);

export type ImpeccableViewport = `${number}x${number}`;

export interface ImpeccableFinding {
  antipattern?: string;
  name?: string;
  description?: string;
  severity?: string;
  category?: string;
  file?: string;
  line?: number;
  snippet?: string;
  selector?: string;
  advisory?: boolean;
  // Legacy field fallbacks
  rule?: string;
  id?: string;
  message?: string;
  [key: string]: unknown;
}

export interface ImpeccableScanResult {
  target: string;
  viewport?: ImpeccableViewport;
  exitCode: number;
  findings: ImpeccableFinding[];
  rawStdout: string;
  rawStderr: string;
}

function parseFindings(stdout: string): ImpeccableFinding[] {
  const trimmed = stdout.trim();
  if (!trimmed) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (item): item is ImpeccableFinding =>
          typeof item === "object" && item !== null,
      );
    }
    return [];
  } catch {
    return [];
  }
}

function buildImpeccableEnv(): NodeJS.ProcessEnv {
  const chromiumPath = resolveChromiumExecutable();
  return {
    ...process.env,
    IMPECCABLE_NO_UPDATE_CHECK: "1",
    DO_NOT_TRACK: "1",
    ...(chromiumPath
      ? {
          CHROME_EXECUTABLE: process.env.CHROME_EXECUTABLE || chromiumPath,
          PUPPETEER_EXECUTABLE_PATH:
            process.env.PUPPETEER_EXECUTABLE_PATH || chromiumPath,
        }
      : {}),
  };
}

export function runImpeccableDetectUrl(
  url: string,
  viewport: ImpeccableViewport = "1280x800",
  timeoutMs = 45_000,
): ImpeccableScanResult {
  const proc = spawnSync(
    IMPECCABLE_BIN,
    ["detect", "--json", "--viewport", viewport, url],
    {
      cwd: REPO_ROOT,
      encoding: "utf8",
      timeout: timeoutMs,
      env: buildImpeccableEnv(),
    },
  );

  const rawStdout = proc.stdout ?? "";
  const rawStderr = proc.stderr ?? "";
  const exitCode = proc.status ?? 1;

  return {
    target: url,
    viewport,
    exitCode,
    findings: parseFindings(rawStdout),
    rawStdout,
    rawStderr,
  };
}

export function formatImpeccableFinding(finding: ImpeccableFinding): string {
  const antipattern =
    finding.antipattern ?? finding.rule ?? finding.id ?? "unknown";
  const name = finding.name ?? finding.message ?? "violation";
  const detail = finding.snippet || finding.description || "";
  const location = finding.selector
    ? ` (${finding.selector})`
    : finding.file && typeof finding.line === "number" && finding.line > 0
      ? ` (${finding.file}:${finding.line})`
      : "";
  const detailSuffix = detail && detail !== name ? `: ${detail}` : "";
  const advisoryTag = finding.advisory === true ? "[advisory] " : "";
  return `${advisoryTag}[${antipattern}] ${name}${detailSuffix}${location}`;
}

export function assertImpeccableUrlClean(
  url: string,
  viewports: readonly ImpeccableViewport[] = ["1280x800", "390x844"],
): void {
  for (const viewport of viewports) {
    const result = runImpeccableDetectUrl(url, viewport);
    if (result.exitCode === 1) {
      throw new Error(
        `Impeccable detect operational error for ${url} @ ${viewport}: ${result.rawStderr || result.rawStdout}`,
      );
    }
    if (result.exitCode !== 0) {
      const primaryFindings = result.findings.filter(
        (f) => f.advisory !== true,
      );
      const advisoryFindings = result.findings.filter(
        (f) => f.advisory === true,
      );
      const primaryLines = primaryFindings
        .map(formatImpeccableFinding)
        .join("\n  - ");
      const advisoryBlock =
        advisoryFindings.length > 0
          ? `\nAdvisories (${advisoryFindings.length}, non-blocking):\n  - ${advisoryFindings.map(formatImpeccableFinding).join("\n  - ")}`
          : "";
      const summaryBody =
        primaryLines ||
        result.findings.map(formatImpeccableFinding).join("\n  - ") ||
        result.rawStderr ||
        result.rawStdout;
      throw new Error(
        `Impeccable detect failed (exit ${result.exitCode}, ${primaryFindings.length} primary finding(s)) for ${url} @ ${viewport}:\n  - ${summaryBody}${advisoryBlock}`,
      );
    }
  }
}

export function runImpeccableDetectStatic(
  targetPath = "src/",
  timeoutMs = 45_000,
): ImpeccableScanResult {
  const proc = spawnSync(
    IMPECCABLE_BIN,
    ["detect", "--json", "--report-unused-ignores", targetPath],
    {
      cwd: REPO_ROOT,
      encoding: "utf8",
      timeout: timeoutMs,
      env: buildImpeccableEnv(),
    },
  );

  const rawStdout = proc.stdout ?? "";
  const rawStderr = proc.stderr ?? "";
  const exitCode = proc.status ?? 1;

  return {
    target: targetPath,
    exitCode,
    findings: parseFindings(rawStdout),
    rawStdout,
    rawStderr,
  };
}
