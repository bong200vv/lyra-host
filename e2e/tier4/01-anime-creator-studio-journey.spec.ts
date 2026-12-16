import {
  addCharacterApi,
  addSceneApi,
  createProjectApi,
  extractAnalyticsReactions,
  extractAnalyticsViews,
  publishProjectApi,
  rollbackProjectApi,
} from "../helpers/api";
import { makeUniqueTestAccount, signUpViaUi } from "../helpers/auth";
import {
  assertNoHorizontalOverflow,
  assertSemanticLandmarks,
  createGuardedContext,
  expect,
  test,
} from "../helpers/fixtures";

test.describe("Tier 4 — Scenario 1: Anime Visual Novel Creator Studio Journey", () => {
  test("T4-01: Full creator workflow from browser signup through multi-scene studio, AI assist, v1 publish, anonymous playback & reaction, v2 edit, and 1-click rollback", async ({
    page,
    browser,
    baseURL,
  }) => {
    if (!baseURL) {
      throw new Error("baseURL is required");
    }
    const creator = makeUniqueTestAccount("vncreator");

    // 1. Browser signup
    await signUpViaUi(page, creator);
    await page.goto("/dashboard");
    await assertSemanticLandmarks(page);
    await assertNoHorizontalOverflow(page, "T4-01 /dashboard @ 1280x800");

    // 2. Create visual_novel project + 2 characters + 3 branching scenes across 3 world packs
    const api = page.context().request;
    const project = await createProjectApi(api, {
      title: "Twilight Bells of Kyoto",
      tagline: "An interactive anime visual novel of lanterns and rails.",
      format: "visual_novel",
      genre: "Supernatural Drama",
      tags: ["kyoto", "visual-novel", "cel"],
      coverWorldPack: "kyoto_shrine",
      coverAccent: "#c50516",
    });

    const haruka = await addCharacterApi(api, project.id, {
      name: "Haruka Minami",
      epithet: "Keeper of the Vermilion Bell",
      japaneseName: "南 遥",
      role: "Protagonist",
      bio: "Guards the hilltop shrine above Higashiyama.",
      hairStyle: "long_flowing",
      hairColor: "#1d273b",
      eyeColor: "#c50516",
      accentColor: "#c50516",
      outfitStyle: "shrine",
      defaultEmotion: "calm",
      stats: [
        { label: "Resolve", value: 92 },
        { label: "Insight", value: 87 },
      ],
    });

    const kenji = await addCharacterApi(api, project.id, {
      name: "Kenji Tachibana",
      epithet: "Midnight Rain Photographer",
      japaneseName: "橘 健二",
      role: "Deuteragonist",
      bio: "Captures ghostly light reflections across Shibuya.",
      hairStyle: "short_spiky",
      hairColor: "#263248",
      eyeColor: "#1d4ed8",
      accentColor: "#1d4ed8",
      outfitStyle: "streetwear",
      defaultEmotion: "determined",
      stats: [
        { label: "Speed", value: 89 },
        { label: "Focus", value: 95 },
      ],
    });

    const s1 = await addSceneApi(api, project.id, {
      title: "Act I: Vermilion Steps",
      orderIndex: 0,
      worldPack: "kyoto_shrine",
      timeOfDay: "dusk",
      atmosphere: "sakura",
      speakerName: haruka.raw.name as string,
      speakerCharacterId: haruka.id,
      speakerEmotion: "calm",
      speakerPosition: "left",
      narration: "Petals cross the shrine archway as evening rain approaches.",
      dialogue: "T4_V1_SHRINE_OATH_OPENING",
    });

    const s2 = await addSceneApi(api, project.id, {
      title: "Act II-A: Rain Over Shibuya",
      orderIndex: 1,
      worldPack: "shibuya_rain",
      timeOfDay: "night",
      atmosphere: "rain",
      speakerName: kenji.raw.name as string,
      speakerCharacterId: kenji.id,
      speakerEmotion: "determined",
      speakerPosition: "right",
      dialogue: "T4_BRANCH_SHIBUYA_RAIN_REACHED",
    });

    const s3 = await addSceneApi(api, project.id, {
      title: "Act II-B: Last Sakura Express",
      orderIndex: 2,
      worldPack: "sakura_rail",
      timeOfDay: "dawn",
      atmosphere: "sakura",
      speakerName: haruka.raw.name as string,
      speakerCharacterId: haruka.id,
      speakerEmotion: "smiling",
      speakerPosition: "center",
      dialogue: "T4_BRANCH_SAKURA_RAIL_REACHED",
    });

    const choicesPatchRes = await api.patch(
      `/api/projects/${project.id}/scenes/${s1.id}`,
      {
        data: {
          choices: [
            { id: "go_shibuya", label: "Follow Kenji into Shibuya", targetSceneId: s2.id },
            { id: "take_rail", label: "Catch the Sakura Express", targetSceneId: s3.id },
          ],
          choicesJson: JSON.stringify([
            { id: "go_shibuya", label: "Follow Kenji into Shibuya", targetSceneId: s2.id },
            { id: "take_rail", label: "Catch the Sakura Express", targetSceneId: s3.id },
          ]),
        },
      },
    );
    expect(choicesPatchRes.status()).toBe(200);

    // 3. Zero-key built-in AI assist
    const aiRes = await api.post("/api/generate", {
      data: {
        projectId: project.id,
        kind: "scene",
        prompt: "Expand the twilight oath beneath Kyoto shrine lanterns.",
        worldPack: "kyoto_shrine",
      },
    });
    expect(aiRes.status()).toBe(200);

    // 4. Open Studio composer & preview in Play Mode
    await page.goto(`/studio/${project.id}`);
    await expect(page.getByText("Twilight Bells of Kyoto").first()).toBeVisible();
    await expect(page.locator("svg").first()).toBeVisible();

    const playToggle = page.getByRole("button", { name: /Play Mode|Preview|Play/i }).first();
    await playToggle.click();
    await page.getByRole("button", { name: /Follow Kenji into Shibuya/i }).click();
    await expect(page.getByText("T4_BRANCH_SHIBUYA_RAIN_REACHED")).toBeVisible();

    // 5. Publish v1
    const v1 = await publishProjectApi(api, project.id, "Festival premiere v1");
    expect(v1.versionNumber).toBe(1);

    // 6. Anonymous browser opens /s/<slug>, plays branch choice, inspects cast, submits reaction
    const guardedAnon = await createGuardedContext(browser, baseURL, {
      label: "T4-01 anonPage",
      viewport: { width: 1280, height: 800 },
    });
    try {
      await guardedAnon.page.goto(`/s/${project.slug}`);
      await expect(
        guardedAnon.page.getByText("T4_V1_SHRINE_OATH_OPENING"),
      ).toBeVisible();
      await guardedAnon.page
        .getByRole("button", { name: /Catch the Sakura Express/i })
        .click();
      await expect(
        guardedAnon.page.getByText("T4_BRANCH_SAKURA_RAIL_REACHED"),
      ).toBeVisible();

      const reactRes = await guardedAnon.context.request.post(
        "/api/publish/reactions",
        {
          data: {
            projectId: project.id,
            slug: project.slug,
            kind: "applause",
            comment: "Stunning cel palette!",
          },
        },
      );
      expect([200, 201]).toContain(reactRes.status());
    } finally {
      await guardedAnon.closeAndAssertClean();
    }

    // 7. Creator edits Scene 1 & publishes v2 -> verify live v2 -> rollback to v1 -> verify v1 restored
    const v2PatchRes = await api.patch(
      `/api/projects/${project.id}/scenes/${s1.id}`,
      {
        data: { dialogue: "T4_V2_REVISED_DIRECTOR_CUT" },
      },
    );
    expect(v2PatchRes.status()).toBe(200);
    const v2 = await publishProjectApi(api, project.id, "Director cut v2");
    expect(v2.versionNumber).toBe(2);

    await page.goto(`/s/${project.slug}`);
    await expect(page.getByText("T4_V2_REVISED_DIRECTOR_CUT")).toBeVisible();

    await rollbackProjectApi(api, project.id, v1.releaseId);
    await page.goto(`/s/${project.slug}`);
    await expect(page.getByText("T4_V1_SHRINE_OATH_OPENING")).toBeVisible();

    // 8. Verify analytics recorded views/reactions & dashboard renders project cleanly
    let recordedViews = 0;
    let recordedReactions = 0;
    await expect
      .poll(
        async () => {
          const analyticsRes = await api.get(
            `/api/analytics?projectId=${project.id}`,
          );
          expect(analyticsRes.status()).toBe(200);
          const body = (await analyticsRes.json()) as unknown;
          recordedViews = extractAnalyticsViews(body);
          recordedReactions = extractAnalyticsReactions(body);
          return recordedViews >= 1 && recordedReactions >= 1;
        },
        {
          timeout: 10_000,
          message:
            "Expected /api/analytics to report numeric views >= 1 AND reactions >= 1",
        },
      )
      .toBe(true);
    expect(recordedViews).toBeGreaterThanOrEqual(1);
    expect(recordedReactions).toBeGreaterThanOrEqual(1);

    await page.goto("/dashboard");
    await expect(page.getByText("Twilight Bells of Kyoto").first()).toBeVisible();
  });
});
