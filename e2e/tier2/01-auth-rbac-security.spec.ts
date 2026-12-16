import {
  DEMO_ACCOUNTS,
  OPEN_REDIRECT_VECTORS,
  RESERVED_SLUGS,
} from "../helpers/constants";
import {
  loginViaApi,
  makeUniqueTestAccount,
  signupViaApi,
} from "../helpers/auth";
import {
  assertNoHorizontalOverflow,
  expect,
  test,
} from "../helpers/fixtures";

test.describe("Tier 2.1 — Auth, Open-Redirect, RBAC, Slugs, Unicode & Session Security", () => {
  test(
    "T2-01: Invalid credentials, malformed inputs, duplicate email/handle, and reserved handle rejected cleanly in UI & API",
    { tag: "@m1-smoke" },
    async ({ page, request, runtimeErrors }) => {
      runtimeErrors.expectHttpError(400);
      runtimeErrors.expectHttpError(401);
      runtimeErrors.expectHttpError(409);

      // API wrong password vs nonexistent email must return identical 401 INVALID_CREDENTIALS without passwordHash
      const wrongPwRes = await request.post("/api/auth/login", {
        data: { email: DEMO_ACCOUNTS.akira.email, password: "WrongPassword999!" },
      });
      expect(wrongPwRes.status()).toBe(401);
      const wrongPwBody = (await wrongPwRes.json()) as {
        code: string;
        error: string;
      };
      expect(wrongPwBody.code).toBe("INVALID_CREDENTIALS");
      expect(JSON.stringify(wrongPwBody)).not.toContain("passwordHash");

      const ghostRes = await request.post("/api/auth/login", {
        data: { email: "nonexistent-user-9999@example.com", password: "WrongPassword999!" },
      });
      expect(ghostRes.status()).toBe(401);
      const ghostBody = (await ghostRes.json()) as {
        code: string;
        error: string;
      };
      expect(ghostBody.code).toBe("INVALID_CREDENTIALS");
      expect(ghostBody.error).toBe(wrongPwBody.error);

      // API malformed email & short password
      const badEmailRes = await request.post("/api/auth/signup", {
        data: { displayName: "Bad Email", email: "not-an-email", password: "ValidPassword123" },
      });
      expect(badEmailRes.status()).toBe(400);

      const shortPwRes = await request.post("/api/auth/signup", {
        data: {
          displayName: "Short Pass",
          email: makeUniqueTestAccount("shortpw").email,
          password: "123",
        },
      });
      expect(shortPwRes.status()).toBe(400);

      // UI wrong password on /login displays alert and preserves email
      await page.goto("/login");
      await page.getByLabel("Email address").fill(DEMO_ACCOUNTS.akira.email);
      await page.getByLabel("Password").fill("DefinitelyWrong123!");
      await page.getByRole("main").getByRole("button", { name: /^Sign in$/ }).click();

      const loginAlert = page.locator('form [role="alert"]');
      await expect(loginAlert).toBeVisible();
      await expect(loginAlert).toContainText(/Invalid email or password/i);
      await expect(page.getByLabel("Email address")).toHaveValue(
        DEMO_ACCOUNTS.akira.email,
      );

      // UI duplicate email on /signup
      const uniqueAcc = makeUniqueTestAccount("duptest");
      await page.goto("/signup");
      await page.getByLabel("Display name").fill(uniqueAcc.displayName);
      await page.getByLabel("Creator handle").fill(uniqueAcc.handle);
      await page.getByLabel("Email address").fill(DEMO_ACCOUNTS.akira.email);
      await page.getByLabel("Password").fill(uniqueAcc.password);
      await page
        .getByRole("main")
        .getByRole("button", { name: /^Create studio account$/ })
        .click();
      await expect(page.getByLabel("Email address")).toHaveAttribute(
        "aria-invalid",
        "true",
      );
      await expect(page.locator('form [role="alert"]').first()).toContainText(
        /already exists/i,
      );

      // UI reserved handle on /signup
      await page.getByLabel("Email address").fill(uniqueAcc.email);
      await page.getByLabel("Creator handle").fill("admin");
      await page
        .getByRole("main")
        .getByRole("button", { name: /^Create studio account$/ })
        .click();
      await expect(page.getByLabel("Creator handle")).toHaveAttribute(
        "aria-invalid",
        "true",
      );

      // UI duplicate handle on /signup
      await page.getByLabel("Creator handle").fill("hana");
      await page
        .getByRole("main")
        .getByRole("button", { name: /^Create studio account$/ })
        .click();
      await expect(page.getByLabel("Creator handle")).toHaveAttribute(
        "aria-invalid",
        "true",
      );
      await expect(page.locator('form [role="alert"]').first()).toContainText(
        /already taken/i,
      );
    },
  );

  test(
    "T2-02: Open-redirect attack matrix (13 vectors) on /login?next= and /signup?next= never leaves app origin",
    { tag: "@m1-smoke" },
    async ({ page, context, baseURL }) => {
      if (!baseURL) {
        throw new Error("baseURL is required");
      }
      const expectedOrigin = new URL(baseURL).origin;
      const evilRequests: string[] = [];

      page.on("request", (req) => {
        try {
          const parsed = new URL(req.url());
          if (
            parsed.hostname.includes("evil.example") ||
            parsed.origin !== expectedOrigin
          ) {
            evilRequests.push(req.url());
          }
        } catch {
          // Ignore non-URL schemes such as data:
        }
      });

      // Test all 13 open-redirect vectors on /login?next=
      for (const vector of OPEN_REDIRECT_VECTORS) {
        await page.goto(`/login?next=${encodeURIComponent(vector)}`);
        await page.getByLabel("Email address").fill(DEMO_ACCOUNTS.hana.email);
        await page.getByLabel("Password").fill(DEMO_ACCOUNTS.hana.password);
        await Promise.all([
          page.waitForResponse(
            (res) =>
              res.url().includes("/api/auth/login") &&
              res.request().method() === "POST",
          ),
          page.getByRole("main").getByRole("button", { name: /^Sign in$/ }).click(),
        ]);
        await page.waitForURL((url) => url.pathname !== "/login");

        const landed = new URL(page.url());
        expect(landed.origin, `Open redirect escaped origin for vector: ${vector}`).toBe(
          expectedOrigin,
        );
        expect(["/", "/dashboard"]).toContain(landed.pathname);

        const logoutRes = await context.request.post("/api/auth/logout");
        expect(logoutRes.status()).toBe(200);
      }

      // Test open-redirect vectors on /signup?next=
      for (const vector of ["//evil.example", "/\\evil.example", "https://evil.example"]) {
        const fresh = makeUniqueTestAccount("redir");
        await page.goto(`/signup?next=${encodeURIComponent(vector)}`);
        await page.getByLabel("Display name").fill(fresh.displayName);
        await page.getByLabel("Creator handle").fill(fresh.handle);
        await page.getByLabel("Email address").fill(fresh.email);
        await page.getByLabel("Password").fill(fresh.password);
        await Promise.all([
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
        await page.waitForURL((url) => url.pathname !== "/signup");

        const landed = new URL(page.url());
        expect(landed.origin, `Signup redirect escaped origin for: ${vector}`).toBe(
          expectedOrigin,
        );
        expect(["/", "/dashboard"]).toContain(landed.pathname);

        const logoutRes = await context.request.post("/api/auth/logout");
        expect(logoutRes.status()).toBe(200);
      }

      expect(evilRequests).toEqual([]);
    },
  );

  test(
    "T2-03a: Unauthenticated requests to M1 auth & workspace endpoints strictly return 401 UNAUTHORIZED",
    { tag: "@m1-smoke" },
    async ({ playwright, baseURL }) => {
      const anon = await playwright.request.newContext({ baseURL });
      try {
        const checks: Array<{ label: string; resPromise: Promise<{ status: () => number; json: () => Promise<unknown> }> }> = [
          { label: "GET /api/auth/me", resPromise: anon.get("/api/auth/me") },
          {
            label: "PATCH /api/auth/me",
            resPromise: anon.patch("/api/auth/me", { data: { displayName: "Anon" } }),
          },
          { label: "GET /api/workspaces", resPromise: anon.get("/api/workspaces") },
          {
            label: "POST /api/workspaces",
            resPromise: anon.post("/api/workspaces", { data: { name: "Anon WS" } }),
          },
          {
            label: "GET /api/workspaces/[id]/members",
            resPromise: anon.get(
              `/api/workspaces/${DEMO_ACCOUNTS.akira.workspaceId}/members`,
            ),
          },
          {
            label: "POST /api/workspaces/[id]/members",
            resPromise: anon.post(
              `/api/workspaces/${DEMO_ACCOUNTS.akira.workspaceId}/members`,
              { data: { email: "anon@example.com", role: "viewer" } },
            ),
          },
        ];

        for (const check of checks) {
          const res = await check.resPromise;
          expect(res.status(), `${check.label} must return 401`).toBe(401);
          const body = (await res.json()) as { code?: string };
          expect(body.code).toBe("UNAUTHORIZED");
        }
      } finally {
        await anon.dispose();
      }
    },
  );

  test(
    "T2-03b: Unauthenticated requests to M2-M5 protected APIs return 401 and app routes redirect to /login",
    async ({ page, playwright, baseURL }) => {
      const anon = await playwright.request.newContext({ baseURL });
      try {
        const protectedApiCalls = [
          { label: "GET /api/projects", p: anon.get("/api/projects") },
          {
            label: "POST /api/projects",
            p: anon.post("/api/projects", { data: { title: "Unauth" } }),
          },
          {
            label: "POST /api/generate",
            p: anon.post("/api/generate", { data: { prompt: "Unauth" } }),
          },
          {
            label: "POST /api/publish",
            p: anon.post("/api/publish", { data: { projectId: "prj_seed_01" } }),
          },
          { label: "GET /api/domains", p: anon.get("/api/domains") },
          { label: "GET /api/billing", p: anon.get("/api/billing") },
          { label: "GET /api/v1/projects", p: anon.get("/api/v1/projects") },
          { label: "GET /api/v1/keys", p: anon.get("/api/v1/keys") },
          { label: "GET /api/v1/webhooks", p: anon.get("/api/v1/webhooks") },
        ];

        for (const call of protectedApiCalls) {
          const res = await call.p;
          expect(res.status(), `${call.label} must return 401`).toBe(401);
        }

        const mcpCallRes = await anon.post("/api/mcp", {
          data: {
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name: "list_projects", arguments: {} },
          },
        });
        expect([401, 200]).toContain(mcpCallRes.status());
        if (mcpCallRes.status() === 200) {
          const mcpBody = (await mcpCallRes.json()) as { error?: unknown };
          expect(mcpBody.error).toBeTruthy();
        }
      } finally {
        await anon.dispose();
      }

      const protectedPages = [
        "/dashboard",
        "/settings",
        "/dashboard/developers",
        "/studio/prj_seed_01",
      ];
      for (const route of protectedPages) {
        await page.goto(route);
        await page.waitForURL((url) => url.pathname === "/login");
        expect(new URL(page.url()).pathname).toBe("/login");
      }
    },
  );

  test(
    "T2-04: Workspace RBAC blocks privilege escalation, outsider reads, pending owner promotion & last-owner removal",
    { tag: "@m1-smoke" },
    async ({ playwright, baseURL }) => {
      const wsId = DEMO_ACCOUNTS.akira.workspaceId;
      const akiraReq = await playwright.request.newContext({ baseURL });
      const viewerReq = await playwright.request.newContext({ baseURL });
      const editorReq = await playwright.request.newContext({ baseURL });
      const adminReq = await playwright.request.newContext({ baseURL });
      const outsiderReq = await playwright.request.newContext({ baseURL });
      const addedMemberIds: string[] = [];

      try {
        await loginViaApi(akiraReq, DEMO_ACCOUNTS.akira);

        const viewerAcc = makeUniqueTestAccount("rbacv");
        const editorAcc = makeUniqueTestAccount("rbace");
        const adminAcc = makeUniqueTestAccount("rbaca");
        const outsiderAcc = makeUniqueTestAccount("rbaco");
        const pendingEmail = `${makeUniqueTestAccount("pend").handle}@example.com`;

        await signupViaApi(viewerReq, viewerAcc);
        await signupViaApi(editorReq, editorAcc);
        await signupViaApi(adminReq, adminAcc);
        await signupViaApi(outsiderReq, outsiderAcc);

        // Cannot assign owner directly on invite
        const directOwnerRes = await akiraReq.post(
          `/api/workspaces/${wsId}/members`,
          { data: { email: viewerAcc.email, role: "owner" } },
        );
        expect(directOwnerRes.status()).toBe(400);
        expect(((await directOwnerRes.json()) as { code: string }).code).toBe(
          "CANNOT_ASSIGN_OWNER",
        );

        // Invite viewer, editor, admin, and one pending email
        const invV = await akiraReq.post(`/api/workspaces/${wsId}/members`, {
          data: { email: viewerAcc.email, role: "viewer" },
        });
        expect(invV.status()).toBe(201);
        const viewerMemberId = ((await invV.json()) as { member: { id: string } }).member.id;
        addedMemberIds.push(viewerMemberId);

        const invE = await akiraReq.post(`/api/workspaces/${wsId}/members`, {
          data: { email: editorAcc.email, role: "editor" },
        });
        expect(invE.status()).toBe(201);
        const editorMemberId = ((await invE.json()) as { member: { id: string } }).member.id;
        addedMemberIds.push(editorMemberId);

        const invA = await akiraReq.post(`/api/workspaces/${wsId}/members`, {
          data: { email: adminAcc.email, role: "admin" },
        });
        expect(invA.status()).toBe(201);
        const adminMemberId = ((await invA.json()) as { member: { id: string } }).member.id;
        addedMemberIds.push(adminMemberId);

        const invP = await akiraReq.post(`/api/workspaces/${wsId}/members`, {
          data: { email: pendingEmail, role: "editor" },
        });
        expect(invP.status()).toBe(201);
        const pendingMemberId = ((await invP.json()) as { member: { id: string } }).member.id;
        addedMemberIds.push(pendingMemberId);

        // Duplicate invite -> 409 ALREADY_MEMBER
        const dupInv = await akiraReq.post(`/api/workspaces/${wsId}/members`, {
          data: { email: pendingEmail, role: "viewer" },
        });
        expect(dupInv.status()).toBe(409);
        expect(((await dupInv.json()) as { code: string }).code).toBe("ALREADY_MEMBER");

        // Cannot promote pending invite to owner -> 400 CANNOT_PROMOTE_PENDING_INVITE
        const promotePending = await akiraReq.patch(
          `/api/workspaces/${wsId}/members/${pendingMemberId}`,
          { data: { role: "owner" } },
        );
        expect(promotePending.status()).toBe(400);
        expect(((await promotePending.json()) as { code: string }).code).toBe(
          "CANNOT_PROMOTE_PENDING_INVITE",
        );

        // Outsider blocked with 403 FORBIDDEN; nonexistent workspace -> 404
        const outsiderGet = await outsiderReq.get(`/api/workspaces/${wsId}/members`);
        expect(outsiderGet.status()).toBe(403);
        expect(((await outsiderGet.json()) as { code: string }).code).toBe("FORBIDDEN");

        const missingWs = await outsiderReq.get("/api/workspaces/ws_does_not_exist/members");
        expect(missingWs.status()).toBe(404);
        expect(((await missingWs.json()) as { code: string }).code).toBe("WORKSPACE_NOT_FOUND");

        // Viewer can list members, cannot invite
        const viewerGet = await viewerReq.get(`/api/workspaces/${wsId}/members`);
        expect(viewerGet.status()).toBe(200);
        const viewerInv = await viewerReq.post(`/api/workspaces/${wsId}/members`, {
          data: { email: "newviewer@example.com", role: "viewer" },
        });
        expect(viewerInv.status()).toBe(403);
        expect(((await viewerInv.json()) as { code: string }).code).toBe("INSUFFICIENT_ROLE");

        // Editor cannot invite or modify roles
        const editorPatch = await editorReq.patch(
          `/api/workspaces/${wsId}/members/${viewerMemberId}`,
          { data: { role: "editor" } },
        );
        expect(editorPatch.status()).toBe(403);
        expect(((await editorPatch.json()) as { code: string }).code).toBe("INSUFFICIENT_ROLE");

        // Admin CAN promote viewer -> editor, CANNOT promote editor -> owner or touch owner
        const adminPromoteViewer = await adminReq.patch(
          `/api/workspaces/${wsId}/members/${viewerMemberId}`,
          { data: { role: "editor" } },
        );
        expect(adminPromoteViewer.status()).toBe(200);

        const adminPromoteToOwner = await adminReq.patch(
          `/api/workspaces/${wsId}/members/${editorMemberId}`,
          { data: { role: "owner" } },
        );
        expect(adminPromoteToOwner.status()).toBe(403);
        expect(((await adminPromoteToOwner.json()) as { code: string }).code).toBe(
          "OWNER_REQUIRED",
        );

        const adminDemoteOwner = await adminReq.patch(
          `/api/workspaces/${wsId}/members/${DEMO_ACCOUNTS.akira.ownerMemberId}`,
          { data: { role: "viewer" } },
        );
        expect(adminDemoteOwner.status()).toBe(403);
        expect(((await adminDemoteOwner.json()) as { code: string }).code).toBe(
          "OWNER_REQUIRED",
        );

        const adminRemoveOwner = await adminReq.delete(
          `/api/workspaces/${wsId}/members/${DEMO_ACCOUNTS.akira.ownerMemberId}`,
        );
        expect(adminRemoveOwner.status()).toBe(403);
        expect(((await adminRemoveOwner.json()) as { code: string }).code).toBe(
          "OWNER_REQUIRED",
        );

        // Last owner cannot demote or remove themselves -> 400 LAST_OWNER_PROTECTED
        const selfDemote = await akiraReq.patch(
          `/api/workspaces/${wsId}/members/${DEMO_ACCOUNTS.akira.ownerMemberId}`,
          { data: { role: "admin" } },
        );
        expect(selfDemote.status()).toBe(400);
        expect(((await selfDemote.json()) as { code: string }).code).toBe(
          "LAST_OWNER_PROTECTED",
        );

        const selfDelete = await akiraReq.delete(
          `/api/workspaces/${wsId}/members/${DEMO_ACCOUNTS.akira.ownerMemberId}`,
        );
        expect(selfDelete.status()).toBe(400);
        expect(((await selfDelete.json()) as { code: string }).code).toBe(
          "LAST_OWNER_PROTECTED",
        );
      } finally {
        try {
          for (const memberId of addedMemberIds) {
            const delRes = await akiraReq.delete(
              `/api/workspaces/${wsId}/members/${memberId}`,
            );
            expect([200, 204, 404]).toContain(delRes.status());
          }
        } finally {
          await akiraReq.dispose();
          await viewerReq.dispose();
          await editorReq.dispose();
          await adminReq.dispose();
          await outsiderReq.dispose();
        }
      }
    },
  );

  test(
    "T2-05: All 27 RESERVED_SLUGS and invalid slug/handle formats are rejected on signup, profile update, and workspace creation",
    { tag: "@m1-smoke" },
    async ({ playwright, baseURL }) => {
      const account = makeUniqueTestAccount("rsv");
      const api = await playwright.request.newContext({ baseURL });

      try {
        await signupViaApi(api, account);

        // Verify ALL 27 reserved slugs rejected on workspace creation and profile handle update
        for (const reserved of RESERVED_SLUGS) {
          const expectedWsCode =
            reserved.length < 3 ? "INVALID_SLUG" : "RESERVED_SLUG";
          const expectedHandleCode =
            reserved.length < 3 ? "INVALID_HANDLE" : "RESERVED_HANDLE";

          const wsRes = await api.post("/api/workspaces", {
            data: { name: `Workspace ${reserved}`, slug: reserved },
          });
          expect(
            wsRes.status(),
            `Reserved workspace slug "${reserved}" must be rejected`,
          ).toBe(400);
          expect(
            ((await wsRes.json()) as { code: string }).code,
            `Unexpected code for reserved workspace slug "${reserved}"`,
          ).toBe(expectedWsCode);

          const handleRes = await api.patch("/api/auth/me", {
            data: { handle: reserved },
          });
          expect(
            handleRes.status(),
            `Reserved handle "${reserved}" must be rejected`,
          ).toBe(400);
          expect(
            ((await handleRes.json()) as { code: string }).code,
            `Unexpected code for reserved handle "${reserved}"`,
          ).toBe(expectedHandleCode);
        }

        // Invalid slug/handle formats
        const invalidFormats = [
          "ab",
          "a".repeat(49),
          "foo--bar",
          "-leading",
          "trailing-",
          "bad/slash",
          "space slug",
        ];
        for (const bad of invalidFormats) {
          const wsRes = await api.post("/api/workspaces", {
            data: { name: "Bad Slug WS", slug: bad },
          });
          expect(wsRes.status(), `Invalid slug "${bad}" must return 400`).toBe(400);
        }

        // Handle > 32 chars rejected
        const longHandleRes = await api.patch("/api/auth/me", {
          data: { handle: "a".repeat(33) },
        });
        expect(longHandleRes.status()).toBe(400);
        expect(((await longHandleRes.json()) as { code: string }).code).toBe(
          "INVALID_HANDLE",
        );
      } finally {
        await api.dispose();
      }
    },
  );

  test(
    "T2-06: Vietnamese/CJK/emoji and 60-char unbroken displayName + 32-char handle persist with zero horizontal overflow at 1280x800 and 390x844",
    { tag: "@m1-smoke" },
    async ({ page, playwright, baseURL }) => {
      // 1. Vietnamese + CJK + emoji persistence via API
      const intlReq = await playwright.request.newContext({ baseURL });
      try {
        const intlAcc = makeUniqueTestAccount("intl");
        const unicodeName = "Nguyễn Ánh Điệp 東京スタジオ ✨";
        const signed = await signupViaApi(intlReq, {
          ...intlAcc,
          displayName: unicodeName,
        });
        expect(signed.user.displayName).toBe(unicodeName);

        const meRes = await intlReq.get("/api/auth/me");
        expect(meRes.status()).toBe(200);
        const meBody = (await meRes.json()) as { user: { displayName: string } };
        expect(meBody.user.displayName).toBe(unicodeName);
      } finally {
        await intlReq.dispose();
      }

      // 2. 60-char unbroken displayName + 32-char handle UI signup and overflow audit
      const longAcc = makeUniqueTestAccount("w");
      const longSuffix = longAcc.handle.slice(-6);
      const longHandle = `${"w".repeat(25)}-${longSuffix}`; // exact 32 chars
      expect(longHandle.length).toBe(32);

      await page.goto("/signup");
      await page.getByLabel("Display name").fill("W".repeat(60));
      await page.getByLabel("Creator handle").fill(longHandle);
      await page.getByLabel("Email address").fill(longAcc.email);
      await page.getByLabel("Password").fill(longAcc.password);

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

      // Desktop 1280x800 overflow check (including Sign out button inside viewport)
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/");
      await assertNoHorizontalOverflow(page, "60-char user / @ 1280x800");
      await expect(
        page.getByRole("banner").getByRole("button", { name: /^Sign out$/ }),
      ).toBeInViewport();

      // Mobile 390x844 overflow check (drawer CLOSED and OPEN)
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/");
      await assertNoHorizontalOverflow(page, "60-char user / @ 390x844 closed");

      await page.getByRole("banner").getByRole("button", { name: "Open menu" }).click();
      await expect(
        page.getByRole("navigation", { name: "Mobile navigation" }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(page, "60-char user / @ 390x844 open drawer");

      await page.goto("/login");
      await assertNoHorizontalOverflow(page, "/login @ 390x844");

      await page.goto("/signup");
      await assertNoHorizontalOverflow(page, "/signup @ 390x844");

      // Also verify server-side auto-handle derivation for colliding 60-char displayName stays <= 32 chars
      const autoReq = await playwright.request.newContext({ baseURL });
      try {
        const autoAcc = makeUniqueTestAccount("auto60");
        const autoSigned = await signupViaApi(autoReq, {
          displayName: "W".repeat(60),
          email: autoAcc.email,
          password: autoAcc.password,
        });
        expect(autoSigned.user.handle.length).toBeLessThanOrEqual(32);
        expect(autoSigned.user.handle.length).toBeGreaterThanOrEqual(3);
      } finally {
        await autoReq.dispose();
      }
    },
  );

  test(
    "T2-07: Free-plan maxTeamMembers=1 quota rejects inviting a 2nd workspace member with 403 TEAM_MEMBER_QUOTA_EXCEEDED",
    { tag: "@m1-smoke" },
    async ({ playwright, baseURL }) => {
      const account = makeUniqueTestAccount("freeq");
      const api = await playwright.request.newContext({ baseURL });

      try {
        const session = await signupViaApi(api, account);
        expect(session.workspace.plan).toBe("free");

        const inviteRes = await api.post(
          `/api/workspaces/${session.workspace.id}/members`,
          { data: { email: "second-member@example.com", role: "editor" } },
        );
        expect(inviteRes.status()).toBe(403);
        const body = (await inviteRes.json()) as {
          code: string;
          details?: { plan: string; limit: number; current: number };
        };
        expect(body.code).toBe("TEAM_MEMBER_QUOTA_EXCEEDED");
        expect(body.details?.plan).toBe("free");
        expect(body.details?.limit).toBe(1);
        expect(body.details?.current).toBe(1);
      } finally {
        await api.dispose();
      }
    },
  );

  test(
    "T2-08: Revoked session cookie after logout and forged/tampered lyra_session cookie return 401 without 500",
    { tag: "@m1-smoke" },
    async ({ playwright, baseURL }) => {
      const account = makeUniqueTestAccount("sessec");
      const api = await playwright.request.newContext({ baseURL });

      try {
        const signupRes = await api.post("/api/auth/signup", { data: account });
        expect(signupRes.status()).toBe(201);

        const setCookieHeaders = signupRes
          .headersArray()
          .filter((h) => h.name.toLowerCase() === "set-cookie")
          .map((h) => h.value);
        const sessionSetCookie = setCookieHeaders.find((c) =>
          c.startsWith("lyra_session="),
        );
        expect(sessionSetCookie).toBeDefined();
        expect(sessionSetCookie).toMatch(/HttpOnly/i);
        expect(sessionSetCookie).toMatch(/SameSite=Lax/i);

        const rawCookiePair = (sessionSetCookie ?? "").split(";")[0] ?? "";
        const meBefore = await api.get("/api/auth/me");
        expect(meBefore.status()).toBe(200);

        const logoutRes = await api.post("/api/auth/logout");
        expect(logoutRes.status()).toBe(200);

        // Reuse revoked cookie
        const revokedReq = await playwright.request.newContext({
          baseURL,
          extraHTTPHeaders: { Cookie: rawCookiePair },
        });
        try {
          const revokedMe = await revokedReq.get("/api/auth/me");
          expect(revokedMe.status()).toBe(401);
        } finally {
          await revokedReq.dispose();
        }

        // Forged / tampered cookie values
        const tamperedValues = [
          "lyra_session=forged-token.invalid-signature",
          "lyra_session=onlyonepartwithoutdot",
          `lyra_session=${rawCookiePair.replace("lyra_session=", "")}tamper`,
        ];
        for (const forgedCookie of tamperedValues) {
          const forgedReq = await playwright.request.newContext({
            baseURL,
            extraHTTPHeaders: { Cookie: forgedCookie },
          });
          try {
            const forgedMe = await forgedReq.get("/api/auth/me");
            expect(forgedMe.status()).toBe(401);
          } finally {
            await forgedReq.dispose();
          }
        }
      } finally {
        await api.dispose();
      }
    },
  );
});
