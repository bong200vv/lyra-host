import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { GET as billingGET, PATCH as billingPATCH } from "@/app/api/billing/route";
import type { BillingSummaryPayload } from "@/app/api/billing/service";
import { DELETE as domainDELETE } from "@/app/api/domains/[id]/route";
import { POST as domainsPOST } from "@/app/api/domains/route";
import { POST as createProjectPOST } from "@/app/api/projects/route";
import { POST as publishPOST } from "@/app/api/publish/route";
import { POST as membersPOST } from "@/app/api/workspaces/[id]/members/route";
import { getDb } from "@/db";
import { workspaces } from "@/db/schema";
import { PLANS } from "@/lib/plans";
import {
  resetPublishLocksForTests,
  resolveHostedAccessBySlug,
} from "@/lib/publishing";
import { resetStorageAdapterCacheForTests } from "@/lib/storage";
import {
  createIsolatedTestDb,
  extractCookieHeader,
  makeJsonRequest,
  type IsolatedTestDb,
} from "./helpers/test-db";

async function signupUser(email: string, displayName: string) {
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

describe("M4 Commercial Billing API, RBAC & Live Plan Enforcement (F18)", () => {
  let isolated: IsolatedTestDb;
  let storageDir: string;
  let prevStorageDriver: string | undefined;
  let prevStorageDir: string | undefined;

  beforeEach(() => {
    isolated = createIsolatedTestDb();
    storageDir = fs.mkdtempSync(path.join(os.tmpdir(), "lyra-m4-bill-"));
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
    if (prevStorageDriver === undefined) {
      delete process.env.STORAGE_DRIVER;
    } else {
      process.env.STORAGE_DRIVER = prevStorageDriver;
    }
    if (prevStorageDir === undefined) {
      delete process.env.LOCAL_STORAGE_DIR;
    } else {
      process.env.LOCAL_STORAGE_DIR = prevStorageDir;
    }
    fs.rmSync(storageDir, { recursive: true, force: true });
    isolated.cleanup();
  });

  it("enforces authentication and workspace RBAC floors on GET and PATCH /api/billing", async () => {
    const anonGet = await billingGET(
      new Request("http://localhost:3000/api/billing"),
    );
    expect(anonGet.status).toBe(401);

    const anonPatch = await billingPATCH(
      makeJsonRequest("http://localhost:3000/api/billing", "PATCH", {
        plan: "creator",
      }),
    );
    expect(anonPatch.status).toBe(401);

    const owner = await signupUser("owner@lyra.test", "Studio Owner");
    const adminUser = await signupUser("admin@lyra.test", "Studio Admin");
    const editorUser = await signupUser("editor@lyra.test", "Studio Editor");
    const viewerUser = await signupUser("viewer@lyra.test", "Studio Viewer");
    const outsider = await signupUser("outsider@lyra.test", "Outsider User");

    // Upgrade owner workspace to studio so we can invite 3 teammates
    const upgradeRes = await billingPATCH(
      makeJsonRequest(
        "http://localhost:3000/api/billing",
        "PATCH",
        { workspaceId: owner.workspace.id, plan: "studio" },
        owner.cookie,
      ),
    );
    expect(upgradeRes.status).toBe(200);

    for (const entry of [
      { email: adminUser.user.email, role: "admin" },
      { email: editorUser.user.email, role: "editor" },
      { email: viewerUser.user.email, role: "viewer" },
    ]) {
      const inviteRes = await membersPOST(
        makeJsonRequest(
          `http://localhost:3000/api/workspaces/${owner.workspace.id}/members`,
          "POST",
          entry,
          owner.cookie,
        ),
        { params: Promise.resolve({ id: owner.workspace.id }) },
      );
      expect(inviteRes.status).toBe(201);
    }

    // Outsider cannot read or mutate
    const outsiderGet = await billingGET(
      makeJsonRequest(
        `http://localhost:3000/api/billing?workspaceId=${owner.workspace.id}`,
        "GET",
        undefined,
        outsider.cookie,
      ),
    );
    expect(outsiderGet.status).toBe(403);

    const outsiderPatch = await billingPATCH(
      makeJsonRequest(
        "http://localhost:3000/api/billing",
        "PATCH",
        { workspaceId: owner.workspace.id, plan: "free" },
        outsider.cookie,
      ),
    );
    expect(outsiderPatch.status).toBe(403);

    // Unknown workspace returns 404
    const missingGet = await billingGET(
      makeJsonRequest(
        "http://localhost:3000/api/billing?workspaceId=ws_does_not_exist",
        "GET",
        undefined,
        owner.cookie,
      ),
    );
    expect(missingGet.status).toBe(404);

    // Viewer & editor can GET (200), but PATCH is rejected with 403 INSUFFICIENT_ROLE
    for (const roleCookie of [viewerUser.cookie, editorUser.cookie]) {
      const readRes = await billingGET(
        makeJsonRequest(
          `http://localhost:3000/api/billing?workspaceId=${owner.workspace.id}`,
          "GET",
          undefined,
          roleCookie,
        ),
      );
      expect(readRes.status).toBe(200);

      const mutateRes = await billingPATCH(
        makeJsonRequest(
          "http://localhost:3000/api/billing",
          "PATCH",
          { workspaceId: owner.workspace.id, plan: "team" },
          roleCookie,
        ),
      );
      expect(mutateRes.status).toBe(403);
      const errBody = (await mutateRes.json()) as { code: string };
      expect(errBody.code).toBe("INSUFFICIENT_ROLE");
    }

    // Admin can PATCH billing cleanly
    const adminPatch = await billingPATCH(
      makeJsonRequest(
        "http://localhost:3000/api/billing",
        "PATCH",
        {
          workspaceId: owner.workspace.id,
          plan: "team",
          spendingCapCents: 15000,
        },
        adminUser.cookie,
      ),
    );
    expect(adminPatch.status).toBe(200);
    const adminBody = (await adminPatch.json()) as BillingSummaryPayload & {
      previousPlan: string;
    };
    expect(adminBody.plan).toBe("team");
    expect(adminBody.previousPlan).toBe("studio");
    expect(adminBody.spendingCapCents).toBe(15000);
  });

  it("validates PATCH /api/billing inputs strictly and reports live usage counts", async () => {
    const owner = await signupUser("validate@lyra.test", "Validator Studio");

    const invalidPayloads: unknown[] = [
      {},
      { plan: "enterprise" },
      { plan: "" },
      { spendingCapCents: -1 },
      { spendingCapCents: 12.5 },
      { spendingCapCents: 10_000_001 },
      { plan: "creator", unexpectedField: true },
    ];

    for (const payload of invalidPayloads) {
      const res = await billingPATCH(
        makeJsonRequest(
          "http://localhost:3000/api/billing",
          "PATCH",
          payload,
          owner.cookie,
        ),
      );
      expect(res.status).toBe(400);
    }

    // Spending cap alone updates cleanly without altering plan
    const capRes = await billingPATCH(
      makeJsonRequest(
        "http://localhost:3000/api/billing",
        "PATCH",
        { spendingCapCents: 4900 },
        owner.cookie,
      ),
    );
    expect(capRes.status).toBe(200);
    const capData = (await capRes.json()) as BillingSummaryPayload;
    expect(capData.plan).toBe("free");
    expect(capData.spendingCapCents).toBe(4900);
    expect(capData.usage.projectsCount).toBe(0);
    expect(capData.availablePlans).toHaveLength(4);

    // Creating a project increments usage.projectsCount immediately
    const createRes = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        { title: "First Metered Showcase", slug: "first-metered-showcase" },
        owner.cookie,
      ),
    );
    expect(createRes.status).toBe(201);

    const summaryRes = await billingGET(
      makeJsonRequest(
        "http://localhost:3000/api/billing",
        "GET",
        undefined,
        owner.cookie,
      ),
    );
    expect(summaryRes.status).toBe(200);
    const summary = (await summaryRes.json()) as BillingSummaryPayload;
    expect(summary.usage.projectsCount).toBe(1);
    expect(summary.limits.maxProjects).toBe(PLANS.free.maxProjects);
    expect(summary.quotas.projects.remaining).toBe(PLANS.free.maxProjects - 1);
  });

  it("toggles platform badge, custom domains, private visibility, and project quota live on free <-> creator switch", async () => {
    const owner = await signupUser("toggle@lyra.test", "Toggle Creator");

    // Create 3 projects on Free plan (maxProjects = 3)
    let firstProjectId = "";
    for (let i = 1; i <= 3; i += 1) {
      const res = await createProjectPOST(
        makeJsonRequest(
          "http://localhost:3000/api/projects",
          "POST",
          {
            title: `Free Project ${i}`,
            slug: `free-toggle-proj-${i}`,
            seedStarter: true,
          },
          owner.cookie,
        ),
      );
      expect(res.status).toBe(201);
      const body = (await res.json()) as { project: { id: string } };
      if (i === 1) {
        firstProjectId = body.project.id;
      }
    }

    // Publish project 1 on Free plan
    const pubRes = await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: firstProjectId },
        owner.cookie,
      ),
    );
    expect(pubRes.status).toBe(201);

    // Free plan shows platform badge
    const freeAccess = await resolveHostedAccessBySlug("free-toggle-proj-1", {
      mode: "viewer",
      req: new Request("http://localhost:3000/s/free-toggle-proj-1"),
    });
    expect(freeAccess.kind).toBe("allowed");
    if (freeAccess.kind === "allowed") {
      expect(freeAccess.showPlatformBadge).toBe(true);
    }

    // Free plan blocks 4th project (402) and custom domains (403)
    const fourthBlocked = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        { title: "Fourth Blocked", slug: "fourth-blocked" },
        owner.cookie,
      ),
    );
    expect(fourthBlocked.status).toBe(402);

    const freeDomainBlocked = await domainsPOST(
      makeJsonRequest(
        "http://localhost:3000/api/domains",
        "POST",
        { projectId: firstProjectId, hostname: "anime.toggle-studio.example" },
        owner.cookie,
      ),
    );
    expect(freeDomainBlocked.status).toBe(403);

    // Upgrade to Creator ($12/mo)
    const upgradeRes = await billingPATCH(
      makeJsonRequest(
        "http://localhost:3000/api/billing",
        "PATCH",
        { plan: "creator", spendingCapCents: 2500 },
        owner.cookie,
      ),
    );
    expect(upgradeRes.status).toBe(200);

    // WITHOUT republishing, Hosted badge disappears immediately
    const paidAccess = await resolveHostedAccessBySlug("free-toggle-proj-1", {
      mode: "viewer",
      req: new Request("http://localhost:3000/s/free-toggle-proj-1"),
    });
    expect(paidAccess.kind).toBe("allowed");
    if (paidAccess.kind === "allowed") {
      expect(paidAccess.showPlatformBadge).toBe(false);
    }

    // Custom domains and 4th private project are immediately unlocked
    const domainRes = await domainsPOST(
      makeJsonRequest(
        "http://localhost:3000/api/domains",
        "POST",
        { projectId: firstProjectId, hostname: "anime.toggle-studio.example" },
        owner.cookie,
      ),
    );
    expect(domainRes.status).toBe(201);
    const createdDomain = (await domainRes.json()) as {
      domain: { id: string };
    };

    const fourthPrivate = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        {
          title: "Fourth Private Project",
          slug: "fourth-private-project",
          visibility: "private",
        },
        owner.cookie,
      ),
    );
    expect(fourthPrivate.status).toBe(201);

    // Downgrade back to Free: non-destructive, badge immediately restored, new domain blocked, existing domain still removable
    const downgradeRes = await billingPATCH(
      makeJsonRequest(
        "http://localhost:3000/api/billing",
        "PATCH",
        { plan: "free" },
        owner.cookie,
      ),
    );
    expect(downgradeRes.status).toBe(200);

    const downgradedAccess = await resolveHostedAccessBySlug(
      "free-toggle-proj-1",
      {
        mode: "viewer",
        req: new Request("http://localhost:3000/s/free-toggle-proj-1"),
      },
    );
    expect(downgradedAccess.kind).toBe("allowed");
    if (downgradedAccess.kind === "allowed") {
      expect(downgradedAccess.showPlatformBadge).toBe(true);
    }

    const secondDomainBlocked = await domainsPOST(
      makeJsonRequest(
        "http://localhost:3000/api/domains",
        "POST",
        { projectId: firstProjectId, hostname: "two.toggle-studio.example" },
        owner.cookie,
      ),
    );
    expect(secondDomainBlocked.status).toBe(403);

    const deletePriorDomain = await domainDELETE(
      makeJsonRequest(
        `http://localhost:3000/api/domains/${createdDomain.domain.id}`,
        "DELETE",
        undefined,
        owner.cookie,
      ),
      { params: Promise.resolve({ id: createdDomain.domain.id }) },
    );
    expect(deletePriorDomain.status).toBe(200);

    // 5th project blocked because 4 existing projects exceed Free limit of 3
    const fifthBlocked = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        { title: "Fifth Blocked", slug: "fifth-blocked" },
        owner.cookie,
      ),
    );
    expect(fifthBlocked.status).toBe(402);
  });

  it("lifts monthly visit quota pause immediately upon plan upgrade without republishing", async () => {
    const owner = await signupUser("quota@lyra.test", "Quota Studio");

    const projRes = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        { title: "Quota Pause Test", slug: "quota-pause-live", seedStarter: true },
        owner.cookie,
      ),
    );
    expect(projRes.status).toBe(201);
    const { project } = (await projRes.json()) as { project: { id: string } };

    const pubRes = await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: project.id },
        owner.cookie,
      ),
    );
    expect(pubRes.status).toBe(201);

    const db = getDb();
    db.update(workspaces)
      .set({ monthlyVisitsUsed: PLANS.free.maxMonthlyVisits })
      .where(eq(workspaces.id, owner.workspace.id))
      .run();

    const paused = await resolveHostedAccessBySlug("quota-pause-live", {
      mode: "viewer",
      req: new Request("http://localhost:3000/s/quota-pause-live"),
    });
    expect(paused.kind).toBe("paused");

    // Upgrade to Creator (100,000 monthly visits)
    const upgradeRes = await billingPATCH(
      makeJsonRequest(
        "http://localhost:3000/api/billing",
        "PATCH",
        { plan: "creator" },
        owner.cookie,
      ),
    );
    expect(upgradeRes.status).toBe(200);

    const resumed = await resolveHostedAccessBySlug("quota-pause-live", {
      mode: "viewer",
      req: new Request("http://localhost:3000/s/quota-pause-live"),
    });
    expect(resumed.kind).toBe("allowed");
  });
});
