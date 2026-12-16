import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { DELETE as revokeKeyDELETE } from "@/app/api/v1/keys/[keyId]/route";
import { GET as listKeysGET, POST as createKeyPOST } from "@/app/api/v1/keys/route";
import {
  GET as v1ProjectsGET,
  POST as v1ProjectsPOST,
} from "@/app/api/v1/projects/route";
import { getDb } from "@/db";
import { apiKeys, workspaceMembers } from "@/db/schema";
import {
  API_KEY_LIVE_PREFIX,
  generateRawApiKey,
  hashApiKey,
  resetRateLimitsForTests,
  verifyApiKeyToken,
} from "@/lib/api-keys";
import {
  createIsolatedTestDb,
  extractCookieHeader,
  makeJsonRequest,
  type IsolatedTestDb,
} from "./helpers/test-db";

function makeBearerRequest(
  url: string,
  method: string,
  token: string,
  body?: unknown,
  cookie?: string,
): Request {
  const headers = new Headers();
  headers.set("Authorization", `Bearer ${token}`);
  if (body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  if (cookie) {
    headers.set("Cookie", cookie);
  }
  return new Request(url, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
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
    workspace: { id: string; name: string };
  };
  return {
    ...data,
    cookie: extractCookieHeader(res),
  };
}

describe("M5 API Keys, Scopes, RBAC, Rate Limiting & Isolation", () => {
  let testDb: IsolatedTestDb;
  let prevRateLimitMax: string | undefined;
  let prevRateLimitWindow: string | undefined;

  beforeEach(() => {
    prevRateLimitMax = process.env.LYRA_API_RATE_LIMIT_MAX;
    prevRateLimitWindow = process.env.LYRA_API_RATE_LIMIT_WINDOW_MS;
    delete process.env.LYRA_API_RATE_LIMIT_MAX;
    delete process.env.LYRA_API_RATE_LIMIT_WINDOW_MS;
    resetRateLimitsForTests();
    testDb = createIsolatedTestDb();
  });

  afterEach(() => {
    resetRateLimitsForTests();
    if (prevRateLimitMax === undefined) {
      delete process.env.LYRA_API_RATE_LIMIT_MAX;
    } else {
      process.env.LYRA_API_RATE_LIMIT_MAX = prevRateLimitMax;
    }
    if (prevRateLimitWindow === undefined) {
      delete process.env.LYRA_API_RATE_LIMIT_WINDOW_MS;
    } else {
      process.env.LYRA_API_RATE_LIMIT_WINDOW_MS = prevRateLimitWindow;
    }
    testDb.cleanup();
  });

  it("generates lyra_live_ keys, stores only SHA-256 hash, tracks lastUsedAt, and revokes idempotently", async () => {
    const generated = generateRawApiKey();
    expect(generated.rawKey.startsWith(API_KEY_LIVE_PREFIX)).toBe(true);
    expect(generated.rawKey.length).toBe(58);
    expect(generated.keyPrefix).toBe(generated.rawKey.slice(0, 18));
    expect(generated.keyHash).toBe(hashApiKey(generated.rawKey));
    expect(generated.keyHash).toMatch(/^[0-9a-f]{64}$/);

    const owner = await signupUser("keys-owner@example.com", "Keys Owner");

    const createRes = await createKeyPOST(
      makeJsonRequest(
        "http://localhost:3000/api/v1/keys",
        "POST",
        {
          name: "CI Release Bot",
          scopes: ["projects:read", "projects:write"],
        },
        owner.cookie,
      ),
    );
    expect(createRes.status).toBe(201);
    expect(createRes.headers.get("cache-control")).toBe("no-store");
    const created = (await createRes.json()) as {
      apiKey: Record<string, unknown> & {
        id: string;
        keyPrefix: string;
        scopes: string[];
        active: boolean;
        lastUsedAt: string | null;
      };
      key: string;
    };

    expect(created.key.startsWith("lyra_live_")).toBe(true);
    expect(created.apiKey.keyPrefix).toBe(created.key.slice(0, 18));
    expect(created.apiKey.active).toBe(true);
    expect(created.apiKey.lastUsedAt).toBeNull();
    expect("keyHash" in created.apiKey).toBe(false);

    // DB stores only SHA-256 hash, never raw key
    const db = getDb();
    const dbRow = db
      .select()
      .from(apiKeys)
      .where(eq(apiKeys.id, created.apiKey.id))
      .get();
    expect(dbRow).toBeDefined();
    expect(dbRow?.keyHash).toBe(hashApiKey(created.key));
    expect(dbRow?.keyHash).not.toContain("lyra_live_");

    // GET /api/v1/keys NEVER exposes keyHash or raw plaintext key
    const listRes = await listKeysGET(
      makeJsonRequest(
        "http://localhost:3000/api/v1/keys",
        "GET",
        undefined,
        owner.cookie,
      ),
    );
    expect(listRes.status).toBe(200);
    const listText = await listRes.text();
    expect(listText).not.toContain(created.key);
    expect(listText).not.toContain(dbRow!.keyHash);

    // Use key via Bearer header -> succeeds and updates lastUsedAt
    const projectsRes = await v1ProjectsGET(
      makeBearerRequest("http://localhost:3000/api/v1/projects", "GET", created.key),
    );
    expect(projectsRes.status).toBe(200);
    expect(projectsRes.headers.get("x-ratelimit-limit")).toBe("120");
    expect(projectsRes.headers.get("x-ratelimit-remaining")).toBe("119");

    const usedRow = db
      .select()
      .from(apiKeys)
      .where(eq(apiKeys.id, created.apiKey.id))
      .get();
    expect(usedRow?.lastUsedAt).not.toBeNull();

    // Revoke key -> idempotent DELETE and immediate 401 API_KEY_REVOKED
    const revokeRes1 = await revokeKeyDELETE(
      makeJsonRequest(
        `http://localhost:3000/api/v1/keys/${created.apiKey.id}`,
        "DELETE",
        undefined,
        owner.cookie,
      ),
      { params: Promise.resolve({ keyId: created.apiKey.id }) },
    );
    expect(revokeRes1.status).toBe(200);
    const revokeData1 = (await revokeRes1.json()) as {
      ok: boolean;
      apiKey: { active: boolean; revokedAt: string | null };
    };
    expect(revokeData1.ok).toBe(true);
    expect(revokeData1.apiKey.active).toBe(false);
    expect(revokeData1.apiKey.revokedAt).not.toBeNull();

    // Idempotent second DELETE returns 200
    const revokeRes2 = await revokeKeyDELETE(
      makeJsonRequest(
        `http://localhost:3000/api/v1/keys/${created.apiKey.id}`,
        "DELETE",
        undefined,
        owner.cookie,
      ),
      { params: Promise.resolve({ keyId: created.apiKey.id }) },
    );
    expect(revokeRes2.status).toBe(200);

    // Revoked key fails with 401 even when paired with a valid session cookie!
    const afterRevokeRes = await v1ProjectsGET(
      makeBearerRequest(
        "http://localhost:3000/api/v1/projects",
        "GET",
        created.key,
        undefined,
        owner.cookie,
      ),
    );
    expect(afterRevokeRes.status).toBe(401);
    const afterRevokeJson = (await afterRevokeRes.json()) as { code: string };
    expect(afterRevokeJson.code).toBe("API_KEY_REVOKED");

    expect(verifyApiKeyToken("not-a-valid-key").ok).toBe(false);
  });

  it("enforces fine-grained scopes, anti-escalation, RBAC, and strict workspace isolation", async () => {
    const owner = await signupUser("scope-owner@example.com", "Scope Owner");
    const viewer = await signupUser("scope-viewer@example.com", "Scope Viewer");
    const editor = await signupUser("scope-editor@example.com", "Scope Editor");
    const outsider = await signupUser("scope-out@example.com", "Scope Outsider");

    const db = getDb();
    db.insert(workspaceMembers)
      .values([
        {
          id: "wm_viewer_keys",
          workspaceId: owner.workspace.id,
          userId: viewer.user.id,
          role: "viewer",
          invitedEmail: viewer.user.email,
          createdAt: new Date().toISOString(),
        },
        {
          id: "wm_editor_keys",
          workspaceId: owner.workspace.id,
          userId: editor.user.id,
          role: "editor",
          invitedEmail: editor.user.email,
          createdAt: new Date().toISOString(),
        },
      ])
      .run();

    // Viewer & Editor can read metadata list (zero 403 on Developer Portal load)
    const viewerList = await listKeysGET(
      makeJsonRequest(
        `http://localhost:3000/api/v1/keys?workspaceId=${owner.workspace.id}`,
        "GET",
        undefined,
        viewer.cookie,
      ),
    );
    expect(viewerList.status).toBe(200);

    // Viewer & Editor CANNOT mint keys (strictly admin+)
    for (const memberCookie of [viewer.cookie, editor.cookie]) {
      const deniedCreate = await createKeyPOST(
        makeJsonRequest(
          "http://localhost:3000/api/v1/keys",
          "POST",
          {
            workspaceId: owner.workspace.id,
            name: "Unauthorized Key",
            scopes: ["projects:read"],
          },
          memberCookie,
        ),
      );
      expect(deniedCreate.status).toBe(403);
    }

    // Mint a read-only + keys:write key
    const mintRes = await createKeyPOST(
      makeJsonRequest(
        "http://localhost:3000/api/v1/keys",
        "POST",
        {
          name: "Limited Key Manager",
          scopes: ["projects:read", "keys:write"],
        },
        owner.cookie,
      ),
    );
    expect(mintRes.status).toBe(201);
    const { key: limitedKey, apiKey: limitedMeta } = (await mintRes.json()) as {
      key: string;
      apiKey: { id: string };
    };

    // Missing projects:write scope -> 403 INSUFFICIENT_SCOPE with consistent X-RateLimit-* headers
    const createProjDenied = await v1ProjectsPOST(
      makeBearerRequest("http://localhost:3000/api/v1/projects", "POST", limitedKey, {
        title: "Denied Project",
      }),
    );
    expect(createProjDenied.status).toBe(403);
    expect(createProjDenied.headers.get("x-ratelimit-limit")).toBe("120");
    expect(createProjDenied.headers.get("x-ratelimit-remaining")).toBe("119");
    expect(
      Number.parseInt(createProjDenied.headers.get("x-ratelimit-reset") ?? "0", 10),
    ).toBeGreaterThan(0);
    expect(((await createProjDenied.json()) as { code: string }).code).toBe(
      "INSUFFICIENT_SCOPE",
    );

    // Anti-escalation: limitedKey cannot mint child key with publish:write or *
    const escalateRes = await createKeyPOST(
      makeBearerRequest("http://localhost:3000/api/v1/keys", "POST", limitedKey, {
        name: "Escalated Key",
        scopes: ["projects:read", "publish:write"],
      }),
    );
    expect(escalateRes.status).toBe(403);
    expect(((await escalateRes.json()) as { code: string }).code).toBe(
      "SCOPE_ESCALATION_DENIED",
    );

    // Subset child key succeeds
    const subsetRes = await createKeyPOST(
      makeBearerRequest("http://localhost:3000/api/v1/keys", "POST", limitedKey, {
        name: "Read-only Child",
        scopes: ["projects:read"],
      }),
    );
    expect(subsetRes.status).toBe(201);

    // Cross-workspace query pivot with API key -> 403 WORKSPACE_SCOPE_MISMATCH
    const pivotRes = await v1ProjectsGET(
      makeBearerRequest(
        `http://localhost:3000/api/v1/projects?workspaceId=${outsider.workspace.id}`,
        "GET",
        limitedKey,
      ),
    );
    expect(pivotRes.status).toBe(403);
    expect(((await pivotRes.json()) as { code: string }).code).toBe(
      "WORKSPACE_SCOPE_MISMATCH",
    );

    // Outsider API key cannot revoke owner's key -> 404 (zero cross-tenant IDOR leak)
    const outKeyRes = await createKeyPOST(
      makeJsonRequest(
        "http://localhost:3000/api/v1/keys",
        "POST",
        { name: "Outsider Key", scopes: ["*"] },
        outsider.cookie,
      ),
    );
    const { key: outsiderKey } = (await outKeyRes.json()) as { key: string };

    const crossRevoke = await revokeKeyDELETE(
      makeBearerRequest(
        `http://localhost:3000/api/v1/keys/${limitedMeta.id}`,
        "DELETE",
        outsiderKey,
      ),
      { params: Promise.resolve({ keyId: limitedMeta.id }) },
    );
    expect(crossRevoke.status).toBe(404);
  });

  it("enforces deterministic per-key fixed-window rate limits with 429 + Retry-After and resets after window expiry", async () => {
    process.env.LYRA_API_RATE_LIMIT_MAX = "3";
    process.env.LYRA_API_RATE_LIMIT_WINDOW_MS = "250";

    const owner = await signupUser("rl-owner@example.com", "Rate Limit Owner");

    const k1Res = await createKeyPOST(
      makeJsonRequest(
        "http://localhost:3000/api/v1/keys",
        "POST",
        { name: "Key One", scopes: ["projects:read"] },
        owner.cookie,
      ),
    );
    const { key: keyOne } = (await k1Res.json()) as { key: string };

    const k2Res = await createKeyPOST(
      makeJsonRequest(
        "http://localhost:3000/api/v1/keys",
        "POST",
        { name: "Key Two", scopes: ["projects:read"] },
        owner.cookie,
      ),
    );
    const { key: keyTwo } = (await k2Res.json()) as { key: string };

    // 3 allowed calls for keyOne
    for (let i = 0; i < 3; i += 1) {
      const res = await v1ProjectsGET(
        makeBearerRequest("http://localhost:3000/api/v1/projects", "GET", keyOne),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("x-ratelimit-limit")).toBe("3");
      expect(res.headers.get("x-ratelimit-remaining")).toBe(String(2 - i));
    }

    // 4th call on keyOne -> 429 RATE_LIMIT_EXCEEDED + Retry-After >= 1
    const throttled = await v1ProjectsGET(
      makeBearerRequest("http://localhost:3000/api/v1/projects", "GET", keyOne),
    );
    expect(throttled.status).toBe(429);
    const retryAfter = Number.parseInt(
      throttled.headers.get("retry-after") ?? "0",
      10,
    );
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(throttled.headers.get("x-ratelimit-remaining")).toBe("0");
    const errBody = (await throttled.json()) as {
      code: string;
      retryAfter: number;
      remaining: number;
    };
    expect(errBody.code).toBe("RATE_LIMIT_EXCEEDED");
    expect(errBody.retryAfter).toBeGreaterThanOrEqual(1);
    expect(errBody.remaining).toBe(0);

    // keyTwo has its own independent bucket and succeeds immediately
    const keyTwoRes = await v1ProjectsGET(
      makeBearerRequest("http://localhost:3000/api/v1/projects", "GET", keyTwo),
    );
    expect(keyTwoRes.status).toBe(200);

    // Wait for window expiry (250ms) and confirm keyOne recovers cleanly
    await new Promise((resolve) => setTimeout(resolve, 280));
    const recovered = await v1ProjectsGET(
      makeBearerRequest("http://localhost:3000/api/v1/projects", "GET", keyOne),
    );
    expect(recovered.status).toBe(200);
    expect(recovered.headers.get("x-ratelimit-remaining")).toBe("2");
  });
});
