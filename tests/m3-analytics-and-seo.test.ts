import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { POST as createProjectPOST } from "@/app/api/projects/route";
import { POST as publishPOST } from "@/app/api/publish/route";
import { POST as unlockPOST } from "@/app/api/publish/unlock/route";
import {
  GET as analyticsGET,
  POST as analyticsPOST,
} from "@/app/api/analytics/route";
import sitemap from "@/app/sitemap";
import robots from "@/app/robots";
import { GET as llmsTxtGET } from "@/app/llms.txt/route";
import { getDb } from "@/db";
import { analyticsEvents, projects, workspaces } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import {
  hashDntVisitor,
  hashVisitor,
  recordAnalyticsEvent,
  sanitizeReferrer,
  sanitizeUtmSource,
} from "@/lib/analytics";
import { PLANS } from "@/lib/plans";
import { resetPublishLocksForTests } from "@/lib/publishing";
import { resetStorageAdapterCacheForTests } from "@/lib/storage";
import {
  createIsolatedTestDb,
  extractCookieHeader,
  makeJsonRequest,
  type IsolatedTestDb,
} from "./helpers/test-db";

async function signupOnStudioPlan(email: string, displayName: string) {
  const res = await signupPOST(
    makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
      email,
      password: "Password123!",
      displayName,
    }),
  );
  const data = (await res.json()) as {
    user: { id: string };
    workspace: { id: string };
  };
  const db = getDb();
  db.update(workspaces)
    .set({ plan: "studio" })
    .where(eq(workspaces.id, data.workspace.id))
    .run();
  return {
    cookie: extractCookieHeader(res),
    user: data.user,
    workspace: data.workspace,
  };
}

