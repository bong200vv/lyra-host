import {
  addSceneApi,
  assertShareModalContainsEmbedAndQr,
  createProjectApi,
  createWebhookApi,
  extractAnalyticsViews,
  pickList,
  publishProjectApi,
  rawHostRequest,
  rollbackProjectApi,
  switchPlanApi,
  type JsonRecord,
} from "../helpers/api";
import { verifyLyraWebhookSignature } from "../helpers/crypto";
import { makeUniqueTestAccount, signupViaApi } from "../helpers/auth";
import { createGuardedContext, expect, test } from "../helpers/fixtures";

test.describe("Tier 3.3 — Access Gates, Webhooks, Subdomain Routing, Embeds, QR & SEO Integration", () => {
  test("T3-07: Email Capture Gate + Lead Export + Analytics + Cryptographically Signed lead.captured Webhook", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("t3lead");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      await switchPlanApi(api, "creator");

      const webhook = await createWebhookApi(api, {
        url: "https://hooks.example.com/lyra-leads",
        events: ["lead.captured"],
      });

      const project = await createProjectApi(api, {
        title: "Lead Capture & Signed Webhook Showcase",
        format: "visual_novel",
        visibility: "email_gate",
        coverWorldPack: "astral_library",
      });
      await addSceneApi(api, project.id, {
        title: "Exclusive Preview",
        orderIndex: 0,
        worldPack: "astral_library",
        dialogue: "T3_EMAIL_GATE_UNLOCKED_SCENE",
      });
      await publishProjectApi(api, project.id, "Email gate v1");

      const visitorEmail = `prospect-${account.handle.slice(-6)}@example.com`;
      await page.goto(`/s/${project.slug}?utm_source=pixiv`);
      await expect(page.getByText("T3_EMAIL_GATE_UNLOCKED_SCENE")).toHaveCount(0);

      const emailInput = page
        .getByLabel(/email/i)
        .or(page.locator('input[type="email"]'))
        .first();
      await emailInput.fill(visitorEmail);
      await page
        .getByRole("button", { name: /Unlock|Continue|Access|Watch|Enter/i })
        .first()
        .click();

      await expect(page.getByText("T3_EMAIL_GATE_UNLOCKED_SCENE")).toBeVisible();

      // Verify lead persisted & exportable
      const leadsRes = await api.get(`/api/publish/leads?projectId=${project.id}`);
      expect(leadsRes.status()).toBe(200);
      const leads = pickList(await leadsRes.json(), ["leads", "items", "data"]);
      expect(leads.some((l) => l.email === visitorEmail)).toBe(true);

      // Verify analytics recorded utm_source=pixiv and numeric views >= 1
      let analyticsText = "";
      let analyticsViews = 0;
      await expect
        .poll(
          async () => {
            const statsRes = await api.get(
              `/api/analytics?projectId=${project.id}`,
            );
            expect(statsRes.status()).toBe(200);
            analyticsText = await statsRes.text();
            analyticsViews = extractAnalyticsViews(
              JSON.parse(analyticsText) as unknown,
            );
            return /pixiv/i.test(analyticsText) && analyticsViews >= 1;
          },
          {
            timeout: 10_000,
            message:
              "Expected analytics to record utm_source 'pixiv' and numeric views >= 1",
          },
        )
        .toBe(true);
      expect(analyticsText).toMatch(/pixiv/i);
      expect(analyticsViews).toBeGreaterThanOrEqual(1);

      // Verify lead.captured webhook delivery signed with HMAC-SHA256
      let leadDelivery: JsonRecord | undefined;
      await expect
        .poll(
          async () => {
            const delivRes = await api.get(
              `/api/v1/webhooks/${webhook.id}/deliveries`,
            );
            expect(delivRes.status()).toBe(200);
            const deliveries = pickList(await delivRes.json(), [
              "deliveries",
              "items",
              "data",
            ]);
            leadDelivery = deliveries.find(
              (d) => d.eventType === "lead.captured",
            );
            return Boolean(leadDelivery);
          },
          {
            timeout: 10_000,
            message: "Expected lead.captured webhook delivery to be logged",
          },
        )
        .toBe(true);
      expect(leadDelivery).toBeDefined();

      const payloadJson =
        typeof leadDelivery?.payloadJson === "string"
          ? leadDelivery.payloadJson
          : JSON.stringify(leadDelivery?.payload ?? {});
      const signature = String(leadDelivery?.signature ?? "");
      expect(
        verifyLyraWebhookSignature(webhook.secret, payloadJson, signature),
      ).toBe(true);
    } finally {
      await api.dispose();
    }
  });

  test("T3-08: Password Gate + Unlock + Reactions persist cleanly across Publish v2 and Rollback to v1", async ({
    page,
    browser,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("t3pw");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      await switchPlanApi(api, "creator");

      const project = await createProjectApi(api, {
        title: "Password Rollback Persistence",
        format: "storyboard",
        visibility: "unlisted",
        coverWorldPack: "kyoto_shrine",
      });
      const setPwRes = await api.patch(`/api/projects/${project.id}`, {
        data: { visibility: "password", accessPassword: "StudioCut2026!" },
      });
      expect(setPwRes.status()).toBe(200);
      const scene = await addSceneApi(api, project.id, {
        title: "Cut V1",
        orderIndex: 0,
        worldPack: "kyoto_shrine",
        dialogue: "PASSWORD_GATE_V1_SCENE",
      });

      const v1 = await publishProjectApi(api, project.id, "Gated v1");

      // Visitor unlocks & submits reaction
      await page.goto(`/s/${project.slug}`);
      await page
        .getByLabel(/password|passcode|access/i)
        .or(page.locator('input[type="password"]'))
        .first()
        .fill("StudioCut2026!");
      await page
        .getByRole("button", { name: /Unlock|Enter|Continue|View/i })
        .first()
        .click();
      await expect(page.getByText("PASSWORD_GATE_V1_SCENE")).toBeVisible();

      const reactRes = await page.context().request.post("/api/publish/reactions", {
        data: {
          projectId: project.id,
          slug: project.slug,
          kind: "applause",
          comment: "Persisted across rollback!",
        },
      });
      expect([200, 201]).toContain(reactRes.status());

      // Edit -> Publish v2 -> Rollback to v1
      const v2ScenePatch = await api.patch(
        `/api/projects/${project.id}/scenes/${scene.id}`,
        {
          data: { dialogue: "PASSWORD_GATE_V2_SCENE" },
        },
      );
      expect(v2ScenePatch.status()).toBe(200);
      await publishProjectApi(api, project.id, "Gated v2");
      await rollbackProjectApi(api, project.id, v1.releaseId);

      // Fresh anonymous browser still hits password gate, never sees leaked text
      const guardedFresh = await createGuardedContext(browser, baseURL, {
        label: "T3-08 freshPage",
      });
      try {
        await guardedFresh.page.goto(`/s/${project.slug}`);
        await expect(
          guardedFresh.page.getByText("PASSWORD_GATE_V1_SCENE"),
        ).toHaveCount(0);
        await expect(
          guardedFresh.page
            .getByLabel(/password|passcode|access/i)
            .or(guardedFresh.page.locator('input[type="password"]'))
            .first(),
        ).toBeVisible();
      } finally {
        await guardedFresh.closeAndAssertClean();
      }

      // Reactions persisted across v2 + rollback
      const reactionsRes = await api.get(
        `/api/publish/reactions?projectId=${project.id}`,
      );
      expect(reactionsRes.status()).toBe(200);
      const reactions = pickList(await reactionsRes.json(), [
        "reactions",
        "items",
        "data",
      ]);
      expect(
        reactions.some((r) => r.comment === "Persisted across rollback!"),
      ).toBe(true);
    } finally {
      await api.dispose();
    }
  });

  test("T3-09: Subdomain Host header + Sandboxed Embed + Inline QR SVG + OG/Sitemap consistency", async ({
    page,
    playwright,
    baseURL,
  }) => {
    if (!baseURL) {
      throw new Error("baseURL is required");
    }
    const account = makeUniqueTestAccount("t3sub");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Subdomain Embed SEO Sync",
        tagline: "Verified across Host rewrite, embed, QR, and sitemap",
        format: "visual_novel",
        coverWorldPack: "sakura_rail",
      });
      await addSceneApi(api, project.id, {
        title: "Express Cut",
        orderIndex: 0,
        worldPack: "sakura_rail",
        dialogue: "SUBDOMAIN_AND_EMBED_CONSISTENT_LINE",
      });
      await publishProjectApi(api, project.id, "Subdomain v1");

      // 1. Raw Host: <slug>.lyra.host
      const subRes = await rawHostRequest(
        baseURL,
        "/",
        `${project.slug}.lyra.host`,
      );
      expect(subRes.status).toBe(200);
      expect(subRes.body).toContain("Subdomain Embed SEO Sync");

      // 2. Embed route allows framing & renders stage
      const embedRes = await api.get(`/embed/${project.slug}`);
      expect(embedRes.status()).toBe(200);
      const xfoEmbed = (embedRes.headers()["x-frame-options"] ?? "").toUpperCase();
      expect(xfoEmbed).not.toBe("DENY");
      expect(xfoEmbed).not.toBe("SAMEORIGIN");
      const cspEmbed = (
        embedRes.headers()["content-security-policy"] ?? ""
      ).toLowerCase();
      expect(cspEmbed).not.toContain("frame-ancestors 'none'");
      expect(cspEmbed).not.toContain("frame-ancestors 'self'");

      // 3. Viewer OG metadata & inline QR code SVG
      const viewerRes = await api.get(`/s/${project.slug}`);
      expect(viewerRes.status()).toBe(200);
      const viewerHtml = await viewerRes.text();
      expect(viewerHtml).toMatch(/property=["']og:title["']/i);
      expect(viewerHtml).toContain("Subdomain Embed SEO Sync");

      await page.goto(`/s/${project.slug}`);
      const shareBtn = page.getByRole("button", { name: /Share|Embed|QR/i }).first();
      await expect(shareBtn).toBeVisible();
      await shareBtn.click();
      await assertShareModalContainsEmbedAndQr(page, project.slug);

      // 4. Sitemap includes live public slug
      const sitemapRes = await api.get("/sitemap.xml");
      expect(sitemapRes.status()).toBe(200);
      const sitemapXml = await sitemapRes.text();
      expect(sitemapXml).toContain(`/s/${project.slug}`);
    } finally {
      await api.dispose();
    }
  });
});
