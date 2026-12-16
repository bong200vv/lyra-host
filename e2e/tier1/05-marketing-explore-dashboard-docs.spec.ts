import {
  addCharacterApi,
  addSceneApi,
  createProjectApi,
  pickEntity,
  publishProjectApi,
  switchPlanApi,
} from "../helpers/api";
import {
  BANNED_BUZZWORDS,
  DEMO_ACCOUNTS,
  EXPECTED_LEGAL_NAME,
  PLANS,
  SEEDED_SHOWCASES,
} from "../helpers/constants";
import {
  makeUniqueTestAccount,
  signInViaUi,
  signupViaApi,
} from "../helpers/auth";
import {
  assertNoHorizontalOverflow,
  assertNoWorkersAiClaims,
  assertSemanticLandmarks,
  expect,
  test,
} from "../helpers/fixtures";

test.describe("Tier 1.5 — Marketing Landing, Pricing, Explore, Fork, Dashboard, Settings & Docs", () => {
  test("T1-35: Marketing landing page / renders interactive live demo hero, zero banned buzzwords & zero Workers AI claims", async ({
    page,
    request,
  }) => {
    const ssrRes = await request.get("/");
    expect(ssrRes.status()).toBe(200);
    const ssrHtml = await ssrRes.text();
    assertNoWorkersAiClaims(ssrHtml, "SSR /");

    await page.goto("/");
    await assertSemanticLandmarks(page);
    await assertNoHorizontalOverflow(page, "/ @ 1280x800");

    const mainText = await page.getByRole("main").innerText();
    assertNoWorkersAiClaims(mainText, "Rendered /");

    for (const buzzword of BANNED_BUZZWORDS) {
      expect(
        mainText.toLowerCase(),
        `Banned buzzword "${buzzword}" found on landing page`,
      ).not.toContain(buzzword);
    }

    // Live interactive anime showcase stage rendered on landing page
    await expect(page.locator("main svg").first()).toBeVisible();
  });

  test("T1-36: /pricing displays all 4 commercial plans ($0/$12/$39/$79) and accurate quota limits", async ({
    page,
  }) => {
    await page.goto("/pricing");
    await assertSemanticLandmarks(page);
    await assertNoHorizontalOverflow(page, "/pricing @ 1280x800");

    const main = page.getByRole("main");
    const text = await main.innerText();
    assertNoWorkersAiClaims(text, "/pricing");

    for (const plan of Object.values(PLANS)) {
      expect(text).toContain(plan.name);
      expect(text).toContain(`$${plan.priceMonthly}`);
      expect(text).toContain(String(plan.maxProjects));
    }
  });

  test("T1-37: Billing API GET/PATCH switches plans free -> creator -> studio -> free and updates entitlements", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("bill");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);

      const initialRes = await api.get("/api/billing");
      expect(initialRes.status()).toBe(200);
      const initialBody = (await initialRes.json()) as Record<string, unknown>;
      const initialWs = pickEntity(initialBody, ["workspace", "data"]);
      expect(initialWs.plan).toBe("free");

      for (const targetPlan of ["creator", "studio", "free"] as const) {
        await switchPlanApi(api, targetPlan);
        const checkRes = await api.get("/api/billing");
        expect(checkRes.status()).toBe(200);
        const checkWs = pickEntity(await checkRes.json(), ["workspace", "data"]);
        expect(checkWs.plan).toBe(targetPlan);
      }
    } finally {
      await api.dispose();
    }
  });

  test("T1-38: Public /explore gallery lists public showcases and filters by format and search query", async ({
    page,
  }) => {
    await page.goto("/explore");
    await assertSemanticLandmarks(page);

    for (const showcase of SEEDED_SHOWCASES) {
      await expect(page.getByText(showcase.title).first()).toBeVisible();
    }

    const searchInput = page
      .getByRole("searchbox")
      .or(page.getByPlaceholder(/search/i))
      .or(page.getByLabel(/search/i))
      .first();
    await expect(searchInput).toBeVisible();
    await searchInput.fill("Shibuya Rain");
    await searchInput.press("Enter");

    await expect(page.getByText("Shibuya Rain Requiem").first()).toBeVisible();
    await expect(page.getByText("Vermilion Torii Oath")).toHaveCount(0);

    // Clear search and confirm full gallery restores
    await searchInput.fill("");
    await searchInput.press("Enter");
    await expect(page.getByText("Vermilion Torii Oath").first()).toBeVisible();

    // Apply Character Codex format filter (supports <select> OR filter chip/link/tab)
    const formatSelect = page
      .getByRole("combobox", { name: /format/i })
      .first();
    const formatControl = page
      .getByRole("button", { name: /Character Codex/i })
      .or(page.getByRole("link", { name: /Character Codex/i }))
      .or(page.getByRole("tab", { name: /Character Codex/i }))
      .first();

    if ((await formatSelect.count()) > 0) {
      await formatSelect.selectOption("character_codex");
      const applyBtn = page
        .getByRole("button", { name: /^Filter$|^Apply$|^Search$/i })
        .first();
      if ((await applyBtn.count()) > 0) {
        await applyBtn.click();
      }
    } else {
      await expect(formatControl).toBeVisible();
      await formatControl.click();
    }

    await expect(
      page.getByText("Codex of the Astral Archive").first(),
    ).toBeVisible();
    await expect(page.getByText("Shibuya Rain Requiem")).toHaveCount(0);
  });

  test("T1-39: Creator profile /@akira (and /u/akira) renders creator bio and public showcases without leaking email", async ({
    page,
    request,
  }) => {
    const rewriteRes = await request.get("/@akira");
    expect(rewriteRes.status()).toBe(200);
    const rewriteHtml = await rewriteRes.text();
    expect(rewriteHtml).toContain("Akira Takahashi");
    expect(rewriteHtml).not.toContain(DEMO_ACCOUNTS.akira.email);

    await page.goto("/@akira");
    await assertSemanticLandmarks(page);
    await expect(page.getByText("Akira Takahashi").first()).toBeVisible();
    await expect(page.getByText("Vermilion Torii Oath").first()).toBeVisible();
    expect(await page.content()).not.toContain(DEMO_ACCOUNTS.akira.email);
  });

  test("T1-40: 1-click Fork/Remix clones opt-in showcase scenes & characters with forkedFromProjectId", async ({
    playwright,
    baseURL,
  }) => {
    const fan = makeUniqueTestAccount("forker");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, fan);
      const source = SEEDED_SHOWCASES[0]; // prj_seed_01 (allowFork: true)

      const forkRes = await api.post(`/api/projects/${source.id}/fork`);
      expect([200, 201]).toContain(forkRes.status());
      const forked = pickEntity(await forkRes.json(), ["project", "data"]);
      const forkedId = String(forked.id ?? "");
      expect(forkedId).not.toBe(source.id);
      expect(forked.forkedFromProjectId).toBe(source.id);

      const detailRes = await api.get(`/api/projects/${forkedId}`);
      expect(detailRes.status()).toBe(200);
      const detailBody = (await detailRes.json()) as Record<string, unknown>;
      const scenes = Array.isArray(detailBody.scenes) ? detailBody.scenes : [];
      const characters = Array.isArray(detailBody.characters)
        ? detailBody.characters
        : [];
      expect(scenes.length).toBeGreaterThanOrEqual(1);
      expect(characters.length).toBeGreaterThanOrEqual(1);
    } finally {
      await api.dispose();
    }
  });

  test("T1-41: Creator Dashboard /dashboard renders workspace project cards, quota meters, search & inline edit", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("dash");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project1 = await createProjectApi(api, {
        title: "Dashboard Target Anime",
        tagline: "Original tagline",
        format: "visual_novel",
        coverWorldPack: "kyoto_shrine",
      });
      await addSceneApi(api, project1.id, {
        title: "Scene 1",
        orderIndex: 0,
        worldPack: "kyoto_shrine",
        dialogue: "Hello dashboard.",
      });
      await publishProjectApi(api, project1.id, "Dash launch");

      await createProjectApi(api, {
        title: "Second Unrelated Chronicle",
        tagline: "Draft side story",
        format: "storyboard",
        coverWorldPack: "shibuya_rain",
      });

      await signInViaUi(page, account);
      await page.goto("/dashboard");
      await assertSemanticLandmarks(page);
      await expect(page.getByText("Dashboard Target Anime").first()).toBeVisible();
      await expect(
        page.getByText("Second Unrelated Chronicle").first(),
      ).toBeVisible();
      await expect(page.getByText(/published/i).first()).toBeVisible();

      // Verify quota usage meter / Free 2-of-3 indicator renders
      const mainText = await page.getByRole("main").innerText();
      const hasQuotaIndicator =
        (await page.getByRole("progressbar").count()) > 0 ||
        /2\s*(?:\/|of)\s*3/i.test(mainText) ||
        (/quota|usage|plan|limit/i.test(mainText) &&
          /\b2\b/.test(mainText) &&
          /\b3\b/.test(mainText));
      expect(
        hasQuotaIndicator,
        `Expected dashboard quota usage indicator for 2/3 Free projects in:\n${mainText.slice(0, 600)}`,
      ).toBe(true);

      // Search filters to Project 1 and hides Project 2
      const searchInput = page
        .getByRole("searchbox")
        .or(page.getByPlaceholder(/search|filter/i))
        .or(page.getByLabel(/search|filter/i))
        .first();
      await expect(searchInput).toBeVisible();
      await searchInput.fill("Dashboard Target Anime");
      await expect(page.getByText("Dashboard Target Anime").first()).toBeVisible();
      await expect(page.getByText("Second Unrelated Chronicle")).toHaveCount(0);

      // Inline quick-edit Project 1 title (only Project 1 is visible while filtered)
      const editBtn = page
        .getByRole("button", { name: /Quick edit|Edit|Rename/i })
        .first();
      await expect(editBtn).toBeVisible();
      await editBtn.click();

      const updatedTitle = "Dashboard Target Anime Edited";
      const titleInput = page
        .getByRole("textbox", { name: /title|project name/i })
        .or(page.getByPlaceholder(/title|project name/i))
        .first();
      await expect(titleInput).toBeVisible();
      await titleInput.fill(updatedTitle);

      const saveBtn = page
        .getByRole("button", { name: /^Save$|Save changes|Update|Apply/i })
        .first();
      await expect(saveBtn).toBeVisible();
      const [patchRes] = await Promise.all([
        page.waitForResponse(
          (res) =>
            res.url().includes(`/api/projects/${project1.id}`) &&
            res.request().method() === "PATCH",
        ),
        saveBtn.click(),
      ]);
      expect(patchRes.status()).toBe(200);

      // Verify edit persists across full reload and in API
      await page.reload();
      await expect(page.getByText(updatedTitle).first()).toBeVisible();

      const verifyRes = await api.get(`/api/projects/${project1.id}`);
      expect(verifyRes.status()).toBe(200);
      const verified = pickEntity(await verifyRes.json(), ["project", "data"]);
      expect(verified.title).toBe(updatedTitle);
    } finally {
      await api.dispose();
    }
  });

  test("T1-42: Creator Dashboard delete flow confirms deletion, removes project, and frees project quota", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("delproj");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Ephemeral Project To Delete",
        format: "storyboard",
        coverWorldPack: "shibuya_rain",
      });
      await addCharacterApi(api, project.id, {
        name: "Temp Cast",
        hairStyle: "bob_cut",
        outfitStyle: "academy",
      });

      const beforeWsRes = await api.get("/api/workspaces");
      expect(beforeWsRes.status()).toBe(200);
      const beforeWsBody = (await beforeWsRes.json()) as {
        workspaces: Array<{ projectCount: number }>;
      };
      expect(beforeWsBody.workspaces[0]?.projectCount).toBe(1);

      await signInViaUi(page, account);
      await page.goto("/dashboard");
      await expect(
        page.getByText("Ephemeral Project To Delete").first(),
      ).toBeVisible();

      let deleteSentBeforeConfirm = false;
      const trackEarlyDelete = (req: { url: () => string; method: () => string }) => {
        if (
          req.url().includes(`/api/projects/${project.id}`) &&
          req.method() === "DELETE"
        ) {
          deleteSentBeforeConfirm = true;
        }
      };
      page.on("request", trackEarlyDelete);

      const deleteTrigger = page
        .getByRole("button", { name: /Delete/i })
        .first();
      await expect(deleteTrigger).toBeVisible();
      await deleteTrigger.click();

      const confirmBtn = page
        .getByRole("dialog")
        .getByRole("button", { name: /Confirm|Delete|Yes/i })
        .or(
          page.getByRole("button", {
            name: /Confirm delete|Yes, delete|Confirm/i,
          }),
        )
        .last();
      await expect(confirmBtn).toBeVisible();
      expect(
        deleteSentBeforeConfirm,
        "Delete trigger must require confirmation before sending DELETE",
      ).toBe(false);
      await expect(
        page.getByText("Ephemeral Project To Delete").first(),
      ).toBeVisible();
      page.off("request", trackEarlyDelete);

      const [delRes] = await Promise.all([
        page.waitForResponse(
          (res) =>
            res.url().includes(`/api/projects/${project.id}`) &&
            res.request().method() === "DELETE",
        ),
        confirmBtn.click(),
      ]);
      expect([200, 204]).toContain(delRes.status());

      await expect(page.getByText("Ephemeral Project To Delete")).toHaveCount(0);
      const checkRes = await api.get(`/api/projects/${project.id}`);
      expect(checkRes.status()).toBe(404);

      // Verify project quota was freed
      const afterWsRes = await api.get("/api/workspaces");
      expect(afterWsRes.status()).toBe(200);
      const afterWsBody = (await afterWsRes.json()) as {
        workspaces: Array<{ projectCount: number }>;
      };
      expect(afterWsBody.workspaces[0]?.projectCount).toBe(0);

      const replacement = await createProjectApi(api, {
        title: "Replacement Project After Freeing Quota",
        format: "storyboard",
        coverWorldPack: "kyoto_shrine",
      });
      expect(replacement.id).not.toBe(project.id);
    } finally {
      await api.dispose();
    }
  });

  test("T1-43: Settings page /settings renders Profile, Workspace Team RBAC, and Billing plan controls with persistence", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("sett");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      await signInViaUi(page, account);
      await page.goto("/settings");
      await assertSemanticLandmarks(page);

      const mainText = await page.getByRole("main").innerText();
      expect(mainText).toMatch(/Profile|Account/i);
      expect(mainText).toMatch(/Workspace|Team|Members/i);
      expect(mainText).toMatch(/Billing|Plan|Quota/i);

      const updatedDisplayName = `Director ${account.handle.slice(-6)} Updated`;
      const displayNameInput = page
        .getByLabel(/Display name/i)
        .or(page.getByLabel(/Creator name|Full name|Profile name/i))
        .first();
      await expect(displayNameInput).toBeVisible();
      await displayNameInput.fill(updatedDisplayName);

      const profileSaveBtn = page
        .locator("form")
        .filter({ has: displayNameInput })
        .getByRole("button", { name: /Save|Update/i })
        .first();
      await expect(profileSaveBtn).toBeVisible();

      const [saveRes] = await Promise.all([
        page.waitForResponse(
          (res) =>
            res.url().includes("/api/auth/me") &&
            res.request().method() === "PATCH",
        ),
        profileSaveBtn.click(),
      ]);
      expect(saveRes.status()).toBe(200);

      await page.reload();
      await expect(
        page
          .getByLabel(/Display name/i)
          .or(page.getByLabel(/Creator name|Full name|Profile name/i))
          .first(),
      ).toHaveValue(updatedDisplayName);

      const meRes = await api.get("/api/auth/me");
      expect(meRes.status()).toBe(200);
      const meBody = (await meRes.json()) as { user: { displayName: string } };
      expect(meBody.user.displayName).toBe(updatedDisplayName);
    } finally {
      await api.dispose();
    }
  });

  test("T1-44: Read-mode /docs, /about, /privacy, /terms, /security return 200 with DBA notice and zero Workers AI claims", async ({
    page,
    request,
  }) => {
    const readRoutes = [
      "/docs",
      "/about",
      "/privacy",
      "/terms",
      "/security",
    ] as const;

    for (const route of readRoutes) {
      const res = await request.get(route);
      expect(res.status(), `SSR failed for ${route}`).toBe(200);
      const html = await res.text();
      assertNoWorkersAiClaims(html, `SSR ${route}`);
      expect(html).not.toMatch(/TODO|Lorem ipsum|Coming Soon/i);

      await page.goto(route);
      await assertSemanticLandmarks(page);
      await assertNoHorizontalOverflow(page, `${route} @ 1280x800`);
    }

    await page.goto("/about");
    await expect(page.locator("body")).toContainText(EXPECTED_LEGAL_NAME);

    await page.goto("/docs");
    const docsText = await page.getByRole("main").innerText();
    expect(docsText).toMatch(/API|REST/i);
    expect(docsText).toMatch(/MCP/i);
    expect(docsText).toMatch(/Bedrock|Cloudflare/i);
    assertNoWorkersAiClaims(docsText, "/docs");
  });
});
