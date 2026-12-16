import {
  addSceneApi,
  createProjectApi,
  publishProjectApi,
  switchPlanApi,
} from "../helpers/api";
import { DEMO_ACCOUNTS, SEEDED_SHOWCASES } from "../helpers/constants";
import { makeUniqueTestAccount, signupViaApi } from "../helpers/auth";
import {
  assertNoHorizontalOverflow,
  assertSelfHostedFontsOnly,
  expect,
  test,
} from "../helpers/fixtures";

test.describe("Tier 2.5 — Responsive 390x844 Stress, Craft Floor, Billing, Fork & Profile Privacy Boundaries", () => {
  test("T2-28: Mobile 390x844 responsive audit passes with zero horizontal overflow and zero failed requests across all public & core routes", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const failedAssets: string[] = [];
    page.on("response", (res) => {
      if (res.status() >= 400) {
        failedAssets.push(`${res.status()} ${res.url()}`);
      }
    });

    const routes = [
      "/",
      "/pricing",
      "/explore",
      "/docs",
      "/about",
      "/privacy",
      "/terms",
      "/security",
      "/login",
      "/signup",
      `/s/${SEEDED_SHOWCASES[0].slug}`,
    ];

    for (const route of routes) {
      const res = await page.goto(route);
      expect(res?.status(), `Expected 200 on ${route}`).toBe(200);
      await assertNoHorizontalOverflow(page, `${route} @ 390x844`);
    }

    expect(failedAssets, `Failed assets on mobile audit: ${failedAssets.join(", ")}`).toEqual(
      [],
    );
  });

  test("T2-29: Live DOM craft-floor audit enforces zero external fonts, zero broken images, zero opacity:0 headings & functional text >= 12px", async ({
    page,
  }) => {
    const loadedUrls: string[] = [];
    page.on("request", (req) => loadedUrls.push(req.url()));

    const auditRoutes = ["/", "/pricing", "/explore", "/docs", "/about"];
    for (const route of auditRoutes) {
      await page.goto(route);
      await assertSelfHostedFontsOnly(page, loadedUrls);

      const craftCheck = await page.evaluate(() => {
        const brokenImgs = Array.from(document.querySelectorAll("img"))
          .filter((img) => img.complete && img.naturalWidth === 0)
          .map((img) => img.src);

        const hiddenHeadings = Array.from(
          document.querySelectorAll("main h1, main h2, main h3"),
        )
          .filter((h) => Number.parseFloat(window.getComputedStyle(h).opacity) === 0)
          .map((h) => (h.textContent ?? "").trim().slice(0, 40));

        const tinyInteractive = Array.from(
          document.querySelectorAll("a, button, input, label"),
        )
          .filter((el) => {
            const rect = el.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) {
              return false;
            }
            const style = window.getComputedStyle(el);
            if (
              style.display === "none" ||
              style.visibility === "hidden" ||
              style.opacity === "0"
            ) {
              return false;
            }
            if (
              el.classList.contains("sr-only") ||
              (style.position === "absolute" &&
                (style.clip === "rect(0px, 0px, 0px, 0px)" ||
                  style.clipPath === "inset(50%)"))
            ) {
              return false;
            }
            const fontSize = Number.parseFloat(style.fontSize);
            return Number.isFinite(fontSize) && fontSize < 12;
          })
          .map((el) => ({
            tag: el.tagName.toLowerCase(),
            text: (el.textContent ?? "").trim().slice(0, 30),
            fontSize: window.getComputedStyle(el).fontSize,
          }));

        return { brokenImgs, hiddenHeadings, tinyInteractive };
      });

      expect(craftCheck.brokenImgs, `Broken images on ${route}`).toEqual([]);
      expect(craftCheck.hiddenHeadings, `opacity:0 headings on ${route}`).toEqual([]);
      expect(craftCheck.tinyInteractive, `Undersized <12px UI controls on ${route}`).toEqual(
        [],
      );
    }
  });

  test("T2-30: Billing rejects invalid plan IDs with 400 and blocks non-owner members with 403", async ({
    playwright,
    baseURL,
  }) => {
    const owner = makeUniqueTestAccount("billown");
    const viewer = makeUniqueTestAccount("billvw");
    const ownerApi = await playwright.request.newContext({ baseURL });
    const viewerApi = await playwright.request.newContext({ baseURL });

    try {
      const ownerSession = await signupViaApi(ownerApi, owner);
      await switchPlanApi(ownerApi, "studio");
      await signupViaApi(viewerApi, viewer);

      // Invalid plan IDs rejected
      for (const invalidPlan of ["unlimited_free", "", "enterprise_magic"]) {
        const res = await ownerApi.patch("/api/billing", {
          data: { plan: invalidPlan, workspaceId: ownerSession.workspace.id },
        });
        expect(res.status(), `Invalid plan "${invalidPlan}" must return 400`).toBe(400);
      }

      // Invite viewer to owner's workspace and verify viewer cannot change plan
      const invRes = await ownerApi.post(
        `/api/workspaces/${ownerSession.workspace.id}/members`,
        { data: { email: viewer.email, role: "viewer" } },
      );
      expect(invRes.status()).toBe(201);

      const viewerSwitch = await viewerApi.patch("/api/billing", {
        data: { plan: "free", workspaceId: ownerSession.workspace.id },
      });
      expect(viewerSwitch.status()).toBe(403);
    } finally {
      await ownerApi.dispose();
      await viewerApi.dispose();
    }
  });

  test("T2-31: Fork boundaries block allowFork=false (403), unauthenticated fork (401), and Free maxProjects=3 overflow", async ({
    playwright,
    baseURL,
  }) => {
    const author = makeUniqueTestAccount("forka");
    const fan = makeUniqueTestAccount("forkb");
    const authorApi = await playwright.request.newContext({ baseURL });
    const fanApi = await playwright.request.newContext({ baseURL });
    const anonApi = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(authorApi, author);
      await signupViaApi(fanApi, fan);

      const lockedProj = await createProjectApi(authorApi, {
        title: "No Fork Showcase",
        format: "visual_novel",
        allowFork: false,
        coverWorldPack: "kyoto_shrine",
      });
      await addSceneApi(authorApi, lockedProj.id, {
        title: "Original Only",
        orderIndex: 0,
        worldPack: "kyoto_shrine",
        dialogue: "Forking disabled.",
      });
      await publishProjectApi(authorApi, lockedProj.id, "No fork v1");

      // Unauthenticated fork rejected
      const anonFork = await anonApi.post(
        `/api/projects/${SEEDED_SHOWCASES[0].id}/fork`,
      );
      expect(anonFork.status()).toBe(401);

      // allowFork=false rejected
      const forbiddenFork = await fanApi.post(
        `/api/projects/${lockedProj.id}/fork`,
      );
      expect(forbiddenFork.status()).toBe(403);

      // Fill Free fan's 3 project slots then try to fork a forkable showcase
      for (let i = 1; i <= 3; i += 1) {
        await createProjectApi(fanApi, {
          title: `Fan Slot ${i}`,
          format: "visual_novel",
          coverWorldPack: "sakura_rail",
        });
      }
      const quotaFork = await fanApi.post(
        `/api/projects/${SEEDED_SHOWCASES[0].id}/fork`,
      );
      expect([402, 403]).toContain(quotaFork.status());
    } finally {
      await authorApi.dispose();
      await fanApi.dispose();
      await anonApi.dispose();
    }
  });

  test("T2-32: Creator profile /@<handle> never leaks email, passwordHash, private/draft projects, and unknown handle returns 404", async ({
    page,
    playwright,
    baseURL,
    runtimeErrors,
  }) => {
    runtimeErrors.expectHttpError(404);
    const creator = makeUniqueTestAccount("profpriv");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, creator);
      await switchPlanApi(api, "creator");

      // Create draft + private project
      await createProjectApi(api, {
        title: "Hidden Draft Title Secret",
        format: "visual_novel",
        coverWorldPack: "kyoto_shrine",
      });
      const privProj = await createProjectApi(api, {
        title: "Hidden Private Title Secret",
        format: "visual_novel",
        visibility: "private",
        coverWorldPack: "shibuya_rain",
      });
      await addSceneApi(api, privProj.id, {
        title: "Secret Cut",
        orderIndex: 0,
        worldPack: "shibuya_rain",
        dialogue: "Never public.",
      });
      await publishProjectApi(api, privProj.id, "Private v1");

      const profileRes = await api.get(`/@${creator.handle}`);
      expect(profileRes.status()).toBe(200);
      const html = await profileRes.text();
      expect(html).not.toContain(creator.email);
      expect(html).not.toContain("passwordHash");
      expect(html).not.toContain("Hidden Draft Title Secret");
      expect(html).not.toContain("Hidden Private Title Secret");

      // Also verify seeded profile never leaks Akira's email
      const akiraRes = await api.get("/@akira");
      expect(akiraRes.status()).toBe(200);
      const akiraHtml = await akiraRes.text();
      expect(akiraHtml).not.toContain(DEMO_ACCOUNTS.akira.email);

      const unknownRes = await page.goto("/@nonexistent-creator-9999");
      expect(unknownRes?.status()).toBe(404);
    } finally {
      await api.dispose();
    }
  });

  test("T2-33: Explore search & filter corner cases (zero-match, SQLi string, unknown format) return clean 200 empty state", async ({
    page,
    request,
  }) => {
    const noMatchUrls = [
      "/explore?q=zxqv-no-match-9999",
      `/explore?q=${encodeURIComponent("' OR '1'='1' --")}`,
    ];
    for (const url of noMatchUrls) {
      const res = await request.get(url);
      expect(res.status(), `Explore corner URL "${url}" must return 200`).toBe(200);
      const html = await res.text();
      expect(html).not.toMatch(/SQLITE_ERROR|syntax error/i);
      for (const showcase of SEEDED_SHOWCASES) {
        expect(
          html,
          `Zero-match/SQLi query "${url}" leaked showcase "${showcase.title}"`,
        ).not.toContain(showcase.title);
      }
    }

    const unknownFmtRes = await request.get("/explore?format=unknown_format_999");
    expect(unknownFmtRes.status()).toBe(200);
    expect(await unknownFmtRes.text()).not.toMatch(/SQLITE_ERROR|syntax error/i);

    await page.goto("/explore?q=zxqv-no-match-9999");
    const main = page.getByRole("main");
    await expect(main).toBeVisible();
    for (const showcase of SEEDED_SHOWCASES) {
      await expect(main.getByText(showcase.title)).toHaveCount(0);
    }
  });
});
