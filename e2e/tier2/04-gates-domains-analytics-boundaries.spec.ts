import {
  addSceneApi,
  createProjectApi,
  publishProjectApi,
  switchPlanApi,
} from "../helpers/api";
import { XSS_PAYLOADS } from "../helpers/constants";
import { makeUniqueTestAccount, signupViaApi } from "../helpers/auth";
import { expect, test } from "../helpers/fixtures";

test.describe("Tier 2.4 — Access Gate Leaks, Plan Feature Gates, Domain Validation, Reaction XSS & Quota Pause", () => {
  test("T2-21: Password gate SSR never leaks dialogue and rejects wrong/empty passwords without setting unlock cookie", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("pwneg");
    const api = await playwright.request.newContext({ baseURL });
    const anon = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      await switchPlanApi(api, "creator");

      const project = await createProjectApi(api, {
        title: "Locked Client Deck",
        format: "storyboard",
        visibility: "unlisted",
        coverWorldPack: "kyoto_shrine",
      });
      const setPwRes = await api.patch(`/api/projects/${project.id}`, {
        data: {
          visibility: "password",
          accessPassword: "CorrectHorseBattery2026!",
        },
      });
      expect(setPwRes.status()).toBe(200);
      await addSceneApi(api, project.id, {
        title: "Vault Scene",
        orderIndex: 0,
        worldPack: "kyoto_shrine",
        dialogue: "NEVER_LEAK_PASSWORD_DIALOGUE_IN_SSR",
      });
      await publishProjectApi(api, project.id, "Locked v1");

      const rawSsr = await anon.get(`/s/${project.slug}`);
      expect(rawSsr.status()).toBe(200);
      expect(await rawSsr.text()).not.toContain(
        "NEVER_LEAK_PASSWORD_DIALOGUE_IN_SSR",
      );

      const emptyPw = await anon.post("/api/publish/unlock", {
        data: { projectId: project.id, slug: project.slug, password: "" },
      });
      expect(emptyPw.status()).toBe(400);

      const wrongPw = await anon.post("/api/publish/unlock", {
        data: { projectId: project.id, slug: project.slug, password: "WrongPassword!" },
      });
      expect([401, 403]).toContain(wrongPw.status());
      const setCookies = wrongPw
        .headersArray()
        .filter((h) => h.name.toLowerCase() === "set-cookie");
      expect(setCookies.length).toBe(0);
    } finally {
      await api.dispose();
      await anon.dispose();
    }
  });

  test("T2-22: Email gate rejects invalid emails and blocks unauthorized lead export", async ({
    playwright,
    baseURL,
  }) => {
    const owner = makeUniqueTestAccount("egown");
    const outsider = makeUniqueTestAccount("egout");
    const ownerApi = await playwright.request.newContext({ baseURL });
    const outsiderApi = await playwright.request.newContext({ baseURL });
    const anon = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(ownerApi, owner);
      await switchPlanApi(ownerApi, "creator");
      await signupViaApi(outsiderApi, outsider);

      const project = await createProjectApi(ownerApi, {
        title: "Lead Gate Validation",
        format: "visual_novel",
        visibility: "email_gate",
        coverWorldPack: "astral_library",
      });
      await addSceneApi(ownerApi, project.id, {
        title: "Gated Cut",
        orderIndex: 0,
        worldPack: "astral_library",
        dialogue: "SECRET_EMAIL_GATED_LINE",
      });
      await publishProjectApi(ownerApi, project.id, "Email gate v1");

      const invalidEmails = [
        "not-an-email",
        "missing@",
        "@domain.com",
        "<script>@evil.com",
      ];
      for (const badEmail of invalidEmails) {
        const res = await anon.post("/api/publish/leads", {
          data: { projectId: project.id, slug: project.slug, email: badEmail },
        });
        expect(res.status(), `Invalid lead email "${badEmail}" must fail with 400`).toBe(400);
      }

      const anonExport = await anon.get(`/api/publish/leads?projectId=${project.id}`);
      expect(anonExport.status()).toBe(401);

      const outsiderExport = await outsiderApi.get(
        `/api/publish/leads?projectId=${project.id}`,
      );
      expect([403, 404]).toContain(outsiderExport.status());
    } finally {
      await ownerApi.dispose();
      await outsiderApi.dispose();
      await anon.dispose();
    }
  });

  test("T2-23: Private and unlisted showcases are absent from /explore and /sitemap.xml, and private blocks non-members", async ({
    playwright,
    baseURL,
  }) => {
    const owner = makeUniqueTestAccount("visown");
    const outsider = makeUniqueTestAccount("visout");
    const ownerApi = await playwright.request.newContext({ baseURL });
    const outsiderApi = await playwright.request.newContext({ baseURL });
    const anon = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(ownerApi, owner);
      await switchPlanApi(ownerApi, "creator");
      await signupViaApi(outsiderApi, outsider);

      const privProj = await createProjectApi(ownerApi, {
        title: "Strictly Private World XYZ",
        format: "visual_novel",
        visibility: "private",
        coverWorldPack: "shibuya_rain",
      });
      await addSceneApi(ownerApi, privProj.id, {
        title: "Private Cut",
        orderIndex: 0,
        worldPack: "shibuya_rain",
        dialogue: "PRIVATE_ONLY_LINE_DO_NOT_LEAK",
      });
      await publishProjectApi(ownerApi, privProj.id, "Private v1");

      const unlistedProj = await createProjectApi(ownerApi, {
        title: "Strictly Unlisted World XYZ",
        format: "visual_novel",
        visibility: "unlisted",
        coverWorldPack: "sakura_rail",
      });
      await addSceneApi(ownerApi, unlistedProj.id, {
        title: "Unlisted Cut",
        orderIndex: 0,
        worldPack: "sakura_rail",
        dialogue: "Unlisted direct access only.",
      });
      await publishProjectApi(ownerApi, unlistedProj.id, "Unlisted v1");

      // Neither may appear in /explore or /sitemap.xml
      const exploreRes = await anon.get("/explore");
      expect(exploreRes.status()).toBe(200);
      const exploreHtml = await exploreRes.text();
      expect(exploreHtml).not.toContain(privProj.slug);
      expect(exploreHtml).not.toContain(unlistedProj.slug);

      const sitemapRes = await anon.get("/sitemap.xml");
      expect(sitemapRes.status()).toBe(200);
      const sitemapXml = await sitemapRes.text();
      expect(sitemapXml).not.toContain(privProj.slug);
      expect(sitemapXml).not.toContain(unlistedProj.slug);

      // Private blocks anon and outsider with zero dialogue leak
      const anonPriv = await anon.get(`/s/${privProj.slug}`);
      expect([401, 403, 404]).toContain(anonPriv.status());
      expect(await anonPriv.text()).not.toContain("PRIVATE_ONLY_LINE_DO_NOT_LEAK");

      const outsiderPriv = await outsiderApi.get(`/s/${privProj.slug}`);
      expect([401, 403, 404]).toContain(outsiderPriv.status());
      expect(await outsiderPriv.text()).not.toContain("PRIVATE_ONLY_LINE_DO_NOT_LEAK");
    } finally {
      await ownerApi.dispose();
      await outsiderApi.dispose();
      await anon.dispose();
    }
  });

  test("T2-24: Free-plan hard gates reject private/password/email_gate visibilities, reject custom domains & enforce platform badge", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("freefeat");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Free Feature Gate Test",
        format: "visual_novel",
        coverWorldPack: "kyoto_shrine",
      });
      await addSceneApi(api, project.id, {
        title: "Badge Scene",
        orderIndex: 0,
        worldPack: "kyoto_shrine",
        dialogue: "Free tier viewer must display platform badge.",
      });
      await publishProjectApi(api, project.id, "Free v1");

      for (const paidVisibility of ["private", "password", "email_gate"] as const) {
        const data =
          paidVisibility === "password"
            ? { visibility: paidVisibility, accessPassword: "FreeGateProbe2026!" }
            : { visibility: paidVisibility };
        const res = await api.patch(`/api/projects/${project.id}`, { data });
        expect(
          [402, 403],
          `Free plan must block visibility "${paidVisibility}"`,
        ).toContain(res.status());
      }

      const domRes = await api.post("/api/domains", {
        data: { projectId: project.id, hostname: "free-blocked.anime.example" },
      });
      expect([402, 403]).toContain(domRes.status());

      await page.goto(`/s/${project.slug}`);
      await expect(page.getByText(/Hosted on lyra\.host/i)).toBeVisible();
    } finally {
      await api.dispose();
    }
  });

  test("T2-25: Custom domain validation rejects schemes, paths, ports, IPs, localhost, root lyra.host, wildcards & duplicates", async ({
    playwright,
    baseURL,
  }) => {
    const accA = makeUniqueTestAccount("domva");
    const accB = makeUniqueTestAccount("domvb");
    const apiA = await playwright.request.newContext({ baseURL });
    const apiB = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(apiA, accA);
      await switchPlanApi(apiA, "creator");
      await signupViaApi(apiB, accB);
      await switchPlanApi(apiB, "creator");

      const projA = await createProjectApi(apiA, {
        title: "Domain Validation A",
        format: "visual_novel",
        coverWorldPack: "kyoto_shrine",
      });
      const projB = await createProjectApi(apiB, {
        title: "Domain Validation B",
        format: "visual_novel",
        coverWorldPack: "kyoto_shrine",
      });

      const invalidHostnames = [
        "https://foo.example",
        "foo.example/path",
        "foo.example:443",
        "127.0.0.1",
        "10.0.0.5",
        "localhost",
        "lyra.host",
        "*.foo.example",
      ];
      for (const badHost of invalidHostnames) {
        const res = await apiA.post("/api/domains", {
          data: { projectId: projA.id, hostname: badHost },
        });
        expect(
          [400, 422],
          `Invalid hostname "${badHost}" must be rejected`,
        ).toContain(res.status());
      }

      const sharedHost = `unique-${accA.handle.slice(-6)}.studio.example`;
      const firstClaim = await apiA.post("/api/domains", {
        data: { projectId: projA.id, hostname: sharedHost },
      });
      expect(firstClaim.status()).toBe(201);

      const dupClaim = await apiB.post("/api/domains", {
        data: { projectId: projB.id, hostname: sharedHost },
      });
      expect(dupClaim.status()).toBe(409);
    } finally {
      await apiA.dispose();
      await apiB.dispose();
    }
  });

  test("T2-26: Reaction XSS comments render safely escaped and invalid reaction kind or >500-char comment returns 400", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("rxss");
    const api = await playwright.request.newContext({ baseURL });
    const anon = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Reaction XSS Target",
        format: "visual_novel",
        coverWorldPack: "kyoto_shrine",
      });
      await addSceneApi(api, project.id, {
        title: "Stage",
        orderIndex: 0,
        worldPack: "kyoto_shrine",
        dialogue: "Safe comments only.",
      });
      await publishProjectApi(api, project.id, "Reaction XSS v1");

      const badKind = await anon.post("/api/publish/reactions", {
        data: { projectId: project.id, slug: project.slug, kind: "dislike" },
      });
      expect(badKind.status()).toBe(400);

      const longComment = await anon.post("/api/publish/reactions", {
        data: {
          projectId: project.id,
          slug: project.slug,
          kind: "applause",
          comment: "Z".repeat(501),
        },
      });
      expect(longComment.status()).toBe(400);

      const xssComment = `${XSS_PAYLOADS[0]}${XSS_PAYLOADS[1]}`;
      const okRes = await anon.post("/api/publish/reactions", {
        data: {
          projectId: project.id,
          slug: project.slug,
          kind: "spark",
          comment: xssComment,
        },
      });
      expect([200, 201]).toContain(okRes.status());

      await page.goto(`/s/${project.slug}`);
      const executed = await page.evaluate(
        () => (window as unknown as { __lyraXss?: unknown }).__lyraXss,
      );
      expect(executed).toBeUndefined();
    } finally {
      await api.dispose();
      await anon.dispose();
    }
  });

  test("T2-27: Paused project renders a clean non-crashing paused status view on /s/[slug] without leaking dialogue", async ({
    page,
    playwright,
    baseURL,
    runtimeErrors,
  }) => {
    runtimeErrors.expectHttpError(402);
    runtimeErrors.expectHttpError(429);
    const account = makeUniqueTestAccount("pause");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Quota Paused Showcase",
        format: "visual_novel",
        coverWorldPack: "coastal_hilltown",
      });
      await addSceneApi(api, project.id, {
        title: "Paused Cut",
        orderIndex: 0,
        worldPack: "coastal_hilltown",
        dialogue: "PAUSED_DIALOGUE_HIDDEN",
      });
      await publishProjectApi(api, project.id, "Before pause");

      const pauseRes = await api.patch(`/api/projects/${project.id}`, {
        data: { status: "paused" },
      });
      expect(pauseRes.status()).toBe(200);

      const viewRes = await page.goto(`/s/${project.slug}`);
      expect([200, 402, 429]).toContain(viewRes?.status());
      await expect(page.getByText(/paused|unavailable|limit/i).first()).toBeVisible();
      await expect(page.getByText("PAUSED_DIALOGUE_HIDDEN")).toHaveCount(0);
    } finally {
      await api.dispose();
    }
  });
});
