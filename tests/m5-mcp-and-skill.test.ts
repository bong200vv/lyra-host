import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import {
  GET as mcpGET,
  OPTIONS as mcpOPTIONS,
  POST as mcpPOST,
} from "@/app/api/mcp/route";
import { POST as createKeyPOST } from "@/app/api/v1/keys/route";
import { getDb } from "@/db";
import { workspaceMembers } from "@/db/schema";
import { resetRateLimitsForTests } from "@/lib/api-keys";
import { handleMiddleware } from "@/lib/domains/middleware-core";
import { resetStorageAdapterCacheForTests } from "@/lib/storage";
import { resetDefaultWebhookDeliveryDepsForTests } from "@/lib/webhooks";
import {
  createIsolatedTestDb,
  extractCookieHeader,
  makeJsonRequest,
  type IsolatedTestDb,
} from "./helpers/test-db";

function mcpReq(
  body: unknown,
  opts?: { bearer?: string; cookie?: string; rawBody?: string },
): Request {
  const headers = new Headers();
  headers.set("Content-Type", "application/json");
  if (opts?.bearer) {
    headers.set("Authorization", `Bearer ${opts.bearer}`);
  }
  if (opts?.cookie) {
    headers.set("Cookie", opts.cookie);
  }
  return new Request("http://localhost:3000/api/mcp", {
    method: "POST",
    headers,
    body: opts?.rawBody !== undefined ? opts.rawBody : JSON.stringify(body),
  });
}

async function signupUser(email: string, displayName: string) {
  const res = await signupPOST(
    makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
      email,
      password: "Password123!",
      displayName,
    }),
  );
  expect(res.status).toBe(201);
  const data = (await res.json()) as {
    user: { id: string; email: string };
    workspace: { id: string };
  };
  return { ...data, cookie: extractCookieHeader(res) };
}

async function mintKey(cookie: string, name: string, scopes: string[]) {
  const res = await createKeyPOST(
    makeJsonRequest(
      "http://localhost:3000/api/v1/keys",
      "POST",
      { name, scopes },
      cookie,
    ),
  );
  expect(res.status).toBe(201);
  return ((await res.json()) as { key: string }).key;
}

