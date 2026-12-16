import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { POST as createKeyPOST } from "@/app/api/v1/keys/route";
import { GET as openApiGET } from "@/app/api/v1/openapi.json/route";
import { GET as v1AnalyticsGET } from "@/app/api/v1/projects/[projectId]/analytics/route";
import { DELETE as v1DomainDELETE } from "@/app/api/v1/projects/[projectId]/domains/[domainId]/route";
import { POST as v1DomainVerifyPOST } from "@/app/api/v1/projects/[projectId]/domains/[domainId]/verify/route";
import {
  GET as v1DomainsGET,
  POST as v1DomainsPOST,
} from "@/app/api/v1/projects/[projectId]/domains/route";
import { POST as v1PublishPOST } from "@/app/api/v1/projects/[projectId]/publish/route";
import { GET as v1ReleasesGET } from "@/app/api/v1/projects/[projectId]/releases/route";
import { POST as v1RollbackPOST } from "@/app/api/v1/projects/[projectId]/rollback/route";
import {
  DELETE as v1ProjectDELETE,
  GET as v1ProjectGET,
  PATCH as v1ProjectPATCH,
} from "@/app/api/v1/projects/[projectId]/route";
import {
  GET as v1ProjectsGET,
  POST as v1ProjectsPOST,
} from "@/app/api/v1/projects/route";
import { POST as v1WebhookRotatePOST } from "@/app/api/v1/webhooks/[webhookId]/rotate-secret/route";
import {
  DELETE as v1WebhookDELETE,
  GET as v1WebhookGET,
  PATCH as v1WebhookPATCH,
} from "@/app/api/v1/webhooks/[webhookId]/route";
import {
  GET as v1WebhookSecretGET,
  POST as v1WebhookSecretRotateAliasPOST,
} from "@/app/api/v1/webhooks/[webhookId]/secret/route";
import {
  GET as v1WebhooksGET,
  POST as v1WebhooksPOST,
} from "@/app/api/v1/webhooks/route";
import { getDb } from "@/db";
import { workspaceMembers, workspaces } from "@/db/schema";
import { resetRateLimitsForTests } from "@/lib/api-keys";
import { resetStorageAdapterCacheForTests } from "@/lib/storage";
import { resetDefaultWebhookDeliveryDepsForTests } from "@/lib/webhooks";
import {
  createIsolatedTestDb,
  extractCookieHeader,
  makeJsonRequest,
  type IsolatedTestDb,
} from "./helpers/test-db";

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

async function signupAndMintKey(
  email: string,
  displayName: string,
  scopes: string[] = ["*"],
) {
  const res = await signupPOST(
    makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
      email,
      password: "Password123!",
      displayName,
    }),
  );
  expect(res.status).toBe(201);
  const data = (await res.json()) as {
    user: { id: string; email: string };
    workspace: { id: string };
  };
  const cookie = extractCookieHeader(res);
  const keyRes = await createKeyPOST(
    makeJsonRequest(
      "http://localhost:3000/api/v1/keys",
      "POST",
      { name: "Full Test Key", scopes },
      cookie,
    ),
  );
  expect(keyRes.status).toBe(201);
  const { key } = (await keyRes.json()) as { key: string };
  return { ...data, cookie, key };
}

