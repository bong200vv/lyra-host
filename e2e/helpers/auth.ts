import crypto from "node:crypto";
import {
  expect,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import {
  DEMO_ACCOUNTS,
  DEMO_PASSWORD,
  type AvatarPalette,
  type PlanId,
  type WorkspaceRole,
} from "./constants";

export { DEMO_ACCOUNTS, DEMO_PASSWORD };

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  handle: string;
  bio: string | null;
  avatarPalette: AvatarPalette;
  createdAt: string;
  updatedAt: string;
}

export interface AuthWorkspace {
  id: string;
  name: string;
  slug: string;
  ownerId: string;
  plan: PlanId;
  monthlyVisitsUsed: number;
  storageBytesUsed: number;
  aiCreditsUsed: number;
  spendingCapCents: number;
  createdAt: string;
  updatedAt: string;
  role: WorkspaceRole;
  memberCount?: number;
  projectCount?: number;
}

export interface AuthSessionPayload {
  user: AuthUser;
  workspace: AuthWorkspace;
  workspaces?: AuthWorkspace[];
  role: WorkspaceRole;
}

export interface UniqueTestAccount {
  displayName: string;
  handle: string;
  email: string;
  password: string;
}

export function makeUniqueTestAccount(prefix = "e2e"): UniqueTestAccount {
  const cleanPrefix = prefix
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 10) || "e2e";
  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  const handle = `${cleanPrefix}-${suffix}`;
  return {
    displayName: `Creator ${cleanPrefix.toUpperCase()} ${suffix}`,
    handle,
    email: `${handle}@example.com`,
    password: `LyraPass!${suffix}`,
  };
}

function assertNoPasswordHash(record: Record<string, unknown>): void {
  expect("passwordHash" in record).toBe(false);
}

export async function loginViaApi(
  request: APIRequestContext,
  creds: { email: string; password: string },
): Promise<AuthSessionPayload> {
  const res = await request.post("/api/auth/login", {
    data: { email: creds.email, password: creds.password },
  });
  expect(
    res.status(),
    `Expected login 200 for ${creds.email}, got ${res.status()}: ${await res.text()}`,
  ).toBe(200);
  const body = (await res.json()) as AuthSessionPayload & {
    user: Record<string, unknown>;
  };
  assertNoPasswordHash(body.user);
  return body;
}

export async function signupViaApi(
  request: APIRequestContext,
  input: {
    displayName: string;
    email: string;
    password: string;
    handle?: string;
  },
): Promise<AuthSessionPayload> {
  const res = await request.post("/api/auth/signup", {
    data: input,
  });
  expect(
    res.status(),
    `Expected signup 201 for ${input.email}, got ${res.status()}: ${await res.text()}`,
  ).toBe(201);
  const body = (await res.json()) as AuthSessionPayload & {
    user: Record<string, unknown>;
  };
  assertNoPasswordHash(body.user);
  return body;
}

export async function logoutViaApi(request: APIRequestContext): Promise<void> {
  const res = await request.post("/api/auth/logout");
  expect(res.status()).toBe(200);
}

export async function getMeViaApi(
  request: APIRequestContext,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await request.get("/api/auth/me");
  const body = (await res.json()) as Record<string, unknown>;
  return { status: res.status(), body };
}

export async function signInViaUi(
  page: Page,
  creds: { email: string; password: string },
  nextPath?: string,
): Promise<void> {
  const loginUrl = nextPath
    ? `/login?next=${encodeURIComponent(nextPath)}`
    : "/login";
  await page.goto(loginUrl);
  await page.getByLabel("Email address").fill(creds.email);
  await page.getByLabel("Password").fill(creds.password);

  const [loginRes] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.url().includes("/api/auth/login") &&
        res.request().method() === "POST",
    ),
    page.getByRole("main").getByRole("button", { name: /^Sign in$/ }).click(),
  ]);
  expect(loginRes.status()).toBe(200);
  await page.waitForURL((url) => url.pathname !== "/login");
}

export async function signUpViaUi(
  page: Page,
  input: {
    displayName: string;
    email: string;
    password: string;
    handle?: string;
  },
  nextPath?: string,
): Promise<void> {
  const signupUrl = nextPath
    ? `/signup?next=${encodeURIComponent(nextPath)}`
    : "/signup";
  await page.goto(signupUrl);
  await page.getByLabel("Display name").fill(input.displayName);
  if (input.handle !== undefined) {
    await page.getByLabel("Creator handle").fill(input.handle);
  }
  await page.getByLabel("Email address").fill(input.email);
  await page.getByLabel("Password").fill(input.password);

  const [signupRes] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.url().includes("/api/auth/signup") &&
        res.request().method() === "POST",
    ),
    page
      .getByRole("main")
      .getByRole("button", { name: /^Create studio account$/ })
      .click(),
  ]);
  expect(signupRes.status()).toBe(201);
  await page.waitForURL((url) => url.pathname !== "/signup");
}

export async function signOutViaUi(page: Page): Promise<void> {
  const banner = page.getByRole("banner");
  const openMenuBtn = banner.getByRole("button", { name: "Open menu" });
  if (await openMenuBtn.isVisible()) {
    await openMenuBtn.click();
    const mobileSignOut = page
      .getByRole("navigation", { name: "Mobile navigation" })
      .getByRole("button", { name: /^Sign out$/ });
    const [logoutRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes("/api/auth/logout") &&
          res.request().method() === "POST",
      ),
      mobileSignOut.click(),
    ]);
    expect(logoutRes.status()).toBe(200);
    return;
  }

  const desktopSignOut = banner.getByRole("button", { name: /^Sign out$/ });
  const [logoutRes] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.url().includes("/api/auth/logout") &&
        res.request().method() === "POST",
    ),
    desktopSignOut.click(),
  ]);
  expect(logoutRes.status()).toBe(200);
  await expect(banner.getByRole("link", { name: /^Sign in$/ })).toBeVisible();
}

export async function createAuthenticatedContext(
  browser: Browser,
  baseURL: string,
  creds: { email: string; password: string },
): Promise<{
  context: BrowserContext;
  page: Page;
  session: AuthSessionPayload;
}> {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 800 },
  });
  const session = await loginViaApi(context.request, creds);
  const page = await context.newPage();
  return { context, page, session };
}
