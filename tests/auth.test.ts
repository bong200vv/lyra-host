import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { sessions } from "@/db/schema";
import {
  hashPassword,
  hashSessionToken,
  signSessionCookieValue,
  verifyPassword,
  verifySignedSessionCookie,
  verifyTurnstileToken,
} from "@/lib/auth";
import { HANDLE_MAX_LENGTH, validateHandle } from "@/lib/slugs";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { GET as meGet, PATCH as mePatch } from "@/app/api/auth/me/route";
import { POST as signupPost } from "@/app/api/auth/signup/route";
import {
  createIsolatedTestDb,
  extractCookieHeader,
  makeJsonRequest,
  type IsolatedTestDb,
} from "./helpers/test-db";

describe("authentication, sessions, and turnstile", () => {
  let ctx: IsolatedTestDb;

  beforeEach(() => {
    ctx = createIsolatedTestDb();
  });

  afterEach(() => {
    ctx.cleanup();
  });

  it("hashes passwords with unique scrypt salts and rejects malformed hashes", async () => {
    const h1 = await hashPassword("StudioPass2026!");
    const h2 = await hashPassword("StudioPass2026!");

    expect(h1).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(h1).not.toBe(h2);
    expect(await verifyPassword("StudioPass2026!", h1)).toBe(true);
    expect(await verifyPassword("WrongPassword!", h1)).toBe(false);
    expect(await verifyPassword("StudioPass2026!", "malformed-hash")).toBe(false);
    expect(await verifyPassword("StudioPass2026!", "scrypt$short$deadbeef")).toBe(
      false,
    );
  });

  it("signs and verifies session cookies with HMAC and rejects tampering", () => {
    const raw = "test_raw_session_token_value_123456";
    const signed = signSessionCookieValue(raw);

    expect(verifySignedSessionCookie(signed)).toBe(raw);
    expect(verifySignedSessionCookie(`${raw}.tamperedSig`)).toBeNull();
    expect(verifySignedSessionCookie(`tampered_${signed}`)).toBeNull();
    expect(verifySignedSessionCookie("no-dot-cookie")).toBeNull();
  });

  it("bypasses Turnstile when unconfigured and enforces verification when secret is set", async () => {
    delete process.env.TURNSTILE_SECRET_KEY;
    expect(await verifyTurnstileToken(undefined)).toEqual({
      ok: true,
      bypassed: true,
    });

    process.env.TURNSTILE_SECRET_KEY = "test-turnstile-secret";
    const missing = await verifyTurnstileToken("");
    expect(missing.ok).toBe(false);

    const okFetch = (async () =>
      new Response(JSON.stringify({ success: true }), {
        status: 200,
      })) as unknown as typeof fetch;
    expect(await verifyTurnstileToken("valid-token", "1.2.3.4", okFetch)).toEqual({
      ok: true,
      bypassed: false,
    });

    const failFetch = (async () =>
      new Response(
        JSON.stringify({ success: false, "error-codes": ["invalid-input-response"] }),
        { status: 200 },
      )) as unknown as typeof fetch;
    const failed = await verifyTurnstileToken("bad-token", null, failFetch);
    expect(failed.ok).toBe(false);

    const errFetch = (async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;
    const errored = await verifyTurnstileToken("tok", null, errFetch);
    expect(errored.ok).toBe(false);
  });

  it("runs complete signup -> me -> patch -> logout -> login lifecycle on real SQLite", async () => {
    // 1. Signup
    const signupRes = await signupPost(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email: "kenji@lyra.host",
        password: "LyraPassword2026!",
        displayName: "Kenji Mori",
        handle: "kenji-mori",
      }),
    );

    expect(signupRes.status).toBe(201);
    const signupData = await signupRes.json();
    expect(signupData.user).toMatchObject({
      email: "kenji@lyra.host",
      displayName: "Kenji Mori",
      handle: "kenji-mori",
    });
    expect(signupData.user.passwordHash).toBeUndefined();
    expect(signupData.workspace.plan).toBe("free");
    expect(signupData.role).toBe("owner");

    const setCookies = signupRes.headers.getSetCookie();
    const sessionSetCookie = setCookies.find((c) => c.startsWith("lyra_session="));
    expect(sessionSetCookie).toContain("HttpOnly");
    expect(sessionSetCookie?.toLowerCase()).toContain("samesite=lax");

    const cookieHeader = extractCookieHeader(signupRes);
    const signedSessionVal = decodeURIComponent(
      cookieHeader
        .split("; ")
        .find((p) => p.startsWith("lyra_session="))!
        .slice("lyra_session=".length),
    );
    const rawToken = verifySignedSessionCookie(signedSessionVal)!;
    const dbSession = getDb()
      .select()
      .from(sessions)
      .where(eq(sessions.userId, signupData.user.id))
      .get();
    expect(dbSession?.tokenHash).toBe(hashSessionToken(rawToken));
    expect(dbSession?.tokenHash).not.toBe(rawToken);

    // 2. Duplicate email / duplicate handle / reserved handle / short password
    const dupEmailRes = await signupPost(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email: "kenji@lyra.host",
        password: "LyraPassword2026!",
        displayName: "Other User",
      }),
    );
    expect(dupEmailRes.status).toBe(409);

    const dupHandleRes = await signupPost(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email: "other@lyra.host",
        password: "LyraPassword2026!",
        displayName: "Other User",
        handle: "kenji-mori",
      }),
    );
    expect(dupHandleRes.status).toBe(409);

    const reservedRes = await signupPost(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email: "admin-try@lyra.host",
        password: "LyraPassword2026!",
        displayName: "Admin Try",
        handle: "admin",
      }),
    );
    expect(reservedRes.status).toBe(400);

    const shortPassRes = await signupPost(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email: "short@lyra.host",
        password: "1234567",
        displayName: "Short Pass",
      }),
    );
    expect(shortPassRes.status).toBe(400);

    // 3. GET /api/auth/me
    const meRes = await meGet(
      makeJsonRequest("http://localhost:3000/api/auth/me", "GET", undefined, cookieHeader),
    );
    expect(meRes.status).toBe(200);
    const meData = await meRes.json();
    expect(meData.user.handle).toBe("kenji-mori");
    expect(meData.user.passwordHash).toBeUndefined();
    expect(meData.role).toBe("owner");

    const unauthMe = await meGet(
      makeJsonRequest("http://localhost:3000/api/auth/me", "GET"),
    );
    expect(unauthMe.status).toBe(401);

    const tamperedMe = await meGet(
      makeJsonRequest(
        "http://localhost:3000/api/auth/me",
        "GET",
        undefined,
        "lyra_session=fake.badsignature",
      ),
    );
    expect(tamperedMe.status).toBe(401);

    // 4. PATCH /api/auth/me
    const patchRes = await mePatch(
      makeJsonRequest(
        "http://localhost:3000/api/auth/me",
        "PATCH",
        {
          displayName: "Kenji M. Director",
          bio: "Building interactive Kyoto storyboards.",
          handle: "kenji-director",
          avatarPalette: "aizome",
        },
        cookieHeader,
      ),
    );
    expect(patchRes.status).toBe(200);
    const patched = await patchRes.json();
    expect(patched.user).toMatchObject({
      displayName: "Kenji M. Director",
      bio: "Building interactive Kyoto storyboards.",
      handle: "kenji-director",
      avatarPalette: "aizome",
    });

    const patchReservedRes = await mePatch(
      makeJsonRequest(
        "http://localhost:3000/api/auth/me",
        "PATCH",
        { handle: "login" },
        cookieHeader,
      ),
    );
    expect(patchReservedRes.status).toBe(400);

    // 5. Logout revokes DB session
    const logoutRes = await logoutPost(
      makeJsonRequest("http://localhost:3000/api/auth/logout", "POST", undefined, cookieHeader),
    );
    expect(logoutRes.status).toBe(200);
    expect(await logoutRes.json()).toEqual({ ok: true });

    const reusedMe = await meGet(
      makeJsonRequest("http://localhost:3000/api/auth/me", "GET", undefined, cookieHeader),
    );
    expect(reusedMe.status).toBe(401);

    // 6. Login (valid, wrong password, unknown email)
    const loginOk = await loginPost(
      makeJsonRequest("http://localhost:3000/api/auth/login", "POST", {
        email: "kenji@lyra.host",
        password: "LyraPassword2026!",
      }),
    );
    expect(loginOk.status).toBe(200);
    const loginBody = await loginOk.json();
    expect(loginBody.user.handle).toBe("kenji-director");

    const wrongPass = await loginPost(
      makeJsonRequest("http://localhost:3000/api/auth/login", "POST", {
        email: "kenji@lyra.host",
        password: "WrongPassword999!",
      }),
    );
    const unknownEmail = await loginPost(
      makeJsonRequest("http://localhost:3000/api/auth/login", "POST", {
        email: "nobody@lyra.host",
        password: "WrongPassword999!",
      }),
    );
    expect(wrongPass.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect((await wrongPass.json()).error).toBe((await unknownEmail.json()).error);
  });

  it("keeps colliding auto-derived handles within HANDLE_MAX_LENGTH (32) during signup", async () => {
    const firstRes = await signupPost(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email: "alpha@lyra.host",
        password: "ValidPassword2026!",
        displayName: "Tokyo Cel Animation Production Workshop Alpha",
      }),
    );
    expect(firstRes.status).toBe(201);
    const firstBody = await firstRes.json();

    const secondRes = await signupPost(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email: "beta@lyra.host",
        password: "ValidPassword2026!",
        displayName: "Tokyo Cel Animation Production Workshop Beta",
      }),
    );
    expect(secondRes.status).toBe(201);
    const secondBody = await secondRes.json();

    const thirdRes = await signupPost(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email: "gamma@lyra.host",
        password: "ValidPassword2026!",
        displayName: "Tokyo Cel Animation Production Workshop Gamma",
      }),
    );
    expect(thirdRes.status).toBe(201);
    const thirdBody = await thirdRes.json();

    const handles = [
      firstBody.user.handle as string,
      secondBody.user.handle as string,
      thirdBody.user.handle as string,
    ];
    expect(new Set(handles).size).toBe(3);
    for (const handle of handles) {
      expect(handle.length).toBeLessThanOrEqual(HANDLE_MAX_LENGTH);
      expect(validateHandle(handle).valid).toBe(true);
    }
  });

  it("fails closed with 401 and deletes corrupt session rows whose expires_at parses to NaN", async () => {
    const signupRes = await signupPost(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email: "corrupt-expiry@lyra.host",
        password: "ValidPassword2026!",
        displayName: "Corrupt Expiry Check",
      }),
    );
    expect(signupRes.status).toBe(201);
    const { user } = await signupRes.json();
    const cookieHeader = extractCookieHeader(signupRes);

    // Corrupt sessions.expires_at to a non-date string (Date.parse -> NaN)
    getDb()
      .update(sessions)
      .set({ expiresAt: "not-a-valid-date" })
      .where(eq(sessions.userId, user.id))
      .run();

    const meRes = await meGet(
      makeJsonRequest("http://localhost:3000/api/auth/me", "GET", undefined, cookieHeader),
    );
    expect(meRes.status).toBe(401);

    const remaining = getDb()
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.userId, user.id))
      .all();
    expect(remaining).toHaveLength(0);
  });

  it("honors custom SESSION_COOKIE_NAME across signup, me, and logout", async () => {
    const prev = process.env.SESSION_COOKIE_NAME;
    process.env.SESSION_COOKIE_NAME = "lyra_custom_sid";
    try {
      const signupRes = await signupPost(
        makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
          email: "custom-cookie@lyra.host",
          password: "ValidPassword2026!",
          displayName: "Custom Cookie User",
        }),
      );
      expect(signupRes.status).toBe(201);
      const setCookies = signupRes.headers.getSetCookie();
      expect(setCookies.some((c) => c.startsWith("lyra_custom_sid="))).toBe(true);

      const cookieHeader = extractCookieHeader(signupRes);
      const meRes = await meGet(
        makeJsonRequest("http://localhost:3000/api/auth/me", "GET", undefined, cookieHeader),
      );
      expect(meRes.status).toBe(200);

      const logoutRes = await logoutPost(
        makeJsonRequest("http://localhost:3000/api/auth/logout", "POST", undefined, cookieHeader),
      );
      expect(logoutRes.status).toBe(200);
      expect(
        logoutRes.headers
          .getSetCookie()
          .some((c) => c.startsWith("lyra_custom_sid=;")),
      ).toBe(true);

      const afterLogout = await meGet(
        makeJsonRequest("http://localhost:3000/api/auth/me", "GET", undefined, cookieHeader),
      );
      expect(afterLogout.status).toBe(401);
    } finally {
      if (prev === undefined) {
        delete process.env.SESSION_COOKIE_NAME;
      } else {
        process.env.SESSION_COOKIE_NAME = prev;
      }
    }
  });
});
