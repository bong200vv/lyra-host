import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { POST as createProjectPOST } from "@/app/api/projects/route";
import { PATCH as patchProjectPATCH } from "@/app/api/projects/[projectId]/route";
import { POST as publishPOST } from "@/app/api/publish/route";
import { GET as accessCheckGET } from "@/app/api/publish/access-check/route";
import { getDb } from "@/db";
import { projects, workspaces } from "@/db/schema";
import {
  EDGE_HANDLE_REGEX,
  EDGE_RESERVED_SLUGS,
  EDGE_SLUG_REGEX,
  handleMiddleware,
  resolveInternalOrigin,
  type AccessCheckDecision,
} from "@/lib/domains/middleware-core";
import { HANDLE_REGEX, RESERVED_SLUGS, SLUG_REGEX } from "@/lib/slugs";
import { resetPublishLocksForTests } from "@/lib/publishing";
import { resetStorageAdapterCacheForTests } from "@/lib/storage";
import {
  createIsolatedTestDb,
  extractCookieHeader,
  makeJsonRequest,
  type IsolatedTestDb,
} from "./helpers/test-db";

function makeNextReq(
  url: string,
  options: { method?: string; headers?: Record<string, string>; body?: string } = {},
): NextRequest {
  return new NextRequest(url, {
    method: options.method ?? "GET",
    headers: options.headers,
    ...(options.body !== undefined ? { body: options.body } : {}),
  });
}

