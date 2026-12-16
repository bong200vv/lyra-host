import {
  addCharacterApi,
  addSceneApi,
  createProjectApi,
  extractAnalyticsViews,
  pickList,
  publishProjectApi,
  rollbackProjectApi,
} from "../helpers/api";
import { makeUniqueTestAccount, signupViaApi } from "../helpers/auth";
import { expect, test } from "../helpers/fixtures";

test.describe("Tier 3.1 — Creator Authoring, Publish, Storage, Analytics, Visibility & Rollback Integration", () => {
  test("T3-01: Signup -> Studio + AI Assist -> Publish v1 -> Anonymous Play + Analytics -> Publish v2 -> Rollback v1", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("t3flow");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "T3 Shrine Story",
        format: "visual_novel",
        coverWorldPack: "kyoto_shrine",
      });

      const hero = await addCharacterApi(api, project.id, {
        name: "Aoi",
        epithet: "Lantern Walker",
        hairStyle: "bob_cut",
        outfitStyle: "shrine",
        defaultEmotion: "calm",
      });

      const s1 = await addSceneApi(api, project.id, {
        title: "Torii Path",
        orderIndex: 0,
        worldPack: "kyoto_shrine",
        timeOfDay: "dusk",
        atmosphere: "sakura",
        speakerName: "Aoi",
        speakerCharacterId: hero.id,
        dialogue: "T3_RELEASE_V1_OPENING_LINE",
      });

      const s2 = await addSceneApi(api, project.id, {
        title: "Moonlight Bell",
        orderIndex: 1,
        worldPack: "kyoto_shrine",
        timeOfDay: "night",
        atmosphere: "starlight",
        speakerName: "Aoi",
        speakerCharacterId: hero.id,
        dialogue: "T3_BRANCH_CHOICE_REACHED",
      });

      const choicesRes = await api.patch(
        `/api/projects/${project.id}/scenes/${s1.id}`,
        {
          data: {
            choices: [
              { id: "ring_bell", label: "Ring the moonlight bell", targetSceneId: s2.id },
            ],
            choicesJson: JSON.stringify([
              { id: "ring_bell", label: "Ring the moonlight bell", targetSceneId: s2.id },
            ]),
          },
        },
      );
      expect(choicesRes.status()).toBe(200);

      // Built-in zero-key AI assist
      const genRes = await api.post("/api/generate", {
        data: {
          projectId: project.id,
          kind: "dialogue",
          prompt: "Poetic twilight shrine oath",
          worldPack: "kyoto_shrine",
        },
      });
      expect(genRes.status()).toBe(200);

      // Publish v1
      const v1 = await publishProjectApi(api, project.id, "T3 v1");
      expect(v1.versionNumber).toBe(1);

      // Anonymous viewer plays v1 and clicks branch choice
      await page.goto(`/s/${project.slug}`);
      await expect(page.getByText("T3_RELEASE_V1_OPENING_LINE")).toBeVisible();
      await page.getByRole("button", { name: /Ring the moonlight bell/i }).click();
      await expect(page.getByText("T3_BRANCH_CHOICE_REACHED")).toBeVisible();

      // Verify analytics recorded pageview/scene/choice traffic
      await expect
        .poll(
          async () => {
            const statsRes = await api.get(
              `/api/analytics?projectId=${project.id}`,
            );
            expect(statsRes.status()).toBe(200);
            return extractAnalyticsViews(await statsRes.json());
          },
          {
            timeout: 10_000,
            message:
              "Expected analytics numeric views >= 1 after anonymous playback",
          },
        )
        .toBeGreaterThanOrEqual(1);

      // Edit Scene 1 & publish v2
      const v2EditRes = await api.patch(
        `/api/projects/${project.id}/scenes/${s1.id}`,
        {
          data: { dialogue: "T3_RELEASE_V2_REVISED_LINE" },
        },
      );
      expect(v2EditRes.status()).toBe(200);
      const v2 = await publishProjectApi(api, project.id, "T3 v2");
      expect(v2.versionNumber).toBe(2);

      await page.goto(`/s/${project.slug}`);
      await expect(page.getByText("T3_RELEASE_V2_REVISED_LINE")).toBeVisible();

      // Rollback to v1 and verify immediate restoration
      await rollbackProjectApi(api, project.id, v1.releaseId);
      await page.goto(`/s/${project.slug}`);
      await expect(page.getByText("T3_RELEASE_V1_OPENING_LINE")).toBeVisible();
    } finally {
      await api.dispose();
    }
  });

  test("T3-02: Storage Adapter + Release Asset Hash + Deploy Logs + Quota Accounting across v1 -> v2", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("t3stor");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Storage Integrity Chronicle",
        format: "world_atlas",
        coverWorldPack: "skyship_observatory",
      });
      await addSceneApi(api, project.id, {
        title: "Deck One",
        orderIndex: 0,
        worldPack: "skyship_observatory",
        dialogue: "Initial snapshot bytes.",
      });

      const v1 = await publishProjectApi(api, project.id, "Initial v1");
      expect(v1.assetHash).toMatch(/^[a-f0-9]{64}$/);
      expect(v1.sizeBytes).toBeGreaterThan(0);
      expect(v1.logs.length).toBeGreaterThan(0);

      const wsRes = await api.get("/api/workspaces");
      expect(wsRes.status()).toBe(200);
      const wsAfterV1 = (await wsRes.json()) as {
        workspaces: Array<{ storageBytesUsed: number }>;
      };
      const bytesAfterV1 = wsAfterV1.workspaces[0]?.storageBytesUsed ?? 0;
      expect(bytesAfterV1).toBeGreaterThan(0);

      await addSceneApi(api, project.id, {
        title: "Deck Two Expansion",
        orderIndex: 1,
        worldPack: "astral_library",
        dialogue: "Expanded atlas content changing SHA-256 digest.",
      });
      const v2 = await publishProjectApi(api, project.id, "Expanded v2");
      expect(v2.versionNumber).toBe(2);
      expect(v2.assetHash).toMatch(/^[a-f0-9]{64}$/);
      expect(v2.assetHash).not.toBe(v1.assetHash);
      expect(v2.sizeBytes).toBeGreaterThan(v1.sizeBytes);
      expect(v2.logs.length).toBeGreaterThan(0);

      const relRes = await api.get(`/api/publish?projectId=${project.id}`);
      expect(relRes.status()).toBe(200);
      const relJson = (await relRes.json()) as Record<string, unknown>;
      const releases = pickList(relJson, ["releases", "items", "data"]);
      const rowV1 = releases.find((r) => r.id === v1.releaseId);
      const rowV2 = releases.find((r) => r.id === v2.releaseId);
      expect(rowV1?.status).toBe("superseded");
      expect(rowV2?.status).toBe("live");
    } finally {
      await api.dispose();
    }
  });

  test("T3-03: Visibility flip public -> unlisted syncs /explore & /sitemap.xml immediately, and deletion frees quota", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("t3vis");
    const api = await playwright.request.newContext({ baseURL });
    const anon = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Explore Visibility Sync Showcase",
        format: "visual_novel",
        visibility: "public",
        coverWorldPack: "sakura_rail",
      });
      await addSceneApi(api, project.id, {
        title: "Station Scene",
        orderIndex: 0,
        worldPack: "sakura_rail",
        dialogue: "Public then unlisted then deleted.",
      });
      await publishProjectApi(api, project.id, "Public v1");

      // Present in /explore and /sitemap.xml
      const exploreBefore = await anon.get("/explore");
      expect(exploreBefore.status()).toBe(200);
      expect(await exploreBefore.text()).toContain(project.slug);
      const sitemapBefore = await anon.get("/sitemap.xml");
      expect(sitemapBefore.status()).toBe(200);
      expect(await sitemapBefore.text()).toContain(project.slug);

      // Flip to unlisted
      const flipRes = await api.patch(`/api/projects/${project.id}`, {
        data: { visibility: "unlisted" },
      });
      expect(flipRes.status()).toBe(200);

      // Immediately absent from /explore & /sitemap.xml, while /s/<slug> serves 200 with noindex
      const exploreAfter = await anon.get("/explore");
      expect(exploreAfter.status()).toBe(200);
      expect(await exploreAfter.text()).not.toContain(project.slug);
      const sitemapAfter = await anon.get("/sitemap.xml");
      expect(sitemapAfter.status()).toBe(200);
      expect(await sitemapAfter.text()).not.toContain(project.slug);
      const unlistedView = await anon.get(`/s/${project.slug}`);
      expect(unlistedView.status()).toBe(200);
      const unlistedHtml = await unlistedView.text();
      const hasNoindex =
        /<meta[^>]+name=["']robots["'][^>]+content=["'][^"']*noindex/i.test(
          unlistedHtml,
        ) ||
        (unlistedView.headers()["x-robots-tag"] ?? "")
          .toLowerCase()
          .includes("noindex");
      expect(hasNoindex).toBe(true);

      // Delete project -> /s/<slug> returns 404 and quota re-opens
      const delRes = await api.delete(`/api/projects/${project.id}`);
      expect([200, 204]).toContain(delRes.status());
      const afterDelView = await anon.get(`/s/${project.slug}`);
      expect(afterDelView.status()).toBe(404);

      // Can still create 3 fresh projects on Free plan
      for (let i = 1; i <= 3; i += 1) {
        await createProjectApi(api, {
          title: `Recovered Quota Project ${i}`,
          format: "visual_novel",
          coverWorldPack: "kyoto_shrine",
        });
      }
    } finally {
      await api.dispose();
      await anon.dispose();
    }
  });
});
