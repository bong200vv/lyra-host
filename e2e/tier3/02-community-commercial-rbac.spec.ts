import {
  addCharacterApi,
  addSceneApi,
  createProjectApi,
  pickEntity,
  pickList,
  publishProjectApi,
  switchPlanApi,
} from "../helpers/api";
import { makeUniqueTestAccount, signupViaApi } from "../helpers/auth";
import { expect, test } from "../helpers/fixtures";

test.describe("Tier 3.2 — Explore/Fork Community, Plan Upgrade/Downgrade & Workspace RBAC Integration", () => {
  test("T3-04: Creator A publishes -> Creator B forks -> modifies -> republishes -> appears on /explore & /@B while A untouched", async ({
    playwright,
    baseURL,
  }) => {
    const creatorA = makeUniqueTestAccount("fsrc");
    const creatorB = makeUniqueTestAccount("fremx");
    const apiA = await playwright.request.newContext({ baseURL });
    const apiB = await playwright.request.newContext({ baseURL });
    const anon = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(apiA, creatorA);
      await signupViaApi(apiB, creatorB);

      const original = await createProjectApi(apiA, {
        title: "Original Kyoto Overture",
        format: "visual_novel",
        allowFork: true,
        coverWorldPack: "kyoto_shrine",
      });
      await addCharacterApi(apiA, original.id, {
        name: "Kazuha",
        hairStyle: "long_flowing",
        outfitStyle: "shrine",
      });
      await addSceneApi(apiA, original.id, {
        title: "Original Scene 1",
        orderIndex: 0,
        worldPack: "kyoto_shrine",
        dialogue: "ORIGINAL_CANON_DIALOGUE_UNMODIFIED",
      });
      await publishProjectApi(apiA, original.id, "Original v1");

      // Creator B forks original
      const forkRes = await apiB.post(`/api/projects/${original.id}/fork`);
      expect([200, 201]).toContain(forkRes.status());
      const forked = pickEntity(await forkRes.json(), ["project", "data"]);
      const forkedId = String(forked.id ?? "");
      const forkedSlug = String(forked.slug ?? "");
      expect(forked.forkedFromProjectId).toBe(original.id);

      // Creator B modifies title & first scene dialogue, then publishes
      const remixTitleRes = await apiB.patch(`/api/projects/${forkedId}`, {
        data: { title: "Remix Kyoto Neon Edition", visibility: "public" },
      });
      expect(remixTitleRes.status()).toBe(200);

      const forkedDetailRes = await apiB.get(`/api/projects/${forkedId}`);
      expect(forkedDetailRes.status()).toBe(200);
      const forkedScenes = pickList(await forkedDetailRes.json(), ["scenes"]);
      expect(forkedScenes.length).toBeGreaterThanOrEqual(1);

      const remixSceneRes = await apiB.patch(
        `/api/projects/${forkedId}/scenes/${String(forkedScenes[0]?.id)}`,
        { data: { dialogue: "REMIXED_FAN_DIALOGUE_EDITION" } },
      );
      expect(remixSceneRes.status()).toBe(200);
      await publishProjectApi(apiB, forkedId, "Remix v1");

      // Verify B's remix is live, on /explore, and on /@B, while A is completely untouched
      const remixViewRes = await anon.get(`/s/${forkedSlug}`);
      expect(remixViewRes.status()).toBe(200);
      expect(await remixViewRes.text()).toContain("REMIXED_FAN_DIALOGUE_EDITION");

      const exploreRes = await anon.get("/explore");
      expect(exploreRes.status()).toBe(200);
      expect(await exploreRes.text()).toContain("Remix Kyoto Neon Edition");

      const profileBRes = await anon.get(`/@${creatorB.handle}`);
      expect(profileBRes.status()).toBe(200);
      expect(await profileBRes.text()).toContain("Remix Kyoto Neon Edition");

      const originalViewRes = await anon.get(`/s/${original.slug}`);
      expect(originalViewRes.status()).toBe(200);
      const originalView = await originalViewRes.text();
      expect(originalView).toContain("ORIGINAL_CANON_DIALOGUE_UNMODIFIED");
      expect(originalView).not.toContain("REMIXED_FAN_DIALOGUE_EDITION");
    } finally {
      await apiA.dispose();
      await apiB.dispose();
      await anon.dispose();
    }
  });

  test("T3-05: Plan upgrade/downgrade toggles viewer platform badge, custom domain entitlement, and private visibility", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("t3plan");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Commercial Tier Transition",
        format: "visual_novel",
        coverWorldPack: "coastal_hilltown",
      });
      await addSceneApi(api, project.id, {
        title: "Harbor",
        orderIndex: 0,
        worldPack: "coastal_hilltown",
        dialogue: "Testing badge and feature toggles across plans.",
      });
      await publishProjectApi(api, project.id, "Free launch");

      // On Free: badge visible, custom domain & private blocked
      await page.goto(`/s/${project.slug}`);
      await expect(page.getByText(/Hosted on lyra\.host/i)).toBeVisible();
      expect(
        [402, 403],
      ).toContain(
        (
          await api.post("/api/domains", {
            data: { projectId: project.id, hostname: `t3-${account.handle.slice(-6)}.example` },
          })
        ).status(),
      );
      expect(
        [402, 403],
      ).toContain(
        (
          await api.patch(`/api/projects/${project.id}`, {
            data: { visibility: "private" },
          })
        ).status(),
      );

      // Upgrade to Creator: badge removed, custom domain & private succeed
      await switchPlanApi(api, "creator");
      await page.goto(`/s/${project.slug}`);
      await expect(page.getByText(/Hosted on lyra\.host/i)).toHaveCount(0);

      const domRes = await api.post("/api/domains", {
        data: {
          projectId: project.id,
          hostname: `creator-${account.handle.slice(-6)}.studio.example`,
        },
      });
      expect(domRes.status()).toBe(201);

      const privOk = await api.patch(`/api/projects/${project.id}`, {
        data: { visibility: "private" },
      });
      expect(privOk.status()).toBe(200);

      // Restore public so viewer badge check runs anonymously after downgrade
      const restorePublicRes = await api.patch(`/api/projects/${project.id}`, {
        data: { visibility: "public" },
      });
      expect(restorePublicRes.status()).toBe(200);

      // Downgrade back to Free: badge returns & new custom domain blocked
      await switchPlanApi(api, "free");
      await page.goto(`/s/${project.slug}`);
      await expect(page.getByText(/Hosted on lyra\.host/i)).toBeVisible();

      const domBlockedAgain = await api.post("/api/domains", {
        data: {
          projectId: project.id,
          hostname: `blocked-${account.handle.slice(-6)}.studio.example`,
        },
      });
      expect([402, 403]).toContain(domBlockedAgain.status());
    } finally {
      await api.dispose();
    }
  });

  test("T3-06: Workspace invite -> pending auto-link -> viewer blocked -> promoted editor edits & publishes -> removal revokes access", async ({
    playwright,
    baseURL,
  }) => {
    const owner = makeUniqueTestAccount("t3own");
    const collab = makeUniqueTestAccount("t3col");
    const ownerApi = await playwright.request.newContext({ baseURL });
    const collabApi = await playwright.request.newContext({ baseURL });

    try {
      const ownerSession = await signupViaApi(ownerApi, owner);
      await switchPlanApi(ownerApi, "studio");
      const wsId = ownerSession.workspace.id;

      const project = await createProjectApi(ownerApi, {
        title: "Team RBAC Studio Project",
        format: "storyboard",
        coverWorldPack: "shibuya_rain",
      });
      const scene = await addSceneApi(ownerApi, project.id, {
        title: "Cut 1",
        orderIndex: 0,
        worldPack: "shibuya_rain",
        dialogue: "Owner original cut.",
      });

      // Invite pending email as viewer
      const invRes = await ownerApi.post(`/api/workspaces/${wsId}/members`, {
        data: { email: collab.email, role: "viewer" },
      });
      expect(invRes.status()).toBe(201);
      const memberId = ((await invRes.json()) as { member: { id: string } }).member.id;

      // Collaborator signs up and auto-links
      await signupViaApi(collabApi, collab);

      // Viewer can read project, CANNOT edit scene or publish
      const viewerGet = await collabApi.get(`/api/projects/${project.id}`);
      expect(viewerGet.status()).toBe(200);

      const viewerEdit = await collabApi.patch(
        `/api/projects/${project.id}/scenes/${scene.id}`,
        { data: { dialogue: "Viewer should fail" } },
      );
      expect(viewerEdit.status()).toBe(403);

      const viewerPub = await collabApi.post("/api/publish", {
        data: { projectId: project.id },
      });
      expect(viewerPub.status()).toBe(403);

      // Promote collaborator to editor -> edit and publish succeed
      const promoteRes = await ownerApi.patch(
        `/api/workspaces/${wsId}/members/${memberId}`,
        { data: { role: "editor" } },
      );
      expect(promoteRes.status()).toBe(200);

      const editorEdit = await collabApi.patch(
        `/api/projects/${project.id}/scenes/${scene.id}`,
        { data: { dialogue: "COLLABORATOR_EDITOR_CUT_LIVE" } },
      );
      expect(editorEdit.status()).toBe(200);

      const editorPub = await publishProjectApi(
        collabApi,
        project.id,
        "Editor co-authored release",
      );
      expect(editorPub.versionNumber).toBe(1);

      // Remove collaborator -> immediate access revocation
      const removeRes = await ownerApi.delete(
        `/api/workspaces/${wsId}/members/${memberId}`,
      );
      expect(removeRes.status()).toBe(200);

      const revokedGet = await collabApi.get(`/api/projects/${project.id}`);
      expect([403, 404]).toContain(revokedGet.status());
    } finally {
      await ownerApi.dispose();
      await collabApi.dispose();
    }
  });
});
