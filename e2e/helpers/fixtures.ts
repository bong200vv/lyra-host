import {
  expect,
  test as base,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Page,
} from "@playwright/test";
import {
  createAuthenticatedContext,
  DEMO_ACCOUNTS,
  type AuthSessionPayload,
} from "./auth";

export { expect };

export interface RuntimeErrorController {
  expectHttpError: (status: number) => void;
  allowConsoleError: (pattern: RegExp) => void;
}

export interface RuntimeRecorder {
  pageErrors: string[];
  consoleErrors: string[];
  serverErrors: string[];
  requestFailures: string[];
  expectedHttpStatuses: Set<number>;
  allowedConsolePatterns: RegExp[];
}

export function createRuntimeRecorder(): RuntimeRecorder {
  return {
    pageErrors: [],
    consoleErrors: [],
    serverErrors: [],
    requestFailures: [],
    expectedHttpStatuses: new Set<number>(),
    allowedConsolePatterns: [],
  };
}

function createRuntimeErrorController(
  recorder: RuntimeRecorder,
): RuntimeErrorController {
  return {
    expectHttpError: (status: number) => {
      if (status >= 500) {
        throw new Error("5xx server errors may never be whitelisted.");
      }
      recorder.expectedHttpStatuses.add(status);
    },
    allowConsoleError: (pattern: RegExp) => {
      recorder.allowedConsolePatterns.push(pattern);
    },
  };
}

function isAllowedConsoleError(
  text: string,
  recorder: RuntimeRecorder,
): boolean {
  for (const status of recorder.expectedHttpStatuses) {
    const resourceErrPattern = new RegExp(
      `Failed to load resource: the server responded with a status of ${status}\\b`,
    );
    if (resourceErrPattern.test(text)) {
      return true;
    }
  }
  return recorder.allowedConsolePatterns.some((pattern) => pattern.test(text));
}

export function attachRuntimeGuards(
  page: Page,
  baseOrigin: string,
  recorder: RuntimeRecorder,
): void {
  page.on("pageerror", (err) => {
    recorder.pageErrors.push(`${err.name}: ${err.message}`);
  });

  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = msg.text();
    if (!isAllowedConsoleError(text, recorder)) {
      recorder.consoleErrors.push(text);
    }
  });

  page.on("response", (res) => {
    if (res.status() >= 500) {
      recorder.serverErrors.push(
        `${res.request().method()} ${res.url()} -> HTTP ${res.status()}`,
      );
    }
  });

  page.on("requestfailed", (req) => {
    const url = req.url();
    const errorText = req.failure()?.errorText ?? "unknown failure";
    if (
      errorText.includes("ERR_ABORTED") ||
      errorText.includes("NS_BINDING_ABORTED")
    ) {
      return;
    }
    try {
      const reqOrigin = new URL(url).origin;
      if (reqOrigin === baseOrigin) {
        recorder.requestFailures.push(
          `${req.method()} ${url} (${errorText})`,
        );
      }
    } catch {
      // Ignore non-URL schemes
    }
  });
}

export function assertRuntimeClean(
  recorder: RuntimeRecorder,
  label = "page",
): void {
  const issues: string[] = [];
  if (recorder.pageErrors.length > 0) {
    issues.push(`pageerror (${recorder.pageErrors.length}):\n  - ${recorder.pageErrors.join("\n  - ")}`);
  }
  if (recorder.consoleErrors.length > 0) {
    issues.push(`console.error (${recorder.consoleErrors.length}):\n  - ${recorder.consoleErrors.join("\n  - ")}`);
  }
  if (recorder.serverErrors.length > 0) {
    issues.push(`HTTP 5xx (${recorder.serverErrors.length}):\n  - ${recorder.serverErrors.join("\n  - ")}`);
  }
  if (recorder.requestFailures.length > 0) {
    issues.push(`same-origin requestfailed (${recorder.requestFailures.length}):\n  - ${recorder.requestFailures.join("\n  - ")}`);
  }
  expect(
    issues,
    `Unexpected runtime errors detected on ${label}:\n${issues.join("\n")}`,
  ).toEqual([]);
}

export interface GuardedContextOptions {
  label?: string;
  viewport?: { width: number; height: number };
  contextOptions?: Omit<BrowserContextOptions, "baseURL" | "viewport">;
}

export interface GuardedContext {
  context: BrowserContext;
  page: Page;
  runtimeErrors: RuntimeErrorController;
  closeAndAssertClean: () => Promise<void>;
}