describe("M3 Edge Middleware, Subdomains & Security Headers (F13)", () => {
  let isolated: IsolatedTestDb;
  let storageDir: string;
  let prevStorageDriver: string | undefined;
  let prevStorageDir: string | undefined;

  beforeEach(() => {
    isolated = createIsolatedTestDb();
    storageDir = fs.mkdtempSync(path.join(os.tmpdir(), "lyra-m3-mw-"));
    prevStorageDriver = process.env.STORAGE_DRIVER;
    prevStorageDir = process.env.LOCAL_STORAGE_DIR;
    process.env.STORAGE_DRIVER = "local";
    process.env.LOCAL_STORAGE_DIR = storageDir;
    resetStorageAdapterCacheForTests();
    resetPublishLocksForTests();
  });

  afterEach(() => {
    resetPublishLocksForTests();
    resetStorageAdapterCacheForTests();
    if (prevStorageDriver === undefined) delete process.env.STORAGE_DRIVER;
    else process.env.STORAGE_DRIVER = prevStorageDriver;
    if (prevStorageDir === undefined) delete process.env.LOCAL_STORAGE_DIR;
    else process.env.LOCAL_STORAGE_DIR = prevStorageDir;
    fs.rmSync(storageDir, { recursive: true, force: true });
    isolated.cleanup();
  });

  it("maintains strict 1:1 parity between Edge constants and src/lib/slugs.ts", () => {
    expect([...EDGE_RESERVED_SLUGS]).toEqual([...RESERVED_SLUGS]);
    expect(EDGE_SLUG_REGEX.source).toBe(SLUG_REGEX.source);
    expect(EDGE_HANDLE_REGEX.source).toBe(HANDLE_REGEX.source);
  });

  it("rewrites valid <slug>.lyra.host subdomains (case/port/dot safe, host priority, x-forwarded-host fallback) and skips reserved/static paths", async () => {
    const rewriteTarget = (res: Response): string | null => {
      const raw = res.headers.get("x-middleware-rewrite");
      if (!raw) return null;
      const u = new URL(raw);
      return `${u.pathname}${u.search}`;
    };

    const okPublic: AccessCheckDecision = {
      exists: true,
      status: "ok",
      httpStatus: 200,
      allowEmbed: true,
      noIndex: false,
    };

    // 1. Direct Host: vermilion-torii-oath.lyra.host preserving query params
    const res1 = await handleMiddleware(
      makeNextReq("http://127.0.0.1:3100/?utm_source=x", {
        headers: { host: "vermilion-torii-oath.lyra.host" },
      }),
      { fetchAccessCheck: async () => okPublic },
    );
    expect(rewriteTarget(res1)).toBe("/s/vermilion-torii-oath?utm_source=x");
    expect(res1.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(res1.headers.get("x-robots-tag")).toBeNull();

    // 2. Mixed case + :port + trailing dot
    const res2 = await handleMiddleware(
      makeNextReq("http://127.0.0.1:3100/", {
        headers: { host: "Shrine-Of-Echoes.LYRA.HOST.:3100" },
      }),
      { fetchAccessCheck: async () => okPublic },
    );
    expect(rewriteTarget(res2)).toBe("/s/shrine-of-echoes");

    // 3. Subdomain /embed -> /embed/<slug> omitting X-Frame-Options and setting CSP frame-ancestors *
    const resEmbed = await handleMiddleware(
      makeNextReq("http://127.0.0.1:3100/embed", {
        headers: { host: "shrine-of-echoes.lyra.host" },
      }),
      { fetchAccessCheck: async () => okPublic },
    );
    expect(rewriteTarget(resEmbed)).toBe("/embed/shrine-of-echoes");
    expect(resEmbed.headers.get("x-frame-options")).toBeNull();
    expect(resEmbed.headers.get("content-security-policy")).toBe(
      "frame-ancestors *",
    );

    // 4. x-forwarded-host fallback when Host is loopback (comma-separated proxy chain)
    const resProxy = await handleMiddleware(
      makeNextReq("http://127.0.0.1:3100/", {
        headers: {
          host: "127.0.0.1:3100",
          "x-forwarded-host": "shrine-of-echoes.lyra.host, proxy.internal",
        },
      }),
      { fetchAccessCheck: async () => okPublic },
    );
    expect(rewriteTarget(resProxy)).toBe("/s/shrine-of-echoes");

    // 5. Direct Host wins over x-forwarded-host
    const resHostWins = await handleMiddleware(
      makeNextReq("http://127.0.0.1:3100/", {
        headers: {
          host: "direct-slug.lyra.host",
          "x-forwarded-host": "other-slug.lyra.host",
        },
      }),
      { fetchAccessCheck: async () => okPublic },
    );
    expect(rewriteTarget(resHostWins)).toBe("/s/direct-slug");

    // 6. Custom baseDomain override
    const resCustomBase = await handleMiddleware(
      makeNextReq("http://127.0.0.1:3100/", {
        headers: { host: "sakura-tale.staging.example.org" },
      }),
      {
        baseDomain: "staging.example.org",
        fetchAccessCheck: async () => okPublic,
      },
    );
    expect(rewriteTarget(resCustomBase)).toBe("/s/sakura-tale");

    // 7. Reserved subdomains, bare domain, multi-level, invalid slugs, and bypass paths NEVER rewrite
    const noRewriteHosts = [
      "www.lyra.host",
      "api.lyra.host",
      "studio.lyra.host",
      "mcp.lyra.host",
      "lyra.host",
      "a.b.lyra.host",
      "--bad.lyra.host",
      "ab.lyra.host",
    ];
    for (const h of noRewriteHosts) {
      const r = await handleMiddleware(
        makeNextReq("http://127.0.0.1:3100/", { headers: { host: h } }),
      );
      expect(r.headers.get("x-middleware-rewrite")).toBeNull();
    }

    const bypassPaths = [
      "/_next/static/chunk.js",
      "/api/health",
      "/fonts/manrope-latin.woff2",
      "/media/backdrops/kyoto_shrine/dusk.webp",
      "/media/backdrops/kyoto_shrine/dusk.mp4",
      "/media/covers/vermilion-torii-oath.webp",
      "/favicon.ico",
      "/sitemap.xml",
    ];
    for (const p of bypassPaths) {
      const r = await handleMiddleware(
        makeNextReq(`http://127.0.0.1:3100${p}`, {
          headers: { host: "shrine-of-echoes.lyra.host" },
        }),
      );
      expect(r.headers.get("x-middleware-rewrite")).toBeNull();
    }
  });

  it("rewrites /@handle -> /u/handle and POST /mcp -> /api/mcp with baseline security headers", async () => {
    const rewriteTarget = (res: Response): string | null => {
      const raw = res.headers.get("x-middleware-rewrite");
      if (!raw) return null;
      const u = new URL(raw);
      return `${u.pathname}${u.search}`;
    };

    const handleRes = await handleMiddleware(
      makeNextReq("http://127.0.0.1:3100/@Akira/"),
    );
    expect(rewriteTarget(handleRes)).toBe("/u/akira");
    expect(handleRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(handleRes.headers.get("referrer-policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(handleRes.headers.get("permissions-policy")).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
    expect(handleRes.headers.get("x-frame-options")).toBe("SAMEORIGIN");

    // Reserved or invalid handles do not rewrite
    for (const bad of ["/@api", "/@a", "/@bad_name", "/@a--b"]) {
      const r = await handleMiddleware(
        makeNextReq(`http://127.0.0.1:3100${bad}`),
      );
      expect(r.headers.get("x-middleware-rewrite")).toBeNull();
    }

    // POST /mcp rewrites to /api/mcp preserving query & method
    const mcpRes = await handleMiddleware(
      makeNextReq("http://127.0.0.1:3100/mcp?v=1", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", method: "initialize", id: 1 }),
      }),
    );
    expect(rewriteTarget(mcpRes)).toBe("/api/mcp?v=1");
    expect(mcpRes.headers.get("x-frame-options")).toBe("SAMEORIGIN");
  });

  it("enforces fail-closed embed blocking, private 403 zero-leak HTML, and real /api/publish/access-check integration", async () => {
    // 1. Fail-closed on fetchAccessCheck failure for /embed/*
    const failClosed = await handleMiddleware(
      makeNextReq("http://127.0.0.1:3100/embed/any-slug"),
      {
        fetchAccessCheck: async () => {
          throw new Error("timeout");
        },
      },
    );
    expect(failClosed.status).toBe(403);
    expect(failClosed.headers.get("x-frame-options")).toBe("DENY");
    expect(failClosed.headers.get("content-security-policy")).toBe(
      "frame-ancestors 'none'",
    );
    expect(failClosed.headers.get("x-robots-tag")).toBe("noindex, nofollow");

    // 2. HEAD on blocked embed returns empty body with 403
    const headBlocked = await handleMiddleware(
      makeNextReq("http://127.0.0.1:3100/embed/any-slug", { method: "HEAD" }),
      { fetchAccessCheck: async () => null },
    );
    expect(headBlocked.status).toBe(403);
    expect(await headBlocked.text()).toBe("");

    // 3. resolveInternalOrigin normalizes 0.0.0.0 and https loopback to plain http://127.0.0.1:<port>
    expect(
      resolveInternalOrigin(makeNextReq("https://0.0.0.0:3100/s/test")),
    ).toBe("http://127.0.0.1:3100");
    expect(
      resolveInternalOrigin(makeNextReq("https://127.0.0.1:3121/s/test")),
    ).toBe("http://127.0.0.1:3121");

    // 4. End-to-end integration with real GET /api/publish/access-check
    const signupRes = await signupPOST(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email: "mw-owner@example.com",
        password: "Password123!",
        displayName: "MW Owner",
      }),
    );
    const ownerCookie = extractCookieHeader(signupRes);
    const { workspace } = (await signupRes.json()) as {
      workspace: { id: string };
    };
    const db = getDb();
    db.update(workspaces)
      .set({ plan: "studio" })
      .where(eq(workspaces.id, workspace.id))
      .run();

    const createRes = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        {
          title: "Confidential Shrine Lore",
          visibility: "private",
          allowEmbed: false,
          seedStarter: true,
        },
        ownerCookie,
      ),
    );
    const created = (await createRes.json()) as {
      project: { id: string; slug: string };
    };
    await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: created.project.id },
        ownerCookie,
      ),
    );

    const realCheck = async (
      req: NextRequest,
      route: "s" | "embed",
      slug: string,
    ): Promise<AccessCheckDecision> => {
      const headers = new Headers();
      const c = req.headers.get("cookie");
      if (c) headers.set("cookie", c);
      const res = await accessCheckGET(
        new Request(
          `http://127.0.0.1:3000/api/publish/access-check?route=${route}&slug=${encodeURIComponent(slug)}`,
          { headers },
        ),
      );
      return (await res.json()) as AccessCheckDecision;
    };

    // Anonymous hit on private /s/<slug> -> 403 zero-leak HTML
    const anonPrivate = await handleMiddleware(
      makeNextReq(`http://127.0.0.1:3100/s/${created.project.slug}`),
      { fetchAccessCheck: realCheck },
    );
    expect(anonPrivate.status).toBe(403);
    expect(anonPrivate.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    const html = await anonPrivate.text();
    expect(html).toContain("Private showcase");
    expect(html).not.toContain("Confidential Shrine Lore");

    // Authenticated workspace member on private /s/<slug> -> 200 pass-through with noindex
    const memberPrivate = await handleMiddleware(
      makeNextReq(`http://127.0.0.1:3100/s/${created.project.slug}`, {
        headers: { cookie: ownerCookie },
      }),
      { fetchAccessCheck: realCheck },
    );
    expect(memberPrivate.status).toBe(200);
    expect(memberPrivate.headers.get("x-robots-tag")).toBe("noindex, nofollow");

    // allowEmbed=false on /embed/<slug> -> 403 + DENY + frame-ancestors 'none'
    await patchProjectPATCH(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${created.project.id}`,
        "PATCH",
        { visibility: "public", allowEmbed: false },
        ownerCookie,
      ),
      { params: Promise.resolve({ projectId: created.project.id }) },
    );
    const embedBlocked = await handleMiddleware(
      makeNextReq(`http://127.0.0.1:3100/embed/${created.project.slug}`),
      { fetchAccessCheck: realCheck },
    );
    expect(embedBlocked.status).toBe(403);
    expect(embedBlocked.headers.get("x-frame-options")).toBe("DENY");
    expect(embedBlocked.headers.get("content-security-policy")).toBe(
      "frame-ancestors 'none'",
    );

    // Enable embed on unlisted project -> 200, NO X-Frame-Options, frame-ancestors *, noindex
    db.update(projects)
      .set({ visibility: "unlisted", allowEmbed: 1 })
      .where(eq(projects.id, created.project.id))
      .run();
    const embedAllowedUnlisted = await handleMiddleware(
      makeNextReq(`http://127.0.0.1:3100/embed/${created.project.slug}`),
      { fetchAccessCheck: realCheck },
    );
    expect(embedAllowedUnlisted.status).toBe(200);
    expect(embedAllowedUnlisted.headers.get("x-frame-options")).toBeNull();
    expect(embedAllowedUnlisted.headers.get("content-security-policy")).toBe(
      "frame-ancestors *",
    );
    expect(embedAllowedUnlisted.headers.get("x-robots-tag")).toBe(
      "noindex, nofollow",
    );
  });

  it("never allows spoofed x-lyra-internal-check: 1 header to bypass 403, framing, robots, security headers, or subdomain routing", async () => {
    const spoofedHeaders = { "x-lyra-internal-check": "1" };

    // 1. Blocked /embed/* still enforces 403 + DENY + frame-ancestors 'none' + nosniff
    const blockedEmbed = await handleMiddleware(
      makeNextReq("http://127.0.0.1:3100/embed/no-embed-project", {
        headers: spoofedHeaders,
      }),
      {
        fetchAccessCheck: async () => ({
          exists: true,
          status: "embed_denied",
          httpStatus: 403,
          allowEmbed: false,
          noIndex: true,
        }),
      },
    );
    expect(blockedEmbed.status).toBe(403);
    expect(blockedEmbed.headers.get("x-frame-options")).toBe("DENY");
    expect(blockedEmbed.headers.get("content-security-policy")).toBe(
      "frame-ancestors 'none'",
    );
    expect(blockedEmbed.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(blockedEmbed.headers.get("x-content-type-options")).toBe("nosniff");

    // 2. Private /s/* still enforces 403 + noindex + SAMEORIGIN + nosniff
    const privateViewer = await handleMiddleware(
      makeNextReq("http://127.0.0.1:3100/s/private-secret", {
        headers: spoofedHeaders,
      }),
      {
        fetchAccessCheck: async () => ({
          exists: true,
          status: "private_denied",
          httpStatus: 403,
          allowEmbed: false,
          noIndex: true,
        }),
      },
    );
    expect(privateViewer.status).toBe(403);
    expect(privateViewer.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(privateViewer.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(privateViewer.headers.get("x-content-type-options")).toBe("nosniff");

    // 3. Unlisted /s/* still enforces X-Robots-Tag + baseline security headers
    const unlistedViewer = await handleMiddleware(
      makeNextReq("http://127.0.0.1:3100/s/unlisted-story", {
        headers: spoofedHeaders,
      }),
      {
        fetchAccessCheck: async () => ({
          exists: true,
          status: "ok",
          httpStatus: 200,
          allowEmbed: true,
          noIndex: true,
        }),
      },
    );
    expect(unlistedViewer.status).toBe(200);
    expect(unlistedViewer.headers.get("x-robots-tag")).toBe(
      "noindex, nofollow",
    );
    expect(unlistedViewer.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(unlistedViewer.headers.get("x-content-type-options")).toBe(
      "nosniff",
    );

    // 4. App route /dashboard still receives full baseline security headers
    const dashboardRes = await handleMiddleware(
      makeNextReq("http://127.0.0.1:3100/dashboard", {
        headers: spoofedHeaders,
      }),
    );
    expect(dashboardRes.status).toBe(200);
    expect(dashboardRes.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(dashboardRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(dashboardRes.headers.get("referrer-policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(dashboardRes.headers.get("permissions-policy")).toBe(
      "camera=(), microphone=(), geolocation=()",
    );

    // 5. Subdomain Host routing still rewrites to /s/<slug>
    const subRes = await handleMiddleware(
      makeNextReq("http://127.0.0.1:3100/", {
        headers: {
          host: "vermilion-torii-oath.lyra.host",
          ...spoofedHeaders,
        },
      }),
      {
        fetchAccessCheck: async () => ({
          exists: true,
          status: "ok",
          httpStatus: 200,
          allowEmbed: true,
          noIndex: false,
        }),
      },
    );
    const rewriteRaw = subRes.headers.get("x-middleware-rewrite");
    expect(rewriteRaw).toBeTruthy();
    expect(new URL(rewriteRaw!).pathname).toBe("/s/vermilion-torii-oath");
    expect(subRes.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(subRes.headers.get("x-content-type-options")).toBe("nosniff");
  });
});
