import {
  addCharacterApi,
  addSceneApi,
  createProjectApi,
  publishProjectApi,
} from "../helpers/api";
import { XSS_PAYLOADS } from "../helpers/constants";
import {
  makeUniqueTestAccount,
  signInViaUi,
  signupViaApi,
} from "../helpers/auth";
import {
  assertNoHorizontalOverflow,
  expect,
  test,
} from "../helpers/fixtures";

test.describe("Tier 2.2 — Studio XSS, IDOR, Enum Validation, AI Quotas & Motion Boundaries", () => {
  test("T2-09: Stored XSS payloads in project, scene, character, and choices never execute in Studio or /s/[slug]", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("xss");
    const api = await playwright.request.newContext({ baseURL });
    const dialogs: string[] = [];

    page.on("dialog", async (dialog) => {
      dialogs.push(dialog.message());
      await dialog.dismiss();
    });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: `XSS Test ${XSS_PAYLOADS[0]}`,
        description: XSS_PAYLOADS[1],
        format: "visual_novel",
        coverWorldPack: "kyoto_shrine",
      });

      const char = await addCharacterApi(api, project.id, {
        name: `Char ${XSS_PAYLOADS[1]}`,
        bio: XSS_PAYLOADS[0],
        hairStyle: "short_spiky",
        outfitStyle: "academy",
      });

      const s1 = await addSceneApi(api, project.id, {
        title: `Scene ${XSS_PAYLOADS[0]}`,
        orderIndex: 0,
        worldPack: "kyoto_shrine",
        speakerCharacterId: char.id,
        speakerName: XSS_PAYLOADS[1],
        narration: XSS_PAYLOADS[0],
        dialogue: `${XSS_PAYLOADS[1]} ${XSS_PAYLOADS[2]}`,
      });

      const choicePatchRes = await api.patch(
        `/api/projects/${project.id}/scenes/${s1.id}`,
        {
          data: {
            choices: [
              { id: "xss_choice", label: XSS_PAYLOADS[1], targetSceneId: s1.id },
            ],
            choicesJson: JSON.stringify([
              { id: "xss_choice", label: XSS_PAYLOADS[1], targetSceneId: s1.id },
            ]),
          },
        },
      );
      expect(choicePatchRes.status()).toBe(200);

      await publishProjectApi(api, project.id, "XSS audit release");

      // Check published viewer
      await page.goto(`/s/${project.slug}`);
      const viewerXssFlag = await page.evaluate(
        () => (window as unknown as { __lyraXss?: unknown }).__lyraXss,
      );
      expect(viewerXssFlag).toBeUndefined();

      // Check Studio editor
      await signInViaUi(page, account);
      await page.goto(`/studio/${project.id}`);
      const studioXssFlag = await page.evaluate(
        () => (window as unknown as { __lyraXss?: unknown }).__lyraXss,
      );
      expect(studioXssFlag).toBeUndefined();
      expect(dialogs).toEqual([]);
    } finally {
      await api.dispose();
    }
  });

  test("T2-10: Cross-tenant IDOR protection blocks User B from reading, mutating, or publishing User A's project", async ({
    playwright,
    baseURL,
  }) => {
    const userA = makeUniqueTestAccount("idora");
    const userB = makeUniqueTestAccount("idorb");
    const apiA = await playwright.request.newContext({ baseURL });
    const apiB = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(apiA, userA);
      await signupViaApi(apiB, userB);

      const projA = await createProjectApi(apiA, {
        title: "Tenant A Secret Project",
        format: "visual_novel",
        coverWorldPack: "shibuya_rain",
      });
      const sceneA = await addSceneApi(apiA, projA.id, {
        title: "Secret Cut",
        orderIndex: 0,
        worldPack: "shibuya_rain",
        dialogue: "Only Tenant A may edit this.",
      });

      const probes = [
        { label: "GET project", res: await apiB.get(`/api/projects/${projA.id}`) },
        {
          label: "PATCH project",
          res: await apiB.patch(`/api/projects/${projA.id}`, {
            data: { title: "Hijacked" },
          }),
        },
        {
          label: "DELETE project",
          res: await apiB.delete(`/api/projects/${projA.id}`),
        },
        {
          label: "POST scene",
          res: await apiB.post(`/api/projects/${projA.id}/scenes`, {
            data: { title: "Injected", worldPack: "kyoto_shrine" },
          }),
        },
        {
          label: "PATCH scene",
          res: await apiB.patch(
            `/api/projects/${projA.id}/scenes/${sceneA.id}`,
            { data: { dialogue: "Tampered" } },
          ),
        },
        {
          label: "POST character",
          res: await apiB.post(`/api/projects/${projA.id}/characters`, {
            data: { name: "Intruder" },
          }),
        },
        {
          label: "POST publish",
          res: await apiB.post("/api/publish", {
            data: { projectId: projA.id },
          }),
        },
      ];

      for (const probe of probes) {
        expect(
          [403, 404],
          `IDOR probe "${probe.label}" must return 403 or 404, got ${probe.res.status()}`,
        ).toContain(probe.res.status());
      }
    } finally {
      await apiA.dispose();
      await apiB.dispose();
    }
  });

  test("T2-11: Invalid Studio enum and schema inputs are strictly rejected with HTTP 400", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("enums");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);

      const badFormat = await api.post("/api/projects", {
        data: { title: "Bad Format", format: "invalid_format" },
      });
      expect(badFormat.status()).toBe(400);

      const emptyTitle = await api.post("/api/projects", {
        data: { title: "   ", format: "visual_novel" },
      });
      expect(emptyTitle.status()).toBe(400);

      const project = await createProjectApi(api, {
        title: "Valid Project For Enum Tests",
        format: "visual_novel",
        coverWorldPack: "kyoto_shrine",
      });

      const badWorldPack = await api.post(`/api/projects/${project.id}/scenes`, {
        data: { title: "Bad World", worldPack: "mars_colony" },
      });
      expect(badWorldPack.status()).toBe(400);

      const badEmotion = await api.post(`/api/projects/${project.id}/scenes`, {
        data: {
          title: "Bad Emotion",
          worldPack: "kyoto_shrine",
          speakerEmotion: "furious_invalid",
        },
      });
      expect(badEmotion.status()).toBe(400);

      const badHair = await api.post(`/api/projects/${project.id}/characters`, {
        data: { name: "Bad Hair", hairStyle: "mohawk_invalid" },
      });
      expect(badHair.status()).toBe(400);

      const badOutfit = await api.post(`/api/projects/${project.id}/characters`, {
        data: { name: "Bad Outfit", outfitStyle: "space_marine_invalid" },
      });
      expect(badOutfit.status()).toBe(400);
    } finally {
      await api.dispose();
    }
  });

  test("T2-12: Free-plan maxProjects=3 quota blocks 4th project creation and AI credit ceiling enforces quota guard", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("quota");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);

      let firstProjectId = "";
      for (let i = 1; i <= 3; i += 1) {
        const created = await createProjectApi(api, {
          title: `Free Slot ${i}`,
          format: "visual_novel",
          coverWorldPack: "kyoto_shrine",
        });
        if (i === 1) {
          firstProjectId = created.id;
        }
      }
      expect(firstProjectId.length).toBeGreaterThan(0);

      const fourthRes = await api.post("/api/projects", {
        data: {
          title: "Blocked 4th Free Project",
          format: "visual_novel",
          coverWorldPack: "kyoto_shrine",
        },
      });
      expect([402, 403]).toContain(fourthRes.status());

      // Verify AI credit usage cannot exceed Free maxAiCredits=30
      let hitCreditLimit = false;
      for (let i = 0; i < 32; i += 1) {
        const genRes = await api.post("/api/generate", {
          data: {
            projectId: firstProjectId,
            kind: "scene",
            prompt: `Credit check iteration ${i}`,
            worldPack: "kyoto_shrine",
          },
        });
        if ([402, 403, 429].includes(genRes.status())) {
          hitCreditLimit = true;
          break;
        }
        expect(genRes.status()).toBe(200);
      }
      expect(hitCreditLimit).toBe(true);
    } finally {
      await api.dispose();
    }
  });

  test("T2-13: Anime Cel Engine handles empty dialogue, missing speakerCharacterId, 500-char narrative & prefers-reduced-motion at 390x844", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("motion");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Reduced Motion Edge Stage",
        format: "visual_novel",
        coverWorldPack: "astral_library",
      });
      await addSceneApi(api, project.id, {
        title: "Silent Library",
        orderIndex: 0,
        worldPack: "astral_library",
        timeOfDay: "night",
        atmosphere: "starlight",
        speakerName: "",
        speakerCharacterId: null,
        narration: "Long chronicle narration. ".repeat(20).trim(),
        dialogue: "",
      });
      await publishProjectApi(api, project.id, "Edge stage v1");

      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/s/${project.slug}`);

      await expect(page.locator("svg").first()).toBeVisible();
      await assertNoHorizontalOverflow(page, "reduced-motion /s/[slug] @ 390x844");
    } finally {
      await api.dispose();
    }
  });

  test("T2-14: Non-existent project/scene/character IDs return clean 404 without 500", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("notfound");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Valid Host Project",
        format: "visual_novel",
        coverWorldPack: "sakura_rail",
      });

      const missingProj = await api.get("/api/projects/prj_does_not_exist_999");
      expect(missingProj.status()).toBe(404);

      const missingScene = await api.patch(
        `/api/projects/${project.id}/scenes/scn_does_not_exist_999`,
        { data: { dialogue: "Ghost" } },
      );
      expect(missingScene.status()).toBe(404);

      const missingChar = await api.delete(
        `/api/projects/${project.id}/characters/chr_does_not_exist_999`,
      );
      expect(missingChar.status()).toBe(404);
    } finally {
      await api.dispose();
    }
  });
});
