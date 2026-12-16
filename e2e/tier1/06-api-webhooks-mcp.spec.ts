import {
  addSceneApi,
  assertMcpToolSuccess,
  createApiKeyApi,
  createWebhookApi,
  mcpCall,
  pickEntity,
  pickList,
  type JsonRecord,
} from "../helpers/api";
import {
  parseLyraSignatureHeader,
  verifyLyraWebhookSignature,
} from "../helpers/crypto";
import {
  makeUniqueTestAccount,
  signInViaUi,
  signupViaApi,
} from "../helpers/auth";
import { assertSemanticLandmarks, expect, test } from "../helpers/fixtures";

test.describe("Tier 1.6 — Developer REST API v1, Signed Webhooks, MCP Server & Portal", () => {
  test("T1-45: GET /api/v1/openapi.json returns valid OpenAPI 3.1 spec with Bearer auth and core v1 paths", async ({
    request,
  }) => {
    const res = await request.get("/api/v1/openapi.json");
    expect(res.status()).toBe(200);
    const spec = (await res.json()) as {
      openapi: string;
      info: { title: string; version: string };
      paths: Record<string, unknown>;
      components?: { securitySchemes?: Record<string, unknown> };
    };

    expect(spec.openapi).toMatch(/^3\.1\./);
    expect(spec.info.title).toBeTruthy();

    const pathKeys = Object.keys(spec.paths);
    expect(pathKeys.some((p) => p.includes("/projects"))).toBe(true);
    expect(pathKeys.some((p) => p.includes("publish"))).toBe(true);
    expect(pathKeys.some((p) => p.includes("/domains"))).toBe(true);
    expect(pathKeys.some((p) => p.includes("/keys"))).toBe(true);
    expect(pathKeys.some((p) => p.includes("/webhooks"))).toBe(true);
    expect(JSON.stringify(spec.components?.securitySchemes ?? {})).toMatch(
      /bearer/i,
    );
  });

  test("T1-46: Scoped API key Bearer lyra_live_... executes full /api/v1/projects CRUD, publish, rollback & analytics lifecycle", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("v1api");
    const sessionApi = await playwright.request.newContext({ baseURL });
    const bearerApi = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(sessionApi, account);
      const minted = await createApiKeyApi(sessionApi, {
        name: "Full CI Key",
        scopes: [
          "projects:read",
          "projects:write",
          "publish:write",
          "analytics:read",
        ],
      });
      expect(minted.key).toMatch(/^lyra_live_/);
      expect(minted.keyPrefix).toMatch(/^lyra_live_/);

      const authHeaders = { Authorization: `Bearer ${minted.key}` };

      const createRes = await bearerApi.post("/api/v1/projects", {
        headers: authHeaders,
        data: {
          title: "REST API Anime Showcase",
          format: "visual_novel",
          coverWorldPack: "kyoto_shrine",
        },
      });
      expect(createRes.status()).toBe(201);
      const created = pickEntity(await createRes.json(), ["project", "data"]);
      const projectId = String(created.id ?? "");
      expect(projectId.length).toBeGreaterThan(0);

      const listRes = await bearerApi.get("/api/v1/projects", {
        headers: authHeaders,
      });
      expect(listRes.status()).toBe(200);
      const listed = pickList(await listRes.json(), ["projects", "items", "data"]);
      expect(listed.some((p) => p.id === projectId)).toBe(true);

      const patchRes = await bearerApi.patch(`/api/v1/projects/${projectId}`, {
        headers: authHeaders,
        data: { title: "REST API Showcase v2" },
      });
      expect(patchRes.status()).toBe(200);

      await addSceneApi(sessionApi, projectId, {
        title: "REST API Opening Cut",
        worldPack: "kyoto_shrine",
        dialogue: "Published via versioned REST API v1.",
      });

      const pub1 = await bearerApi.post(
        `/api/v1/projects/${projectId}/publish`,
        {
          headers: authHeaders,
          data: { commitMessage: "API v1" },
        },
      );
      expect([200, 201]).toContain(pub1.status());
      const pub1Rel = pickEntity(await pub1.json(), ["release", "data"]);
      const rel1Id = String(pub1Rel.id ?? "");
      expect(rel1Id.length).toBeGreaterThan(0);

      const pub2 = await bearerApi.post(
        `/api/v1/projects/${projectId}/publish`,
        {
          headers: authHeaders,
          data: { commitMessage: "API v2" },
        },
      );
      expect([200, 201]).toContain(pub2.status());

      const rbRes = await bearerApi.post(
        `/api/v1/projects/${projectId}/rollback`,
        {
          headers: authHeaders,
          data: { targetReleaseId: rel1Id, releaseId: rel1Id },
        },
      );
      expect(rbRes.status()).toBe(200);

      const analyticsRes = await bearerApi.get(
        `/api/v1/projects/${projectId}/analytics`,
        { headers: authHeaders },
      );
      expect(analyticsRes.status()).toBe(200);

      const delRes = await bearerApi.delete(`/api/v1/projects/${projectId}`, {
        headers: authHeaders,
      });
      expect([200, 204]).toContain(delRes.status());
    } finally {
      await sessionApi.dispose();
      await bearerApi.dispose();
    }
  });

  test("T1-47: Listing API keys masks raw secret, updates lastUsedAt after use, and revoking immediately invalidates key", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("keymask");
    const sessionApi = await playwright.request.newContext({ baseURL });
    const bearerApi = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(sessionApi, account);
      const minted = await createApiKeyApi(sessionApi, {
        name: "Masked Key",
        scopes: ["projects:read"],
      });

      const useRes = await bearerApi.get("/api/v1/projects", {
        headers: { Authorization: `Bearer ${minted.key}` },
      });
      expect(useRes.status()).toBe(200);

      const listRes = await sessionApi.get("/api/v1/keys");
      expect(listRes.status()).toBe(200);
      const listRaw = await listRes.text();
      expect(listRaw).not.toContain(minted.key);

      const keys = pickList(JSON.parse(listRaw), ["keys", "apiKeys", "items", "data"]);
      const row = keys.find((k) => k.id === minted.id);
      expect(row).toBeDefined();
      expect(row?.keyPrefix).toBe(minted.keyPrefix);
      expect(row?.lastUsedAt).toBeTruthy();

      const revokeRes = await sessionApi.delete(`/api/v1/keys/${minted.id}`);
      expect([200, 204]).toContain(revokeRes.status());

      const afterRevokeRes = await bearerApi.get("/api/v1/projects", {
        headers: { Authorization: `Bearer ${minted.key}` },
      });
      expect(afterRevokeRes.status()).toBe(401);
    } finally {
      await sessionApi.dispose();
      await bearerApi.dispose();
    }
  });

  test("T1-48: Webhook CRUD supports creating, updating, rotating secret, and deleting non-SSRF HTTPS webhooks", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("whcrud");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const webhook = await createWebhookApi(api, {
        url: "https://hooks.example.com/lyra-tier1",
        events: ["release.published", "release.rolled_back", "lead.captured"],
      });
      expect(webhook.secret.length).toBeGreaterThanOrEqual(16);

      const patchRes = await api.patch(`/api/v1/webhooks/${webhook.id}`, {
        data: { events: ["release.published"], active: true },
      });
      expect(patchRes.status()).toBe(200);

      const rotateRes = await api.post(
        `/api/v1/webhooks/${webhook.id}/rotate-secret`,
      );
      expect(rotateRes.status()).toBe(200);
      const rotateBody = (await rotateRes.json()) as Record<string, unknown>;
      const rotatedEntity = pickEntity(rotateBody, ["webhook", "data"]);
      const newSecret = String(
        rotateBody.secret ?? rotatedEntity.secret ?? "",
      );
      expect(newSecret.length).toBeGreaterThanOrEqual(16);
      expect(newSecret).not.toBe(webhook.secret);

      const delRes = await api.delete(`/api/v1/webhooks/${webhook.id}`);
      expect([200, 204]).toContain(delRes.status());
    } finally {
      await api.dispose();
    }
  });

  test("T1-49: Webhook test-ping persists delivery with cryptographically valid HMAC-SHA256 X-Lyra-Signature", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("whping");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const webhook = await createWebhookApi(api, {
        url: "https://hooks.example.com/lyra-ping",
        events: ["release.published"],
      });

      const pingRes = await api.post(`/api/v1/webhooks/${webhook.id}/test`);
      expect([200, 201, 202]).toContain(pingRes.status());

      let deliveries: JsonRecord[] = [];
      await expect
        .poll(
          async () => {
            const delivRes = await api.get(
              `/api/v1/webhooks/${webhook.id}/deliveries`,
            );
            expect(delivRes.status()).toBe(200);
            deliveries = pickList(await delivRes.json(), [
              "deliveries",
              "items",
              "data",
            ]);
            return deliveries.length;
          },
          {
            timeout: 10_000,
            message: "Expected test-ping webhook delivery to be logged",
          },
        )
        .toBeGreaterThanOrEqual(1);

      const latest = deliveries[0];
      const signature = String(latest.signature ?? "");
      const payloadJson =
        typeof latest.payloadJson === "string"
          ? latest.payloadJson
          : JSON.stringify(latest.payload ?? {});

      expect(parseLyraSignatureHeader(signature)).not.toBeNull();
      expect(
        verifyLyraWebhookSignature(webhook.secret, payloadJson, signature),
      ).toBe(true);
    } finally {
      await api.dispose();
    }
  });

  test("T1-50: HTTP MCP Server responds identically on POST /api/mcp and POST /mcp with all 4 frozen tools", async ({
    playwright,
    baseURL,
  }) => {
    const api = await playwright.request.newContext({ baseURL });

    try {
      for (const endpoint of ["/api/mcp", "/mcp"] as const) {
        const init = await mcpCall(api, endpoint, {
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2024-11-05",
            capabilities: {},
            clientInfo: { name: "lyra-e2e", version: "1.0.0" },
          },
        });
        expect(init.status).toBe(200);
        expect(init.body.jsonrpc).toBe("2.0");
        expect(init.body.result).toBeTruthy();

        const list = await mcpCall(api, endpoint, {
          id: 2,
          method: "tools/list",
        });
        expect(list.status).toBe(200);
        const result = list.body.result as { tools: Array<{ name: string }> };
        const names = result.tools.map((t) => t.name);
        expect(names).toEqual(
          expect.arrayContaining([
            "list_projects",
            "create_project",
            "publish_project",
            "get_project_analytics",
          ]),
        );
      }
    } finally {
      await api.dispose();
    }
  });

  test("T1-51: Authenticated MCP tools/call runs create_project -> list_projects -> publish_project -> get_project_analytics", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("mcp");
    const sessionApi = await playwright.request.newContext({ baseURL });
    const agentApi = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(sessionApi, account);
      const minted = await createApiKeyApi(sessionApi, {
        name: "MCP Agent Key",
        scopes: [
          "projects:read",
          "projects:write",
          "publish:write",
          "analytics:read",
        ],
      });
      const headers = { Authorization: `Bearer ${minted.key}` };

      const createCall = await mcpCall(
        agentApi,
        "/mcp",
        {
          id: 10,
          method: "tools/call",
          params: {
            name: "create_project",
            arguments: {
              title: "MCP Autonomous Visual Novel",
              format: "visual_novel",
              coverWorldPack: "astral_library",
            },
          },
        },
        headers,
      );
      const createResult = assertMcpToolSuccess(createCall, "create_project");
      const createText = JSON.stringify(createResult);
      expect(createText).toContain("MCP Autonomous Visual Novel");

      const listCall = await mcpCall(
        agentApi,
        "/mcp",
        {
          id: 11,
          method: "tools/call",
          params: { name: "list_projects", arguments: {} },
        },
        headers,
      );
      const listResult = assertMcpToolSuccess(listCall, "list_projects");
      const listRaw = JSON.stringify(listResult);
      expect(listRaw).toContain("MCP Autonomous Visual Novel");

      // Retrieve project ID via REST v1 so we can invoke publish_project and get_project_analytics cleanly
      const projectsRes = await agentApi.get("/api/v1/projects", { headers });
      expect(projectsRes.status()).toBe(200);
      const projects = pickList(await projectsRes.json(), [
        "projects",
        "items",
        "data",
      ]);
      const createdProj = projects.find(
        (p) => p.title === "MCP Autonomous Visual Novel",
      );
      const projectId = String(createdProj?.id ?? "");
      expect(projectId.length).toBeGreaterThan(0);

      const pubCall = await mcpCall(
        agentApi,
        "/mcp",
        {
          id: 12,
          method: "tools/call",
          params: {
            name: "publish_project",
            arguments: { projectId, commitMessage: "Published via MCP" },
          },
        },
        headers,
      );
      const pubResult = assertMcpToolSuccess(pubCall, "publish_project");
      expect(JSON.stringify(pubResult)).toContain("/s/");

      const statsCall = await mcpCall(
        agentApi,
        "/mcp",
        {
          id: 13,
          method: "tools/call",
          params: {
            name: "get_project_analytics",
            arguments: { projectId },
          },
        },
        headers,
      );
      assertMcpToolSuccess(statsCall, "get_project_analytics");
    } finally {
      await sessionApi.dispose();
      await agentApi.dispose();
    }
  });

  test("T1-52: GET /skill/SKILL.md returns valid installable Lyra Agent Skill Markdown", async ({
    request,
  }) => {
    const res = await request.get("/skill/SKILL.md");
    expect(res.status()).toBe(200);
    const md = await res.text();
    expect(md.length).toBeGreaterThan(200);
    expect(md).toContain("lyra.host");
    expect(md).toMatch(/\/mcp/i);
    expect(md).toMatch(/\/api\/v1/i);
    expect(md).toMatch(/Authorization|Bearer/i);
  });

  test("T1-53: Developer Portal UI /dashboard/developers renders API Keys, Webhooks, and MCP sections interactively", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("devui");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      await signInViaUi(page, account);
      await page.goto("/dashboard/developers");
      await assertSemanticLandmarks(page);

      const mainText = await page.getByRole("main").innerText();
      expect(mainText).toMatch(/API Keys/i);
      expect(mainText).toMatch(/Webhooks/i);
      expect(mainText).toMatch(/MCP/i);

      // 1. API Keys interactive creation + reload persistence
      const uiKeyName = `Portal UI Key ${account.handle.slice(-6)}`;
      const keyNameInput = page
        .getByLabel(/key name|api key name|token name|^name$/i)
        .or(page.getByPlaceholder(/key name|ci|agent|name/i))
        .first();
      await expect(keyNameInput).toBeVisible();
      await keyNameInput.fill(uiKeyName);

      const createKeyBtn = page
        .getByRole("button", {
          name: /Create API key|Create key|Generate key|Mint key/i,
        })
        .first();
      await expect(createKeyBtn).toBeVisible();

      const [mintRes] = await Promise.all([
        page.waitForResponse(
          (res) =>
            res.url().includes("/api/v1/keys") &&
            res.request().method() === "POST",
        ),
        createKeyBtn.click(),
      ]);
      expect(mintRes.status()).toBe(201);
      const mintBody = (await mintRes.json()) as Record<string, unknown>;
      const mintedEntity = pickEntity(mintBody, ["apiKey", "key", "data"]);
      const keyPrefix = String(mintedEntity.keyPrefix ?? "");
      expect(keyPrefix).toMatch(/^lyra_live_/);

      await expect(page.getByText(uiKeyName).first()).toBeVisible();
      await expect(page.getByText(keyPrefix).first()).toBeVisible();

      await page.reload();
      await expect(page.getByText(uiKeyName).first()).toBeVisible();
      await expect(page.getByText(keyPrefix).first()).toBeVisible();

      // 2. Webhooks interactive control present (supports stacked sections or tab panel)
      const webhooksTab = page.getByRole("tab", { name: /Webhooks/i }).first();
      if ((await webhooksTab.count()) > 0) {
        await webhooksTab.click();
      }
      const webhookControl = page
        .getByLabel(/webhook url|endpoint url|url/i)
        .or(page.getByPlaceholder(/https?:\/\//i))
        .or(
          page.getByRole("button", {
            name: /Create webhook|Add webhook|New webhook/i,
          }),
        )
        .first();
      await expect(webhookControl).toBeVisible();

      // 3. MCP endpoint & interactive control present
      const mcpTab = page.getByRole("tab", { name: /MCP/i }).first();
      if ((await mcpTab.count()) > 0) {
        await mcpTab.click();
      }
      await expect(page.getByText(/\/(?:api\/)?mcp/i).first()).toBeVisible();
      const mcpInteractiveControl = page
        .getByRole("button", {
          name: /Copy|Test|Run|Send|Initialize|List tools|Execute|Try/i,
        })
        .first();
      await expect(mcpInteractiveControl).toBeVisible();
    } finally {
      await api.dispose();
    }
  });
});
