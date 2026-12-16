import {
  addSceneApi,
  assertMcpToolSuccess,
  createApiKeyApi,
  createWebhookApi,
  extractAnalyticsViews,
  extractMcpToolJson,
  mcpCall,
  pickEntity,
  pickList,
  type JsonRecord,
} from "../helpers/api";
import { verifyLyraWebhookSignature } from "../helpers/crypto";
import { makeUniqueTestAccount, signupViaApi } from "../helpers/auth";
import { expect, test } from "../helpers/fixtures";

test.describe("Tier 3.4 — Developer REST API v1, HMAC Webhooks, MCP & OpenAPI Integration", () => {
  test("T3-10: Scoped API key + Webhook + REST v1 Publish & Rollback produce HMAC-SHA256 verified deliveries", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("t3dev");
    const sessionApi = await playwright.request.newContext({ baseURL });
    const bearerApi = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(sessionApi, account);
      const apiKey = await createApiKeyApi(sessionApi, {
        name: "T3 Publish & Webhook Key",
        scopes: [
          "projects:read",
          "projects:write",
          "publish:write",
          "webhooks:write",
        ],
      });
      const headers = { Authorization: `Bearer ${apiKey.key}` };

      const webhook = await createWebhookApi(
        bearerApi,
        {
          url: "https://hooks.example.com/lyra-t3",
          events: ["release.published", "release.rolled_back"],
        },
        headers,
      );

      const createRes = await bearerApi.post("/api/v1/projects", {
        headers,
        data: {
          title: "Signed Delivery Pipeline",
          format: "visual_novel",
          coverWorldPack: "kyoto_shrine",
        },
      });
      expect(createRes.status()).toBe(201);
      const proj = pickEntity(await createRes.json(), ["project", "data"]);
      const projectId = String(proj.id ?? "");
      expect(projectId.length).toBeGreaterThan(0);

      await addSceneApi(sessionApi, projectId, {
        title: "Signed Delivery Opening Cut",
        worldPack: "kyoto_shrine",
        dialogue: "Verified release.published and release.rolled_back scene.",
      });

      const pub1 = await bearerApi.post(`/api/v1/projects/${projectId}/publish`, {
        headers,
        data: { commitMessage: "Signed v1" },
      });
      expect([200, 201]).toContain(pub1.status());
      const rel1Id = String(
        pickEntity(await pub1.json(), ["release", "data"]).id ?? "",
      );
      expect(rel1Id.length).toBeGreaterThan(0);

      const pub2 = await bearerApi.post(`/api/v1/projects/${projectId}/publish`, {
        headers,
        data: { commitMessage: "Signed v2" },
      });
      expect([200, 201]).toContain(pub2.status());

      const rb = await bearerApi.post(`/api/v1/projects/${projectId}/rollback`, {
        headers,
        data: { targetReleaseId: rel1Id, releaseId: rel1Id },
      });
      expect(rb.status()).toBe(200);

      let publishedEvent: JsonRecord | undefined;
      let rollbackEvent: JsonRecord | undefined;
      await expect
        .poll(
          async () => {
            const delivRes = await bearerApi.get(
              `/api/v1/webhooks/${webhook.id}/deliveries`,
              { headers },
            );
            expect(delivRes.status()).toBe(200);
            const deliveries = pickList(await delivRes.json(), [
              "deliveries",
              "items",
              "data",
            ]);
            publishedEvent = deliveries.find(
              (d) => d.eventType === "release.published",
            );
            rollbackEvent = deliveries.find(
              (d) => d.eventType === "release.rolled_back",
            );
            return Boolean(publishedEvent && rollbackEvent);
          },
          {
            timeout: 10_000,
            message:
              "Expected both release.published and release.rolled_back webhook deliveries",
          },
        )
        .toBe(true);

      expect(publishedEvent).toBeDefined();
      expect(rollbackEvent).toBeDefined();

      for (const delivery of [publishedEvent, rollbackEvent]) {
        const rawPayload =
          typeof delivery?.payloadJson === "string"
            ? delivery.payloadJson
            : JSON.stringify(delivery?.payload ?? {});
        const sig = String(delivery?.signature ?? "");
        expect(
          verifyLyraWebhookSignature(webhook.secret, rawPayload, sig),
          `Invalid HMAC-SHA256 signature for ${String(delivery?.eventType)}`,
        ).toBe(true);
      }
    } finally {
      await sessionApi.dispose();
      await bearerApi.dispose();
    }
  });

  test("T3-11: MCP create_project + publish_project -> live browser viewer -> MCP get_project_analytics >= 1", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("t3mcp");
    const sessionApi = await playwright.request.newContext({ baseURL });
    const agentApi = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(sessionApi, account);
      const apiKey = await createApiKeyApi(sessionApi, {
        name: "T3 MCP Agent",
        scopes: [
          "projects:read",
          "projects:write",
          "publish:write",
          "analytics:read",
        ],
      });
      const headers = { Authorization: `Bearer ${apiKey.key}` };

      const init = await mcpCall(
        agentApi,
        "/mcp",
        { id: 1, method: "initialize", params: {} },
        headers,
      );
      expect(init.status).toBe(200);

      const createRes = await mcpCall(
        agentApi,
        "/mcp",
        {
          id: 2,
          method: "tools/call",
          params: {
            name: "create_project",
            arguments: {
              title: "Agent Published Anime Stage",
              format: "visual_novel",
              coverWorldPack: "shibuya_rain",
            },
          },
        },
        headers,
      );
      assertMcpToolSuccess(createRes, "create_project");

      const projectsRes = await agentApi.get("/api/v1/projects", { headers });
      expect(projectsRes.status()).toBe(200);
      const projects = pickList(await projectsRes.json(), [
        "projects",
        "items",
        "data",
      ]);
      const target = projects.find(
        (p) => p.title === "Agent Published Anime Stage",
      );
      const projectId = String(target?.id ?? "");
      const slug = String(target?.slug ?? "");
      expect(projectId.length).toBeGreaterThan(0);

      const pubRes = await mcpCall(
        agentApi,
        "/mcp",
        {
          id: 3,
          method: "tools/call",
          params: {
            name: "publish_project",
            arguments: { projectId, commitMessage: "MCP T3 publish" },
          },
        },
        headers,
      );
      assertMcpToolSuccess(pubRes, "publish_project");

      // Open live published showcase in real Chromium browser
      await page.goto(`/s/${slug}`);
      await expect(page.getByText("Agent Published Anime Stage").first()).toBeVisible();
      await expect(page.locator("svg").first()).toBeVisible();

      // Verify MCP analytics reflects browser visit via strict numeric view parsing
      let pollId = 4;
      await expect
        .poll(
          async () => {
            const statsRes = await mcpCall(
              agentApi,
              "/mcp",
              {
                id: pollId++,
                method: "tools/call",
                params: {
                  name: "get_project_analytics",
                  arguments: { projectId },
                },
              },
              headers,
            );
            const payload = extractMcpToolJson(
              statsRes,
              "get_project_analytics",
            );
            return extractAnalyticsViews(payload);
          },
          {
            timeout: 10_000,
            message:
              "Expected MCP get_project_analytics structured JSON to report numeric views >= 1",
          },
        )
        .toBeGreaterThanOrEqual(1);
    } finally {
      await sessionApi.dispose();
      await agentApi.dispose();
    }
  });

  test("T3-12: OpenAPI 3.1 contract aligns with full scoped API lifecycle, lastUsedAt tracking & immediate key revocation", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("t3oas");
    const sessionApi = await playwright.request.newContext({ baseURL });
    const bearerApi = await playwright.request.newContext({ baseURL });

    try {
      const specRes = await sessionApi.get("/api/v1/openapi.json");
      expect(specRes.status()).toBe(200);
      const spec = (await specRes.json()) as {
        openapi: string;
        paths: Record<string, unknown>;
      };
      expect(spec.openapi).toMatch(/^3\.1\./);
      expect(Object.keys(spec.paths).length).toBeGreaterThanOrEqual(5);

      await signupViaApi(sessionApi, account);
      const minted = await createApiKeyApi(sessionApi, {
        name: "T3 Lifecycle Key",
        scopes: [
          "projects:read",
          "projects:write",
          "publish:write",
          "analytics:read",
        ],
      });
      const headers = { Authorization: `Bearer ${minted.key}` };

      const createRes = await bearerApi.post("/api/v1/projects", {
        headers,
        data: {
          title: "OpenAPI Verified Showcase",
          format: "character_codex",
          coverWorldPack: "astral_library",
        },
      });
      expect(createRes.status()).toBe(201);
      const createdProj = pickEntity(await createRes.json(), ["project", "data"]);
      const projectId = String(createdProj.id ?? "");
      expect(projectId.length).toBeGreaterThan(0);

      await addSceneApi(sessionApi, projectId, {
        title: "OpenAPI Archive Entry",
        worldPack: "astral_library",
        dialogue: "OpenAPI lifecycle published scene.",
      });

      const getRes = await bearerApi.get(`/api/v1/projects/${projectId}`, {
        headers,
      });
      expect(getRes.status()).toBe(200);

      const pubRes = await bearerApi.post(
        `/api/v1/projects/${projectId}/publish`,
        { headers, data: { commitMessage: "Lifecycle v1" } },
      );
      expect([200, 201]).toContain(pubRes.status());

      const anRes = await bearerApi.get(
        `/api/v1/projects/${projectId}/analytics`,
        { headers },
      );
      expect(anRes.status()).toBe(200);

      const delRes = await bearerApi.delete(`/api/v1/projects/${projectId}`, {
        headers,
      });
      expect([200, 204]).toContain(delRes.status());

      // Check lastUsedAt populated
      const keysRes = await sessionApi.get("/api/v1/keys");
      expect(keysRes.status()).toBe(200);
      const keys = pickList(await keysRes.json(), [
        "keys",
        "apiKeys",
        "items",
        "data",
      ]);
      const keyRow = keys.find((k) => k.id === minted.id);
      expect(keyRow?.lastUsedAt).toBeTruthy();

      // Revoke and confirm immediate 401
      const revokeRes = await sessionApi.delete(`/api/v1/keys/${minted.id}`);
      expect([200, 204]).toContain(revokeRes.status());

      const afterRevoke = await bearerApi.get("/api/v1/projects", { headers });
      expect(afterRevoke.status()).toBe(401);
    } finally {
      await sessionApi.dispose();
      await bearerApi.dispose();
    }
  });
});
