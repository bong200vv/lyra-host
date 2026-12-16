import fs from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

Object.assign(globalThis, { React });
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { POST as createKeyPOST } from "@/app/api/v1/keys/route";
import { POST as createWebhookPOST } from "@/app/api/v1/webhooks/route";
import {
  API_KEY_SCOPE_META,
  buildDevelopersSearchParams,
  buildMcpJsonRpcPayload,
  canManageWorkspaceApiKeys,
  canManageWorkspaceWebhooks,
  canRunMcpWriteTools,
  getRoleCapabilitySummary,
  maskSecretClientPreview,
  normalizeDevelopersTab,
  truncateResponseBody,
  WEBHOOK_EVENT_META,
} from "@/components/developers/types";
import { getDb } from "@/db";
import { apiKeys, webhooks, workspaceMembers } from "@/db/schema";
import { resetRateLimitsForTests } from "@/lib/api-keys";
import { eq } from "drizzle-orm";
import {
  createIsolatedTestDb,
  extractCookieHeader,
  makeJsonRequest,
  type IsolatedTestDb,
} from "./helpers/test-db";

const mockedCookieMap = new Map<string, string>();
const redirectCalls: string[] = [];

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = mockedCookieMap.get(name);
      return value !== undefined ? { name, value } : undefined;
    },
    set: (name: string, value: string) => {
      mockedCookieMap.set(name, value);
    },
    delete: (name: string) => {
      mockedCookieMap.delete(name);
    },
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string): never => {
    redirectCalls.push(url);
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

import DevelopersPage from "@/app/dashboard/developers/page";
import { DevelopersClient } from "@/components/developers/DevelopersClient";

function applyCookieHeader(cookieHeader: string) {
  mockedCookieMap.clear();
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      mockedCookieMap.set(part.slice(0, idx).trim(), part.slice(idx + 1).trim());
    }
  }
}

function findReactElementPropsByType(
  node: unknown,
  targetType: unknown,
): Record<string, unknown> | null {
  if (!node || typeof node !== "object") {
    return null;
  }
  const el = node as { type?: unknown; props?: Record<string, unknown> };
  if (el.type === targetType && el.props) {
    return el.props;
  }
  const children = el.props?.children;
  if (Array.isArray(children)) {
    for (const child of children) {
      const found = findReactElementPropsByType(child, targetType);
      if (found) {
        return found;
      }
    }
  } else if (children) {
    return findReactElementPropsByType(children, targetType);
  }
  return null;
}

