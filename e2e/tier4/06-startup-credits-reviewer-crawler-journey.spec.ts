import {
  BANNED_BUZZWORDS,
  EXPECTED_LEGAL_NAME,
} from "../helpers/constants";
import {
  assertNoHorizontalOverflow,
  assertNoWorkersAiClaims,
  assertSelfHostedFontsOnly,
  assertSemanticLandmarks,
  expect,
  test,
} from "../helpers/fixtures";

test.describe("Tier 4 — Scenario 6: Startup Credits Reviewer & Crawler Accessibility Journey", () => {
  test("T4-06: Unauthenticated raw SSR crawl and live desktop/mobile Chromium audit across all public pages and discovery endpoints", async ({
    page,
    request,
  }) => {
    test.setTimeout(90_000);
    const publicPages = [
      "/",
      "/pricing",
      "/explore",
      "/docs",
      "/about",
      "/privacy",
      "/terms",
      "/security",
    ] as const;

    // 1. Raw SSR crawler accessibility check (no JS, no Turnstile/bot-wall)
    for (const route of publicPages) {
      const res = await request.get(route);
      expect(res.status(), `SSR crawl failed for ${route}`).toBe(200);
      const html = await res.text();

      expect(html, `Missing <title> on ${route}`).toMatch(/<title>[^<]+<\/title>/i);
      expect(html, `Missing <h1> in SSR HTML on ${route}`).toMatch(/<h1[\s>]/i);
      expect(html, `Missing meta description on ${route}`).toMatch(
        /<meta[^>]+name=["']description["'][^>]+content=["'][^"']+["']/i,
      );
      expect(html, `Placeholder text detected on ${route}`).not.toMatch(
        /\b(Coming Soon|Lorem ipsum|TODO)\b/i,
      );
      expect(html, `Turnstile/CAPTCHA must NEVER block public route ${route}`).not.toMatch(
        /challenges\.cloudflare\.com\/turnstile/i,
      );
      assertNoWorkersAiClaims(html, `SSR ${route}`);
    }

    // 2. Crawl & diagnostics endpoints
    const healthRes = await request.get("/api/health");
    expect(healthRes.status()).toBe(200);
    const healthBody = (await healthRes.json()) as { status?: string };
    expect(healthBody.status).toBe("ok");

    const sitemapRes = await request.get("/sitemap.xml");
    expect(sitemapRes.status()).toBe(200);
    expect(await sitemapRes.text()).toContain("<urlset");

    const robotsRes = await request.get("/robots.txt");
    expect(robotsRes.status()).toBe(200);
    expect((await robotsRes.text()).toLowerCase()).toContain("sitemap:");

    const llmsRes = await request.get("/llms.txt");
    expect(llmsRes.status()).toBe(200);
    const llmsText = await llmsRes.text();
    expect(llmsText.length).toBeGreaterThan(50);
    assertNoWorkersAiClaims(llmsText, "/llms.txt");

    const faviconRes = await request.get("/favicon.ico");
    expect(faviconRes.status()).toBe(200);

    // 3. Live Chromium verification at BOTH desktop 1280x800 and mobile 390x844
    const loadedUrls: string[] = [];
    const failedResponses: string[] = [];
    page.on("request", (req) => loadedUrls.push(req.url()));
    page.on("response", (res) => {
      if (res.status() >= 400) {
        failedResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    for (const viewport of [
      { width: 1280, height: 800, label: "1280x800" },
      { width: 390, height: 844, label: "390x844" },
    ]) {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });

      for (const route of publicPages) {
        await page.goto(route);
        await assertSemanticLandmarks(page);
        await assertNoHorizontalOverflow(page, `${route} @ ${viewport.label}`);
        await assertSelfHostedFontsOnly(page, loadedUrls);

        const bodyText = await page.locator("body").innerText();
        assertNoWorkersAiClaims(bodyText, `${route} @ ${viewport.label}`);

        if (route === "/" || route === "/pricing") {
          for (const buzz of BANNED_BUZZWORDS) {
            expect(
              bodyText.toLowerCase(),
              `Banned buzzword "${buzz}" found on ${route}`,
            ).not.toContain(buzz);
          }
        }
      }
    }

    // 4. DBA / Legal entity notice visible in site footer & /about
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/about");
    await expect(page.locator("body")).toContainText(EXPECTED_LEGAL_NAME);
    await expect(page.getByRole("contentinfo")).toContainText(EXPECTED_LEGAL_NAME);

    // 5. Landing hero live stage renders cleanly
    await page.goto("/");
    await expect(page.locator("main svg").first()).toBeVisible();

    expect(
      failedResponses,
      `Unexpected >=400 responses during crawler audit: ${failedResponses.join(", ")}`,
    ).toEqual([]);
  });
});
