import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "@playwright/test";

function isExecutable(filePath: string): boolean {
  try {
    fs.accessSync(filePath, fs.constants.X_OK);
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

interface RevisionDir {
  revision: number;
  dirPath: string;
}

function collectRevisionDirs(root: string, prefixPattern: RegExp): RevisionDir[] {
  if (!fs.existsSync(root)) {
    return [];
  }
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }

  const matches: RevisionDir[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }
    const matched = prefixPattern.exec(entry.name);
    if (!matched?.[1]) {
      continue;
    }
    const revision = Number.parseInt(matched[1], 10);
    if (Number.isFinite(revision)) {
      matches.push({
        revision,
        dirPath: path.join(root, entry.name),
      });
    }
  }

  matches.sort((a, b) => b.revision - a.revision);
  return matches;
}

function findCachedPlaywrightChromium(cacheRoot: string): string | undefined {
  const fullDirs = collectRevisionDirs(cacheRoot, /^chromium-(\d+)$/);
  const fullCandidates = ["chrome-linux64/chrome", "chrome-linux/chrome"];
  for (const dir of fullDirs) {
    for (const rel of fullCandidates) {
      const candidate = path.join(dir.dirPath, rel);
      if (isExecutable(candidate)) {
        return candidate;
      }
    }
  }

  const shellDirs = collectRevisionDirs(cacheRoot, /^chromium_headless_shell-(\d+)$/);
  const shellCandidates = [
    "chrome-headless-shell-linux64/chrome-headless-shell",
    "chrome-linux64/headless_shell",
    "chrome-linux/headless_shell",
  ];
  for (const dir of shellDirs) {
    for (const rel of shellCandidates) {
      const candidate = path.join(dir.dirPath, rel);
      if (isExecutable(candidate)) {
        return candidate;
      }
    }
  }

  return undefined;
}

export function resolveChromiumExecutable(): string | undefined {
  const explicitOverride = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?.trim();
  if (explicitOverride) {
    if (!isExecutable(explicitOverride)) {
      throw new Error(
        `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH is set to "${explicitOverride}" but is not an executable file.`,
      );
    }
    return explicitOverride;
  }

  try {
    const bundled = chromium.executablePath();
    if (bundled && isExecutable(bundled)) {
      return bundled;
    }
  } catch {
    // Fall through to cache & system discovery
  }

  const cacheRoots = Array.from(
    new Set(
      [
        process.env.PLAYWRIGHT_BROWSERS_PATH?.trim(),
        "/opt/ms-playwright",
        path.join(os.homedir(), ".cache", "ms-playwright"),
      ].filter((value): value is string => Boolean(value)),
    ),
  );

  for (const root of cacheRoots) {
    const found = findCachedPlaywrightChromium(root);
    if (found) {
      return found;
    }
  }

  const chromeEnv = process.env.CHROME_EXECUTABLE?.trim();
  if (chromeEnv && isExecutable(chromeEnv)) {
    return chromeEnv;
  }

  const systemCandidates = [
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  for (const candidate of systemCandidates) {
    if (isExecutable(candidate)) {
      return candidate;
    }
  }

  return undefined;
}

export function getChromiumLaunchArgs(): string[] {
  const args: string[] = [];
  if (process.platform === "linux") {
    args.push("--disable-dev-shm-usage");
    const isRoot = typeof process.getuid === "function" && process.getuid() === 0;
    if (process.env.E2E_CHROMIUM_NO_SANDBOX === "1" || isRoot) {
      args.push("--no-sandbox");
    }
  }
  return args;
}