describe("M5 HTTP JSON-RPC MCP Server, Middleware Rewrite Parity & Agent Skill", () => {
  let testDb: IsolatedTestDb;
  let storageDir: string;
  let prevStorageDir: string | undefined;
  let prevRateLimitMax: string | undefined;

  beforeEach(() => {
    prevRateLimitMax = process.env.LYRA_API_RATE_LIMIT_MAX;
    delete process.env.LYRA_API_RATE_LIMIT_MAX;
    resetRateLimitsForTests();
    resetStorageAdapterCacheForTests();
    resetDefaultWebhookDeliveryDepsForTests();
    prevStorageDir = process.env.LOCAL_STORAGE_DIR;
    storageDir = fs.mkdtempSync(path.join(os.tmpdir(), "lyra-m5-mcp-storage-"));
    process.env.LOCAL_STORAGE_DIR = storageDir;
    testDb = createIsolatedTestDb();
  });

  afterEach(() => {
    resetRateLimitsForTests();
    resetStorageAdapterCacheForTests();
    resetDefaultWebhookDeliveryDepsForTests();
    if (prevRateLimitMax === undefined) {
      delete process.env.LYRA_API_RATE_LIMIT_MAX;
    } else {
      process.env.LYRA_API_RATE_LIMIT_MAX = prevRateLimitMax;
    }
    testDb.cleanup();
    fs.rmSync(storageDir, { recursive: true, force: true });
    if (prevStorageDir === undefined) {
      delete process.env.LOCAL_STORAGE_DIR;
    } else {
      process.env.LOCAL_STORAGE_DIR = prevStorageDir;
    }
  });

  it("handles GET discovery, OPTIONS, initialize, notifications/initialized, ping, tools/list, and JSON-RPC errors", async () => {
    const discRes = await mcpGET();
    expect(discRes.status).toBe(200);
    const disc = (await discRes.json()) as {
      name: string;
      endpoint: string;
      canonicalEndpoint: string;
      skillUrl: string;
      openApiUrl: string;
      tools: Array<{ name: string }>;
    };
    expect(disc.name).toBe("lyra-host");
    expect(disc.endpoint).toBe("/mcp");
    expect(disc.canonicalEndpoint).toBe("/api/mcp");
    expect(disc.skillUrl).toBe("/skill/SKILL.md");
    expect(disc.openApiUrl).toBe("/api/v1/openapi.json");
    expect(disc.tools.map((t) => t.name)).toEqual([
      "list_projects",
      "create_project",
      "publish_project",
      "get_project_analytics",
    ]);

    const optRes = await mcpOPTIONS();
    expect(optRes.status).toBe(204);
    expect(optRes.headers.get("allow")).toContain("POST");

    // Malformed JSON -> 400 -32700
    const parseErr = await mcpPOST(mcpReq(null, { rawBody: "{bad json" }));
    expect(parseErr.status).toBe(400);
    expect(((await parseErr.json()) as { error: { code: number } }).error.code).toBe(-32700);

    // Invalid JSON-RPC envelope -> 400 -32600
    const badEnv = await mcpPOST(mcpReq({ jsonrpc: "1.0", method: "ping" }));
    expect(badEnv.status).toBe(400);
    expect(((await badEnv.json()) as { error: { code: number } }).error.code).toBe(-32600);

    // Unknown method -> 200 -32601
    const unknownMethod = await mcpPOST(
      mcpReq({ jsonrpc: "2.0", id: 99, method: "unknown/method" }),
    );
    expect(unknownMethod.status).toBe(200);
    expect(((await unknownMethod.json()) as { error: { code: number } }).error.code).toBe(-32601);

    // initialize negotiates protocolVersion
    const initRes = await mcpPOST(
      mcpReq({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2024-11-05" },
      }),
    );
    expect(initRes.status).toBe(200);
    const initJson = (await initRes.json()) as {
      result: { protocolVersion: string; serverInfo: { name: string } };
    };
    expect(initJson.result.protocolVersion).toBe("2024-11-05");
    expect(initJson.result.serverInfo.name).toBe("lyra-host");

    // notifications/initialized without id -> 202; with id -> 200
    const notif202 = await mcpPOST(
      mcpReq({ jsonrpc: "2.0", method: "notifications/initialized" }),
    );
    expect(notif202.status).toBe(202);

    const pingRes = await mcpPOST(
      mcpReq({ jsonrpc: "2.0", id: "p1", method: "ping" }),
    );
    expect(pingRes.status).toBe(200);

    const listToolsRes = await mcpPOST(
      mcpReq({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
    );
    expect(listToolsRes.status).toBe(200);
    const listToolsJson = (await listToolsRes.json()) as {
      result: { tools: Array<{ name: string }> };
    };
    expect(listToolsJson.result.tools.length).toBe(4);
  });

  it("executes full create_project -> list_projects -> publish_project -> get_project_analytics flow via canonical scopes, mcp:invoke, and session", async () => {
    const owner = await signupUser("mcp-owner@example.com", "MCP Owner");
    const outsider = await signupUser("mcp-outsider@example.com", "MCP Outsider");

    // Canonical M1 resource scopes work WITHOUT needing mcp:invoke
    const canonicalKey = await mintKey(owner.cookie, "Canonical Resource Key", [
      "projects:read",
      "projects:write",
      "publish:write",
      "analytics:read",
    ]);

    // 1) create_project produces a publish-ready project with starter scene
    const createRes = await mcpPOST(
      mcpReq(
        {
          jsonrpc: "2.0",
          id: 10,
          method: "tools/call",
          params: {
            name: "create_project",
            arguments: {
              title: "Astral Rail Chronicle",
              format: "visual_novel",
              coverWorldPack: "sakura_rail",
            },
          },
        },
        { bearer: canonicalKey },
      ),
    );
    expect(createRes.status).toBe(200);
    const createJson = (await createRes.json()) as {
      result: {
        isError: boolean;
        content: Array<{ type: string; text: string }>;
        structuredContent: {
          projectId: string;
          slug: string;
          scenes: Array<{ title: string }>;
        };
      };
    };
    expect(createJson.result.isError).toBe(false);
    const projectId = createJson.result.structuredContent.projectId;
    expect(projectId).toBeTruthy();
    expect(createJson.result.structuredContent.scenes[0]?.title).toBe("Opening Cut");
    expect(JSON.parse(createJson.result.content[0].text).projectId).toBe(projectId);

    // 2) list_projects via mcp:invoke key
    const mcpInvokeKey = await mintKey(owner.cookie, "MCP Invoke Key", ["mcp:invoke"]);
    const listRes = await mcpPOST(
      mcpReq(
        {
          jsonrpc: "2.0",
          id: 11,
          method: "tools/call",
          params: { name: "list_projects", arguments: { search: "Astral" } },
        },
        { bearer: mcpInvokeKey },
      ),
    );
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      result: { isError: boolean; structuredContent: { projects: Array<{ id: string }> } };
    };
    expect(listJson.result.isError).toBe(false);
    expect(listJson.result.structuredContent.projects[0]?.id).toBe(projectId);

    // 3) publish_project succeeds immediately on project returned by create_project
    const pubRes = await mcpPOST(
      mcpReq(
        {
          jsonrpc: "2.0",
          id: 12,
          method: "tools/call",
          params: {
            name: "publish_project",
            arguments: { projectId, commitMessage: "Agent initial deploy" },
          },
        },
        { bearer: mcpInvokeKey },
      ),
    );
    expect(pubRes.status).toBe(200);
    const pubJson = (await pubRes.json()) as {
      result: {
        isError: boolean;
        structuredContent: {
          projectId: string;
          versionNumber: number;
          liveUrl: string;
          embedUrl: string;
        };
      };
    };
    expect(pubJson.result.isError).toBe(false);
    expect(pubJson.result.structuredContent.versionNumber).toBe(1);
    expect(pubJson.result.structuredContent.liveUrl).toContain("/s/");

    // 4) get_project_analytics via session cookie
    const analyticsRes = await mcpPOST(
      mcpReq(
        {
          jsonrpc: "2.0",
          id: 13,
          method: "tools/call",
          params: {
            name: "get_project_analytics",
            arguments: { projectId, days: 14 },
          },
        },
        { cookie: owner.cookie },
      ),
    );
    expect(analyticsRes.status).toBe(200);
    const analyticsJson = (await analyticsRes.json()) as {
      result: {
        isError: boolean;
        content: Array<{ text: string }>;
        structuredContent: { projectId: string; days: number; totalViews: number };
      };
    };
    expect(analyticsJson.result.isError).toBe(false);
    expect(analyticsJson.result.structuredContent.projectId).toBe(projectId);
    expect(analyticsJson.result.structuredContent.days).toBe(14);
    expect(JSON.parse(analyticsJson.result.content[0].text).projectId).toBe(projectId);

    // Cross-workspace isolation: outsider API key cannot access owner's workspace or project
    const outKey = await mintKey(outsider.cookie, "Outsider MCP Key", ["mcp:invoke"]);
    const crossList = await mcpPOST(
      mcpReq(
        {
          jsonrpc: "2.0",
          id: 14,
          method: "tools/call",
          params: {
            name: "list_projects",
            arguments: { workspaceId: owner.workspace.id },
          },
        },
        { bearer: outKey },
      ),
    );
    expect(crossList.status).toBe(403);
    expect(((await crossList.json()) as { error: { code: number } }).error.code).toBe(-32003);

    const crossAnalytics = await mcpPOST(
      mcpReq(
        {
          jsonrpc: "2.0",
          id: 15,
          method: "tools/call",
          params: { name: "get_project_analytics", arguments: { projectId } },
        },
        { bearer: outKey },
      ),
    );
    expect(((await crossAnalytics.json()) as { error: { code: number } }).error.code).toBe(-32004);
  });

  it("enforces strict Bearer precedence, missing-scope 403, viewer RBAC, rate-limit 429, middleware /mcp rewrite, and SKILL.md contract", async () => {
    const owner = await signupUser("mcp-sec@example.com", "MCP Sec");
    const viewer = await signupUser("mcp-viewer@example.com", "MCP Viewer");

    const db = getDb();
    db.insert(workspaceMembers)
      .values({
        id: "wm_mcp_viewer",
        workspaceId: owner.workspace.id,
        userId: viewer.user.id,
        role: "viewer",
        invitedEmail: viewer.user.email,
        createdAt: new Date().toISOString(),
      })
      .run();

    // Unauthenticated tools/call -> 401 -32001
    const unauth = await mcpPOST(
      mcpReq({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "list_projects", arguments: {} },
      }),
    );
    expect(unauth.status).toBe(401);
    expect(((await unauth.json()) as { error: { code: number } }).error.code).toBe(-32001);

    // Invalid Bearer NEVER falls back to valid session cookie
    const badBearerWithCookie = await mcpPOST(
      mcpReq(
        {
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "list_projects", arguments: {} },
        },
        { bearer: "lyra_live_invalidtoken000000000000000000", cookie: owner.cookie },
      ),
    );
    expect(badBearerWithCookie.status).toBe(401);

    // Read-only key denied on create_project -> 403 -32003
    const readOnlyKey = await mintKey(owner.cookie, "Read Only", ["projects:read"]);
    const scopeDenied = await mcpPOST(
      mcpReq(
        {
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: { name: "create_project", arguments: { title: "Blocked" } },
        },
        { bearer: readOnlyKey },
      ),
    );
    expect(scopeDenied.status).toBe(403);
    expect(((await scopeDenied.json()) as { error: { code: number } }).error.code).toBe(-32003);

    // Viewer session denied on create_project in owner's workspace -> 403 -32003
    const viewerDenied = await mcpPOST(
      mcpReq(
        {
          jsonrpc: "2.0",
          id: 4,
          method: "tools/call",
          params: {
            name: "create_project",
            arguments: { workspaceId: owner.workspace.id, title: "Viewer Blocked" },
          },
        },
        { cookie: viewer.cookie },
      ),
    );
    expect(viewerDenied.status).toBe(403);

    // Rate limiting on MCP returns 429 + Retry-After + JSON-RPC -32029
    process.env.LYRA_API_RATE_LIMIT_MAX = "1";
    resetRateLimitsForTests();
    const ok1 = await mcpPOST(
      mcpReq(
        {
          jsonrpc: "2.0",
          id: 5,
          method: "tools/call",
          params: { name: "list_projects", arguments: {} },
        },
        { bearer: readOnlyKey },
      ),
    );
    expect(ok1.status).toBe(200);
    const limited = await mcpPOST(
      mcpReq(
        {
          jsonrpc: "2.0",
          id: 6,
          method: "tools/call",
          params: { name: "list_projects", arguments: {} },
        },
        { bearer: readOnlyKey },
      ),
    );
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
    expect(((await limited.json()) as { error: { code: number } }).error.code).toBe(-32029);

    // Middleware rewrite parity for /mcp -> /api/mcp and /skill/SKILL.md bypass
    const mcpEdgeRes = await handleMiddleware(
      new NextRequest("http://127.0.0.1:3100/mcp", {
        method: "POST",
        headers: {
          host: "lyra.host",
          "content-type": "application/json",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
      }),
    );
    const mcpRewrite = mcpEdgeRes.headers.get("x-middleware-rewrite");
    expect(mcpRewrite).not.toBeNull();
    expect(new URL(mcpRewrite!).pathname).toBe("/api/mcp");

    const skillEdgeRes = await handleMiddleware(
      new NextRequest("http://127.0.0.1:3100/skill/SKILL.md", {
        headers: { host: "demo.lyra.host" },
      }),
    );
    expect(skillEdgeRes.headers.get("x-middleware-rewrite")).toBeNull();

    // Verify public/skill/SKILL.md contents
    const skillPath = path.resolve(process.cwd(), "public/skill/SKILL.md");
    const skillMd = fs.readFileSync(skillPath, "utf8");
    expect(skillMd.startsWith("---\nname: lyra-host\n")).toBe(true);
    expect(skillMd).toContain("/api/v1/openapi.json");
    expect(skillMd).toContain("/api/v1/projects/{projectId}/publish");
    expect(skillMd).toContain("/api/v1/webhooks/{webhookId}/rotate-secret");
    expect(skillMd).toContain("X-Lyra-Signature");
    expect(skillMd).toContain("list_projects");
    expect(skillMd).toContain("create_project");
    expect(skillMd).toContain("publish_project");
    expect(skillMd).toContain("get_project_analytics");
    expect(skillMd).not.toContain("Workers AI");
    expect(skillMd).not.toContain("AI Gateway");
  });
});
