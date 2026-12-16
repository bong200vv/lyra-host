import {
  addSceneApi,
  createProjectApi,
  pickEntity,
  pickList,
  publishProjectApi,
  rawHostRequest,
  switchPlanApi,
} from "../helpers/api";
import {
  ANALYTICS_EVENT_TYPES,
  REACTION_KINDS,
  SEEDED_SHOWCASES,
} from "../helpers/constants";
import {
  makeUniqueTestAccount,
  signInViaUi,
  signupViaApi,
} from "../helpers/auth";
import { expect, test } from "../helpers/fixtures";

test.describe("Tier 1.4 — Slugs, Subdomains, Custom Domains, Access Gates, Analytics & Reactions", () => {
  test("T1-26: Valid custom slugs and Vietnamese title normalization produce routable /s/<slug> showcases", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("slugs");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const vnProject = await createProjectApi(api, {
        title: "Phố Đèn Lồng Hội An",
        format: "world_atlas",
        coverWorldPack: "kyoto_shrine",
      });
      expect(vnProject.slug).toMatch(/^pho-den-long-hoi-an(?:-[a-z0-9]+)?$/);

      await addSceneApi(api, vnProject.id, {
        title: "Lantern River",
        orderIndex: 0,
        worldPack: "kyoto_shrine",
        timeOfDay: "dusk",
        atmosphere: "embers",
        dialogue: "Paper lanterns drift down the Hoai river.",
      });
      await publishProjectApi(api, vnProject.id, "Vietnamese slug release");

      const liveRes = await api.get(`/s/${vnProject.slug}`);
      expect(liveRes.status()).toBe(200);
      expect(await liveRes.text()).toContain("Phố Đèn Lồng Hội An");
    } finally {
      await api.dispose();
    }
  });

  test("T1-27: Wildcard subdomain Host: <slug>.lyra.host middleware rewrites cleanly to /s/<slug>", async ({
    baseURL,
  }) => {
    if (!baseURL) {
      throw new Error("baseURL is required");
    }
    const seeded = SEEDED_SHOWCASES[0]; // vermilion-torii-oath
    const rawRes = await rawHostRequest(
      baseURL,
      "/",
      `${seeded.slug}.lyra.host`,
    );

    expect(rawRes.status).toBe(200);
    expect(rawRes.body).toContain(seeded.title);
  });

  test("T1-28: Paid custom domain lifecycle returns CNAME/TXT/CAA instructions, runs DNS verification diagnostics, and deletes cleanly", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("dom");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      await switchPlanApi(api, "creator");

      const project = await createProjectApi(api, {
        title: "Custom Domain Showcase",
        format: "visual_novel",
        coverWorldPack: "skyship_observatory",
      });
      await addSceneApi(api, project.id, {
        title: "Bridge",
        orderIndex: 0,
        worldPack: "skyship_observatory",
        dialogue: "Bound to a custom hostname.",
      });
      await publishProjectApi(api, project.id, "Domain launch");

      const hostname = `showcase-${account.handle.slice(-6)}.anime-studio.example`;
      const addRes = await api.post("/api/domains", {
        data: { projectId: project.id, hostname },
      });
      expect(addRes.status()).toBe(201);
      const addBody = (await addRes.json()) as Record<string, unknown>;
      const domain = pickEntity(addBody, ["domain", "customDomain", "data"]);
      const domainId = String(domain.id ?? "");
      expect(domainId.length).toBeGreaterThan(0);
      expect(String(domain.verificationToken ?? "")).toBeTruthy();

      const addBodyStr = JSON.stringify(addBody);
      expect(addBodyStr).toMatch(/CNAME/i);
      expect(addBodyStr).toMatch(/TXT/i);
      expect(addBodyStr).toMatch(/CAA/i);

      const verifyRes = await api.post(`/api/domains/${domainId}/verify`);
      expect(verifyRes.status()).toBe(200);
      const verifyBody = (await verifyRes.json()) as Record<string, unknown>;
      expect(JSON.stringify(verifyBody)).toMatch(/diagnostics|status|checkedAt|cname|txt/i);

      const delRes = await api.delete(`/api/domains/${domainId}`);
      expect([200, 204]).toContain(delRes.status());
    } finally {
      await api.dispose();
    }
  });

  test("T1-29: Unlisted showcase renders at /s/<slug> anonymously with noindex metadata", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("unlisted");
    const api = await playwright.request.newContext({ baseURL });
    const anon = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Unlisted Secret Cut",
        format: "storyboard",
        visibility: "unlisted",
        coverWorldPack: "sakura_rail",
      });
      await addSceneApi(api, project.id, {
        title: "Private Preview",
        orderIndex: 0,
        worldPack: "sakura_rail",
        dialogue: "Direct link only.",
      });
      await publishProjectApi(api, project.id, "Unlisted v1");

      const res = await anon.get(`/s/${project.slug}`);
      expect(res.status()).toBe(200);
      const html = await res.text();
      const robotsHeader = (res.headers()["x-robots-tag"] ?? "").toLowerCase();
      const hasMetaNoIndex = /<meta[^>]+name=["']robots["'][^>]+content=["'][^"']*noindex/i.test(
        html,
      );
      expect(hasMetaNoIndex || robotsHeader.includes("noindex")).toBe(true);
    } finally {
      await api.dispose();
      await anon.dispose();
    }
  });

  test("T1-30: Private showcase on paid workspace renders cleanly for authenticated workspace member", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("priv");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      await switchPlanApi(api, "creator");

      const project = await createProjectApi(api, {
        title: "Internal Studio Cut",
        format: "storyboard",
        visibility: "private",
        coverWorldPack: "shibuya_rain",
      });
      await addSceneApi(api, project.id, {
        title: "Internal Scene",
        orderIndex: 0,
        worldPack: "shibuya_rain",
        dialogue: "MEMBER_ONLY_DIALOGUE_VISIBLE",
      });
      await publishProjectApi(api, project.id, "Private v1");

      await signInViaUi(page, account);
      await page.goto(`/s/${project.slug}`);
      await expect(page.getByText("MEMBER_ONLY_DIALOGUE_VISIBLE")).toBeVisible();
    } finally {
      await api.dispose();
    }
  });

  test("T1-31: Password gate hides dialogue before unlock and unlocks interactive playback on valid password", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("pwgate");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      await switchPlanApi(api, "creator");

      const project = await createProjectApi(api, {
        title: "Client Review Pitch",
        format: "storyboard",
        visibility: "unlisted",
        coverWorldPack: "kyoto_shrine",
      });
      const setPwRes = await api.patch(`/api/projects/${project.id}`, {
        data: {
          visibility: "password",
          accessPassword: "KyotoPreview2026!",
        },
      });
      expect(setPwRes.status()).toBe(200);
      await addSceneApi(api, project.id, {
        title: "Confidential Ep 1",
        orderIndex: 0,
        worldPack: "kyoto_shrine",
        dialogue: "PASSWORD_UNLOCKED_SCENE_TEXT",
      });
      await publishProjectApi(api, project.id, "Password gated v1");

      await page.goto(`/s/${project.slug}`);
      await expect(page.getByText("PASSWORD_UNLOCKED_SCENE_TEXT")).toHaveCount(0);

      const passwordInput = page
        .getByLabel(/password|passcode|access/i)
        .or(page.locator('input[type="password"]'))
        .first();
      await expect(passwordInput).toBeVisible();
      await passwordInput.fill("KyotoPreview2026!");

      const unlockBtn = page
        .getByRole("button", { name: /Unlock|Enter|Continue|View/i })
        .first();
      await unlockBtn.click();

      await expect(page.getByText("PASSWORD_UNLOCKED_SCENE_TEXT")).toBeVisible();
    } finally {
      await api.dispose();
    }
  });

  test("T1-32: Email gate unlocks playback, persists lead_captures row, and lets creator export leads", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("emailgate");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      await switchPlanApi(api, "creator");

      const project = await createProjectApi(api, {
        title: "Festival Teaser Gate",
        format: "visual_novel",
        visibility: "email_gate",
        coverWorldPack: "astral_library",
      });
      await addSceneApi(api, project.id, {
        title: "Teaser Scene",
        orderIndex: 0,
        worldPack: "astral_library",
        dialogue: "EMAIL_GATE_UNLOCKED_CONTENT",
      });
      await publishProjectApi(api, project.id, "Email gate v1");

      const leadEmail = `fan-${account.handle.slice(-6)}@example.com`;
      await page.goto(`/s/${project.slug}`);
      await expect(page.getByText("EMAIL_GATE_UNLOCKED_CONTENT")).toHaveCount(0);

      const emailInput = page
        .getByLabel(/email/i)
        .or(page.locator('input[type="email"]'))
        .first();
      await expect(emailInput).toBeVisible();
      await emailInput.fill(leadEmail);

      const noteInput = page.getByLabel(/note|message|company|studio/i).first();
      if (await noteInput.isVisible()) {
        await noteInput.fill("Loved the cel art direction!");
      }

      await page
        .getByRole("button", { name: /Unlock|Continue|Access|Watch|Enter/i })
        .first()
        .click();

      await expect(page.getByText("EMAIL_GATE_UNLOCKED_CONTENT")).toBeVisible();

      const leadsRes = await api.get(`/api/publish/leads?projectId=${project.id}`);
      expect(leadsRes.status()).toBe(200);
      const leads = pickList(await leadsRes.json(), ["leads", "items", "data"]);
      expect(leads.some((lead) => lead.email === leadEmail)).toBe(true);
    } finally {
      await api.dispose();
    }
  });

  test("T1-33: Privacy-first analytics ingests all ANALYTICS_EVENT_TYPES with referrer/UTM and aggregates project summary", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("anlyt");
    const api = await playwright.request.newContext({ baseURL });
    const anon = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Analytics Signal World",
        format: "visual_novel",
        coverWorldPack: "coastal_hilltown",
      });
      const scene = await addSceneApi(api, project.id, {
        title: "Pier Cut",
        orderIndex: 0,
        worldPack: "coastal_hilltown",
        dialogue: "Tracking scene engagement privately.",
      });
      await publishProjectApi(api, project.id, "Analytics v1");

      for (const eventType of ANALYTICS_EVENT_TYPES) {
        const ingestRes = await anon.post("/api/analytics", {
          data: {
            projectId: project.id,
            slug: project.slug,
            eventType,
            sceneId: scene.id,
            referrer: "https://pixiv.net/artworks/123",
            utmSource: "pixiv",
          },
        });
        expect([200, 201, 202]).toContain(ingestRes.status());
      }

      const summaryRes = await api.get(`/api/analytics?projectId=${project.id}`);
      expect(summaryRes.status()).toBe(200);
      const summaryText = await summaryRes.text();
      expect(summaryText).toMatch(/pixiv/i);
      const summaryBody = JSON.parse(summaryText) as Record<string, unknown>;
      const totalViews = Number(
        summaryBody.totalPageviews ??
          summaryBody.pageviews ??
          summaryBody.totalViews ??
          (summaryBody.summary as Record<string, unknown> | undefined)?.pageviews ??
          0,
      );
      expect(totalViews).toBeGreaterThanOrEqual(1);
    } finally {
      await api.dispose();
      await anon.dispose();
    }
  });

  test("T1-34: Hosted viewer reactions support applause, spark, and bookmark kinds and persist across reload", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("react");
    const api = await playwright.request.newContext({ baseURL });
    const anon = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Reaction Applause Stage",
        format: "visual_novel",
        coverWorldPack: "kyoto_shrine",
      });
      await addSceneApi(api, project.id, {
        title: "Finale",
        orderIndex: 0,
        worldPack: "kyoto_shrine",
        dialogue: "Curtain call.",
      });
      await publishProjectApi(api, project.id, "Reaction v1");

      // Seed spark & bookmark via API with comments, then submit applause via browser UI
      for (const kind of ["spark", "bookmark"] as const) {
        const postRes = await anon.post("/api/publish/reactions", {
          data: {
            projectId: project.id,
            slug: project.slug,
            kind,
            comment: `Reaction test for ${kind}`,
          },
        });
        expect([200, 201]).toContain(postRes.status());
      }

      await page.goto(`/s/${project.slug}`);
      const applauseBtn = page
        .getByRole("button", { name: /Applause/i })
        .first();
      await expect(applauseBtn).toBeVisible();
      const [uiReactRes] = await Promise.all([
        page.waitForResponse(
          (res) =>
            res.url().includes("/api/publish/reactions") &&
            res.request().method() === "POST",
        ),
        applauseBtn.click(),
      ]);
      expect([200, 201]).toContain(uiReactRes.status());

      // Reload hosted viewer and verify persisted reactions remain intact
      await page.reload();
      await expect(
        page.getByRole("button", { name: /Applause/i }).first(),
      ).toBeVisible();

      const listRes = await anon.get(
        `/api/publish/reactions?projectId=${project.id}`,
      );
      expect(listRes.status()).toBe(200);
      const reactions = pickList(await listRes.json(), [
        "reactions",
        "items",
        "data",
      ]);
      expect(reactions.length).toBeGreaterThanOrEqual(3);
      for (const kind of REACTION_KINDS) {
        expect(reactions.some((r) => r.kind === kind)).toBe(true);
      }
      expect(
        reactions.some(
          (r) =>
            r.kind === "spark" && r.comment === "Reaction test for spark",
        ),
      ).toBe(true);
      expect(
        reactions.some(
          (r) =>
            r.kind === "bookmark" && r.comment === "Reaction test for bookmark",
        ),
      ).toBe(true);

      const projRes = await api.get(`/api/projects/${project.id}`);
      expect(projRes.status()).toBe(200);
      const proj = pickEntity(await projRes.json(), ["project", "data"]);
      expect(Number(proj.reactionCount ?? 0)).toBeGreaterThanOrEqual(3);
    } finally {
      await api.dispose();
      await anon.dispose();
    }
  });
});
