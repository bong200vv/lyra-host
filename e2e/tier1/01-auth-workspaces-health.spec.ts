import {
  DEMO_ACCOUNTS,
  EXPECTED_LEGAL_NAME,
  SEEDED_SHOWCASES,
} from "../helpers/constants";
import {
  getMeViaApi,
  loginViaApi,
  makeUniqueTestAccount,
  signOutViaUi,
  signupViaApi,
} from "../helpers/auth";
import {
  assertNoHorizontalOverflow,
  assertSemanticLandmarks,
  assertSelfHostedFontsOnly,
  expect,
  test,
} from "../helpers/fixtures";

test.describe("Tier 1.1 — Health, Assets, Seeded SSR, Auth & Workspaces", () => {
  test(
    "T1-01: GET /api/health returns healthy DB, storage, seeded counts, and zero secret leaks",
    { tag: "@m1-smoke" },
    async ({ request }) => {
      const res = await request.get("/api/health");
      expect(res.status()).toBe(200);

      const rawText = await res.text();
      expect(rawText).not.toMatch(/SESSION_SECRET|AWS_SECRET_ACCESS_KEY|TURNSTILE_SECRET_KEY/i);
      expect(rawText).not.toContain("lyra-e2e-deterministic-session-secret");

      const body = JSON.parse(rawText) as {
        status: string;
        service: string;
        version: string;
        uptimeSeconds: number;
        timestamp: string;
        counts: { projects: number; users: number };
        checks: {
          database: string;
          tables: number;
          storage: { driver: string; status: string };
        };
      };

      expect(body.status).toBe("ok");
      expect(body.service).toBe("lyra.host");
      expect(typeof body.version).toBe("string");
      expect(body.version.length).toBeGreaterThan(0);
      expect(body.uptimeSeconds).toBeGreaterThanOrEqual(0);
      expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
      expect(body.checks.database).toBe("ok");
      expect(body.checks.tables).toBe(16);
      expect(body.checks.storage.driver).toBe("local");
      expect(body.checks.storage.status).toBe("ok");
      expect(body.counts.projects).toBeGreaterThanOrEqual(6);
      expect(body.counts.users).toBeGreaterThanOrEqual(2);
    },
  );

  test(
    "T1-01b: SSR public routes /, /login, /signup render accessible landmarks, DBA footer, and mobile drawer",
    { tag: "@m1-smoke" },
    async ({ page }) => {
      // Desktop landing check
      await page.goto("/");
      await assertSemanticLandmarks(page);
      await assertNoHorizontalOverflow(page, "/ @ 1280x800");

      const banner = page.getByRole("banner");
      await expect(banner.getByRole("link", { name: /lyra\.host/i })).toBeVisible();
      await expect(banner.getByRole("link", { name: /^Sign in$/ })).toBeVisible();
      await expect(banner.getByRole("link", { name: /^Start studio$/ })).toBeVisible();

      const footer = page.getByRole("contentinfo");
      await expect(footer).toContainText("© 2026 lyra.host. All rights reserved.");
      const footerText = await footer.innerText();
      const hasDbaOrCommercialNotice =
        footerText.includes(EXPECTED_LEGAL_NAME) ||
        footerText.includes("Commercial interactive anime creative hosting platform.");
      expect(hasDbaOrCommercialNotice).toBe(true);

      // Login page check
      await page.goto("/login");
      await assertSemanticLandmarks(page);
      await expect(
        page.getByRole("heading", { level: 1, name: /Sign in to lyra\.host/i }),
      ).toBeVisible();
      await expect(page.getByLabel("Email address")).toBeVisible();
      await expect(page.getByLabel("Password")).toBeVisible();
      await expect(
        page.getByRole("main").getByRole("button", { name: /^Sign in$/ }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: /Akira Takahashi.*akira@lyra\.host/i }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: /Hana Sato.*hana@lyra\.host/i }),
      ).toBeVisible();

      // Signup page check
      await page.goto("/signup");
      await assertSemanticLandmarks(page);
      await expect(
        page.getByRole("heading", { level: 1, name: /Create your lyra\.host studio/i }),
      ).toBeVisible();
      await expect(page.getByLabel("Display name")).toBeVisible();
      await expect(page.getByLabel("Creator handle")).toBeVisible();
      await expect(page.getByLabel("Email address")).toBeVisible();
      await expect(page.getByLabel("Password")).toBeVisible();
      await expect(
        page.getByRole("main").getByRole("button", { name: /^Create studio account$/ }),
      ).toBeVisible();

      // Mobile 390x844 drawer toggle check
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/");
      await assertNoHorizontalOverflow(page, "/ @ 390x844 closed drawer");

      const openBtn = page.getByRole("banner").getByRole("button", { name: "Open menu" });
      await expect(openBtn).toBeVisible();
      await openBtn.click();

      const mobileNav = page.getByRole("navigation", { name: "Mobile navigation" });
      await expect(mobileNav).toBeVisible();
      await assertNoHorizontalOverflow(page, "/ @ 390x844 open drawer");

      const closeBtn = page.getByRole("banner").getByRole("button", { name: "Close menu" });
      await expect(closeBtn).toBeVisible();
      await closeBtn.click();
      await expect(mobileNav).toBeHidden();
    },
  );

  test(
    "T1-02: Self-hosted woff2 fonts, /favicon.ico, and /icon.svg load cleanly with zero external font requests",
    { tag: "@m1-smoke" },
    async ({ page, request }) => {
      const faviconRes = await request.get("/favicon.ico");
      expect(faviconRes.status()).toBe(200);
      const faviconBytes = await faviconRes.body();
      expect(faviconBytes.byteLength).toBeGreaterThan(0);

      const iconSvgRes = await request.get("/icon.svg");
      expect(iconSvgRes.status()).toBe(200);
      expect(iconSvgRes.headers()["content-type"] ?? "").toContain("svg");

      const loadedUrls: string[] = [];
      const woff2Responses: Array<{ url: string; status: number }> = [];

      page.on("request", (req) => {
        loadedUrls.push(req.url());
      });
      page.on("response", (res) => {
        if (res.url().includes("/fonts/") && res.url().endsWith(".woff2")) {
          woff2Responses.push({ url: res.url(), status: res.status() });
        }
      });

      await page.goto("/");
      await assertSelfHostedFontsOnly(page, loadedUrls);
      await assertSemanticLandmarks(page);

      expect(woff2Responses.length).toBeGreaterThan(0);
      for (const fontRes of woff2Responses) {
        expect(fontRes.status, `Font failed: ${fontRes.url}`).toBe(200);
      }

      const fontFamilies = await page.evaluate(async () => {
        await document.fonts.ready;
        return Array.from(document.fonts)
          .filter((f) => f.status === "loaded")
          .map((f) => f.family.replace(/["']/g, ""));
      });
      expect(fontFamilies.some((f) => /Bricolage Grotesque/i.test(f))).toBe(true);
      expect(fontFamilies.some((f) => /Manrope/i.test(f))).toBe(true);
    },
  );

  test(
    "T1-03: Seeded Akira (studio) and Hana (free) accounts and all 6 seeded anime showcases verify intact",
    { tag: "@m1-smoke" },
    async ({ page, playwright, baseURL }) => {
      const akiraReq = await playwright.request.newContext({ baseURL });
      const hanaReq = await playwright.request.newContext({ baseURL });

      try {
        const akiraSession = await loginViaApi(akiraReq, DEMO_ACCOUNTS.akira);
        expect(akiraSession.user.handle).toBe("akira");
        expect(akiraSession.workspace.id).toBe(DEMO_ACCOUNTS.akira.workspaceId);
        expect(akiraSession.workspace.plan).toBe("studio");

        const akiraWsRes = await akiraReq.get("/api/workspaces");
        expect(akiraWsRes.status()).toBe(200);
        const akiraWsBody = (await akiraWsRes.json()) as {
          workspaces: Array<{ id: string; plan: string; projectCount: number }>;
        };
        const studioWs = akiraWsBody.workspaces.find(
          (w) => w.id === DEMO_ACCOUNTS.akira.workspaceId,
        );
        expect(studioWs).toBeDefined();
        expect(studioWs?.projectCount).toBeGreaterThanOrEqual(4);

        const hanaSession = await loginViaApi(hanaReq, DEMO_ACCOUNTS.hana);
        expect(hanaSession.user.handle).toBe("hana");
        expect(hanaSession.workspace.id).toBe(DEMO_ACCOUNTS.hana.workspaceId);
        expect(hanaSession.workspace.plan).toBe("free");

        const hanaWsRes = await hanaReq.get("/api/workspaces");
        expect(hanaWsRes.status()).toBe(200);
        const hanaWsBody = (await hanaWsRes.json()) as {
          workspaces: Array<{ id: string; plan: string; projectCount: number }>;
        };
        const hanaWs = hanaWsBody.workspaces.find(
          (w) => w.id === DEMO_ACCOUNTS.hana.workspaceId,
        );
        expect(hanaWs).toBeDefined();
        expect(hanaWs?.projectCount).toBeGreaterThanOrEqual(2);
      } finally {
        await akiraReq.dispose();
        await hanaReq.dispose();
      }

      // Verify all 6 seeded showcases are rendered on /
      await page.goto("/");
      for (const showcase of SEEDED_SHOWCASES) {
        await expect(
          page.getByRole("heading", { name: showcase.title }),
        ).toBeVisible();
      }
    },
  );

  test(
    "T1-04: Browser signup with Vietnamese auto-handle, HttpOnly cookie, reload, sign-out revocation & demo quick-fill login",
    { tag: "@m1-smoke" },
    async ({ page, context, playwright, baseURL }) => {
      const account = makeUniqueTestAccount("vn");
      const suffix = account.handle.split("-").pop() ?? "run1";

      await page.goto("/signup");
      await page.getByLabel("Display name").fill("Đặng Nguyễn Minh Anh");
      await expect(page.getByLabel("Creator handle")).toHaveValue(
        "dang-nguyen-minh-anh",
      );

      const uniqueHandle = `dang-minh-${suffix}`;
      await page.getByLabel("Creator handle").fill(uniqueHandle);
      await page.getByLabel("Email address").fill(account.email);
      await page.getByLabel("Password").fill(account.password);

      const [signupRes] = await Promise.all([
        page.waitForResponse(
          (res) =>
            res.url().includes("/api/auth/signup") &&
            res.request().method() === "POST",
        ),
        page
          .getByRole("main")
          .getByRole("button", { name: /^Create studio account$/ })
          .click(),
      ]);
      expect(signupRes.status()).toBe(201);
      await page.waitForURL((url) => url.pathname !== "/signup");

      const banner = page.getByRole("banner");
      await expect(banner).toContainText(`@${uniqueHandle}`);
      await expect(banner.getByRole("button", { name: /^Sign out$/ })).toBeVisible();

      // Reload persists authenticated state
      await page.reload();
      await expect(banner).toContainText(`@${uniqueHandle}`);

      // Verify HttpOnly protection
      const docCookie = await page.evaluate(() => document.cookie);
      expect(docCookie).not.toContain("lyra_session");

      const browserCookies = await context.cookies();
      const sessionCookie = browserCookies.find((c) => c.name === "lyra_session");
      expect(sessionCookie).toBeDefined();
      expect(sessionCookie?.httpOnly).toBe(true);
      expect(sessionCookie?.sameSite).toBe("Lax");
      expect(sessionCookie?.path).toBe("/");

      const capturedCookieHeader = `lyra_session=${sessionCookie?.value ?? ""}`;

      // Sign out via UI and verify persistence
      await signOutViaUi(page);
      await page.reload();
      await expect(banner.getByRole("link", { name: /^Sign in$/ })).toBeVisible();

      // Replaying pre-logout session cookie against /api/auth/me must fail with 401
      const replayReq = await playwright.request.newContext({
        baseURL,
        extraHTTPHeaders: { Cookie: capturedCookieHeader },
      });
      try {
        const replayRes = await replayReq.get("/api/auth/me");
        expect(replayRes.status()).toBe(401);
      } finally {
        await replayReq.dispose();
      }

      // Demo quick-fill login as Akira
      await page.goto("/login");
      await page
        .getByRole("button", { name: /Use Akira Takahashi.*akira@lyra\.host/i })
        .click();
      await expect(page.getByLabel("Email address")).toHaveValue(
        DEMO_ACCOUNTS.akira.email,
      );

      const [loginRes] = await Promise.all([
        page.waitForResponse(
          (res) =>
            res.url().includes("/api/auth/login") &&
            res.request().method() === "POST",
        ),
        page.getByRole("main").getByRole("button", { name: /^Sign in$/ }).click(),
      ]);
      expect(loginRes.status()).toBe(200);
      await page.waitForURL((url) => url.pathname !== "/login");
      await expect(banner).toContainText("@akira");
    },
  );

  test(
    "T1-05: GET/PATCH /api/auth/me updates creator profile without passwordHash and /login?next honors safe redirect",
    { tag: "@m1-smoke" },
    async ({ page, playwright, baseURL }) => {
      const account = makeUniqueTestAccount("prof");
      const reqCtx = await playwright.request.newContext({ baseURL });

      try {
        await signupViaApi(reqCtx, account);
        const newHandle = `studio-${account.handle.slice(-8)}`;
        const patchRes = await reqCtx.patch("/api/auth/me", {
          data: {
            displayName: "Sora Watanabe",
            handle: `@${newHandle}`,
            bio: "Cel animator building Kyoto visual novels.",
            avatarPalette: "aizome",
          },
        });
        expect(patchRes.status()).toBe(200);
        const patchBody = (await patchRes.json()) as {
          user: Record<string, unknown>;
        };
        expect("passwordHash" in patchBody.user).toBe(false);
        expect(patchBody.user.displayName).toBe("Sora Watanabe");
        expect(patchBody.user.handle).toBe(newHandle);
        expect(patchBody.user.bio).toBe("Cel animator building Kyoto visual novels.");
        expect(patchBody.user.avatarPalette).toBe("aizome");

        const me = await getMeViaApi(reqCtx);
        expect(me.status).toBe(200);
        const meUser = me.body.user as Record<string, unknown>;
        expect("passwordHash" in meUser).toBe(false);
        expect(meUser.displayName).toBe("Sora Watanabe");
        expect(meUser.handle).toBe(newHandle);
        expect(meUser.avatarPalette).toBe("aizome");
      } finally {
        await reqCtx.dispose();
      }

      // Safe internal redirect via /login?next=%2F%23showcases
      await page.goto("/login?next=%2F%23showcases");
      await page.getByLabel("Email address").fill(account.email);
      await page.getByLabel("Password").fill(account.password);
      await Promise.all([
        page.waitForResponse(
          (res) =>
            res.url().includes("/api/auth/login") &&
            res.request().method() === "POST",
        ),
        page.getByRole("main").getByRole("button", { name: /^Sign in$/ }).click(),
      ]);
      await page.waitForURL((url) => url.pathname === "/" && url.hash === "#showcases");
      expect(new URL(page.url()).hash).toBe("#showcases");
    },
  );

  test(
    "T1-06: Workspace CRUD, pending invite auto-link, role progression, atomic owner handoff & clean restoration",
    { tag: "@m1-smoke" },
    async ({ playwright, baseURL }) => {
      const creatorAccount = makeUniqueTestAccount("wsowner");
      const creatorReq = await playwright.request.newContext({ baseURL });
      const akiraReq = await playwright.request.newContext({ baseURL });
      const invitedAccount = makeUniqueTestAccount("invitee");
      const invitedReq = await playwright.request.newContext({ baseURL });
      const wsId = DEMO_ACCOUNTS.akira.workspaceId;
      let akiraLoggedIn = false;
      let invitedMemberId: string | null = null;
      let handedOffToInvitee = false;

      try {
        // 1. Create a new workspace with Vietnamese name on a fresh account (preserves seeded Akira purity)
        await signupViaApi(creatorReq, creatorAccount);
        const createWsRes = await creatorReq.post("/api/workspaces", {
          data: { name: `Đội Họa Sĩ ${creatorAccount.handle.slice(-6)}` },
        });
        expect(createWsRes.status()).toBe(201);
        const createdWs = (await createWsRes.json()) as {
          workspace: { id: string; slug: string; plan: string; role: string };
        };
        expect(createdWs.workspace.slug).toMatch(/^doi-hoa-si-/);
        expect(createdWs.workspace.plan).toBe("free");
        expect(createdWs.workspace.role).toBe("owner");

        const creatorListRes = await creatorReq.get("/api/workspaces");
        expect(creatorListRes.status()).toBe(200);
        const creatorListBody = (await creatorListRes.json()) as {
          workspaces: Array<{ id: string }>;
        };
        expect(creatorListBody.workspaces).toHaveLength(2);
        expect(
          creatorListBody.workspaces.some((w) => w.id === createdWs.workspace.id),
        ).toBe(true);

        // 2. Invite brand-new email as viewer on Akira's Studio workspace (10 seats)
        await loginViaApi(akiraReq, DEMO_ACCOUNTS.akira);
        akiraLoggedIn = true;

        const inviteRes = await akiraReq.post(`/api/workspaces/${wsId}/members`, {
          data: { email: invitedAccount.email, role: "viewer" },
        });
        expect(inviteRes.status()).toBe(201);
        const inviteBody = (await inviteRes.json()) as {
          member: {
            id: string;
            status: string;
            userId: string | null;
            user: unknown;
            role: string;
          };
        };
        invitedMemberId = inviteBody.member.id;
        expect(inviteBody.member.status).toBe("invited");
        expect(inviteBody.member.userId).toBeNull();
        expect(inviteBody.member.user).toBeNull();
        expect(inviteBody.member.role).toBe("viewer");

        // 3. Invited user signs up -> automatically linked to ws_seed_studio_takahashi
        const invitedSession = await signupViaApi(invitedReq, invitedAccount);
        const invitedWsRes = await invitedReq.get("/api/workspaces");
        expect(invitedWsRes.status()).toBe(200);
        const invitedWsBody = (await invitedWsRes.json()) as {
          workspaces: Array<{ id: string; role: string; ownerId: string }>;
        };
        const linkedWs = invitedWsBody.workspaces.find((w) => w.id === wsId);
        expect(linkedWs).toBeDefined();
        expect(linkedWs?.role).toBe("viewer");

        // 4. Role progression viewer -> editor -> admin -> owner
        for (const nextRole of ["editor", "admin", "owner"] as const) {
          const roleRes = await akiraReq.patch(
            `/api/workspaces/${wsId}/members/${invitedMemberId}`,
            { data: { role: nextRole } },
          );
          expect(roleRes.status()).toBe(200);
          const roleBody = (await roleRes.json()) as {
            member: { role: string; status: string };
          };
          expect(roleBody.member.role).toBe(nextRole);
          expect(roleBody.member.status).toBe("active");
        }

        // 5. Demote Akira to admin -> atomic workspaces.ownerId handoff to invitedAccount
        const demoteAkiraRes = await akiraReq.patch(
          `/api/workspaces/${wsId}/members/${DEMO_ACCOUNTS.akira.ownerMemberId}`,
          { data: { role: "admin" } },
        );
        expect(demoteAkiraRes.status()).toBe(200);
        handedOffToInvitee = true;

        const verifyHandoffRes = await invitedReq.get("/api/workspaces");
        expect(verifyHandoffRes.status()).toBe(200);
        const verifyHandoffBody = (await verifyHandoffRes.json()) as {
          workspaces: Array<{ id: string; ownerId: string }>;
        };
        const updatedWs = verifyHandoffBody.workspaces.find((w) => w.id === wsId);
        expect(updatedWs?.ownerId).toBe(invitedSession.user.id);
      } finally {
        try {
          // Restore Akira as sole owner and remove temporary member
          if (handedOffToInvitee) {
            const restoreAkiraRes = await invitedReq.patch(
              `/api/workspaces/${wsId}/members/${DEMO_ACCOUNTS.akira.ownerMemberId}`,
              { data: { role: "owner" } },
            );
            expect(restoreAkiraRes.status()).toBe(200);
            if (invitedMemberId) {
              const demoteInviteeRes = await akiraReq.patch(
                `/api/workspaces/${wsId}/members/${invitedMemberId}`,
                { data: { role: "admin" } },
              );
              expect(demoteInviteeRes.status()).toBe(200);
            }
          }
          if (invitedMemberId) {
            const removeMemberRes = await akiraReq.delete(
              `/api/workspaces/${wsId}/members/${invitedMemberId}`,
            );
            expect([200, 204, 404]).toContain(removeMemberRes.status());
          }

          if (akiraLoggedIn) {
            // Verify restoration & seeded workspace purity (still solely ws_seed_studio_takahashi)
            const finalWsRes = await akiraReq.get("/api/workspaces");
            expect(finalWsRes.status()).toBe(200);
            const finalWsBody = (await finalWsRes.json()) as {
              workspaces: Array<{ id: string; ownerId: string }>;
            };
            const restored = finalWsBody.workspaces.find((w) => w.id === wsId);
            expect(restored?.ownerId).toBe(DEMO_ACCOUNTS.akira.id);
            expect(finalWsBody.workspaces.map((w) => w.id)).toEqual([wsId]);
          }
        } finally {
          await creatorReq.dispose();
          await akiraReq.dispose();
          await invitedReq.dispose();
        }
      }
    },
  );

  test(
    "T1-07: Multi-workspace listing GET /api/workspaces returns accurate roles, counts, and planLimits",
    { tag: "@m1-smoke" },
    async ({ playwright, baseURL }) => {
      const account = makeUniqueTestAccount("multiws");
      const reqCtx = await playwright.request.newContext({ baseURL });

      try {
        const session = await signupViaApi(reqCtx, account);
        const teamRes = await reqCtx.post("/api/workspaces", {
          data: {
            name: "Kurokawa Animation Guild",
            slug: `guild-${account.handle.slice(-8)}`,
          },
        });
        expect(teamRes.status()).toBe(201);
        const teamBody = (await teamRes.json()) as {
          workspace: { id: string; slug: string };
        };

        const listRes = await reqCtx.get("/api/workspaces");
        expect(listRes.status()).toBe(200);
        const listBody = (await listRes.json()) as {
          workspaces: Array<{
            id: string;
            slug: string;
            role: string;
            memberCount: number;
            projectCount: number;
            planLimits: { maxProjects: number; maxTeamMembers: number };
          }>;
          activeWorkspaceId: string;
        };

        expect(listBody.workspaces.length).toBe(2);
        expect(listBody.activeWorkspaceId).toBe(session.workspace.id);

        const personal = listBody.workspaces.find((w) => w.id === session.workspace.id);
        const team = listBody.workspaces.find((w) => w.id === teamBody.workspace.id);

        expect(personal?.role).toBe("owner");
        expect(personal?.memberCount).toBe(1);
        expect(personal?.projectCount).toBe(0);
        expect(personal?.planLimits.maxProjects).toBe(3);
        expect(personal?.planLimits.maxTeamMembers).toBe(1);

        expect(team?.role).toBe("owner");
        expect(team?.slug).toBe(`guild-${account.handle.slice(-8)}`);
        expect(team?.memberCount).toBe(1);
      } finally {
        await reqCtx.dispose();
      }
    },
  );

  test(
    "T1-08: Baseline security headers (X-Content-Type-Options, Referrer-Policy) are present on HTML and API responses",
    async ({ request }) => {
      const htmlRes = await request.get("/");
      expect(htmlRes.status()).toBe(200);
      expect(htmlRes.headers()["x-content-type-options"]).toBe("nosniff");
      expect(htmlRes.headers()["referrer-policy"]).toBeTruthy();

      const apiRes = await request.get("/api/health");
      expect(apiRes.status()).toBe(200);
      expect(apiRes.headers()["x-content-type-options"]).toBe("nosniff");
      expect(apiRes.headers()["referrer-policy"]).toBeTruthy();
    },
  );
});
