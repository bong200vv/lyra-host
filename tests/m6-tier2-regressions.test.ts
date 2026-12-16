import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { POST as generatePOST } from "@/app/api/generate/route";
import { POST as mcpPOST } from "@/app/api/mcp/route";
import {
  PATCH as projectPATCH,
} from "@/app/api/projects/[projectId]/route";
import { POST as createScenePOST } from "@/app/api/projects/[projectId]/scenes/route";
import { POST as createProjectPOST } from "@/app/api/projects/route";
import { GET as accessCheckGET } from "@/app/api/publish/access-check/route";
import {
  GET as leadsGET,
  POST as leadsPOST,
} from "@/app/api/publish/leads/route";
import { POST as publishPOST } from "@/app/api/publish/route";
import {
  GET as v1TopDomainsGET,
  POST as v1TopDomainsPOST,
} from "@/app/api/v1/domains/route";
import { DELETE as v1KeyDELETE } from "@/app/api/v1/keys/[keyId]/route";
import { POST as v1KeysPOST } from "@/app/api/v1/keys/route";
import { GET as openApiGET } from "@/app/api/v1/openapi.json/route";
import { PATCH as v1ProjectPATCH } from "@/app/api/v1/projects/[projectId]/route";
import { POST as v1ProjectsPOST } from "@/app/api/v1/projects/route";
import {
  DELETE as memberDELETE,
  PATCH as memberPATCH,
} from "@/app/api/workspaces/[id]/members/[memberId]/route";
import { POST as workspaceMembersPOST } from "@/app/api/workspaces/[id]/members/route";
import { GET as ogSvgGET } from "@/app/s/[slug]/og/route";
import sitemap from "@/app/sitemap";
import {
  loadExploreGalleryData,
  queryPublicShowcases,
} from "@/components/marketing/showcase-queries";
import { getDb } from "@/db";
import { releases, workspaceMembers, workspaces } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import {
  getWorldBackdropMediaUrls,
  renderCharacterPortraitSvg,
  resolveProjectCoverUrl,
} from "@/lib/anime-art";
import { resetRateLimitsForTests } from "@/lib/api-keys";
import { resolveSafeRedirect } from "@/lib/auth/redirect";
import {
  resetPublishLocksForTests,
  resetWebhookEventDispatcherForTests,
  resolveHostedAccessBySlug,
} from "@/lib/publishing";
import { resetStorageAdapterCacheForTests } from "@/lib/storage";
import type { TimeOfDay, WorldPack } from "@/lib/types";
import {
  createIsolatedTestDb,
  extractCookieHeader,
  makeJsonRequest,
  type IsolatedTestDb,
} from "./helpers/test-db";

const OPEN_REDIRECT_VECTORS: readonly string[] = [
  "//evil.example",
  "/\\evil.example",
  "https://evil.example",
  "http://evil.example",
  "\\\\evil.example",
  "/\t/evil.example",
  "/\n/evil.example",
  "javascript:alert(1)",
  "data:text/html,hi",
  "//user:pass@evil.example",
  "/\\\\evil.example/phish",
  "///evil.example",
  "//evil.example/%2f..",
];

const XSS_PAYLOADS: readonly string[] = [
  '<script>window.__lyraXss=1</script>',
  '<img src=x onerror="window.__lyraXss=2">',
  "javascript:alert(1)",
];