export async function createGuardedContext(
  browser: Browser,
  baseURL: string | undefined,
  options?: GuardedContextOptions,
): Promise<GuardedContext> {
  const label = options?.label ?? "secondary page";
  const viewport = options?.viewport ?? { width: 1280, height: 800 };
  const baseOrigin = baseURL ? new URL(baseURL).origin : "";

  const recorder = createRuntimeRecorder();
  const runtimeErrors = createRuntimeErrorController(recorder);

  const context = await browser.newContext({
    ...(options?.contextOptions ?? {}),
    ...(baseURL ? { baseURL } : {}),
    viewport,
  });

  let page: Page;
  try {
    page = await context.newPage();
  } catch (err) {
    await context.close();
    throw err;
  }

  const guardedPages = new WeakSet<Page>([page]);
  attachRuntimeGuards(page, baseOrigin, recorder);
  context.on("page", (extraPage) => {
    if (!guardedPages.has(extraPage)) {
      guardedPages.add(extraPage);
      attachRuntimeGuards(extraPage, baseOrigin, recorder);
    }
  });

  let closed = false;
  const closeAndAssertClean = async (): Promise<void> => {
    let closeErr: unknown = null;
    if (!closed) {
      closed = true;
      try {
        await context.close();
      } catch (err) {
        closeErr = err;
      }
    }
    assertRuntimeClean(recorder, label);
    if (closeErr !== null) {
      throw closeErr;
    }
  };

  return { context, page, runtimeErrors, closeAndAssertClean };
}

export interface AuthenticatedFixture {
  context: BrowserContext;
  page: Page;
  session: AuthSessionPayload;
}

interface LyraFixtures {
  runtimeErrors: RuntimeErrorController;
  akiraAuth: AuthenticatedFixture;
  hanaAuth: AuthenticatedFixture;
}

export const test = base.extend<LyraFixtures>({
  runtimeErrors: async ({}, provide) => {
    const expectedHttpStatuses = new Set<number>();
    const allowedConsolePatterns: RegExp[] = [];
    const controller: RuntimeErrorController & {
      _expectedHttpStatuses: Set<number>;
      _allowedConsolePatterns: RegExp[];
    } = {
      expectHttpError: (status: number) => {
        if (status >= 500) {
          throw new Error("5xx server errors may never be whitelisted.");
        }
        expectedHttpStatuses.add(status);
      },
      allowConsoleError: (pattern: RegExp) => {
        allowedConsolePatterns.push(pattern);
      },
      _expectedHttpStatuses: expectedHttpStatuses,
      _allowedConsolePatterns: allowedConsolePatterns,
    };
    await provide(controller);
  },

  page: async ({ page, baseURL, runtimeErrors }, provide) => {
    const internal = runtimeErrors as RuntimeErrorController & {
      _expectedHttpStatuses: Set<number>;
      _allowedConsolePatterns: RegExp[];
    };
    const recorder = createRuntimeRecorder();
    recorder.expectedHttpStatuses = internal._expectedHttpStatuses;
    recorder.allowedConsolePatterns = internal._allowedConsolePatterns;

    const baseOrigin = baseURL ? new URL(baseURL).origin : "";
    attachRuntimeGuards(page, baseOrigin, recorder);

    await provide(page);
    assertRuntimeClean(recorder, "page");
  },

  akiraAuth: async ({ browser, baseURL, runtimeErrors }, provide) => {
    if (!baseURL) {
      throw new Error("baseURL must be configured for akiraAuth fixture.");
    }
    const internal = runtimeErrors as RuntimeErrorController & {
      _expectedHttpStatuses: Set<number>;
      _allowedConsolePatterns: RegExp[];
    };
    const recorder = createRuntimeRecorder();
    recorder.expectedHttpStatuses = internal._expectedHttpStatuses;
    recorder.allowedConsolePatterns = internal._allowedConsolePatterns;

    const auth = await createAuthenticatedContext(
      browser,
      baseURL,
      DEMO_ACCOUNTS.akira,
    );
    attachRuntimeGuards(auth.page, new URL(baseURL).origin, recorder);

    try {
      await provide(auth);
    } finally {
      await auth.context.close();
    }
    assertRuntimeClean(recorder, "akiraAuth.page");
  },

  hanaAuth: async ({ browser, baseURL, runtimeErrors }, provide) => {
    if (!baseURL) {
      throw new Error("baseURL must be configured for hanaAuth fixture.");
    }
    const internal = runtimeErrors as RuntimeErrorController & {
      _expectedHttpStatuses: Set<number>;
      _allowedConsolePatterns: RegExp[];
    };
    const recorder = createRuntimeRecorder();
    recorder.expectedHttpStatuses = internal._expectedHttpStatuses;
    recorder.allowedConsolePatterns = internal._allowedConsolePatterns;

    const auth = await createAuthenticatedContext(
      browser,
      baseURL,
      DEMO_ACCOUNTS.hana,
    );
    attachRuntimeGuards(auth.page, new URL(baseURL).origin, recorder);

    try {
      await provide(auth);
    } finally {
      await auth.context.close();
    }
    assertRuntimeClean(recorder, "hanaAuth.page");
  },
});