describe("M5 Developer Portal Pure Helpers, SSR Security & Redirect Contract", () => {
  let testDb: IsolatedTestDb;

  beforeEach(() => {
    mockedCookieMap.clear();
    redirectCalls.length = 0;
    resetRateLimitsForTests();
    testDb = createIsolatedTestDb();
  });

  afterEach(() => {
    mockedCookieMap.clear();
    redirectCalls.length = 0;
    resetRateLimitsForTests();
    testDb.cleanup();
  });

  it("normalizes tabs, builds search params, computes RBAC flags, and constructs MCP JSON-RPC payloads", () => {
    expect(normalizeDevelopersTab(undefined)).toBe("keys");
    expect(normalizeDevelopersTab("webhooks")).toBe("webhooks");
    expect(normalizeDevelopersTab("MCP")).toBe("mcp");
    expect(normalizeDevelopersTab(["webhooks", "keys"])).toBe("webhooks");
    expect(normalizeDevelopersTab("invalid-tab")).toBe("keys");

    expect(buildDevelopersSearchParams("webhooks", "ws_123")).toBe(
      "tab=webhooks&workspace=ws_123",
    );
    expect(buildDevelopersSearchParams("keys", null)).toBe("tab=keys");

    expect(canManageWorkspaceApiKeys("owner")).toBe(true);
    expect(canManageWorkspaceApiKeys("admin")).toBe(true);
    expect(canManageWorkspaceApiKeys("editor")).toBe(false);
    expect(canManageWorkspaceApiKeys("viewer")).toBe(false);

    expect(canManageWorkspaceWebhooks("owner")).toBe(true);
    expect(canManageWorkspaceWebhooks("admin")).toBe(true);
    expect(canManageWorkspaceWebhooks("editor")).toBe(false);
    expect(canManageWorkspaceWebhooks("viewer")).toBe(false);

    expect(canRunMcpWriteTools("editor")).toBe(true);
    expect(canRunMcpWriteTools("viewer")).toBe(false);

    expect(getRoleCapabilitySummary("viewer")).toContain("read-only");
    expect(getRoleCapabilitySummary("owner")).toContain("Full Developer Portal");

    expect(API_KEY_SCOPE_META.length).toBe(9);
    expect(WEBHOOK_EVENT_META.length).toBe(9);

    expect(maskSecretClientPreview("whsec_0123456789abcdef")).toBe("whsec_••••cdef");
    expect(truncateResponseBody("a".repeat(200), 20)).toBe(`${"a".repeat(20)}...`);

    const initPayload = buildMcpJsonRpcPayload({ preset: "initialize", requestId: 1 });
    expect(initPayload.method).toBe("initialize");

    const listWithWs = buildMcpJsonRpcPayload({
      preset: "list_projects",
      requestId: 2,
      workspaceId: " ws_active_alpha ",
    });
    const listWithWsArgs = (listWithWs.params as { arguments: Record<string, unknown> }).arguments;
    expect(listWithWsArgs.workspaceId).toBe("ws_active_alpha");
    expect(listWithWsArgs.limit).toBe(20);

    const listWithoutWs = buildMcpJsonRpcPayload({
      preset: "list_projects",
      requestId: 3,
      workspaceId: "   ",
    });
    const listWithoutWsArgs = (listWithoutWs.params as { arguments: Record<string, unknown> }).arguments;
    expect("workspaceId" in listWithoutWsArgs).toBe(false);

    const createPayload = buildMcpJsonRpcPayload({
      preset: "create_project",
      requestId: 4,
      workspaceId: "ws_active_alpha",
      createTitle: "Neon Rain Story",
      createFormat: "storyboard",
    });
    expect(createPayload.method).toBe("tools/call");
    expect((createPayload.params as { name: string }).name).toBe("create_project");
    const createArgs = (createPayload.params as { arguments: Record<string, unknown> }).arguments;
    expect(createArgs.workspaceId).toBe("ws_active_alpha");

    const createBearerPayload = buildMcpJsonRpcPayload({
      preset: "create_project",
      requestId: 5,
      createTitle: "Bearer Key Project",
    });
    const createBearerArgs = (createBearerPayload.params as { arguments: Record<string, unknown> }).arguments;
    expect("workspaceId" in createBearerArgs).toBe(false);

    const analyticsPayload = buildMcpJsonRpcPayload({
      preset: "get_project_analytics",
      requestId: 6,
      projectId: "prj_123",
      analyticsDays: 999,
    });
    expect(
      (analyticsPayload.params as { arguments: { days: number } }).arguments.days,
    ).toBe(365);
  });

  it("enforces unauthenticated 307 redirect without loading.tsx and handles duplicate params safely", async () => {
    // Verify NO loading.tsx exists under src/app/dashboard/developers/
    const loadingPath = path.resolve(
      process.cwd(),
      "src/app/dashboard/developers/loading.tsx",
    );
    expect(fs.existsSync(loadingPath)).toBe(false);

    await expect(
      DevelopersPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow("NEXT_REDIRECT:/login?next=%2Fdashboard%2Fdevelopers");

    await expect(
      DevelopersPage({
        searchParams: Promise.resolve({ tab: ["webhooks", "keys"] }),
      }),
    ).rejects.toThrow(
      "NEXT_REDIRECT:/login?next=%2Fdashboard%2Fdevelopers%3Ftab%3Dwebhooks",
    );
  });

  it("NEVER exposes keyHash or raw webhook secrets in SSR props for owners or viewers and resolves ?workspace= safely", async () => {
    const signupOwner = await signupPOST(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email: "devpage-owner@example.com",
        password: "Password123!",
        displayName: "DevPage Owner",
      }),
    );
    const ownerData = (await signupOwner.json()) as {
      user: { id: string };
      workspace: { id: string };
    };
    const ownerCookie = extractCookieHeader(signupOwner);

    const signupViewer = await signupPOST(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email: "devpage-viewer@example.com",
        password: "Password123!",
        displayName: "DevPage Viewer",
      }),
    );
    const viewerData = (await signupViewer.json()) as {
      user: { id: string; email: string };
      workspace: { id: string };
    };
    const viewerCookie = extractCookieHeader(signupViewer);

    const db = getDb();
    db.insert(workspaceMembers)
      .values({
        id: "wm_devpage_viewer",
        workspaceId: ownerData.workspace.id,
        userId: viewerData.user.id,
        role: "viewer",
        invitedEmail: viewerData.user.email,
        createdAt: new Date().toISOString(),
      })
      .run();

    // Seed an API key and a webhook in owner's workspace
    const keyRes = await createKeyPOST(
      makeJsonRequest(
        "http://localhost:3000/api/v1/keys",
        "POST",
        { name: "SSR Test Key", scopes: ["projects:read"] },
        ownerCookie,
      ),
    );
    const { apiKey: createdKeyMeta, key: rawApiKey } = (await keyRes.json()) as {
      apiKey: { id: string };
      key: string;
    };
    const dbKeyRow = db
      .select()
      .from(apiKeys)
      .where(eq(apiKeys.id, createdKeyMeta.id))
      .get()!;

    const hookRes = await createWebhookPOST(
      makeJsonRequest(
        "http://localhost:3000/api/v1/webhooks",
        "POST",
        { url: "https://hooks.example.com/ssr-check", events: ["release.published"] },
        ownerCookie,
      ),
    );
    const { webhook: createdHook, secret: rawWebhookSecret } =
      (await hookRes.json()) as { webhook: { id: string }; secret: string };
    const dbHookRow = db
      .select()
      .from(webhooks)
      .where(eq(webhooks.id, createdHook.id))
      .get()!;

    // 1) Owner SSR render: ZERO keyHash, ZERO rawApiKey, ZERO rawWebhookSecret
    applyCookieHeader(ownerCookie);
    const ownerTree = await DevelopersPage({
      searchParams: Promise.resolve({ tab: "webhooks" }),
    });
    const ownerProps = findReactElementPropsByType(ownerTree, DevelopersClient);
    expect(ownerProps).not.toBeNull();
    const ownerSerialized = JSON.stringify(ownerProps);
    expect(ownerSerialized).not.toContain(dbKeyRow.keyHash);
    expect(ownerSerialized).not.toContain(rawApiKey);
    expect(ownerSerialized).not.toContain(rawWebhookSecret);
    expect(ownerSerialized).not.toContain(dbHookRow.secret);
    expect(ownerProps?.initialTab).toBe("webhooks");
    const ownerHooks = ownerProps?.initialWebhooks as Array<{
      secret: string | null;
      secretPreview: string;
    }>;
    expect(ownerHooks[0]?.secret).toBeNull();
    expect(ownerHooks[0]?.secretPreview).toContain("whsec_••••");

    // 2) Viewer SSR render targeting owner's workspace via ?workspace=
    applyCookieHeader(viewerCookie);
    const viewerTree = await DevelopersPage({
      searchParams: Promise.resolve({
        workspace: ownerData.workspace.id,
        tab: "keys",
      }),
    });
    const viewerProps = findReactElementPropsByType(viewerTree, DevelopersClient);
    expect(viewerProps).not.toBeNull();
    expect(viewerProps?.initialActiveWorkspaceId).toBe(ownerData.workspace.id);
    const viewerSerialized = JSON.stringify(viewerProps);
    expect(viewerSerialized).not.toContain(rawWebhookSecret);
    expect(viewerSerialized).not.toContain(dbKeyRow.keyHash);

    // 3) Unknown ?workspace= safely falls back to session default workspace
    const fallbackTree = await DevelopersPage({
      searchParams: Promise.resolve({ workspace: "ws_nonexistent_outsider" }),
    });
    const fallbackProps = findReactElementPropsByType(
      fallbackTree,
      DevelopersClient,
    );
    expect(fallbackProps?.initialActiveWorkspaceId).toBe(viewerData.workspace.id);
  });
});