describe("M3 Privacy-First Analytics & SEO / AI Discovery (F15 & F16)", () => {
  let isolated: IsolatedTestDb;
  let storageDir: string;
  let prevStorageDriver: string | undefined;
  let prevStorageDir: string | undefined;

  beforeEach(() => {
    isolated = createIsolatedTestDb();
    storageDir = fs.mkdtempSync(path.join(os.tmpdir(), "lyra-m3-an-"));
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

  it("hashes visitors deterministically per UTC day with zero raw IP leakage and sanitizes referrers/UTMs", () => {
    const h1 = hashVisitor("203.0.113.10", "Mozilla/5.0", "2026-12-16", "sec");
    const h2 = hashVisitor("203.0.113.10", "Mozilla/5.0", "2026-12-16", "sec");
    const hNextDay = hashVisitor(
      "203.0.113.10",
      "Mozilla/5.0",
      "2026-12-17",
      "sec",
    );
    const hOtherIp = hashVisitor(
      "203.0.113.11",
      "Mozilla/5.0",
      "2026-12-16",
      "sec",
    );

    expect(h1).toBe(h2);
    expect(h1).not.toBe(hNextDay);
    expect(h1).not.toBe(hOtherIp);
    expect(h1).not.toContain("203.0.113.10");

    const dnt1 = hashDntVisitor("2026-12-16", "sec");
    const dnt2 = hashDntVisitor("2026-12-16", "sec");
    expect(dnt1).toBe(dnt2);
    expect(dnt1.startsWith("dnt_")).toBe(true);

    expect(
      sanitizeReferrer("https://user:pass@x.com/anime/post?token=secret#frag"),
    ).toBe("https://x.com/anime/post");
    expect(sanitizeReferrer("https://x.com/")).toBe("https://x.com");
    expect(sanitizeReferrer("javascript:alert(1)")).toBe("");
    expect(sanitizeReferrer("data:text/html,hi")).toBe("");
    expect(sanitizeUtmSource("  Tokyo_Expo-2026!! ")).toBe("tokyo_expo-2026");
  });

  it("records events (including sendBeacon text/plain and DNT: 1), increments visit counters atomically, and aggregates summaries", async () => {
    const owner = await signupOnStudioPlan("an@example.com", "Analytics Owner");
    const outsider = await signupOnStudioPlan("an2@example.com", "Outsider");

    const createRes = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        { title: "Analytics Shrine", seedStarter: true },
        owner.cookie,
      ),
    );
    const created = (await createRes.json()) as {
      project: { id: string; slug: string };
      scenes: Array<{ id: string }>;
    };
    await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: created.project.id },
        owner.cookie,
      ),
    );

    // 1. Pageview via standard JSON
    const pvRes = await analyticsPOST(
      new Request("http://localhost:3000/api/analytics", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.1",
          "user-agent": "VisitorA/1.0",
        },
        body: JSON.stringify({
          slug: created.project.slug,
          eventType: "pageview",
          sceneId: created.scenes[0].id,
          referrer: "https://x.com/post?secret=1",
          utmSource: "Launch-Day",
        }),
      }),
    );
    expect(pvRes.status).toBe(201);

    // 2. Embed view via text/plain sendBeacon payload (targeting sceneId for funnel attribution)
    const embedRes = await analyticsPOST(
      new Request("http://localhost:3000/api/analytics", {
        method: "POST",
        headers: {
          "Content-Type": "text/plain",
          "x-forwarded-for": "198.51.100.2",
          "user-agent": "VisitorB/1.0",
        },
        body: JSON.stringify({
          projectId: created.project.id,
          eventType: "embed_view",
          sceneId: created.scenes[0].id,
          utm_source: "blog_embed",
        }),
      }),
    );
    expect(embedRes.status).toBe(201);

    // 3. scene_view and choice_click MUST NOT inflate viewCount or monthlyVisitsUsed
    await analyticsPOST(
      makeJsonRequest("http://localhost:3000/api/analytics", "POST", {
        projectId: created.project.id,
        eventType: "scene_view",
        sceneId: created.scenes[0].id,
      }),
    );
    await analyticsPOST(
      makeJsonRequest("http://localhost:3000/api/analytics", "POST", {
        projectId: created.project.id,
        eventType: "choice_click",
        sceneId: created.scenes[0].id,
      }),
    );

    // 4. DNT: 1 visitors share zero-PII daily bucket regardless of IP/UA
    const dntRes1 = await analyticsPOST(
      new Request("http://localhost:3000/api/analytics", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          dnt: "1",
          "x-forwarded-for": "198.51.100.88",
          "user-agent": "PrivateBrowser/1.0",
        },
        body: JSON.stringify({
          projectId: created.project.id,
          eventType: "pageview",
        }),
      }),
    );
    expect(dntRes1.status).toBe(201);
    const dntBody1 = (await dntRes1.json()) as {
      eventId: string;
      dntRespected: boolean;
    };
    expect(dntBody1.dntRespected).toBe(true);

    const dntRes2 = await analyticsPOST(
      new Request("http://localhost:3000/api/analytics", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          dnt: "1",
          "x-forwarded-for": "198.51.100.99",
          "user-agent": "DifferentBrowser/2.0",
        },
        body: JSON.stringify({
          projectId: created.project.id,
          eventType: "pageview",
        }),
      }),
    );
    const dntBody2 = (await dntRes2.json()) as { eventId: string };

    const db = getDb();
    const ev1 = db
      .select()
      .from(analyticsEvents)
      .where(eq(analyticsEvents.id, dntBody1.eventId))
      .get();
    const ev2 = db
      .select()
      .from(analyticsEvents)
      .where(eq(analyticsEvents.id, dntBody2.eventId))
      .get();
    expect(ev1?.visitorHash).toBe(ev2?.visitorHash);
    expect(ev1?.visitorHash.startsWith("dnt_")).toBe(true);

    // Check atomic counters: 4 view events (1 pageview + 1 embed_view + 2 DNT pageviews)
    const projRow = db
      .select()
      .from(projects)
      .where(eq(projects.id, created.project.id))
      .get();
    const wsRow = db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, owner.workspace.id))
      .get();
    expect(projRow?.viewCount).toBe(4);
    expect(wsRow?.monthlyVisitsUsed).toBe(4);

    // Auth & RBAC on GET /api/analytics
    expect(
      (
        await analyticsGET(
          new Request(
            `http://localhost:3000/api/analytics?projectId=${created.project.id}`,
          ),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await analyticsGET(
          makeJsonRequest(
            `http://localhost:3000/api/analytics?projectId=${created.project.id}`,
            "GET",
            undefined,
            outsider.cookie,
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await analyticsGET(
          makeJsonRequest(
            `http://localhost:3000/api/analytics?projectId=${created.project.id}&days=999`,
            "GET",
            undefined,
            owner.cookie,
          ),
        )
      ).status,
    ).toBe(400);

    // Valid summary response
    const sumRes = await analyticsGET(
      makeJsonRequest(
        `http://localhost:3000/api/analytics?projectId=${created.project.id}&days=7`,
        "GET",
        undefined,
        owner.cookie,
      ),
    );
    expect(sumRes.status).toBe(200);
    const summary = (await sumRes.json()) as {
      totalViews: number;
      lifetimeViews: number;
      embedViews: number;
      dailySeries: Array<{ date: string; views: number }>;
      topReferrers: Array<{ referrer: string; count: number }>;
      topUtmSources: Array<{ utmSource: string; count: number }>;
      sceneFunnel: Array<{ sceneId: string; views: number; choiceClicks: number }>;
    };

    expect(summary.totalViews).toBe(4);
    expect(summary.lifetimeViews).toBe(4);
    expect(summary.embedViews).toBe(1);
    expect(summary.dailySeries).toHaveLength(7);
    expect(summary.topReferrers[0]).toEqual({
      referrer: "https://x.com/post",
      count: 1,
    });
    expect(summary.topUtmSources.map((u) => u.utmSource)).toContain(
      "launch-day",
    );
    expect(summary.topUtmSources.map((u) => u.utmSource)).toContain(
      "blog_embed",
    );
    expect(summary.sceneFunnel[0].views).toBe(3); // 1 pageview + 1 embed_view + 1 scene_view
    expect(summary.sceneFunnel[0].choiceClicks).toBe(1);

    // Paused project returns recorded: false without incrementing visits
    db.update(projects)
      .set({ status: "paused" })
      .where(eq(projects.id, created.project.id))
      .run();
    const pausedRes = await analyticsPOST(
      makeJsonRequest("http://localhost:3000/api/analytics", "POST", {
        projectId: created.project.id,
        eventType: "pageview",
      }),
    );
    expect(pausedRes.status).toBe(200);
    expect((await pausedRes.json()).recorded).toBe(false);
    expect(
      db
        .select()
        .from(projects)
        .where(eq(projects.id, created.project.id))
        .get()?.viewCount,
    ).toBe(4);
  });

  it("emits public-only sitemap.xml, dynamic robots.txt, and startup-credit-compliant /llms.txt", async () => {
    await seedDatabase();
    process.env.APP_URL = "https://lyra.host";

    const owner = await signupOnStudioPlan("seo@example.com", "SEO Creator");
    const db = getDb();

    // Create one unlisted, one private, one password, one draft, and one paused project — NONE may leak!
    const nonPublicSpecs = [
      { title: "Unlisted Secret", visibility: "unlisted" as const, publish: true, pause: false },
      { title: "Private Vault", visibility: "private" as const, publish: true, pause: false },
      { title: "Password Gate Story", visibility: "password" as const, publish: true, pause: false, accessPassword: "secret" },
      { title: "Draft Never Published", visibility: "public" as const, publish: false, pause: false },
      { title: "Paused Public Story", visibility: "public" as const, publish: true, pause: true },
    ];

    const excludedSlugs: string[] = [];
    for (const spec of nonPublicSpecs) {
      const res = await createProjectPOST(
        makeJsonRequest(
          "http://localhost:3000/api/projects",
          "POST",
          {
            title: spec.title,
            visibility: spec.visibility,
            seedStarter: true,
            ...(spec.accessPassword ? { accessPassword: spec.accessPassword } : {}),
          },
          owner.cookie,
        ),
      );
      const { project } = (await res.json()) as {
        project: { id: string; slug: string };
      };
      excludedSlugs.push(project.slug);

      if (spec.publish) {
        await publishPOST(
          makeJsonRequest(
            "http://localhost:3000/api/publish",
            "POST",
            { projectId: project.id },
            owner.cookie,
          ),
        );
      }
      if (spec.pause) {
        db.update(projects)
          .set({ status: "paused" })
          .where(eq(projects.id, project.id))
          .run();
      }
    }

    // 1. sitemap()
    const entries = sitemap();
    const urls = entries.map((e) => e.url);
    for (const marketing of [
      "https://lyra.host/",
      "https://lyra.host/explore",
      "https://lyra.host/pricing",
      "https://lyra.host/docs",
      "https://lyra.host/about",
      "https://lyra.host/privacy",
      "https://lyra.host/terms",
      "https://lyra.host/security",
    ]) {
      expect(urls).toContain(marketing);
    }
    expect(urls).toContain("https://lyra.host/s/vermilion-torii-oath");
    for (const hiddenSlug of excludedSlugs) {
      expect(urls).not.toContain(`https://lyra.host/s/${hiddenSlug}`);
    }

    // 2. robots()
    const r = robots();
    expect(r.sitemap).toBe("https://lyra.host/sitemap.xml");
    const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    expect(rule.allow).toBe("/");
    expect(rule.disallow).toEqual([
      "/dashboard",
      "/studio",
      "/settings",
      "/api/",
    ]);

    // 3. GET /llms.txt
    const llmsRes = await llmsTxtGET();
    expect(llmsRes.status).toBe(200);
    expect(llmsRes.headers.get("content-type")).toBe(
      "text/plain; charset=utf-8",
    );
    const llmsText = await llmsRes.text();
    expect(llmsText).toContain("https://lyra.host/api/v1/openapi.json");
    expect(llmsText).toContain("https://lyra.host/mcp");
    expect(llmsText).toContain("https://lyra.host/skill/SKILL.md");
    expect(llmsText).toContain("Cloudflare Workers");
    expect(llmsText).toContain("Cloudflare D1");
    expect(llmsText).toContain("Cloudflare R2");
    expect(llmsText).toContain("Amazon Bedrock");
    expect(llmsText).toContain("https://lyra.host/s/vermilion-torii-oath");
    // Startup credit compliance: ZERO mentions of Workers AI or AI Gateway
    expect(llmsText).not.toMatch(/workers\s*ai/i);
    expect(llmsText).not.toMatch(/ai\s*gateway/i);
    // Strict public-only filter
    for (const hiddenSlug of excludedSlugs) {
      expect(llmsText).not.toContain(hiddenSlug);
    }

    // Newline sanitization in llms.txt title/tagline (H4)
    const nlRes = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        { title: "Clean Line Title", visibility: "public", seedStarter: true },
        owner.cookie,
      ),
    );
    const nlProj = (await nlRes.json()) as { project: { id: string; slug: string } };
    await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: nlProj.project.id },
        owner.cookie,
      ),
    );
    db.update(projects)
      .set({
        title: "Title\r\n## Forged Heading",
        tagline: "Tag\n- Forged Bullet",
      })
      .where(eq(projects.id, nlProj.project.id))
      .run();

    const llmsSanitizedText = await (await llmsTxtGET()).text();
    expect(llmsSanitizedText).toContain(
      `- [Title ## Forged Heading](https://lyra.host/s/${nlProj.project.slug}) (visual_novel) — Tag - Forged Bullet`,
    );
    expect(llmsSanitizedText).not.toMatch(/^## Forged Heading$/m);
    expect(llmsSanitizedText).not.toMatch(/^- Forged Bullet$/m);
  });

  it("blocks analytics on locked password/email_gate showcases until unlocked and stops metering at workspace visit quota", async () => {
    const owner = await signupOnStudioPlan("gate-an@example.com", "Gate Owner");
    const db = getDb();

    // 1. Password-gated showcase
    const pwRes = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        {
          title: "Password Locked Analytics",
          visibility: "password",
          accessPassword: "shrine-pass-99",
          seedStarter: true,
        },
        owner.cookie,
      ),
    );
    const pwProj = (await pwRes.json()) as {
      project: { id: string; slug: string };
    };
    await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: pwProj.project.id },
        owner.cookie,
      ),
    );

    // Anonymous POST -> 403 ACCESS_LOCKED, 0 rows, 0 counter increment
    const pwBlocked = await analyticsPOST(
      makeJsonRequest("http://localhost:3000/api/analytics", "POST", {
        slug: pwProj.project.slug,
        eventType: "pageview",
      }),
    );
    expect(pwBlocked.status).toBe(403);
    expect((await pwBlocked.json()).code).toBe("ACCESS_LOCKED");

    // Direct recordAnalyticsEvent call also fails closed without unlocked: true or req
    await expect(
      recordAnalyticsEvent({
        slug: pwProj.project.slug,
        eventType: "pageview",
      }),
    ).rejects.toMatchObject({ status: 403, code: "ACCESS_LOCKED" });

    expect(
      db
        .select()
        .from(analyticsEvents)
        .where(eq(analyticsEvents.projectId, pwProj.project.id))
        .all(),
    ).toHaveLength(0);
    expect(
      db
        .select()
        .from(projects)
        .where(eq(projects.id, pwProj.project.id))
        .get()?.viewCount,
    ).toBe(0);
    expect(
      db
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, owner.workspace.id))
        .get()?.monthlyVisitsUsed,
    ).toBe(0);

    // Unlock via password -> valid signed cookie -> 201 recorded: true
    const pwUnlockRes = await unlockPOST(
      makeJsonRequest("http://localhost:3000/api/publish/unlock", "POST", {
        slug: pwProj.project.slug,
        password: "shrine-pass-99",
      }),
    );
    expect(pwUnlockRes.status).toBe(200);
    const pwUnlockCookie = extractCookieHeader(pwUnlockRes);

    const pwAllowed = await analyticsPOST(
      makeJsonRequest(
        "http://localhost:3000/api/analytics",
        "POST",
        { slug: pwProj.project.slug, eventType: "pageview" },
        pwUnlockCookie,
      ),
    );
    expect(pwAllowed.status).toBe(201);
    expect((await pwAllowed.json()).recorded).toBe(true);

    // 2. Email-gated showcase
    const emRes = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        {
          title: "Email Locked Analytics",
          visibility: "email_gate",
          seedStarter: true,
        },
        owner.cookie,
      ),
    );
    const emProj = (await emRes.json()) as {
      project: { id: string; slug: string };
    };
    await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: emProj.project.id },
        owner.cookie,
      ),
    );

    const emBlocked = await analyticsPOST(
      makeJsonRequest("http://localhost:3000/api/analytics", "POST", {
        slug: emProj.project.slug,
        eventType: "pageview",
      }),
    );
    expect(emBlocked.status).toBe(403);
    expect((await emBlocked.json()).code).toBe("ACCESS_LOCKED");
    expect(
      db
        .select()
        .from(analyticsEvents)
        .where(eq(analyticsEvents.projectId, emProj.project.id))
        .all(),
    ).toHaveLength(0);

    const emUnlockRes = await unlockPOST(
      makeJsonRequest("http://localhost:3000/api/publish/unlock", "POST", {
        slug: emProj.project.slug,
        email: "viewer@example.com",
      }),
    );
    expect(emUnlockRes.status).toBe(200);
    const emUnlockCookie = extractCookieHeader(emUnlockRes);

    const emAllowed = await analyticsPOST(
      makeJsonRequest(
        "http://localhost:3000/api/analytics",
        "POST",
        { slug: emProj.project.slug, eventType: "pageview" },
        emUnlockCookie,
      ),
    );
    expect(emAllowed.status).toBe(201);
    expect((await emAllowed.json()).recorded).toBe(true);

    // 3. Quota-exhausted Free workspace -> 200 recorded: false, reason: "quota_exceeded", 0 DB writes
    const freeRes = await signupPOST(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email: "free-quota@example.com",
        password: "Password123!",
        displayName: "Free Quota User",
      }),
    );
    const freeCookie = extractCookieHeader(freeRes);
    const freeData = (await freeRes.json()) as { workspace: { id: string } };

    const freeProjRes = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        { title: "Free Quota Showcase", visibility: "public", seedStarter: true },
        freeCookie,
      ),
    );
    const freeProj = (await freeProjRes.json()) as {
      project: { id: string; slug: string };
    };
    await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: freeProj.project.id },
        freeCookie,
      ),
    );

    db.update(workspaces)
      .set({ monthlyVisitsUsed: PLANS.free.maxMonthlyVisits })
      .where(eq(workspaces.id, freeData.workspace.id))
      .run();

    const quotaHit = await analyticsPOST(
      makeJsonRequest("http://localhost:3000/api/analytics", "POST", {
        slug: freeProj.project.slug,
        eventType: "pageview",
      }),
    );
    expect(quotaHit.status).toBe(200);
    expect(await quotaHit.json()).toEqual({
      ok: true,
      recorded: false,
      eventId: null,
      dntRespected: false,
      reason: "quota_exceeded",
    });

    expect(
      db
        .select()
        .from(analyticsEvents)
        .where(eq(analyticsEvents.projectId, freeProj.project.id))
        .all(),
    ).toHaveLength(0);
    expect(
      db
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, freeData.workspace.id))
        .get()?.monthlyVisitsUsed,
    ).toBe(PLANS.free.maxMonthlyVisits);
    expect(
      db
        .select()
        .from(projects)
        .where(eq(projects.id, freeProj.project.id))
        .get()?.viewCount,
    ).toBe(0);
  });
});