function bearerReq(
  url: string,
  method: string,
  token: string,
  body?: unknown,
): Request {
  const headers = new Headers();
  headers.set("Authorization", `Bearer ${token}`);
  if (body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  return new Request(url, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function signupAccount(email: string, displayName: string) {
  const res = await signupPOST(
    makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
      email,
      password: "Password123!",
      displayName,
    }),
  );
  expect(res.status).toBe(201);
  const data = (await res.json()) as {
    user: { id: string; email: string; handle: string };
    workspace: { id: string; plan: string };
  };
  return {
    cookie: extractCookieHeader(res),
    user: data.user,
    workspace: data.workspace,
  };
}

async function mintApiKey(
  cookie: string,
  name: string,
  scopes: string[],
): Promise<{ id: string; key: string }> {
  const res = await v1KeysPOST(
    makeJsonRequest(
      "http://localhost:3000/api/v1/keys",
      "POST",
      { name, scopes },
      cookie,
    ),
  );
  expect(res.status).toBe(201);
  const body = (await res.json()) as { apiKey: { id: string }; key: string };
  return { id: body.apiKey.id, key: body.key };
}

describe("M6 Tier 2 Regressions — Status Lifecycle, /explore SSR, /api/v1/domains & Hardening", () => {
  let testDb: IsolatedTestDb;
  let storageDir: string;
  let prevStorageDriver: string | undefined;
  let prevStorageDir: string | undefined;
  let prevAwsKey: string | undefined;
  let prevAwsSecret: string | undefined;
  let prevBedrockModel: string | undefined;

  beforeEach(() => {
    testDb = createIsolatedTestDb();
    storageDir = fs.mkdtempSync(path.join(os.tmpdir(), "lyra-m6-t2-reg-"));
    prevStorageDriver = process.env.STORAGE_DRIVER;
    prevStorageDir = process.env.LOCAL_STORAGE_DIR;
    prevAwsKey = process.env.AWS_ACCESS_KEY_ID;
    prevAwsSecret = process.env.AWS_SECRET_ACCESS_KEY;
    prevBedrockModel = process.env.BEDROCK_MODEL_ID;
    process.env.STORAGE_DRIVER = "local";
    process.env.LOCAL_STORAGE_DIR = storageDir;
    delete process.env.AWS_ACCESS_KEY_ID;
    delete process.env.AWS_SECRET_ACCESS_KEY;
    delete process.env.BEDROCK_MODEL_ID;
    resetRateLimitsForTests();
    resetStorageAdapterCacheForTests();
    resetPublishLocksForTests();
    resetWebhookEventDispatcherForTests();
  });

  afterEach(() => {
    resetRateLimitsForTests();
    resetPublishLocksForTests();
    resetWebhookEventDispatcherForTests();
    resetStorageAdapterCacheForTests();
    if (prevStorageDriver === undefined) delete process.env.STORAGE_DRIVER;
    else process.env.STORAGE_DRIVER = prevStorageDriver;
    if (prevStorageDir === undefined) delete process.env.LOCAL_STORAGE_DIR;
    else process.env.LOCAL_STORAGE_DIR = prevStorageDir;
    if (prevAwsKey === undefined) delete process.env.AWS_ACCESS_KEY_ID;
    else process.env.AWS_ACCESS_KEY_ID = prevAwsKey;
    if (prevAwsSecret === undefined) delete process.env.AWS_SECRET_ACCESS_KEY;
    else process.env.AWS_SECRET_ACCESS_KEY = prevAwsSecret;
    if (prevBedrockModel === undefined) delete process.env.BEDROCK_MODEL_ID;
    else process.env.BEDROCK_MODEL_ID = prevBedrockModel;
    fs.rmSync(storageDir, { recursive: true, force: true });
    testDb.cleanup();
  });

  async function createProjectWithScene(
    cookie: string,
    overrides: Record<string, unknown> = {},
    dialogue = "PAUSED_DIALOGUE_HIDDEN",
  ) {
    const createRes = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        {
          title: "Pause Lifecycle Showcase",
          format: "visual_novel",
          visibility: "public",
          ...overrides,
        },
        cookie,
      ),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      project: { id: string; slug: string; status: string };
    };

    const sceneRes = await createScenePOST(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${created.project.id}/scenes`,
        "POST",
        {
          title: "Opening Cut",
          worldPack: "kyoto_shrine",
          timeOfDay: "dusk",
          atmosphere: "sakura",
          narration: "Rain settles across the cedar eaves.",
          dialogue,
        },
        cookie,
      ),
      { params: Promise.resolve({ projectId: created.project.id }) },
    );
    expect(sceneRes.status).toBe(201);

    return created.project;
  }

  async function publishProject(cookie: string, projectId: string) {
    const res = await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId, commitMessage: "Initial release" },
        cookie,
      ),
    );
    expect(res.status).toBe(201);
    return res;
  }

  describe("Defect #1 (T2-27): Project status update & pause lifecycle", () => {
    it("enforces activeReleaseId guard, pauses/resumes/unpublishes cleanly, and hides paused private showcases from outsiders", async () => {
      const owner = await signupAccount("pause-owner@lyra.host", "Pause Owner");
      const outsider = await signupAccount(
        "pause-outsider@lyra.host",
        "Pause Outsider",
      );

      // Upgrade owner to creator so we can test private + paused precedence too
      getDb()
        .update(workspaces)
        .set({ plan: "creator" })
        .where(eq(workspaces.id, owner.workspace.id))
        .run();

      const proj = await createProjectWithScene(owner.cookie);

      // 1. Draft without active release cannot jump directly to published or paused
      for (const blockedStatus of ["published", "paused"] as const) {
        const blockedRes = await projectPATCH(
          makeJsonRequest(
            `http://localhost:3000/api/projects/${proj.id}`,
            "PATCH",
            { status: blockedStatus },
            owner.cookie,
          ),
          { params: Promise.resolve({ projectId: proj.id }) },
        );
        expect(blockedRes.status).toBe(400);
        const blockedBody = (await blockedRes.json()) as { code: string };
        expect(blockedBody.code).toBe("NO_ACTIVE_RELEASE");
      }

      // Invalid status rejected with 400
      const invalidStatusRes = await projectPATCH(
        makeJsonRequest(
          `http://localhost:3000/api/projects/${proj.id}`,
          "PATCH",
          { status: "archived" },
          owner.cookie,
        ),
        { params: Promise.resolve({ projectId: proj.id }) },
      );
      expect(invalidStatusRes.status).toBe(400);

      // 2. Publish -> Pause
      await publishProject(owner.cookie, proj.id);

      const pauseRes = await projectPATCH(
        makeJsonRequest(
          `http://localhost:3000/api/projects/${proj.id}`,
          "PATCH",
          { status: "paused" },
          owner.cookie,
        ),
        { params: Promise.resolve({ projectId: proj.id }) },
      );
      expect(pauseRes.status).toBe(200);
      const pausedPayload = (await pauseRes.json()) as {
        project: { status: string };
      };
      expect(pausedPayload.project.status).toBe("paused");

      // 3. Hosted access returns paused with zero snapshot/dialogue leak
      const viewerOutcome = await resolveHostedAccessBySlug(proj.slug, {
        mode: "viewer",
      });
      expect(viewerOutcome).toEqual({
        kind: "paused",
        reason: "project_paused",
        slug: proj.slug,
      });
      expect(JSON.stringify(viewerOutcome)).not.toContain(
        "PAUSED_DIALOGUE_HIDDEN",
      );

      // Access-check returns 200+noindex for /s and 403+noEmbed for /embed
      const acViewerRes = await accessCheckGET(
        new Request(
          `http://localhost:3000/api/publish/access-check?route=s&slug=${proj.slug}`,
        ),
      );
      expect(await acViewerRes.json()).toEqual({
        exists: true,
        status: "paused",
        httpStatus: 200,
        allowEmbed: false,
        noIndex: true,
      });

      const acEmbedRes = await accessCheckGET(
        new Request(
          `http://localhost:3000/api/publish/access-check?route=embed&slug=${proj.slug}`,
        ),
      );
      expect(await acEmbedRes.json()).toEqual({
        exists: true,
        status: "paused",
        httpStatus: 403,
        allowEmbed: false,
        noIndex: true,
      });

      // Excluded from /explore and /sitemap.xml
      expect(
        queryPublicShowcases().some((item) => item.slug === proj.slug),
      ).toBe(false);
      expect(
        sitemap().some((entry) => entry.url.endsWith(`/s/${proj.slug}`)),
      ).toBe(false);

      // 4. Private + paused: outsider gets forbidden_private (403), owner sees paused
      const makePrivateRes = await projectPATCH(
        makeJsonRequest(
          `http://localhost:3000/api/projects/${proj.id}`,
          "PATCH",
          { visibility: "private" },
          owner.cookie,
        ),
        { params: Promise.resolve({ projectId: proj.id }) },
      );
      expect(makePrivateRes.status).toBe(200);

      const outsiderOutcome = await resolveHostedAccessBySlug(proj.slug, {
        mode: "viewer",
        req: new Request(`http://localhost:3000/s/${proj.slug}`, {
          headers: { Cookie: outsider.cookie },
        }),
      });
      expect(outsiderOutcome).toEqual({
        kind: "forbidden_private",
        slug: proj.slug,
      });

      const ownerOutcome = await resolveHostedAccessBySlug(proj.slug, {
        mode: "viewer",
        req: new Request(`http://localhost:3000/s/${proj.slug}`, {
          headers: { Cookie: owner.cookie },
        }),
      });
      expect(ownerOutcome).toEqual({
        kind: "paused",
        reason: "project_paused",
        slug: proj.slug,
      });

      // 5. Switch back to public, resume paused -> published, then unpublish -> draft
      const resumeRes = await projectPATCH(
        makeJsonRequest(
          `http://localhost:3000/api/projects/${proj.id}`,
          "PATCH",
          { visibility: "public", status: "published" },
          owner.cookie,
        ),
        { params: Promise.resolve({ projectId: proj.id }) },
      );
      expect(resumeRes.status).toBe(200);
      expect(
        (await resolveHostedAccessBySlug(proj.slug, { mode: "viewer" })).kind,
      ).toBe("allowed");

      const unpublishRes = await projectPATCH(
        makeJsonRequest(
          `http://localhost:3000/api/projects/${proj.id}`,
          "PATCH",
          { status: "draft" },
          owner.cookie,
        ),
        { params: Promise.resolve({ projectId: proj.id }) },
      );
      expect(unpublishRes.status).toBe(200);
      expect(
        (await resolveHostedAccessBySlug(proj.slug, { mode: "viewer" })).kind,
      ).toBe("not_found");
    });

    it("enforces identical status transitions and NO_ACTIVE_RELEASE guard on REST v1 PATCH /api/v1/projects/[projectId]", async () => {
      const owner = await signupAccount(
        "v1-status-owner@lyra.host",
        "V1 Status Owner",
      );
      const { key } = await mintApiKey(owner.cookie, "V1 Status Key", [
        "projects:read",
        "projects:write",
        "publish:write",
      ]);

      const createRes = await v1ProjectsPOST(
        bearerReq("http://localhost:3000/api/v1/projects", "POST", key, {
          title: "V1 Status Showcase",
        }),
      );
      expect(createRes.status).toBe(201);
      const { project } = (await createRes.json()) as {
        project: { id: string; slug: string };
      };

      // Draft -> paused blocked with 400 NO_ACTIVE_RELEASE
      const draftPause = await v1ProjectPATCH(
        bearerReq(
          `http://localhost:3000/api/v1/projects/${project.id}`,
          "PATCH",
          key,
          { status: "paused" },
        ),
        { params: Promise.resolve({ projectId: project.id }) },
      );
      expect(draftPause.status).toBe(400);
      expect(((await draftPause.json()) as { code: string }).code).toBe(
        "NO_ACTIVE_RELEASE",
      );

      // Publish, then pause & resume via v1
      await publishProject(owner.cookie, project.id);

      const v1Pause = await v1ProjectPATCH(
        bearerReq(
          `http://localhost:3000/api/v1/projects/${project.id}`,
          "PATCH",
          key,
          { status: "paused" },
        ),
        { params: Promise.resolve({ projectId: project.id }) },
      );
      expect(v1Pause.status).toBe(200);
      expect(
        ((await v1Pause.json()) as { project: { status: string } }).project
          .status,
      ).toBe("paused");

      const v1Resume = await v1ProjectPATCH(
        bearerReq(
          `http://localhost:3000/api/v1/projects/${project.id}`,
          "PATCH",
          key,
          { status: "published" },
        ),
        { params: Promise.resolve({ projectId: project.id }) },
      );
      expect(v1Resume.status).toBe(200);
      expect(
        ((await v1Resume.json()) as { project: { status: string } }).project
          .status,
      ).toBe("published");
    });
  });

  describe("Defect #2 (T2-33): /explore server-side query filtering (zero RSC non-match leakage)", () => {
    it("filters non-matching & SQLi queries server-side so zero seeded titles enter RSC props", async () => {
      await seedDatabase();
      const allSeeded = queryPublicShowcases({ sort: "popular", limit: 200 });
      expect(allSeeded.length).toBe(6);

      // No-match query
      const noMatch = loadExploreGalleryData({ q: "zxqv-no-match-9999" });
      expect(noMatch.initialShowcases).toEqual([]);
      expect(noMatch.initialHasFullCatalog).toBe(false);
      const noMatchSerialized = JSON.stringify(noMatch);
      for (const item of allSeeded) {
        expect(noMatchSerialized).not.toContain(item.title);
      }

      // SQL injection probe
      const sqli = loadExploreGalleryData({ q: "' OR '1'='1' --" });
      expect(sqli.initialShowcases).toEqual([]);
      expect(sqli.initialHasFullCatalog).toBe(false);
      const sqliSerialized = JSON.stringify(sqli);
      for (const item of allSeeded) {
        expect(sqliSerialized).not.toContain(item.title);
      }

      // Unknown format normalizes cleanly to "all" with full catalog
      const unknownFormat = loadExploreGalleryData({
        format: "unknown_format_999",
      });
      expect(unknownFormat.initialFormat).toBe("all");
      expect(unknownFormat.initialHasFullCatalog).toBe(true);
      expect(unknownFormat.initialShowcases.length).toBe(6);

      // Unfiltered query returns full catalog for instant client-side filtering
      const unfiltered = loadExploreGalleryData({});
      expect(unfiltered.initialHasFullCatalog).toBe(true);
      expect(unfiltered.initialShowcases.length).toBe(6);

      // Valid format filter narrows server-side and marks partial catalog
      const codexOnly = loadExploreGalleryData({ format: "character_codex" });
      expect(codexOnly.initialHasFullCatalog).toBe(false);
      expect(codexOnly.initialShowcases.length).toBeGreaterThan(0);
      expect(
        codexOnly.initialShowcases.every((s) => s.format === "character_codex"),
      ).toBe(true);
    });
  });

  describe("Defect #3 (T2-36): Top-level /api/v1/domains route & OpenAPI parity", () => {
    it("enforces auth, scopes, plan gates, validation, uniqueness, anti-IDOR, and OpenAPI schema", async () => {
      const ownerA = await signupAccount("v1-dom-a@lyra.host", "Domain Owner A");
      const ownerB = await signupAccount("v1-dom-b@lyra.host", "Domain Owner B");

      const projA = await createProjectWithScene(ownerA.cookie, {
        title: "Domain Target A",
      });

      // 1. Unauthenticated / malformed / revoked keys -> 401
      const unauthPost = await v1TopDomainsPOST(
        makeJsonRequest("http://localhost:3000/api/v1/domains", "POST", {
          projectId: projA.id,
          hostname: "unauth.studio.example",
        }),
      );
      expect(unauthPost.status).toBe(401);

      const badBearer = await v1TopDomainsPOST(
        bearerReq(
          "http://localhost:3000/api/v1/domains",
          "POST",
          "not_a_valid_key",
          { projectId: projA.id, hostname: "bad.studio.example" },
        ),
      );
      expect(badBearer.status).toBe(401);

      const disposableKey = await mintApiKey(ownerA.cookie, "Revocable Key", [
        "domains:write",
      ]);
      const revokeRes = await v1KeyDELETE(
        makeJsonRequest(
          `http://localhost:3000/api/v1/keys/${disposableKey.id}`,
          "DELETE",
          undefined,
          ownerA.cookie,
        ),
        { params: Promise.resolve({ keyId: disposableKey.id }) },
      );
      expect(revokeRes.status).toBe(200);

      const revokedPost = await v1TopDomainsPOST(
        bearerReq(
          "http://localhost:3000/api/v1/domains",
          "POST",
          disposableKey.key,
          { projectId: projA.id, hostname: "revoked.studio.example" },
        ),
      );
      expect(revokedPost.status).toBe(401);

      // 2. projects:read-only key -> 403 INSUFFICIENT_SCOPE (even on Free plan!)
      const readOnlyKey = await mintApiKey(ownerA.cookie, "Read Only Key", [
        "projects:read",
      ]);
      const scopeBlocked = await v1TopDomainsPOST(
        bearerReq(
          "http://localhost:3000/api/v1/domains",
          "POST",
          readOnlyKey.key,
          { projectId: projA.id, hostname: "blocked.scope.example" },
        ),
      );
      expect(scopeBlocked.status).toBe(403);
      expect(((await scopeBlocked.json()) as { code: string }).code).toBe(
        "INSUFFICIENT_SCOPE",
      );

      // 3. domains:write key on Free plan -> 403 PLAN_UPGRADE_REQUIRED
      const domWriteKeyA = await mintApiKey(ownerA.cookie, "Domain Write A", [
        "domains:write",
        "projects:read",
      ]);
      const freeBlocked = await v1TopDomainsPOST(
        bearerReq(
          "http://localhost:3000/api/v1/domains",
          "POST",
          domWriteKeyA.key,
          { projectId: projA.id, hostname: "free-plan.studio.example" },
        ),
      );
      expect(freeBlocked.status).toBe(403);
      expect(((await freeBlocked.json()) as { code: string }).code).toBe(
        "PLAN_UPGRADE_REQUIRED",
      );

      // 4. Upgrade A & B to Creator -> 201 create, 200 GET list, 409 dup, 400 invalid, 404 cross-tenant
      getDb()
        .update(workspaces)
        .set({ plan: "creator" })
        .where(eq(workspaces.id, ownerA.workspace.id))
        .run();
      getDb()
        .update(workspaces)
        .set({ plan: "creator" })
        .where(eq(workspaces.id, ownerB.workspace.id))
        .run();

      const invalidHostRes = await v1TopDomainsPOST(
        bearerReq(
          "http://localhost:3000/api/v1/domains",
          "POST",
          domWriteKeyA.key,
          { projectId: projA.id, hostname: "https://bad.example/path" },
        ),
      );
      expect(invalidHostRes.status).toBe(400);

      const createdRes = await v1TopDomainsPOST(
        bearerReq(
          "http://localhost:3000/api/v1/domains",
          "POST",
          domWriteKeyA.key,
          { projectId: projA.id, hostname: "showcase.studio-a.example" },
        ),
      );
      expect(createdRes.status).toBe(201);
      expect(createdRes.headers.get("X-RateLimit-Limit")).toBeTruthy();
      const createdBody = (await createdRes.json()) as {
        domain: { id: string; hostname: string; projectId: string };
        dnsInstructions: { cnameTarget: string };
      };
      expect(createdBody.domain.hostname).toBe("showcase.studio-a.example");
      expect(createdBody.domain.projectId).toBe(projA.id);
      expect(createdBody.dnsInstructions.cnameTarget).toContain("lyra.host");

      // GET workspace-scoped and project-scoped lists
      const listWsRes = await v1TopDomainsGET(
        bearerReq("http://localhost:3000/api/v1/domains", "GET", domWriteKeyA.key),
      );
      expect(listWsRes.status).toBe(200);
      const listWsBody = (await listWsRes.json()) as {
        workspaceId: string;
        domains: Array<{ hostname: string }>;
        customDomainsEnabled: boolean;
      };
      expect(listWsBody.workspaceId).toBe(ownerA.workspace.id);
      expect(listWsBody.customDomainsEnabled).toBe(true);
      expect(listWsBody.domains.map((d) => d.hostname)).toContain(
        "showcase.studio-a.example",
      );

      const listProjRes = await v1TopDomainsGET(
        bearerReq(
          `http://localhost:3000/api/v1/domains?projectId=${projA.id}`,
          "GET",
          readOnlyKey.key,
        ),
      );
      expect(listProjRes.status).toBe(200);
      const listProjBody = (await listProjRes.json()) as {
        projectId: string;
        domains: Array<{ hostname: string }>;
      };
      expect(listProjBody.projectId).toBe(projA.id);
      expect(listProjBody.domains.length).toBe(1);

      // Duplicate hostname -> 409 HOSTNAME_TAKEN
      const dupRes = await v1TopDomainsPOST(
        bearerReq(
          "http://localhost:3000/api/v1/domains",
          "POST",
          domWriteKeyA.key,
          { projectId: projA.id, hostname: "showcase.studio-a.example" },
        ),
      );
      expect(dupRes.status).toBe(409);
      expect(((await dupRes.json()) as { code: string }).code).toBe(
        "HOSTNAME_TAKEN",
      );

      // Cross-workspace anti-IDOR -> 404 PROJECT_NOT_FOUND
      const domWriteKeyB = await mintApiKey(ownerB.cookie, "Domain Write B", [
        "domains:write",
        "projects:read",
      ]);
      const crossTenantPost = await v1TopDomainsPOST(
        bearerReq(
          "http://localhost:3000/api/v1/domains",
          "POST",
          domWriteKeyB.key,
          { projectId: projA.id, hostname: "hijack.studio-b.example" },
        ),
      );
      expect(crossTenantPost.status).toBe(404);
      expect(((await crossTenantPost.json()) as { code: string }).code).toBe(
        "PROJECT_NOT_FOUND",
      );

      const crossTenantGet = await v1TopDomainsGET(
        bearerReq(
          `http://localhost:3000/api/v1/domains?projectId=${projA.id}`,
          "GET",
          domWriteKeyB.key,
        ),
      );
      expect(crossTenantGet.status).toBe(404);

      // OpenAPI spec documents both /api/v1/domains and UpdateProjectRequest.status
      const openApiRes = await openApiGET();
      expect(openApiRes.status).toBe(200);
      const spec = (await openApiRes.json()) as {
        paths: Record<string, { get?: unknown; post?: unknown }>;
        components: {
          schemas: {
            UpdateProjectRequest: {
              properties: { status?: { enum?: string[] } };
            };
          };
        };
      };
      expect(spec.paths["/api/v1/domains"]?.get).toBeDefined();
      expect(spec.paths["/api/v1/domains"]?.post).toBeDefined();
      expect(
        spec.components.schemas.UpdateProjectRequest.properties.status?.enum,
      ).toEqual(["draft", "published", "paused"]);
    });
  });

  describe("Hardening H1 (T2-16): POST /api/publish Content-Type validation", () => {
    it("rejects non-JSON Content-Type with 415 even when body is valid JSON and accepts application/json; charset=utf-8", async () => {
      const owner = await signupAccount("pub-mime@lyra.host", "Publish Mime");
      const proj = await createProjectWithScene(owner.cookie);

      // Binary payload with disallowed Content-Type -> 415
      const binaryRes = await publishPOST(
        new Request("http://localhost:3000/api/publish", {
          method: "POST",
          headers: {
            "Content-Type": "application/x-msdownload",
            Cookie: owner.cookie,
          },
          body: "MZ_FAKE_BINARY_EXECUTABLE",
        }),
      );
      expect(binaryRes.status).toBe(415);
      expect(((await binaryRes.json()) as { code: string }).code).toBe(
        "UNSUPPORTED_MEDIA_TYPE",
      );

      // Valid JSON payload disguised under disallowed Content-Type -> still 415 & zero releases created
      const spoofedJsonRes = await publishPOST(
        new Request("http://localhost:3000/api/publish", {
          method: "POST",
          headers: {
            "Content-Type": "application/x-msdownload",
            Cookie: owner.cookie,
          },
          body: JSON.stringify({ projectId: proj.id }),
        }),
      );
      expect(spoofedJsonRes.status).toBe(415);
      expect(((await spoofedJsonRes.json()) as { code: string }).code).toBe(
        "UNSUPPORTED_MEDIA_TYPE",
      );
      expect(
        getDb()
          .select()
          .from(releases)
          .where(eq(releases.projectId, proj.id))
          .all(),
      ).toHaveLength(0);

      // Valid application/json; charset=utf-8 -> 201
      const okRes = await publishPOST(
        new Request("http://localhost:3000/api/publish", {
          method: "POST",
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            Cookie: owner.cookie,
          },
          body: JSON.stringify({ projectId: proj.id }),
        }),
      );
      expect(okRes.status).toBe(201);
    });
  });

  describe("Security & Boundary Regressions (Open-Redirect, XSS, Wave 1 Media, AI Provider, Last-Owner, Pre-Unlock)", () => {
    it("blocks all 13 open-redirect vectors while preserving safe relative paths", () => {
      for (const vector of OPEN_REDIRECT_VECTORS) {
        expect(resolveSafeRedirect(vector)).toBe("/");
      }
      expect(resolveSafeRedirect("/dashboard?tab=team#top")).toBe(
        "/dashboard?tab=team#top",
      );
      expect(resolveSafeRedirect("/studio/prj_123")).toBe("/studio/prj_123");
    });

    it("escapes XSS payloads in character portrait SVG and Open Graph SVG route", async () => {
      for (const payload of XSS_PAYLOADS) {
        const svg = renderCharacterPortraitSvg(
          {
            name: payload,
            hairStyle: "short_spiky",
            hairColor: "#1f2430",
            eyeColor: "#c50516",
            accentColor: "#c50516",
            outfitStyle: "academy",
          },
          "determined",
        );
        expect(svg).toContain("<svg");
        expect(svg).not.toContain("<script");
        expect(svg).not.toContain("<img");
        expect(svg).not.toContain('onerror="');
      }

      const owner = await signupAccount("xss-og@lyra.host", "XSS OG Owner");
      const proj = await createProjectWithScene(owner.cookie, {
        title: `XSS OG ${XSS_PAYLOADS[0]}`,
        tagline: XSS_PAYLOADS[1],
      });
      await publishProject(owner.cookie, proj.id);

      const ogRes = await ogSvgGET(
        new Request(`http://localhost:3000/s/${proj.slug}/og`),
        { params: Promise.resolve({ slug: proj.slug }) },
      );
      expect(ogRes.status).toBe(200);
      const ogText = await ogRes.text();
      expect(ogText).toContain("<svg");
      expect(ogText).not.toContain("<script");
      expect(ogText).not.toContain("<img");
      expect(ogText).not.toContain('onerror="');
    });

    it("guards Wave 1 media URL resolvers against untrusted runtime worldPack, timeOfDay, and XSS/traversal slugs", () => {
      const untrustedPack = "../etc/passwd" as unknown as WorldPack;
      const untrustedTime = "javascript:alert(1)" as unknown as TimeOfDay;

      const urls = getWorldBackdropMediaUrls(untrustedPack, untrustedTime);
      expect(urls).toEqual({
        webpUrl: "/media/backdrops/kyoto_shrine/dusk.webp",
        thumbUrl: "/media/backdrops/kyoto_shrine/dusk_thumb.webp",
        videoUrl: "/media/backdrops/kyoto_shrine/dusk.mp4",
      });

      const coverFromXss = resolveProjectCoverUrl(
        '../../<script>alert(1)</script>',
        untrustedPack,
        untrustedTime,
      );
      expect(coverFromXss).toBe("/media/backdrops/kyoto_shrine/dusk.webp");

      const coverFlagship = resolveProjectCoverUrl(
        "vermilion-torii-oath",
        "kyoto_shrine",
        "dusk",
      );
      expect(coverFlagship).toBe("/media/covers/vermilion-torii-oath.webp");
    });

    it("validates AI provider errors, SSRF blocking, Free 30-credit ceiling, and credit refund", async () => {
      const owner = await signupAccount("ai-bounds@lyra.host", "AI Bounds");
      const proj = await createProjectWithScene(owner.cookie);

      // Unconfigured bedrock -> 400 without consuming credits
      const bedrockRes = await generatePOST(
        makeJsonRequest(
          "http://localhost:3000/api/generate",
          "POST",
          {
            projectId: proj.id,
            kind: "scene",
            provider: "bedrock",
            prompt: "Rainy shrine encounter at twilight",
          },
          owner.cookie,
        ),
      );
      expect(bedrockRes.status).toBe(400);
      expect(
        getDb()
          .select({ used: workspaces.aiCreditsUsed })
          .from(workspaces)
          .where(eq(workspaces.id, owner.workspace.id))
          .get()?.used,
      ).toBe(0);

      // BYOK SSRF -> 400 SSRF_BLOCKED without consuming credits
      const ssrfRes = await generatePOST(
        makeJsonRequest(
          "http://localhost:3000/api/generate",
          "POST",
          {
            projectId: proj.id,
            kind: "scene",
            provider: "byok",
            prompt: "Cyber skyline chase",
            byok: {
              endpoint: "http://169.254.169.254/latest/meta-data/",
              apiKey: "test-key-1234",
            },
          },
          owner.cookie,
        ),
      );
      expect(ssrfRes.status).toBe(400);
      expect(((await ssrfRes.json()) as { code: string }).code).toBe(
        "SSRF_BLOCKED",
      );
      expect(
        getDb()
          .select({ used: workspaces.aiCreditsUsed })
          .from(workspaces)
          .where(eq(workspaces.id, owner.workspace.id))
          .get()?.used,
      ).toBe(0);

      // Explicit BYOK upstream failure reserves then cleanly refunds the AI credit
      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(
          new Response("Upstream gateway unavailable", { status: 503 }),
        );
      try {
        const failedByokRes = await generatePOST(
          makeJsonRequest(
            "http://localhost:3000/api/generate",
            "POST",
            {
              projectId: proj.id,
              kind: "scene",
              provider: "byok",
              prompt: "Moonlit rooftop standoff",
              byok: {
                endpoint: "https://93.184.216.34/v1/chat/completions",
                apiKey: "test-key-1234",
              },
            },
            owner.cookie,
          ),
        );
        expect(failedByokRes.status).toBe(502);
        expect(
          getDb()
            .select({ used: workspaces.aiCreditsUsed })
            .from(workspaces)
            .where(eq(workspaces.id, owner.workspace.id))
            .get()?.used,
        ).toBe(0);
      } finally {
        fetchSpy.mockRestore();
      }

      // Fast-forward to 29 credits used -> 30th succeeds (200), 31st hits 402 AI_CREDITS_EXHAUSTED
      getDb()
        .update(workspaces)
        .set({ aiCreditsUsed: 29 })
        .where(eq(workspaces.id, owner.workspace.id))
        .run();

      const ok30 = await generatePOST(
        makeJsonRequest(
          "http://localhost:3000/api/generate",
          "POST",
          {
            projectId: proj.id,
            kind: "scene",
            worldPack: "kyoto_shrine",
            prompt: "Final dusk confrontation at the torii gate",
          },
          owner.cookie,
        ),
      );
      expect(ok30.status).toBe(200);

      const blocked31 = await generatePOST(
        makeJsonRequest(
          "http://localhost:3000/api/generate",
          "POST",
          {
            projectId: proj.id,
            kind: "scene",
            worldPack: "kyoto_shrine",
            prompt: "One credit over free quota",
          },
          owner.cookie,
        ),
      );
      expect(blocked31.status).toBe(402);
      expect(((await blocked31.json()) as { code: string }).code).toBe(
        "AI_CREDITS_EXHAUSTED",
      );
    });

    it("enforces transactional LAST_OWNER_PROTECTED on PATCH/DELETE and hands off workspaces.ownerId on multi-owner demotion", async () => {
      const owner1 = await signupAccount("own1@lyra.host", "Owner One");
      const owner2 = await signupAccount("own2@lyra.host", "Owner Two");

      getDb()
        .update(workspaces)
        .set({ plan: "studio" })
        .where(eq(workspaces.id, owner1.workspace.id))
        .run();

      const owner1Membership = getDb()
        .select()
        .from(workspaceMembers)
        .where(eq(workspaceMembers.workspaceId, owner1.workspace.id))
        .get();
      expect(owner1Membership).toBeDefined();
      const owner1MemberId = owner1Membership!.id;

      // Single owner cannot self-demote or self-delete
      const selfDemote = await memberPATCH(
        makeJsonRequest(
          `http://localhost:3000/api/workspaces/${owner1.workspace.id}/members/${owner1MemberId}`,
          "PATCH",
          { role: "admin" },
          owner1.cookie,
        ),
        {
          params: Promise.resolve({
            id: owner1.workspace.id,
            memberId: owner1MemberId,
          }),
        },
      );
      expect(selfDemote.status).toBe(400);
      expect(((await selfDemote.json()) as { code: string }).code).toBe(
        "LAST_OWNER_PROTECTED",
      );

      const selfDelete = await memberDELETE(
        makeJsonRequest(
          `http://localhost:3000/api/workspaces/${owner1.workspace.id}/members/${owner1MemberId}`,
          "DELETE",
          undefined,
          owner1.cookie,
        ),
        {
          params: Promise.resolve({
            id: owner1.workspace.id,
            memberId: owner1MemberId,
          }),
        },
      );
      expect(selfDelete.status).toBe(400);
      expect(((await selfDelete.json()) as { code: string }).code).toBe(
        "LAST_OWNER_PROTECTED",
      );

      // Invite owner2 as admin, promote to owner, then demote owner1 -> workspaces.ownerId hands off to owner2
      const inviteRes = await workspaceMembersPOST(
        makeJsonRequest(
          `http://localhost:3000/api/workspaces/${owner1.workspace.id}/members`,
          "POST",
          { email: owner2.user.email, role: "admin" },
          owner1.cookie,
        ),
        { params: Promise.resolve({ id: owner1.workspace.id }) },
      );
      expect(inviteRes.status).toBe(201);
      const { member: member2 } = (await inviteRes.json()) as {
        member: { id: string };
      };

      const promoteRes = await memberPATCH(
        makeJsonRequest(
          `http://localhost:3000/api/workspaces/${owner1.workspace.id}/members/${member2.id}`,
          "PATCH",
          { role: "owner" },
          owner1.cookie,
        ),
        {
          params: Promise.resolve({
            id: owner1.workspace.id,
            memberId: member2.id,
          }),
        },
      );
      expect(promoteRes.status).toBe(200);

      const handoffDemote = await memberPATCH(
        makeJsonRequest(
          `http://localhost:3000/api/workspaces/${owner1.workspace.id}/members/${owner1MemberId}`,
          "PATCH",
          { role: "admin" },
          owner1.cookie,
        ),
        {
          params: Promise.resolve({
            id: owner1.workspace.id,
            memberId: owner1MemberId,
          }),
        },
      );
      expect(handoffDemote.status).toBe(200);

      const updatedWs = getDb()
        .select({ ownerId: workspaces.ownerId })
        .from(workspaces)
        .where(eq(workspaces.id, owner1.workspace.id))
        .get();
      expect(updatedWs?.ownerId).toBe(owner2.user.id);
    });

    it("guarantees zero pre-unlock metadata/dialogue leakage across locked password, email_gate, private, draft, and rejects bad lead emails", async () => {
      const owner = await signupAccount("gate-owner@lyra.host", "Gate Owner");
      const outsider = await signupAccount(
        "gate-outsider@lyra.host",
        "Gate Outsider",
      );

      getDb()
        .update(workspaces)
        .set({ plan: "creator" })
        .where(eq(workspaces.id, owner.workspace.id))
        .run();

      const pwProj = await createProjectWithScene(
        owner.cookie,
        {
          title: "Secret Password Title",
          visibility: "password",
          accessPassword: "CorrectHorseBattery2026!",
        },
        "NEVER_LEAK_PASSWORD_DIALOGUE",
      );
      await publishProject(owner.cookie, pwProj.id);

      const emailProj = await createProjectWithScene(
        owner.cookie,
        {
          title: "Secret Email Gate Title",
          visibility: "email_gate",
        },
        "NEVER_LEAK_EMAIL_DIALOGUE",
      );
      await publishProject(owner.cookie, emailProj.id);

      const privProj = await createProjectWithScene(
        owner.cookie,
        {
          title: "Secret Private Title",
          visibility: "private",
        },
        "NEVER_LEAK_PRIVATE_DIALOGUE",
      );
      await publishProject(owner.cookie, privProj.id);

      const draftProj = await createProjectWithScene(
        owner.cookie,
        { title: "Secret Draft Title" },
        "NEVER_LEAK_DRAFT_DIALOGUE",
      );

      const pwOutcome = await resolveHostedAccessBySlug(pwProj.slug, {
        mode: "viewer",
      });
      expect(pwOutcome.kind).toBe("gate_password");
      expect(JSON.stringify(pwOutcome)).not.toContain("Secret Password Title");
      expect(JSON.stringify(pwOutcome)).not.toContain(
        "NEVER_LEAK_PASSWORD_DIALOGUE",
      );

      const emailOutcome = await resolveHostedAccessBySlug(emailProj.slug, {
        mode: "viewer",
      });
      expect(emailOutcome.kind).toBe("gate_email");
      expect(JSON.stringify(emailOutcome)).not.toContain(
        "Secret Email Gate Title",
      );
      expect(JSON.stringify(emailOutcome)).not.toContain(
        "NEVER_LEAK_EMAIL_DIALOGUE",
      );

      const privOutcome = await resolveHostedAccessBySlug(privProj.slug, {
        mode: "viewer",
      });
      expect(privOutcome.kind).toBe("forbidden_private");
      expect(JSON.stringify(privOutcome)).not.toContain("Secret Private Title");
      expect(JSON.stringify(privOutcome)).not.toContain(
        "NEVER_LEAK_PRIVATE_DIALOGUE",
      );

      const draftOutcome = await resolveHostedAccessBySlug(draftProj.slug, {
        mode: "viewer",
      });
      expect(draftOutcome.kind).toBe("not_found");
      expect(JSON.stringify(draftOutcome)).not.toContain(
        "NEVER_LEAK_DRAFT_DIALOGUE",
      );

      // Invalid lead emails rejected with 400
      for (const badEmail of [
        "not-an-email",
        "missing@",
        "@domain.com",
        "<script>@evil.com",
      ]) {
        const res = await leadsPOST(
          makeJsonRequest("http://localhost:3000/api/publish/leads", "POST", {
            projectId: emailProj.id,
            email: badEmail,
          }),
        );
        expect(res.status).toBe(400);
      }

      // Unauthorized lead exports blocked (401 anon, 403 outsider)
      const anonLeads = await leadsGET(
        new Request(
          `http://localhost:3000/api/publish/leads?projectId=${emailProj.id}`,
        ),
      );
      expect(anonLeads.status).toBe(401);

      const outsiderLeads = await leadsGET(
        new Request(
          `http://localhost:3000/api/publish/leads?projectId=${emailProj.id}`,
          { headers: { Cookie: outsider.cookie } },
        ),
      );
      expect(outsiderLeads.status).toBe(403);
    });

    it("enforces JSON-RPC 2.0 error distinction on POST /api/mcp (-32700 raw invalid JSON vs -32600 JSON string primitive)", async () => {
      const parseErrRes = await mcpPOST(
        new Request("http://localhost:3000/api/mcp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{not valid json",
        }),
      );
      expect(parseErrRes.status).toBe(400);
      const parseErrBody = (await parseErrRes.json()) as {
        error?: { code: number };
      };
      expect(parseErrBody.error?.code).toBe(-32700);

      const primitiveJsonRes = await mcpPOST(
        new Request("http://localhost:3000/api/mcp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify("{not valid json"),
        }),
      );
      expect(primitiveJsonRes.status).toBe(400);
      const primitiveJsonBody = (await primitiveJsonRes.json()) as {
        error?: { code: number };
      };
      expect(primitiveJsonBody.error?.code).toBe(-32600);
    });
  });
});
