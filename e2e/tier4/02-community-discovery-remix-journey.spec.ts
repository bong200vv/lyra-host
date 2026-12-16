import {
  pickEntity,
  pickList,
  publishProjectApi,
} from "../helpers/api";
import { DEMO_ACCOUNTS, SEEDED_SHOWCASES } from "../helpers/constants";
import { makeUniqueTestAccount, signUpViaUi } from "../helpers/auth";
import {
  assertSemanticLandmarks,
  expect,
  test,
} from "../helpers/fixtures";

test.describe("Tier 4 — Scenario 2: Community Discovery & Fan Remix Journey", () => {
  test("T4-02: Anonymous visitor plays landing hero -> filters /explore -> inspects /@akira -> signs up -> forks -> customizes & publishes remix while original stays intact", async ({
    page,
  }) => {
    const seeded = SEEDED_SHOWCASES[0]; // Vermilion Torii Oath
    const ORIGINAL_CANON_DIALOGUE =
      "The seventh cedar seal split right at sundown. If we do not bind it tonight, the upper trail vanishes from memory.";

    // 1. Anonymous visitor plays live interactive landing page hero stage
    await page.goto("/");
    await assertSemanticLandmarks(page);
    const heroMain = page.getByRole("main");
    await expect(heroMain.locator("svg").first()).toBeVisible();

    const interactiveHeroBtns = heroMain
      .locator(
        'button:not([disabled]):not([aria-pressed="true"]):not([aria-selected="true"]):not([aria-current])',
      )
      .filter({
        hasNotText:
          /Sign in|Sign up|Get started|Log in|Start free|Close|Dismiss|Copy/i,
      });
    expect(
      await interactiveHeroBtns.count(),
      "Expected at least one interactive choice/advance button in the landing hero demo",
    ).toBeGreaterThanOrEqual(1);

    const heroTextBefore = await heroMain.innerText();
    await expect(interactiveHeroBtns.first()).toBeVisible();
    await interactiveHeroBtns.first().click();
    await expect(page).toHaveURL(/\/(\?.*)?$/);
    await expect
      .poll(async () => (await heroMain.innerText()) !== heroTextBefore, {
        timeout: 5_000,
        message:
          "Expected clicking landing hero demo choice/advance button to transition visible stage text",
      })
      .toBe(true);
    await expect(heroMain.locator("svg").first()).toBeVisible();

    // 2. Browse & filter /explore by search query and format
    await page.goto("/explore");
    await assertSemanticLandmarks(page);
    await expect(page.getByText(seeded.title).first()).toBeVisible();
    await expect(page.getByText("Shibuya Rain Requiem").first()).toBeVisible();

    const searchInput = page
      .getByRole("searchbox")
      .or(page.getByPlaceholder(/search/i))
      .or(page.getByLabel(/search/i))
      .first();
    await expect(searchInput).toBeVisible();
    await searchInput.fill("Vermilion Torii");
    await searchInput.press("Enter");
    await expect(page.getByText(seeded.title).first()).toBeVisible();
    await expect(page.getByText("Shibuya Rain Requiem")).toHaveCount(0);

    await searchInput.fill("");
    await searchInput.press("Enter");
    await expect(page.getByText("Shibuya Rain Requiem").first()).toBeVisible();

    const formatSelect = page.getByLabel(/format/i).first();
    const isSelectControl =
      (await formatSelect.count()) > 0 &&
      (await formatSelect.evaluate((el) => el.tagName === "SELECT"));
    if (isSelectControl) {
      await formatSelect.selectOption("storyboard");
    } else {
      const formatControl = page
        .getByRole("button", { name: /Storyboard/i })
        .or(page.getByRole("link", { name: /Storyboard/i }))
        .or(page.getByRole("tab", { name: /Storyboard/i }))
        .first();
      await expect(formatControl).toBeVisible();
      await formatControl.click();
    }
    await expect(page.getByText("Shibuya Rain Requiem").first()).toBeVisible();
    await expect(page.getByText(seeded.title)).toHaveCount(0);

    // 3. Visit creator profile /@akira (zero email leak)
    await page.goto("/@akira");
    await assertSemanticLandmarks(page);
    await expect(page.getByText("Akira Takahashi").first()).toBeVisible();
    expect(await page.content()).not.toContain(DEMO_ACCOUNTS.akira.email);

    // 4. Open showcase /s/<slug>, confirm canon Scene 1 dialogue, and react
    await page.goto(`/s/${seeded.slug}`);
    await expect(page.getByText(seeded.title).first()).toBeVisible();
    await expect(page.getByText(ORIGINAL_CANON_DIALOGUE)).toBeVisible();

    const reactRes = await page.context().request.post("/api/publish/reactions", {
      data: {
        projectId: seeded.id,
        slug: seeded.slug,
        kind: "spark",
        comment: "Inspiring composition!",
      },
    });
    expect([200, 201]).toContain(reactRes.status());

    // 5. Sign up as new fan creator
    const fan = makeUniqueTestAccount("fanrmx");
    await signUpViaUi(page, fan);

    // 6. 1-click Fork/Remix of Vermilion Torii Oath
    const api = page.context().request;
    const forkRes = await api.post(`/api/projects/${seeded.id}/fork`);
    expect([200, 201]).toContain(forkRes.status());
    const forked = pickEntity(await forkRes.json(), ["project", "data"]);
    const forkedId = String(forked.id ?? "");
    const forkedSlug = String(forked.slug ?? "");
    expect(forked.forkedFromProjectId).toBe(seeded.id);

    // 7. Customize remix title & first scene in Studio, then publish
    const remixTitle = `Vermilion Remix by ${fan.handle}`;
    const remixMetaRes = await api.patch(`/api/projects/${forkedId}`, {
      data: { title: remixTitle, visibility: "public" },
    });
    expect(remixMetaRes.status()).toBe(200);

    const detailRes = await api.get(`/api/projects/${forkedId}`);
    expect(detailRes.status()).toBe(200);
    const scenes = pickList(await detailRes.json(), ["scenes"]);
    expect(scenes.length).toBeGreaterThanOrEqual(1);
    const remixSceneRes = await api.patch(
      `/api/projects/${forkedId}/scenes/${String(scenes[0]?.id)}`,
      {
        data: {
          speakerEmotion: "surprised",
          dialogue: "T4_FAN_REMIX_CUSTOM_DIALOGUE",
        },
      },
    );
    expect(remixSceneRes.status()).toBe(200);

    await page.goto(`/studio/${forkedId}`);
    await expect(page.getByText(remixTitle).first()).toBeVisible();

    await publishProjectApi(api, forkedId, "Fan remix launch");

    // 8. Verify remix live at /s/<new-slug>, on /explore, and on /@<fan-handle>, while original canon stays intact
    await page.goto(`/s/${forkedSlug}`);
    await expect(page.getByText("T4_FAN_REMIX_CUSTOM_DIALOGUE")).toBeVisible();

    await page.goto("/explore");
    await expect(page.getByText(remixTitle).first()).toBeVisible();

    await page.goto(`/@${fan.handle}`);
    await expect(page.getByText(remixTitle).first()).toBeVisible();

    await page.goto(`/s/${seeded.slug}`);
    await expect(page.getByText(ORIGINAL_CANON_DIALOGUE)).toBeVisible();
    const originalTextAfter = await page.locator("main").innerText();
    expect(originalTextAfter).toContain(ORIGINAL_CANON_DIALOGUE);
    expect(originalTextAfter).not.toContain("T4_FAN_REMIX_CUSTOM_DIALOGUE");
  });
});
