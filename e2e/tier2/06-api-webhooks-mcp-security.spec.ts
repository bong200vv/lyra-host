import {
  createApiKeyApi,
  createProjectApi,
  createWebhookApi,
  mcpCall,
  pickEntity,
  pickList,
  type JsonRecord,
} from "../helpers/api";
import { SSRF_URLS } from "../helpers/constants";
import { verifyLyraWebhookSignature } from "../helpers/crypto";
import { makeUniqueTestAccount, signupViaApi } from "../helpers/auth";
import { expect, test } from "../helpers/fixtures";

test.describe("Tier 2.6 — Webhook SSRF, API Keys, Scopes, Rate-Limit 429, MCP Errors & Cross-Tenant Isolation", () => {
  test("T2-34: Webhook SSRF rejection matrix blocks all 13 loopback, metadata, RFC1918, IPv6, and non-HTTP URLs", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("ssrf");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);

      for (const badUrl of SSRF_URLS) {
        const res = await api.post("/api/v1/webhooks", {
          data: { url: badUrl, events: ["release.published"] },
        });
        expect(
          [400, 422],
          `SSRF vector "${badUrl}" MUST be rejected with 400/422, got ${res.status()}`,
        ).toContain(res.status());
      }

      const listRes = await api.get("/api/v1/webhooks");
      expect(listRes.status()).toBe(200);
      const hooks = pickList(await listRes.json(), ["webhooks", "items", "data"]);
      expect(hooks.length).toBe(0);
    } finally {
      await api.dispose();
    }
  });

  test("T2-35: Invalid, malformed, empty, and revoked API keys return 401 on /api/v1/projects and /api/v1/webhooks", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("badkey");
    const sessionApi = await playwright.request.newContext({ baseURL });
    const rawApi = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(sessionApi, account);
      const keyToRevoke = await createApiKeyApi(sessionApi, {
        name: "Revoke Target",
        scopes: ["projects:read", "webhooks:write"],
      });
      const revokeRes = await sessionApi.delete(`/api/v1/keys/${keyToRevoke.id}`);
      expect([200, 204]).toContain(revokeRes.status());

      const invalidAuthHeaders = [
        "",
        "Bearer ",
        "Bearer not_a_valid_key",
        "Bearer lyra_live_00000000000000000000000000000000",
        `Bearer ${keyToRevoke.key}`,
      ];

      for (const authVal of invalidAuthHeaders) {
        const headers: Record<string, string> = authVal
          ? { Authorization: authVal }
          : {};
        const projRes = await rawApi.get("/api/v1/projects", { headers });
        expect(projRes.status()).toBe(401);

        const whRes = await rawApi.get("/api/v1/webhooks", { headers });
        expect(whRes.status()).toBe(401);
      }
    } finally {
      await sessionApi.dispose();
      await rawApi.dispose();
    }
  });

  test("T2-36: Scoped API key least-privilege enforces 403 when projects:read key attempts write/publish/domains/webhooks", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("scope");
    const sessionApi = await playwright.request.newContext({ baseURL });
    const scopedApi = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(sessionApi, account);
      const project = await createProjectApi(sessionApi, {
        title: "Scope Check Project",
        format: "visual_novel",
        coverWorldPack: "kyoto_shrine",
      });

      const readOnlyKey = await createApiKeyApi(sessionApi, {
        name: "Read Only Key",
        scopes: ["projects:read"],
      });
      const headers = { Authorization: `Bearer ${readOnlyKey.key}` };

      const readOk = await scopedApi.get("/api/v1/projects", { headers });
      expect(readOk.status()).toBe(200);

      const createBlocked = await scopedApi.post("/api/v1/projects", {
        headers,
        data: { title: "Should Be Forbidden" },
      });
      expect(createBlocked.status()).toBe(403);

      const pubBlocked = await scopedApi.post(
        `/api/v1/projects/${project.id}/publish`,
        { headers, data: { commitMessage: "Forbidden publish" } },
      );
      expect(pubBlocked.status()).toBe(403);

      const domBlocked = await scopedApi.post("/api/v1/domains", {
        headers,
        data: { projectId: project.id, hostname: "blocked.scope.example" },
      });
      expect(domBlocked.status()).toBe(403);

      const whBlocked = await scopedApi.post("/api/v1/webhooks", {
        headers,
        data: {
          url: "https://hooks.example.com/scope-blocked",
          events: ["release.published"],
        },
      });
      expect(whBlocked.status()).toBe(403);
    } finally {
      await sessionApi.dispose();
      await scopedApi.dispose();
    }
  });

  test("T2-37: Disposable API key rate-limit burst returns HTTP 429 with positive numeric Retry-After header", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("ratelim");
    const sessionApi = await playwright.request.newContext({ baseURL });
    const burstApi = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(sessionApi, account);
      const disposableKey = await createApiKeyApi(sessionApi, {
        name: "Disposable Rate Limit Burst Key",
        scopes: ["projects:read"],
      });
      const headers = { Authorization: `Bearer ${disposableKey.key}` };

      let rateLimitedRetryAfter: string | null = null;
      for (let i = 0; i < 150; i += 1) {
        const res = await burstApi.get("/api/v1/projects", { headers });
        if (res.status() === 429) {
          rateLimitedRetryAfter = res.headers()["retry-after"] ?? null;
          break;
        }
        expect(res.status()).toBe(200);
      }

      expect(
        rateLimitedRetryAfter,
        "Expected HTTP 429 with Retry-After header within 150 burst requests",
      ).not.toBeNull();
      const retrySeconds = Number.parseInt(rateLimitedRetryAfter ?? "0", 10);
      expect(retrySeconds).toBeGreaterThan(0);
    } finally {
      await sessionApi.dispose();
      await burstApi.dispose();
    }
  });

  test("T2-38: Malformed MCP JSON-RPC 2.0 requests return compliant JSON-RPC error codes on /api/mcp and /mcp", async ({
    playwright,
    baseURL,
  }) => {
    const api = await playwright.request.newContext({ baseURL });

    try {
      // Invalid raw JSON -> -32700
      const parseErrRes = await api.post("/api/mcp", {
        headers: { "Content-Type": "application/json" },
        data: Buffer.from("{not valid json", "utf8"),
      });
      expect([200, 400]).toContain(parseErrRes.status());
      const parseErrBody = (await parseErrRes.json()) as {
        error?: { code: number };
      };
      expect(parseErrBody.error?.code).toBe(-32700);

      // Unknown method -> -32601
      const unknownMethod = await mcpCall(api, "/mcp", {
        id: 2,
        method: "nonexistent/method",
      });
      expect([200, 400]).toContain(unknownMethod.status);
      const methodErr = unknownMethod.body.error as { code: number } | undefined;
      expect([-32600, -32601]).toContain(methodErr?.code);

      // Unknown tool -> -32601 or -32602 or 401
      const account = makeUniqueTestAccount("mcperr");
      const authedApi = await playwright.request.newContext({ baseURL });
      try {
        await signupViaApi(authedApi, account);
        const key = await createApiKeyApi(authedApi, {
          name: "MCP Error Test Key",
          scopes: ["projects:read", "projects:write"],
        });
        const unknownTool = await mcpCall(
          api,
          "/mcp",
          {
            id: 3,
            method: "tools/call",
            params: { name: "drop_all_tables", arguments: {} },
          },
          { Authorization: `Bearer ${key.key}` },
        );
        const toolErr = unknownTool.body.error as { code: number } | undefined;
        expect([-32601, -32602]).toContain(toolErr?.code);
      } finally {
        await authedApi.dispose();
      }
    } finally {
      await api.dispose();
    }
  });

  test("T2-39: Webhook HMAC verification detects 1-byte payload tampering and secret rotation invalidates old secret", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("hmac");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const webhook = await createWebhookApi(api, {
        url: "https://hooks.example.com/lyra-tamper",
        events: ["release.published"],
      });

      const oldSecret = webhook.secret;
      const ping1 = await api.post(`/api/v1/webhooks/${webhook.id}/test`);
      expect([200, 201, 202]).toContain(ping1.status());

      let deliv1: JsonRecord[] = [];
      await expect
        .poll(
          async () => {
            const res = await api.get(
              `/api/v1/webhooks/${webhook.id}/deliveries`,
            );
            expect(res.status()).toBe(200);
            deliv1 = pickList(await res.json(), [
              "deliveries",
              "items",
              "data",
            ]);
            return deliv1.length;
          },
          { timeout: 10_000 },
        )
        .toBeGreaterThanOrEqual(1);

      const firstRow = deliv1[0];
      const firstRowId = String(firstRow.id ?? "");
      expect(firstRowId.length).toBeGreaterThan(0);
      const payload1 =
        typeof firstRow.payloadJson === "string"
          ? firstRow.payloadJson
          : JSON.stringify(firstRow.payload ?? {});
      const sig1 = String(firstRow.signature ?? "");

      expect(verifyLyraWebhookSignature(oldSecret, payload1, sig1)).toBe(true);
      // Tamper 1 byte -> must fail verification
      expect(
        verifyLyraWebhookSignature(oldSecret, `${payload1} `, sig1),
      ).toBe(false);

      // Rotate secret
      const rotateRes = await api.post(
        `/api/v1/webhooks/${webhook.id}/rotate-secret`,
      );
      expect(rotateRes.status()).toBe(200);
      const rotateBody = (await rotateRes.json()) as Record<string, unknown>;
      const newSecret = String(
        rotateBody.secret ??
          pickEntity(rotateBody, ["webhook", "data"]).secret ??
          "",
      );
      expect(newSecret).not.toBe(oldSecret);

      const ping2 = await api.post(`/api/v1/webhooks/${webhook.id}/test`);
      expect([200, 201, 202]).toContain(ping2.status());

      let deliv2: JsonRecord[] = [];
      await expect
        .poll(
          async () => {
            const res = await api.get(
              `/api/v1/webhooks/${webhook.id}/deliveries`,
            );
            expect(res.status()).toBe(200);
            deliv2 = pickList(await res.json(), [
              "deliveries",
              "items",
              "data",
            ]);
            return deliv2.length;
          },
          { timeout: 10_000 },
        )
        .toBe(deliv1.length + 1);

      expect(deliv2.length).toBe(deliv1.length + 1);
      const latestRow = deliv2.find((d) => String(d.id ?? "") !== firstRowId);
      expect(latestRow).toBeDefined();
      if (!latestRow) {
        throw new Error(
          "Expected a distinct post-rotation webhook delivery row",
        );
      }
      const payload2 =
        typeof latestRow.payloadJson === "string"
          ? latestRow.payloadJson
          : JSON.stringify(latestRow.payload ?? {});
      const sig2 = String(latestRow.signature ?? "");

      expect(verifyLyraWebhookSignature(newSecret, payload2, sig2)).toBe(true);
      expect(verifyLyraWebhookSignature(oldSecret, payload2, sig2)).toBe(false);
    } finally {
      await api.dispose();
    }
  });

  test("T2-40: Cross-workspace Developer API & MCP isolation blocks User B key from User A projects and webhooks", async ({
    playwright,
    baseURL,
  }) => {
    const userA = makeUniqueTestAccount("deva");
    const userB = makeUniqueTestAccount("devb");
    const apiA = await playwright.request.newContext({ baseURL });
    const apiB = await playwright.request.newContext({ baseURL });
    const rawApi = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(apiA, userA);
      await signupViaApi(apiB, userB);

      const projA = await createProjectApi(apiA, {
        title: "Tenant A Developer Project",
        format: "visual_novel",
        coverWorldPack: "kyoto_shrine",
      });
      const hookA = await createWebhookApi(apiA, {
        url: "https://hooks.example.com/tenant-a",
        events: ["release.published"],
      });

      const keyB = await createApiKeyApi(apiB, {
        name: "Tenant B Full Key",
        scopes: [
          "projects:read",
          "projects:write",
          "publish:write",
          "analytics:read",
          "webhooks:write",
        ],
      });
      const headersB = { Authorization: `Bearer ${keyB.key}` };

      const getProj = await rawApi.get(`/api/v1/projects/${projA.id}`, {
        headers: headersB,
      });
      expect([403, 404]).toContain(getProj.status());

      const pubProj = await rawApi.post(
        `/api/v1/projects/${projA.id}/publish`,
        { headers: headersB, data: { commitMessage: "Hijack" } },
      );
      expect([403, 404]).toContain(pubProj.status());

      const getDeliv = await rawApi.get(
        `/api/v1/webhooks/${hookA.id}/deliveries`,
        { headers: headersB },
      );
      expect([403, 404]).toContain(getDeliv.status());

      const mcpHijack = await mcpCall(
        rawApi,
        "/mcp",
        {
          id: 99,
          method: "tools/call",
          params: {
            name: "publish_project",
            arguments: { projectId: projA.id },
          },
        },
        headersB,
      );
      const mcpFailed =
        mcpHijack.status === 403 ||
        mcpHijack.status === 404 ||
        Boolean(mcpHijack.body.error) ||
        Boolean((mcpHijack.body.result as { isError?: boolean } | undefined)?.isError);
      expect(mcpFailed).toBe(true);
    } finally {
      await apiA.dispose();
      await apiB.dispose();
      await rawApi.dispose();
    }
  });
});