export async function assertNoHorizontalOverflow(
  page: Page,
  label: string,
): Promise<void> {
  const result = await page.evaluate(() => {
    const innerWidth = window.innerWidth;
    const scrollWidth = document.documentElement.scrollWidth;
    const offenders: Array<{
      tag: string;
      text: string;
      left: number;
      right: number;
      width: number;
    }> = [];

    const isClippedByAncestor = (el: Element): boolean => {
      let current = el.parentElement;
      while (current && current !== document.documentElement) {
        const style = window.getComputedStyle(current);
        if (
          style.overflowX === "hidden" ||
          style.overflowX === "clip" ||
          style.overflowX === "auto" ||
          style.overflowX === "scroll"
        ) {
          return true;
        }
        current = current.parentElement;
      }
      return false;
    };

    const isVisuallyHidden = (el: Element): boolean => {
      const style = window.getComputedStyle(el);
      if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        style.opacity === "0"
      ) {
        return true;
      }
      if (
        style.position === "absolute" &&
        (style.clip === "rect(0px, 0px, 0px, 0px)" ||
          style.clipPath === "inset(50%)")
      ) {
        return true;
      }
      if (el.classList.contains("sr-only")) {
        return true;
      }
      return false;
    };

    const elements = document.querySelectorAll("body *");
    for (const el of elements) {
      if (isVisuallyHidden(el) || isClippedByAncestor(el)) {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        continue;
      }
      if (rect.right > innerWidth + 1 || rect.left < -1) {
        offenders.push({
          tag: el.tagName.toLowerCase(),
          text: (el.textContent ?? "").trim().slice(0, 40),
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          width: Math.round(rect.width),
        });
        if (offenders.length >= 10) {
          break;
        }
      }
    }

    return { innerWidth, scrollWidth, offenders };
  });

  expect(
    result.scrollWidth,
    `Horizontal scroll overflow on ${label}: scrollWidth=${result.scrollWidth} > innerWidth=${result.innerWidth}. Offenders: ${JSON.stringify(result.offenders)}`,
  ).toBeLessThanOrEqual(result.innerWidth + 1);

  expect(
    result.offenders,
    `Visible elements extend beyond viewport (${result.innerWidth}px) on ${label}: ${JSON.stringify(result.offenders)}`,
  ).toEqual([]);
}

export async function assertSemanticLandmarks(page: Page): Promise<void> {
  await expect(page.getByRole("banner")).toBeVisible();
  await expect(page.getByRole("main")).toBeVisible();
  await expect(page.getByRole("contentinfo")).toBeVisible();
  const h1Count = await page.getByRole("heading", { level: 1 }).count();
  expect(h1Count, "Expected exactly one <h1> landmark heading").toBe(1);
}

export async function assertSelfHostedFontsOnly(
  page: Page,
  loadedUrls: readonly string[],
): Promise<void> {
  const externalFontUrls = loadedUrls.filter((url) =>
    /fonts\.googleapis\.com|fonts\.gstatic\.com|use\.typekit\.net/i.test(url),
  );
  expect(
    externalFontUrls,
    `External font requests are forbidden: ${externalFontUrls.join(", ")}`,
  ).toEqual([]);

  const fontFamilies = await page.evaluate(async () => {
    await document.fonts.ready;
    return Array.from(document.fonts)
      .filter((font) => font.status === "loaded")
      .map((font) => font.family.replace(/["']/g, ""));
  });

  expect(
    fontFamilies.length,
    "Expected self-hosted webfonts to be loaded via document.fonts",
  ).toBeGreaterThan(0);
}

export function assertNoWorkersAiClaims(text: string, contextLabel: string): void {
  const forbiddenPatterns: ReadonlyArray<{ label: string; regex: RegExp }> = [
    {
      label: "Cloudflare Workers AI positive claim",
      regex:
        /(?:powered by|uses|using|built on|built with|includes|leverages|via|backed by)\s+(?:cloudflare\s+)?workers\s*ai\b/i,
    },
    {
      label: "Cloudflare AI Gateway positive claim",
      regex:
        /(?:powered by|uses|using|built on|built with|includes|leverages|via|backed by)\s+(?:cloudflare\s+)?ai\s*gateway\b/i,
    },
  ];

  for (const check of forbiddenPatterns) {
    expect(
      check.regex.test(text),
      `Forbidden "${check.label}" found on ${contextLabel}`,
    ).toBe(false);
  }
}