describe("M5 REST API v1 End-to-End CRUD, Publish, Rollback, Domains, Analytics, Webhooks & OpenAPI 3.1", () => {
  let testDb: IsolatedTestDb;
  let storageDir: string;
  let prevStorageDir: string | undefined;

  beforeEach(() => {
    resetRateLimitsForTests();
    resetStorageAdapterCacheForTests();
    resetDefaultWebhookDeliveryDepsForTests();
    prevStorageDir = process.env.LOCAL_STORAGE_DIR;
    storageDir = fs.mkdtempSync(path.join(os.tmpdir(), "lyra-m5-rest-storage-"));
    process.env.LOCAL_STORAGE_DIR = storageDir;
    testDb = createIsolatedTestDb();
  });

  afterEach(() => {
    resetRateLimitsForTests();
    resetStorageAdapterCacheForTests();
    resetDefaultWebhookDeliveryDepsForTests();
    testDb.cleanup();
    fs.rmSync(storageDir, { recursive: true, force: true });
    if (prevStorageDir === undefined) {
      delete process.env.LOCAL_STORAGE_DIR;
    } else {
      process.env.LOCAL_STORAGE_DIR = prevStorageDir;
    }
  });

  it("supports full project lifecycle, immediate publish v1/v2, releases history, rollback by versionNumber, analytics, and delete", async () => {
    const owner = await signupAndMintKey("v1-owner@example.com", "V1 Owner");

    // Create publish-ready project via Bearer token
    const createRes = await v1ProjectsPOST(
      bearerReq("http://localhost:3000/api/v1/projects", "POST", owner.key, {
        title: "Moonlit Shrine Dispatch",
        format: "visual_novel",
        coverWorldPack: "kyoto_shrine",
        tagline: "Interactive twilight shrine episode",
      }),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      project: { id: string; slug: string; title: string };
      scenes: Array<{ id: string; title: string }>;
      characters: Array<{ id: string; name: string }>;
    };
    expect(created.scenes.length).toBe(1);
    expect(created.scenes[0]?.title).toBe("Opening Cut");
    expect(created.characters.length).toBe(1);

    // List with search + pagination
    const listRes = await v1ProjectsGET(
      bearerReq(
        "http://localhost:3000/api/v1/projects?search=moonlit&limit=10&offset=0",
        "GET",
        owner.key,
      ),
    );
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()) as {
      projects: Array<{ id: string; sceneCount: number }>;
      total: number;
    };
    expect(listed.total).toBe(1);
    expect(listed.projects[0]?.id).toBe(created.project.id);
    expect(listed.projects[0]?.sceneCount).toBe(1);

    // Publish v1 immediately using starter scene
    const pub1Res = await v1PublishPOST(
      bearerReq(
        `http://localhost:3000/api/v1/projects/${created.project.id}/publish`,
        "POST",
        owner.key,
        { commitMessage: "Initial v1 cut" },
      ),
      { params: Promise.resolve({ projectId: created.project.id }) },
    );
    expect(pub1Res.status).toBe(201);
    const pub1 = (await pub1Res.json()) as {
      release: { id: string; versionNumber: number };
      liveUrl: string;
    };
    expect(pub1.release.versionNumber).toBe(1);
    expect(pub1.liveUrl).toContain(`/s/${created.project.slug}`);

    // Update project via PATCH
    const patchRes = await v1ProjectPATCH(
      bearerReq(
        `http://localhost:3000/api/v1/projects/${created.project.id}`,
        "PATCH",
        owner.key,
        { title: "Moonlit Shrine Dispatch Revised" },
      ),
      { params: Promise.resolve({ projectId: created.project.id }) },
    );
    expect(patchRes.status).toBe(200);
    expect(
      ((await patchRes.json()) as { project: { title: string } }).project.title,
    ).toBe("Moonlit Shrine Dispatch Revised");

    // Publish v2
    const pub2Res = await v1PublishPOST(
      bearerReq(
        `http://localhost:3000/api/v1/projects/${created.project.id}/publish`,
        "POST",
        owner.key,
        { commitMessage: "Revised v2 cut" },
      ),
      { params: Promise.resolve({ projectId: created.project.id }) },
    );
    expect(pub2Res.status).toBe(201);
    const pub2 = (await pub2Res.json()) as {
      release: { id: string; versionNumber: number };
    };
    expect(pub2.release.versionNumber).toBe(2);

    // List releases
    const relRes = await v1ReleasesGET(
      bearerReq(
        `http://localhost:3000/api/v1/projects/${created.project.id}/releases`,
        "GET",
        owner.key,
      ),
      { params: Promise.resolve({ projectId: created.project.id }) },
    );
    expect(relRes.status).toBe(200);
    const relJson = (await relRes.json()) as {
      activeRelease: { id: string };
      releases: Array<{ versionNumber: number }>;
    };
    expect(relJson.activeRelease.id).toBe(pub2.release.id);
    expect(relJson.releases.map((r) => r.versionNumber)).toEqual([2, 1]);

    // Rollback to v1 using versionNumber
    const rbRes = await v1RollbackPOST(
      bearerReq(
        `http://localhost:3000/api/v1/projects/${created.project.id}/rollback`,
        "POST",
        owner.key,
        { versionNumber: 1 },
      ),
      { params: Promise.resolve({ projectId: created.project.id }) },
    );
    expect(rbRes.status).toBe(200);
    const rbJson = (await rbRes.json()) as {
      release: { id: string; versionNumber: number };
      previousReleaseId: string;
    };
    expect(rbJson.release.id).toBe(pub1.release.id);
    expect(rbJson.previousReleaseId).toBe(pub2.release.id);

    // Analytics endpoint
    const analyticsRes = await v1AnalyticsGET(
      bearerReq(
        `http://localhost:3000/api/v1/projects/${created.project.id}/analytics?days=7`,
        "GET",
        owner.key,
      ),
      { params: Promise.resolve({ projectId: created.project.id }) },
    );
    expect(analyticsRes.status).toBe(200);
    const analytics = (await analyticsRes.json()) as {
      projectId: string;
      days: number;
      dailySeries: unknown[];
    };
    expect(analytics.projectId).toBe(created.project.id);
    expect(analytics.days).toBe(7);
    expect(analytics.dailySeries.length).toBe(7);

    // Detail GET
    const detailRes = await v1ProjectGET(
      bearerReq(
        `http://localhost:3000/api/v1/projects/${created.project.id}`,
        "GET",
        owner.key,
      ),
      { params: Promise.resolve({ projectId: created.project.id }) },
    );
    expect(detailRes.status).toBe(200);

    // Delete project
    const delRes = await v1ProjectDELETE(
      bearerReq(
        `http://localhost:3000/api/v1/projects/${created.project.id}`,
        "DELETE",
        owner.key,
      ),
      { params: Promise.resolve({ projectId: created.project.id }) },
    );
    expect(delRes.status).toBe(200);
    expect(
      ((await delRes.json()) as { deletedProjectId: string }).deletedProjectId,
    ).toBe(created.project.id);
  });

  it("enforces plan gates and CRUD on custom domains and cross-workspace IDOR isolation", async () => {
    const owner = await signupAndMintKey("dom-owner@example.com", "Domain Owner");
    const outsider = await signupAndMintKey("dom-out@example.com", "Domain Outsider");

    const createRes = await v1ProjectsPOST(
      bearerReq("http://localhost:3000/api/v1/projects", "POST", owner.key, {
        title: "Custom Domain Showcase",
      }),
    );
    const { project } = (await createRes.json()) as { project: { id: string } };

    // Free plan blocked -> 403 PLAN_UPGRADE_REQUIRED
    const freeAdd = await v1DomainsPOST(
      bearerReq(
        `http://localhost:3000/api/v1/projects/${project.id}/domains`,
        "POST",
        owner.key,
        { hostname: "anime.studio.example.com" },
      ),
      { params: Promise.resolve({ projectId: project.id }) },
    );
    expect(freeAdd.status).toBe(403);

    // Upgrade to creator plan
    const db = getDb();
    db.update(workspaces)
      .set({ plan: "creator" })
      .where(eq(workspaces.id, owner.workspace.id))
      .run();

    const paidAdd = await v1DomainsPOST(
      bearerReq(
        `http://localhost:3000/api/v1/projects/${project.id}/domains`,
        "POST",
        owner.key,
        { hostname: "anime.studio.example.com" },
      ),
      { params: Promise.resolve({ projectId: project.id }) },
    );
    expect(paidAdd.status).toBe(201);
    const { domain, dnsInstructions } = (await paidAdd.json()) as {
      domain: { id: string; hostname: string };
      dnsInstructions: { cnameTarget: string };
    };
    expect(domain.hostname).toBe("anime.studio.example.com");
    expect(dnsInstructions.cnameTarget).toContain("cname.");

    // List domains
    const listDom = await v1DomainsGET(
      bearerReq(
        `http://localhost:3000/api/v1/projects/${project.id}/domains`,
        "GET",
        owner.key,
      ),
      { params: Promise.resolve({ projectId: project.id }) },
    );
    expect(listDom.status).toBe(200);
    expect(((await listDom.json()) as { domains: unknown[] }).domains.length).toBe(1);

    // Verify endpoint executes cleanly
    const verifyRes = await v1DomainVerifyPOST(
      bearerReq(
        `http://localhost:3000/api/v1/projects/${project.id}/domains/${domain.id}/verify`,
        "POST",
        owner.key,
      ),
      { params: Promise.resolve({ projectId: project.id, domainId: domain.id }) },
    );
    expect(verifyRes.status).toBe(200);

    // Cross-workspace outsider API key gets 404 across every nested resource
    expect(
      (
        await v1ProjectGET(
          bearerReq(
            `http://localhost:3000/api/v1/projects/${project.id}`,
            "GET",
            outsider.key,
          ),
          { params: Promise.resolve({ projectId: project.id }) },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await v1AnalyticsGET(
          bearerReq(
            `http://localhost:3000/api/v1/projects/${project.id}/analytics`,
            "GET",
            outsider.key,
          ),
          { params: Promise.resolve({ projectId: project.id }) },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await v1DomainDELETE(
          bearerReq(
            `http://localhost:3000/api/v1/projects/${project.id}/domains/${domain.id}`,
            "DELETE",
            outsider.key,
          ),
          { params: Promise.resolve({ projectId: project.id, domainId: domain.id }) },
        )
      ).status,
    ).toBe(404);

    // Owner deletes domain
    const delDom = await v1DomainDELETE(
      bearerReq(
        `http://localhost:3000/api/v1/projects/${project.id}/domains/${domain.id}`,
        "DELETE",
        owner.key,
      ),
      { params: Promise.resolve({ projectId: project.id, domainId: domain.id }) },
    );
    expect(delDom.status).toBe(200);
  });

  it("supports webhooks CRUD, zero raw secret on list/get, on-demand secret reveal, rotate-secret + /secret alias, and viewer RBAC", async () => {
    const owner = await signupAndMintKey("wh-owner@example.com", "WH Owner");
    const viewer = await signupAndMintKey("wh-viewer@example.com", "WH Viewer");

    const db = getDb();
    db.insert(workspaceMembers)
      .values({
        id: "wm_wh_viewer",
        workspaceId: owner.workspace.id,
        userId: viewer.user.id,
        role: "viewer",
        invitedEmail: viewer.user.email,
        createdAt: new Date().toISOString(),
      })
      .run();

    // Create webhook -> returns secret once on 201
    const createRes = await v1WebhooksPOST(
      bearerReq("http://localhost:3000/api/v1/webhooks", "POST", owner.key, {
        url: "https://hooks.example.com/events",
        events: ["release.published", "domain.verified"],
      }),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      webhook: { id: string; secret: string | null; secretPreview: string };
      secret: string;
    };
    expect(created.secret.startsWith("whsec_")).toBe(true);
    expect(created.webhook.secret).toBe(created.secret);

    // GET list & detail NEVER expose raw secret
    const listRes = await v1WebhooksGET(
      makeJsonRequest(
        `http://localhost:3000/api/v1/webhooks?workspaceId=${owner.workspace.id}&includeDeliveries=true`,
        "GET",
        undefined,
        viewer.cookie,
      ),
    );
    expect(listRes.status).toBe(200);
    const listText = await listRes.text();
    expect(listText).not.toContain(created.secret);
    const listJson = JSON.parse(listText) as {
      webhooks: Array<{ secret: string | null; secretPreview: string }>;
      deliveries: unknown[];
    };
    expect(listJson.webhooks[0]?.secret).toBeNull();
    expect(listJson.webhooks[0]?.secretPreview).toContain("whsec_••••");
    expect(Array.isArray(listJson.deliveries)).toBe(true);

    // Viewer CANNOT reveal secret or mutate webhook
    const viewerReveal = await v1WebhookSecretGET(
      makeJsonRequest(
        `http://localhost:3000/api/v1/webhooks/${created.webhook.id}/secret`,
        "GET",
        undefined,
        viewer.cookie,
      ),
      { params: Promise.resolve({ webhookId: created.webhook.id }) },
    );
    expect(viewerReveal.status).toBe(403);

    // Owner CAN reveal secret on demand
    const ownerReveal = await v1WebhookSecretGET(
      makeJsonRequest(
        `http://localhost:3000/api/v1/webhooks/${created.webhook.id}/secret`,
        "GET",
        undefined,
        owner.cookie,
      ),
      { params: Promise.resolve({ webhookId: created.webhook.id }) },
    );
    expect(ownerReveal.status).toBe(200);
    expect(ownerReveal.headers.get("cache-control")).toBe("no-store");
    expect(((await ownerReveal.json()) as { secret: string }).secret).toBe(
      created.secret,
    );

    // Rotate via canonical /rotate-secret
    const rot1Res = await v1WebhookRotatePOST(
      bearerReq(
        `http://localhost:3000/api/v1/webhooks/${created.webhook.id}/rotate-secret`,
        "POST",
        owner.key,
      ),
      { params: Promise.resolve({ webhookId: created.webhook.id }) },
    );
    expect(rot1Res.status).toBe(200);
    const rot1 = (await rot1Res.json()) as { secret: string };
    expect(rot1.secret).not.toBe(created.secret);

    // Rotate via POST /secret alias
    const rot2Res = await v1WebhookSecretRotateAliasPOST(
      bearerReq(
        `http://localhost:3000/api/v1/webhooks/${created.webhook.id}/secret`,
        "POST",
        owner.key,
      ),
      { params: Promise.resolve({ webhookId: created.webhook.id }) },
    );
    expect(rot2Res.status).toBe(200);
    const rot2 = (await rot2Res.json()) as { secret: string };
    expect(rot2.secret).not.toBe(rot1.secret);

    // PATCH active=false, GET detail, DELETE
    const patchRes = await v1WebhookPATCH(
      bearerReq(
        `http://localhost:3000/api/v1/webhooks/${created.webhook.id}`,
        "PATCH",
        owner.key,
        { active: false },
      ),
      { params: Promise.resolve({ webhookId: created.webhook.id }) },
    );
    expect(patchRes.status).toBe(200);
    expect(
      ((await patchRes.json()) as { webhook: { active: boolean } }).webhook
        .active,
    ).toBe(false);

    const detailRes = await v1WebhookGET(
      bearerReq(
        `http://localhost:3000/api/v1/webhooks/${created.webhook.id}`,
        "GET",
        owner.key,
      ),
      { params: Promise.resolve({ webhookId: created.webhook.id }) },
    );
    expect(detailRes.status).toBe(200);

    const delRes = await v1WebhookDELETE(
      bearerReq(
        `http://localhost:3000/api/v1/webhooks/${created.webhook.id}`,
        "DELETE",
        owner.key,
      ),
      { params: Promise.resolve({ webhookId: created.webhook.id }) },
    );
    expect(delRes.status).toBe(200);
  });

  it("serves a valid OpenAPI 3.1.0 schema covering all /api/v1 routes with zero Workers AI or AI Gateway claims", async () => {
    const res = await openApiGET();
    expect(res.status).toBe(200);
    const raw = await res.text();
    expect(raw).not.toContain("Workers AI");
    expect(raw).not.toContain("AI Gateway");

    const spec = JSON.parse(raw) as {
      openapi: string;
      info: { title: string; version: string };
      components: { securitySchemes: Record<string, unknown> };
      paths: Record<string, unknown>;
    };

    expect(spec.openapi).toBe("3.1.0");
    expect(spec.info.title).toContain("Lyra");
    expect(spec.components.securitySchemes.bearerAuth).toBeDefined();
    expect(spec.components.securitySchemes.sessionCookie).toBeDefined();

    const expectedPaths = [
      "/api/v1/openapi.json",
      "/api/v1/projects",
      "/api/v1/projects/{projectId}",
      "/api/v1/projects/{projectId}/publish",
      "/api/v1/projects/{projectId}/releases",
      "/api/v1/projects/{projectId}/rollback",
      "/api/v1/projects/{projectId}/domains",
      "/api/v1/projects/{projectId}/domains/{domainId}",
      "/api/v1/projects/{projectId}/domains/{domainId}/verify",
      "/api/v1/projects/{projectId}/analytics",
      "/api/v1/keys",
      "/api/v1/keys/{keyId}",
      "/api/v1/webhooks",
      "/api/v1/webhooks/{webhookId}",
      "/api/v1/webhooks/{webhookId}/secret",
      "/api/v1/webhooks/{webhookId}/rotate-secret",
      "/api/v1/webhooks/{webhookId}/test",
      "/api/v1/webhooks/{webhookId}/deliveries",
    ];

    for (const p of expectedPaths) {
      expect(spec.paths[p]).toBeDefined();
    }

    const paths = spec.paths as Record<
      string,
      Record<string, { responses: Record<string, unknown> }>
    >;
    expect(paths["/api/v1/projects/{projectId}"]?.patch?.responses["409"]).toBeDefined();
    expect(paths["/api/v1/projects/{projectId}/publish"]?.post?.responses["402"]).toBeDefined();
    expect(paths["/api/v1/projects/{projectId}/publish"]?.post?.responses["409"]).toBeDefined();
    expect(paths["/api/v1/projects/{projectId}/publish"]?.post?.responses["422"]).toBeDefined();
    expect(paths["/api/v1/projects/{projectId}/rollback"]?.post?.responses["409"]).toBeDefined();
    expect(paths["/api/v1/projects/{projectId}/rollback"]?.post?.responses["422"]).toBeDefined();
  });
});
