import {
  addSceneApi,
  assertShareModalContainsEmbedAndQr,
  createProjectApi,
  publishProjectApi,
  rollbackProjectApi,
} from "../helpers/api";
import { SEEDED_SHOWCASES } from "../helpers/constants";
import { makeUniqueTestAccount, signupViaApi } from "../helpers/auth";
import { expect, test } from "../helpers/fixtures";

test.describe("Tier 1.3 — Publishing, Storage, Hosted Viewer, Embeds & SEO", () => {
  test("T1-17: Publishing stores immutable release snapshot with SHA-256 assetHash and updates workspace storageBytesUsed", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("store");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Storage Snapshot Verify",
        format: "visual_novel",
        coverWorldPack: "kyoto_shrine",
      });
      await addSceneApi(api, project.id, {
        title: "Opening Cut",
        orderIndex: 0,
        worldPack: "kyoto_shrine",
        timeOfDay: "dawn",
        atmosphere: "sakura",
        dialogue: "Persisted in immutable snapshot storage.",
      });

      const published = await publishProjectApi(api, project.id, "Snapshot v1");
      expect(published.assetHash).toMatch(/^[a-f0-9]{64}$/);
      expect(published.sizeBytes).toBeGreaterThan(0);

      const wsRes = await api.get("/api/workspaces");
      expect(wsRes.status()).toBe(200);
      const wsBody = (await wsRes.json()) as {
        workspaces: Array<{ storageBytesUsed: number }>;
      };
      expect(wsBody.workspaces[0]?.storageBytesUsed ?? 0).toBeGreaterThan(0);
    } finally {
      await api.dispose();
    }
  });

  test("T1-18: One-click Publish creates live v1 release, deploy_logs, and returns live /s/<slug> & /embed/<slug> URLs", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("pubv1");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Instant Host Launch",
        format: "storyboard",
        coverWorldPack: "shibuya_rain",
      });
      await addSceneApi(api, project.id, {
        title: "Cut 01",
        orderIndex: 0,
        worldPack: "shibuya_rain",
        timeOfDay: "night",
        atmosphere: "rain",
        dialogue: "Neon puddles mirror the Shibuya crossing.",
      });

      const published = await publishProjectApi(api, project.id, "First launch");
      expect(published.versionNumber).toBe(1);
      expect(published.logs.length).toBeGreaterThan(0);
      expect(published.liveUrl).toContain(`/s/${project.slug}`);
      expect(published.embedUrl).toContain(`/embed/${project.slug}`);

      const viewerRes = await api.get(`/s/${project.slug}`);
      expect(viewerRes.status()).toBe(200);
      const viewerHtml = await viewerRes.text();
      expect(viewerHtml).toContain("Instant Host Launch");
    } finally {
      await api.dispose();
    }
  });

  test("T1-19: Republish creates v2 and atomic 1-click Rollback restores v1 live content with audit deploy_logs", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("roll");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Rollback Chronicle",
        format: "visual_novel",
        coverWorldPack: "coastal_hilltown",
      });
      const scene = await addSceneApi(api, project.id, {
        title: "Harbor Watch",
        orderIndex: 0,
        worldPack: "coastal_hilltown",
        timeOfDay: "day",
        atmosphere: "none",
        dialogue: "DIALOGUE_VERSION_ONE_UNIQUE",
      });

      const v1 = await publishProjectApi(api, project.id, "Release v1");
      expect(v1.versionNumber).toBe(1);

      const patchRes = await api.patch(
        `/api/projects/${project.id}/scenes/${scene.id}`,
        { data: { dialogue: "DIALOGUE_VERSION_TWO_UNIQUE" } },
      );
      expect(patchRes.status()).toBe(200);

      const v2 = await publishProjectApi(api, project.id, "Release v2");
      expect(v2.versionNumber).toBe(2);
      expect(v2.assetHash).not.toBe(v1.assetHash);

      await page.goto(`/s/${project.slug}`);
      await expect(page.getByText("DIALOGUE_VERSION_TWO_UNIQUE")).toBeVisible();

      await rollbackProjectApi(api, project.id, v1.releaseId);

      await page.goto(`/s/${project.slug}`);
      await expect(page.getByText("DIALOGUE_VERSION_ONE_UNIQUE")).toBeVisible();

      const releasesRes = await api.get(`/api/publish?projectId=${project.id}`);
      expect(releasesRes.status()).toBe(200);
      const releasesText = await releasesRes.text();
      expect(releasesText.toLowerCase()).toContain("rollback");
    } finally {
      await api.dispose();
    }
  });

  test("T1-20: Hosted Viewer /s/[slug] plays branching scenes and displays Character Codex anonymously", async ({
    page,
  }) => {
    const seeded = SEEDED_SHOWCASES[0]; // Vermilion Torii Oath
    await page.goto(`/s/${seeded.slug}`);

    await expect(page.getByText(seeded.title).first()).toBeVisible();
    await expect(page.locator("svg").first()).toBeVisible();
    await expect(
      page
        .getByText("The seventh cedar seal split right at sundown.")
        .first(),
    ).toBeVisible();

    // Unconditionally assert seeded Scene 1 choices and branch to Scene 2
    const choiceA = page.getByRole("button", {
      name: /Inspect the torn cedar talisman/i,
    });
    await expect(choiceA).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: /Follow the fox bell up the stone steps/i,
      }),
    ).toBeVisible();
    await choiceA.click();

    // Verify Scene 2 ("Hall of Paper Seals") dialogue renders after choice click
    await expect(
      page
        .getByText("Two ink strokes are missing from the mountain register.")
        .first(),
    ).toBeVisible();

    // Unconditionally open Character Codex and assert seeded characters + epithets render
    const codexTrigger = page
      .getByRole("button", { name: /Codex|Characters|Cast/i })
      .or(page.getByRole("tab", { name: /Codex|Characters|Cast/i }))
      .first();
    await expect(codexTrigger).toBeVisible();
    await codexTrigger.click();

    await expect(page.getByText("Ren Kurosawa").first()).toBeVisible();
    await expect(page.getByText("Aoi Mizuki").first()).toBeVisible();
    await expect(
      page.getByText(/Lantern Keeper|Voice of the Bell|Tetsu Inari/i).first(),
    ).toBeVisible();
  });

  test("T1-21: Sandboxed Embed Viewer /embed/[slug] allows framing while app workspace routes protect against clickjacking", async ({
    page,
    request,
  }) => {
    const seeded = SEEDED_SHOWCASES[0];
    const embedRes = await request.get(`/embed/${seeded.slug}`);
    expect(embedRes.status()).toBe(200);

    const xfoEmbed = (embedRes.headers()["x-frame-options"] ?? "").toUpperCase();
    expect(xfoEmbed).not.toBe("DENY");
    expect(xfoEmbed).not.toBe("SAMEORIGIN");
    const cspEmbed = (
      embedRes.headers()["content-security-policy"] ?? ""
    ).toLowerCase();
    expect(cspEmbed).not.toContain("frame-ancestors 'none'");
    expect(cspEmbed).not.toContain("frame-ancestors 'self'");

    await page.goto(`/embed/${seeded.slug}`);
    await expect(page.locator("svg").first()).toBeVisible();

    const appRes = await request.get("/login");
    expect(appRes.status()).toBe(200);
    const xfoApp = (appRes.headers()["x-frame-options"] ?? "").toUpperCase();
    const cspApp = (appRes.headers()["content-security-policy"] ?? "").toLowerCase();
    const isFrameProtected =
      xfoApp === "DENY" ||
      xfoApp === "SAMEORIGIN" ||
      cspApp.includes("frame-ancestors");
    expect(isFrameProtected).toBe(true);
  });

  test("T1-22: Share & Embed panel exposes live URL, /embed/<slug> iframe snippet, and inline SVG QR code", async ({
    page,
  }) => {
    const seeded = SEEDED_SHOWCASES[0];
    await page.goto(`/s/${seeded.slug}`);

    const shareButton = page
      .getByRole("button", { name: /Share|Embed|QR/i })
      .first();
    await expect(shareButton).toBeVisible();
    await shareButton.click();

    await assertShareModalContainsEmbedAndQr(page, seeded.slug);
  });

  test("T1-23: Plan-aware viewer badge shows 'Hosted on lyra.host' on Free plan and hides it on Studio plan", async ({
    page,
  }) => {
    const hanaFreeShowcase = SEEDED_SHOWCASES[4]; // @hana (free plan)
    await page.goto(`/s/${hanaFreeShowcase.slug}`);
    await expect(page.getByText(/Hosted on lyra\.host/i)).toBeVisible();

    const akiraStudioShowcase = SEEDED_SHOWCASES[0]; // @akira (studio plan)
    await page.goto(`/s/${akiraStudioShowcase.slug}`);
    await expect(page.getByText(/Hosted on lyra\.host/i)).toHaveCount(0);
  });

  test("T1-24: Dynamic SEO & Open Graph metadata present in raw SSR HTML on /s/[slug]", async ({
    request,
  }) => {
    const seeded = SEEDED_SHOWCASES[1]; // Shibuya Rain Requiem
    const res = await request.get(`/s/${seeded.slug}`);
    expect(res.status()).toBe(200);
    const html = await res.text();

    expect(html).toMatch(new RegExp(`<title>[^<]*${seeded.title}[^<]*</title>`, "i"));
    expect(html).toMatch(/<meta[^>]+name=["']description["'][^>]+content=["'][^"']+["']/i);
    expect(html).toMatch(
      new RegExp(`<meta[^>]+property=["']og:title["'][^>]+content=["'][^"']*${seeded.title}[^"']*["']`, "i"),
    );
    expect(html).toMatch(/<meta[^>]+property=["']og:description["'][^>]+content=["'][^"']+["']/i);
    expect(html).toMatch(/<meta[^>]+name=["']twitter:card["'][^>]+content=["'][^"']+["']/i);
  });

  test("T1-25: Discovery endpoints /sitemap.xml, /robots.txt, and /llms.txt return valid crawler artifacts", async ({
    request,
  }) => {
    const sitemapRes = await request.get("/sitemap.xml");
    expect(sitemapRes.status()).toBe(200);
    const sitemapXml = await sitemapRes.text();
    expect(sitemapXml).toContain("<urlset");
    expect(sitemapXml).toContain("/s/vermilion-torii-oath");

    const robotsRes = await request.get("/robots.txt");
    expect(robotsRes.status()).toBe(200);
    const robotsTxt = await robotsRes.text();
    expect(robotsTxt.toLowerCase()).toContain("user-agent:");
    expect(robotsTxt.toLowerCase()).toContain("sitemap:");

    const llmsRes = await request.get("/llms.txt");
    expect(llmsRes.status()).toBe(200);
    const llmsTxt = await llmsRes.text();
    expect(llmsTxt).toContain("lyra.host");
    expect(llmsTxt).toMatch(/\/api\/v1|openapi/i);
    expect(llmsTxt).toMatch(/\/mcp/i);
  });
});
