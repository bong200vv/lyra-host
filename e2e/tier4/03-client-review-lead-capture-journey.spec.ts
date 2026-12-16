import {
  addSceneApi,
  createProjectApi,
  extractAnalyticsViews,
  pickList,
  publishProjectApi,
  switchPlanApi,
} from "../helpers/api";
import { makeUniqueTestAccount, signupViaApi, signUpViaUi } from "../helpers/auth";
import { createGuardedContext, expect, test } from "../helpers/fixtures";

test.describe("Tier 4 — Scenario 3: Client Review & Lead Capture Studio Journey", () => {
  test("T4-03: Studio founder upgrades -> invites editor -> collaborator co-authors storyboard -> password client review -> email_gate lead capture & analytics export", async ({
    page,
    browser,
    playwright,
    baseURL,
    runtimeErrors,
  }) => {
    if (!baseURL) {
      throw new Error("baseURL is required");
    }
    runtimeErrors.expectHttpError(401);
    runtimeErrors.expectHttpError(403);

    const founder = makeUniqueTestAccount("founder");
    const editor = makeUniqueTestAccount("editor");
    const founderApi = await playwright.request.newContext({ baseURL });
    const editorApi = await playwright.request.newContext({ baseURL });

    try {
      // 1. Founder signs up & upgrades to Studio plan
      const founderSession = await signupViaApi(founderApi, founder);
      await switchPlanApi(founderApi, "studio");
      const wsId = founderSession.workspace.id;

      // 2. Invite collaborator as editor via Team RBAC
      const invRes = await founderApi.post(`/api/workspaces/${wsId}/members`, {
        data: { email: editor.email, role: "editor" },
      });
      expect(invRes.status()).toBe(201);

      // 3. Collaborator signs up -> auto-links to Studio workspace & co-authors storyboard
      await signupViaApi(editorApi, editor);
      const project = await createProjectApi(founderApi, {
        title: "Autumn Film Pitch Storyboard",
        format: "storyboard",
        visibility: "unlisted",
        coverWorldPack: "shibuya_rain",
      });
      const setPwRes = await founderApi.patch(`/api/projects/${project.id}`, {
        data: { visibility: "password", accessPassword: "ClientDeck2026!" },
      });
      expect(setPwRes.status()).toBe(200);

      const cut1 = await addSceneApi(editorApi, project.id, {
        title: "Cut 01 — Rainy Rooftop",
        orderIndex: 0,
        worldPack: "shibuya_rain",
        timeOfDay: "night",
        atmosphere: "rain",
        dialogue: "T4_CONFIDENTIAL_CLIENT_PITCH_CUT",
        cameraNote: "Crane down to 35mm close-up",
      });
      expect(cut1.id.length).toBeGreaterThan(0);

      // 4. Founder publishes password-gated deck
      await publishProjectApi(founderApi, project.id, "Client review v1");

      // 5. Client visits /s/<slug> -> zero leak -> fails wrong password -> unlocks with valid password -> posts reaction
      await page.goto(`/s/${project.slug}`);
      await expect(page.getByText("T4_CONFIDENTIAL_CLIENT_PITCH_CUT")).toHaveCount(0);

      const pwInput = page
        .getByLabel(/password|passcode|access/i)
        .or(page.locator('input[type="password"]'))
        .first();
      const unlockBtn = page
        .getByRole("button", { name: /Unlock|Enter|Continue|View/i })
        .first();

      await pwInput.fill("WrongClientCode");
      await unlockBtn.click();
      await expect(page.getByText("T4_CONFIDENTIAL_CLIENT_PITCH_CUT")).toHaveCount(0);

      await pwInput.fill("ClientDeck2026!");
      await unlockBtn.click();
      await expect(page.getByText("T4_CONFIDENTIAL_CLIENT_PITCH_CUT")).toBeVisible();

      const reviewReaction = await page.context().request.post(
        "/api/publish/reactions",
        {
          data: {
            projectId: project.id,
            slug: project.slug,
            kind: "applause",
            comment: "Approved for episode 1 production!",
          },
        },
      );
      expect([200, 201]).toContain(reviewReaction.status());

      // 6. Founder switches showcase to email_gate for public teaser
      const switchGateRes = await founderApi.patch(`/api/projects/${project.id}`, {
        data: { visibility: "email_gate" },
      });
      expect(switchGateRes.status()).toBe(200);

      // 7. Prospect visits /s/<slug>?utm_source=pixiv in guarded context -> submits email -> views teaser
      const prospectEmail = `buyer-${founder.handle.slice(-6)}@example.com`;
      const guardedProspect = await createGuardedContext(browser, baseURL, {
        label: "T4-03 prospectPage",
        viewport: { width: 1280, height: 800 },
      });
      try {
        await guardedProspect.page.goto(`/s/${project.slug}?utm_source=pixiv`);
        await expect(
          guardedProspect.page.getByText("T4_CONFIDENTIAL_CLIENT_PITCH_CUT"),
        ).toHaveCount(0);

        await guardedProspect.page
          .getByLabel(/email/i)
          .or(guardedProspect.page.locator('input[type="email"]'))
          .first()
          .fill(prospectEmail);
        await guardedProspect.page
          .getByRole("button", { name: /Unlock|Continue|Access|Watch|Enter/i })
          .first()
          .click();
        await expect(
          guardedProspect.page.getByText("T4_CONFIDENTIAL_CLIENT_PITCH_CUT"),
        ).toBeVisible();
      } finally {
        await guardedProspect.closeAndAssertClean();
      }

      // 8. Founder exports captured leads & inspects analytics
      const leadsRes = await founderApi.get(
        `/api/publish/leads?projectId=${project.id}`,
      );
      expect(leadsRes.status()).toBe(200);
      const leads = pickList(await leadsRes.json(), ["leads", "items", "data"]);
      expect(leads.some((l) => l.email === prospectEmail)).toBe(true);

      let summaryText = "";
      let recordedViews = 0;
      await expect
        .poll(
          async () => {
            const analyticsRes = await founderApi.get(
              `/api/analytics?projectId=${project.id}`,
            );
            expect(analyticsRes.status()).toBe(200);
            summaryText = await analyticsRes.text();
            recordedViews = extractAnalyticsViews(
              JSON.parse(summaryText) as unknown,
            );
            return /pixiv/i.test(summaryText) && recordedViews >= 1;
          },
          {
            timeout: 10_000,
            message:
              "Expected analytics summary to include utm_source 'pixiv' AND numeric views >= 1",
          },
        )
        .toBe(true);
      expect(summaryText).toMatch(/pixiv/i);
      expect(recordedViews).toBeGreaterThanOrEqual(1);

      // Verify /settings accessible to a fresh founder UI session
      const uiFounder = makeUniqueTestAccount("ui-set");
      await signUpViaUi(page, uiFounder);
      await page.goto("/settings");
      await expect(page.getByRole("main")).toBeVisible();
    } finally {
      await founderApi.dispose();
      await editorApi.dispose();
    }
  });
});
