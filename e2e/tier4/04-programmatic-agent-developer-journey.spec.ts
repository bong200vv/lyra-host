import {
  assertMcpToolSuccess,
  createApiKeyApi,
  createWebhookApi,
  extractAnalyticsViews,
  extractMcpToolJson,
  mcpCall,
  pickEntity,
  pickList,
  rawHostRequest,
  type JsonRecord,
} from "../helpers/api";
import { verifyLyraWebhookSignature } from "../helpers/crypto";
import { makeUniqueTestAccount, signUpViaUi } from "../helpers/auth";
import {
  assertSemanticLandmarks,
  expect,
  test,
} from "../helpers/fixtures";

test.describe("Tier 4 — Scenario 4: Programmatic Agent & Developer Integration Journey", () => {
  test("T4-04: Developer reads docs/SKILL.md/OpenAPI -> mints key & webhook -> MCP creates & publishes -> browser verifies /s, /embed & Host rewrite -> REST v1 republishes & rolls back -> HMAC verified -> key revoked", async ({
    page,
    playwright,
    baseURL,
  }) => {
    if (!baseURL) {
      throw new Error("baseURL is required");
    }

    const developer = makeUniqueTestAccount("devagent");
    const agentApi = await playwright.request.newContext({ baseURL });

    try {
      // 1. Developer signs up and inspects /docs, /skill/SKILL.md, /api/v1/openapi.json
      await signUpViaUi(page, developer);

      await page.goto("/docs");
      await assertSemanticLandmarks(page);

      const skillRes = await agentApi.get("/skill/SKILL.md");
      expect(skillRes.status()).toBe(200);
      expect(await skillRes.text()).toContain("/mcp");

      const specRes = await agentApi.get("/api/v1/openapi.json");
      expect(specRes.status()).toBe(200);
      const spec = (await specRes.json()) as { openapi: string };
      expect(spec.openapi).toMatch(/^3\.1\./);

      // 2. Open Developer Portal UI and create scoped API key + HMAC webhook
      await page.goto("/dashboard/developers");
      await assertSemanticLandmarks(page);

      const devApi = page.context().request;
      const apiKey = await createApiKeyApi(devApi, {
        name: "Autonomous MCP Agent Key",
        scopes: [
          "projects:read",
          "projects:write",
          "publish:write",
          "analytics:read",
          "webhooks:write",
        ],
      });
      const authHeaders = { Authorization: `Bearer ${apiKey.key}` };

      const webhook = await createWebhookApi(devApi, {
        url: "https://hooks.example.com/lyra-t4",
        events: ["release.published", "release.rolled_back"],
      });

      // 3. AI Agent calls /mcp (initialize -> tools/list -> create_project -> publish_project)
      const init = await mcpCall(
        agentApi,
        "/mcp",
        { id: 1, method: "initialize", params: {} },
        authHeaders,
      );
      expect(init.status).toBe(200);

      const toolsList = await mcpCall(
        agentApi,
        "/mcp",
        { id: 2, method: "tools/list" },
        authHeaders,
      );
      expect(toolsList.status).toBe(200);

      const mcpCreate = await mcpCall(
        agentApi,
        "/mcp",
        {
          id: 3,
          method: "tools/call",
          params: {
            name: "create_project",
            arguments: {
              title: "T4 Autonomous Cel Chronicle",
              format: "visual_novel",
              coverWorldPack: "skyship_observatory",
            },
          },
        },
        authHeaders,
      );
      assertMcpToolSuccess(mcpCreate, "create_project");

      const projectsRes = await agentApi.get("/api/v1/projects", {
        headers: authHeaders,
      });
      expect(projectsRes.status()).toBe(200);
      const projects = pickList(await projectsRes.json(), [
        "projects",
        "items",
        "data",
      ]);
      const target = projects.find(
        (p) => p.title === "T4 Autonomous Cel Chronicle",
      );
      const projectId = String(target?.id ?? "");
      const slug = String(target?.slug ?? "");
      expect(projectId.length).toBeGreaterThan(0);

      const mcpPublish = await mcpCall(
        agentApi,
        "/mcp",
        {
          id: 4,
          method: "tools/call",
          params: {
            name: "publish_project",
            arguments: { projectId, commitMessage: "Agent v1 launch" },
          },
        },
        authHeaders,
      );
      assertMcpToolSuccess(mcpPublish, "publish_project");

      // 4. Verify live /s/<slug>, /embed/<slug>, and Host: <slug>.lyra.host
      await page.goto(`/s/${slug}`);
      await expect(page.getByText("T4 Autonomous Cel Chronicle").first()).toBeVisible();
      await expect(page.locator("svg").first()).toBeVisible();

      await page.goto(`/embed/${slug}`);
      await expect(page.locator("svg").first()).toBeVisible();

      const subRes = await rawHostRequest(baseURL, "/", `${slug}.lyra.host`);
      expect(subRes.status).toBe(200);
      expect(subRes.body).toContain("T4 Autonomous Cel Chronicle");

      // 5. REST v1 updates, republishes (v2), and rolls back to v1
      const relRes = await devApi.get(`/api/publish?projectId=${projectId}`);
      expect(relRes.status()).toBe(200);
      const relList = pickList(await relRes.json(), [
        "releases",
        "items",
        "data",
      ]);
      const v1Row = relList.find((r) => Number(r.versionNumber) === 1);
      const v1Id = String(v1Row?.id ?? "");
      expect(v1Id.length).toBeGreaterThan(0);

      const patchV1 = await agentApi.patch(`/api/v1/projects/${projectId}`, {
        headers: authHeaders,
        data: { tagline: "Updated via REST API v1" },
      });
      expect(patchV1.status()).toBe(200);

      const pubV2 = await agentApi.post(`/api/v1/projects/${projectId}/publish`, {
        headers: authHeaders,
        data: { commitMessage: "REST v2" },
      });
      expect([200, 201]).toContain(pubV2.status());
      expect(
        pickEntity(await pubV2.json(), ["release", "data"]).versionNumber,
      ).toBe(2);

      const rollbackRes = await agentApi.post(
        `/api/v1/projects/${projectId}/rollback`,
        {
          headers: authHeaders,
          data: { targetReleaseId: v1Id, releaseId: v1Id },
        },
      );
      expect(rollbackRes.status()).toBe(200);

      // 6. MCP analytics confirms browser traffic with strict numeric views >= 1
      let statsReqId = 5;
      await expect
        .poll(
          async () => {
            const mcpStats = await mcpCall(
              agentApi,
              "/mcp",
              {
                id: statsReqId++,
                method: "tools/call",
                params: {
                  name: "get_project_analytics",
                  arguments: { projectId },
                },
              },
              authHeaders,
            );
            const payload = extractMcpToolJson(
              mcpStats,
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

      // 7. Cryptographically verify HMAC-SHA256 X-Lyra-Signature on webhook_deliveries
      let pubDelivery: JsonRecord | undefined;
      let rbDelivery: JsonRecord | undefined;
      await expect
        .poll(
          async () => {
            const delivRes = await devApi.get(
              `/api/v1/webhooks/${webhook.id}/deliveries`,
            );
            expect(delivRes.status()).toBe(200);
            const deliveries = pickList(await delivRes.json(), [
              "deliveries",
              "items",
              "data",
            ]);
            pubDelivery = deliveries.find(
              (d) => d.eventType === "release.published",
            );
            rbDelivery = deliveries.find(
              (d) => d.eventType === "release.rolled_back",
            );
            return Boolean(pubDelivery && rbDelivery);
          },
          {
            timeout: 10_000,
            message:
              "Expected both release.published and release.rolled_back webhook deliveries",
          },
        )
        .toBe(true);

      expect(pubDelivery).toBeDefined();
      expect(rbDelivery).toBeDefined();

      for (const deliv of [pubDelivery, rbDelivery]) {
        const rawPayload =
          typeof deliv?.payloadJson === "string"
            ? deliv.payloadJson
            : JSON.stringify(deliv?.payload ?? {});
        const signature = String(deliv?.signature ?? "");
        expect(
          verifyLyraWebhookSignature(webhook.secret, rawPayload, signature),
          `Invalid HMAC-SHA256 signature for ${String(deliv?.eventType)}`,
        ).toBe(true);
      }

      // 8. Revoke API key and verify immediate 401
      const revokeRes = await devApi.delete(`/api/v1/keys/${apiKey.id}`);
      expect([200, 204]).toContain(revokeRes.status());

      const blockedRes = await agentApi.get("/api/v1/projects", {
        headers: authHeaders,
      });
      expect(blockedRes.status()).toBe(401);
    } finally {
      await agentApi.dispose();
    }
  });
});
