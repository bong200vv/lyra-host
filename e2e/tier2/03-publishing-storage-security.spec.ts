import {
  addSceneApi,
  createProjectApi,
  pickList,
  publishProjectApi,
} from "../helpers/api";
import { makeUniqueTestAccount, signupViaApi } from "../helpers/auth";
import { expect, test } from "../helpers/fixtures";

test.describe("Tier 2.3 — Storage Security, Publish Concurrency, Rollback Guards & Framing", () => {
  test("T2-15: Path-traversal payloads in slugs and asset parameters are strictly rejected without exposing host files", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("trav");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);

      const traversalSlugs = [
        "../etc/passwd",
        "..\\..\\secret",
        "%2e%2e%2fetc%2fpasswd",
        "valid\u0000evil",
      ];

      for (const badSlug of traversalSlugs) {
        const createRes = await api.post("/api/projects", {
          data: { title: "Traversal Attempt", slug: badSlug },
        });
        expect(createRes.status()).toBe(400);

        const viewRes = await api.get(`/s/${encodeURIComponent(badSlug)}`);
        expect([400, 403, 404]).toContain(viewRes.status());
        expect(await viewRes.text()).not.toContain("root:x:0:0");
      }
    } finally {
      await api.dispose();
    }
  });

  test("T2-16: Disallowed MIME types and oversized payloads are rejected on publish/storage endpoints", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("mime");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Payload Size Guard",
        format: "visual_novel",
        coverWorldPack: "kyoto_shrine",
      });

      // Oversized scene dialogue / narration payload (> 2 MB JSON)
      const hugePayload = "A".repeat(2 * 1024 * 1024);
      const hugeSceneRes = await api.post(`/api/projects/${project.id}/scenes`, {
        data: {
          title: "Oversized",
          worldPack: "kyoto_shrine",
          narration: hugePayload,
          dialogue: hugePayload,
        },
      });
      expect([400, 413, 422]).toContain(hugeSceneRes.status());

      // Invalid content-type on publish
      const badContentType = await api.post("/api/publish", {
        headers: { "Content-Type": "application/x-msdownload" },
        data: "MZ_FAKE_BINARY_EXECUTABLE",
      });
      expect([400, 415]).toContain(badContentType.status());
    } finally {
      await api.dispose();
    }
  });

  test("T2-17: Single-flight deploy lock under concurrent publish burst prevents SQLite crashes and keeps monotonic versions", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("lock");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Concurrent Deploy Lock",
        format: "storyboard",
        coverWorldPack: "shibuya_rain",
      });
      await addSceneApi(api, project.id, {
        title: "Race Frame",
        orderIndex: 0,
        worldPack: "shibuya_rain",
        dialogue: "Testing single-flight deploy safety.",
      });

      const responses = await Promise.all([
        api.post("/api/publish", {
          data: { projectId: project.id, commitMessage: "Burst 1" },
        }),
        api.post("/api/publish", {
          data: { projectId: project.id, commitMessage: "Burst 2" },
        }),
        api.post("/api/publish", {
          data: { projectId: project.id, commitMessage: "Burst 3" },
        }),
      ]);

      const statuses = responses.map((r) => r.status());
      // ZERO 5xx allowed; at least one succeeds and overlapping bursts return 409 or serialize cleanly
      for (const status of statuses) {
        expect([200, 201, 409]).toContain(status);
      }
      expect(statuses.some((s) => s === 200 || s === 201)).toBe(true);

      const liveRes = await api.get(`/s/${project.slug}`);
      expect(liveRes.status()).toBe(200);

      const releasesRes = await api.get(`/api/publish?projectId=${project.id}`);
      expect(releasesRes.status()).toBe(200);
      const releases = pickList(await releasesRes.json(), [
        "releases",
        "items",
        "data",
      ]);
      const successCount = statuses.filter((s) => s === 200 || s === 201).length;
      expect(releases.length).toBe(successCount);
      const sortedVersions = releases
        .map((r) => Number(r.versionNumber))
        .sort((a, b) => a - b);
      const expectedVersions = Array.from(
        { length: successCount },
        (_, idx) => idx + 1,
      );
      expect(sortedVersions).toEqual(expectedVersions);
    } finally {
      await api.dispose();
    }
  });

  test("T2-18: Rollback rejects foreign project releaseId and nonexistent releaseId without altering active release", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("badroll");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const projA = await createProjectApi(api, {
        title: "Project Alpha",
        format: "visual_novel",
        coverWorldPack: "kyoto_shrine",
      });
      await addSceneApi(api, projA.id, {
        title: "Alpha Cut",
        orderIndex: 0,
        worldPack: "kyoto_shrine",
        dialogue: "ALPHA_ORIGINAL_LIVE",
      });
      await publishProjectApi(api, projA.id, "Alpha v1");

      const projB = await createProjectApi(api, {
        title: "Project Beta",
        format: "visual_novel",
        coverWorldPack: "sakura_rail",
      });
      await addSceneApi(api, projB.id, {
        title: "Beta Cut",
        orderIndex: 0,
        worldPack: "sakura_rail",
        dialogue: "BETA_DIFFERENT_PROJECT",
      });
      const betaRel = await publishProjectApi(api, projB.id, "Beta v1");

      // Cross-project rollback must fail
      const crossRollback = await api.post("/api/publish/rollback", {
        data: {
          projectId: projA.id,
          targetReleaseId: betaRel.releaseId,
          releaseId: betaRel.releaseId,
        },
      });
      expect([400, 403, 404]).toContain(crossRollback.status());

      // Nonexistent release rollback must fail
      const missingRollback = await api.post("/api/publish/rollback", {
        data: {
          projectId: projA.id,
          targetReleaseId: "rel_nonexistent_999",
          releaseId: "rel_nonexistent_999",
        },
      });
      expect([400, 404]).toContain(missingRollback.status());

      // Alpha live viewer remains intact
      const liveA = await api.get(`/s/${projA.slug}`);
      expect(liveA.status()).toBe(200);
      expect(await liveA.text()).toContain("ALPHA_ORIGINAL_LIVE");
    } finally {
      await api.dispose();
    }
  });

  test("T2-19: Setting allowEmbed=false blocks /embed/[slug] and app routes enforce clickjacking protection", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("noembed");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "No Embed Showcase",
        format: "visual_novel",
        allowEmbed: false,
        coverWorldPack: "coastal_hilltown",
      });
      await addSceneApi(api, project.id, {
        title: "Protected Cut",
        orderIndex: 0,
        worldPack: "coastal_hilltown",
        dialogue: "Embedding disabled.",
      });
      await publishProjectApi(api, project.id, "No embed v1");

      const embedRes = await api.get(`/embed/${project.slug}`);
      expect([200, 403]).toContain(embedRes.status());
      const xfo = (embedRes.headers()["x-frame-options"] ?? "").toUpperCase();
      const csp = (
        embedRes.headers()["content-security-policy"] ?? ""
      ).toLowerCase();
      const blockedByStatusOrHeader =
        embedRes.status() === 403 ||
        xfo === "DENY" ||
        csp.includes("frame-ancestors 'none'");
      expect(blockedByStatusOrHeader).toBe(true);

      const dashRes = await api.get("/dashboard");
      expect(dashRes.status()).toBe(200);
      const dashXfo = (dashRes.headers()["x-frame-options"] ?? "").toUpperCase();
      const dashCsp = (
        dashRes.headers()["content-security-policy"] ?? ""
      ).toLowerCase();
      expect(
        dashXfo === "DENY" ||
          dashXfo === "SAMEORIGIN" ||
          dashCsp.includes("frame-ancestors"),
      ).toBe(true);
    } finally {
      await api.dispose();
    }
  });

  test("T2-20: Draft unpublished slug and unknown slug return HTTP 404 on /s/[slug] and /embed/[slug] without leaking draft text", async ({
    page,
    playwright,
    baseURL,
    runtimeErrors,
  }) => {
    runtimeErrors.expectHttpError(404);
    const account = makeUniqueTestAccount("draft404");
    const api = await playwright.request.newContext({ baseURL });
    const anon = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const draft = await createProjectApi(api, {
        title: "Unpublished Draft Secret",
        format: "visual_novel",
        coverWorldPack: "kyoto_shrine",
      });
      await addSceneApi(api, draft.id, {
        title: "Secret Draft Scene",
        orderIndex: 0,
        worldPack: "kyoto_shrine",
        dialogue: "TOP_SECRET_UNPUBLISHED_DRAFT_DIALOGUE",
      });

      const draftViewRes = await anon.get(`/s/${draft.slug}`);
      expect(draftViewRes.status()).toBe(404);
      expect(await draftViewRes.text()).not.toContain(
        "TOP_SECRET_UNPUBLISHED_DRAFT_DIALOGUE",
      );

      const draftEmbedRes = await anon.get(`/embed/${draft.slug}`);
      expect(draftEmbedRes.status()).toBe(404);

      const ghostRes = await page.goto("/s/completely-unknown-slug-9999");
      expect(ghostRes?.status()).toBe(404);
    } finally {
      await api.dispose();
      await anon.dispose();
    }
  });
});
