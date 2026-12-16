import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { POST as createProjectPOST } from "@/app/api/projects/route";
import { PATCH as patchScenePATCH } from "@/app/api/projects/[projectId]/scenes/[sceneId]/route";
import { DELETE as deleteSceneDELETE } from "@/app/api/projects/[projectId]/scenes/[sceneId]/route";
import { GET as publishGET, POST as publishPOST } from "@/app/api/publish/route";
import { POST as rollbackPOST } from "@/app/api/publish/rollback/route";
import { getDb } from "@/db";
import { projects, releases, workspaceMembers, workspaces } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { PLANS } from "@/lib/plans";
import {
  parseReleaseSnapshot,
  publishProject,
  registerWebhookEventDispatcher,
  resetPublishLocksForTests,
  resetWebhookEventDispatcherForTests,
  rollbackProject,
  verifyReleaseIntegrity,
} from "@/lib/publishing";
import {
  LocalFsStorageAdapter,
  resetStorageAdapterCacheForTests,
  type ObjectStorageAdapter,
} from "@/lib/storage";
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
    user: { id: string; email: string };
    workspace: { id: string };
  };
  return {
    cookie: extractCookieHeader(res),
    user: data.user,
    workspace: data.workspace,
  };
}

describe("M3 Publishing Pipeline, Releases & Rollback (F11)", () => {
  let isolated: IsolatedTestDb;
  let storageDir: string;
  let prevStorageDriver: string | undefined;
  let prevStorageDir: string | undefined;

  beforeEach(() => {
    isolated = createIsolatedTestDb();
    storageDir = fs.mkdtempSync(path.join(os.tmpdir(), "lyra-m3-pub-"));
    prevStorageDriver = process.env.STORAGE_DRIVER;
    prevStorageDir = process.env.LOCAL_STORAGE_DIR;
    process.env.STORAGE_DRIVER = "local";
    process.env.LOCAL_STORAGE_DIR = storageDir;
    resetStorageAdapterCacheForTests();
    resetPublishLocksForTests();
    resetWebhookEventDispatcherForTests();
  });

  afterEach(() => {
    resetPublishLocksForTests();
    resetWebhookEventDispatcherForTests();
    resetStorageAdapterCacheForTests();
    if (prevStorageDriver === undefined) delete process.env.STORAGE_DRIVER;
    else process.env.STORAGE_DRIVER = prevStorageDriver;
    if (prevStorageDir === undefined) delete process.env.LOCAL_STORAGE_DIR;
    else process.env.LOCAL_STORAGE_DIR = prevStorageDir;
    fs.rmSync(storageDir, { recursive: true, force: true });
    isolated.cleanup();
  });

  it("validates seeded v1 release snapshots and catches 1-byte tampering", async () => {
    await seedDatabase();
    const db = getDb();
    const allReleases = db.select().from(releases).all();
    expect(allReleases.length).toBe(6);

    for (const rel of allReleases) {
      const parsed = parseReleaseSnapshot(rel.snapshotJson);
      expect(parsed).not.toBeNull();
      expect(parsed?.schemaVersion).toBe(1);
      expect(verifyReleaseIntegrity(rel.snapshotJson, rel.assetHash)).toBe(true);
      expect(
        verifyReleaseIntegrity(`${rel.snapshotJson} `, rel.assetHash),
      ).toBe(false);
    }
  });

  it("publishes immutable v1 -> edits -> publishes v2 -> rolls back atomically to v1 -> publishes v3", async () => {
    const owner = await signupUser("director@example.com", "Kenta Director");
    const webhookEvents: Array<{ eventType: string; payload: Record<string, unknown> }> = [];
    registerWebhookEventDispatcher(async (_wsId, eventType, payload) => {
      webhookEvents.push({ eventType, payload });
    });

    const createRes = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        { title: "Crimson Lantern Chronicle", format: "visual_novel", seedStarter: true },
        owner.cookie,
      ),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      project: { id: string; slug: string };
      scenes: Array<{ id: string; dialogue: string }>;
    };

    // Publish v1
    const pub1Res = await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: created.project.id, commitMessage: "First cut" },
        owner.cookie,
      ),
    );
    expect(pub1Res.status).toBe(201);
    const pub1 = (await pub1Res.json()) as {
      release: { id: string; versionNumber: number; assetHash: string; sizeBytes: number; status: string };
      liveUrl: string;
      subdomainUrl: string;
      embedUrl: string;
      storageKey: string;
      storageDriver: string;
      logs: Array<{ step: string }>;
      project: { status: string; activeReleaseId: string };
    };

    expect(pub1.release.versionNumber).toBe(1);
    expect(pub1.release.status).toBe("live");
    expect(pub1.release.assetHash).toMatch(/^[0-9a-f]{64}$/);
    expect(pub1.release.sizeBytes).toBeGreaterThan(100);
    expect(pub1.storageDriver).toBe("local");
    expect(pub1.liveUrl).toContain(`/s/${created.project.slug}`);
    expect(pub1.embedUrl).toContain(`/embed/${created.project.slug}`);
    expect(pub1.logs.map((l) => l.step)).toEqual([
      "validate",
      "snapshot",
      "store",
      "activate",
    ]);
    expect(pub1.project.status).toBe("published");
    expect(pub1.project.activeReleaseId).toBe(pub1.release.id);

    // Verify stored immutable bundle on disk
    const storage = new LocalFsStorageAdapter(storageDir);
    const storedObj = await storage.getObject(pub1.storageKey);
    expect(storedObj).not.toBeNull();
    expect(storedObj?.sizeBytes).toBe(pub1.release.sizeBytes);

    // Verify workspace storageBytesUsed incremented
    const db = getDb();
    const wsAfterV1 = db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, owner.workspace.id))
      .get();
    expect(wsAfterV1?.storageBytesUsed).toBe(pub1.release.sizeBytes);

    // Capture immutable v1 snapshot before edit
    const v1RowBefore = db
      .select()
      .from(releases)
      .where(eq(releases.id, pub1.release.id))
      .get();

    // Edit scene dialogue and publish v2
    const patchRes = await patchScenePATCH(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${created.project.id}/scenes/${created.scenes[0].id}`,
        "PATCH",
        { dialogue: "Updated chapter two line in studio." },
        owner.cookie,
      ),
      {
        params: Promise.resolve({
          projectId: created.project.id,
          sceneId: created.scenes[0].id,
        }),
      },
    );
    expect(patchRes.status).toBe(200);

    const pub2Res = await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: created.project.id, commitMessage: "Chapter two" },
        owner.cookie,
      ),
    );
    expect(pub2Res.status).toBe(201);
    const pub2 = (await pub2Res.json()) as {
      release: { id: string; versionNumber: number; assetHash: string };
    };
    expect(pub2.release.versionNumber).toBe(2);
    expect(pub2.release.assetHash).not.toBe(pub1.release.assetHash);

    // v1 became superseded and its snapshotJson remained untouched
    const v1RowAfter = db
      .select()
      .from(releases)
      .where(eq(releases.id, pub1.release.id))
      .get();
    expect(v1RowAfter?.status).toBe("superseded");
    expect(v1RowAfter?.snapshotJson).toBe(v1RowBefore?.snapshotJson);

    // Roll back to v1 using releaseId alias even when workspace is at 100% storage quota!
    db.update(workspaces)
      .set({ storageBytesUsed: PLANS.free.maxStorageBytes })
      .where(eq(workspaces.id, owner.workspace.id))
      .run();

    const rbRes = await rollbackPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish/rollback",
        "POST",
        { projectId: created.project.id, releaseId: pub1.release.id },
        owner.cookie,
      ),
    );
    expect(rbRes.status).toBe(200);
    const rb = (await rbRes.json()) as {
      release: { id: string; versionNumber: number; status: string };
      previousReleaseId: string;
      logs: Array<{ step: string }>;
      project: { activeReleaseId: string };
    };
    expect(rb.release.id).toBe(pub1.release.id);
    expect(rb.release.status).toBe("live");
    expect(rb.previousReleaseId).toBe(pub2.release.id);
    expect(rb.project.activeReleaseId).toBe(pub1.release.id);
    expect(rb.logs[0].step).toBe("rollback");

    // Verify GET /api/publish reflects history and logs
    const historyRes = await publishGET(
      makeJsonRequest(
        `http://localhost:3000/api/publish?projectId=${created.project.id}`,
        "GET",
        undefined,
        owner.cookie,
      ),
    );
    expect(historyRes.status).toBe(200);
    const history = (await historyRes.json()) as {
      activeRelease: { id: string };
      releases: Array<{ id: string; versionNumber: number }>;
      logs: Array<{ step: string }>;
    };
    expect(history.activeRelease.id).toBe(pub1.release.id);
    expect(history.releases.map((r) => r.versionNumber)).toEqual([2, 1]);
    expect(history.logs.some((l) => l.step === "rollback")).toBe(true);

    // Webhook bridge received release.published (x2) and release.rolled_back (x1)
    expect(webhookEvents.map((e) => e.eventType)).toEqual([
      "release.published",
      "release.published",
      "release.rolled_back",
    ]);

    // Subsequent publish after resetting quota creates v3
    db.update(workspaces)
      .set({ storageBytesUsed: 0 })
      .where(eq(workspaces.id, owner.workspace.id))
      .run();
    const pub3Res = await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: created.project.id },
        owner.cookie,
      ),
    );
    expect(pub3Res.status).toBe(201);
    const pub3 = (await pub3Res.json()) as { release: { versionNumber: number } };
    expect(pub3.release.versionNumber).toBe(3);
  });

  it("enforces RBAC, empty-scene guard, storage quota, cross-project rollback IDOR, and corrupt snapshot check", async () => {
    const owner = await signupUser("owner1@example.com", "Owner One");
    const outsider = await signupUser("outsider@example.com", "Outsider User");
    const viewer = await signupUser("viewer1@example.com", "Viewer User");

    const db = getDb();
    db.insert(workspaceMembers)
      .values({
        id: "wm_viewer_test",
        workspaceId: owner.workspace.id,
        userId: viewer.user.id,
        role: "viewer",
        invitedEmail: viewer.user.email,
        createdAt: new Date().toISOString(),
      })
      .run();

    const p1Res = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        { title: "Project Alpha", seedStarter: true },
        owner.cookie,
      ),
    );
    const p1 = (await p1Res.json()) as {
      project: { id: string };
      scenes: Array<{ id: string }>;
    };

    const p2Res = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        { title: "Project Beta", seedStarter: true },
        owner.cookie,
      ),
    );
    const p2 = (await p2Res.json()) as { project: { id: string } };

    // Unauthenticated -> 401
    expect(
      (
        await publishPOST(
          makeJsonRequest("http://localhost:3000/api/publish", "POST", {
            projectId: p1.project.id,
          }),
        )
      ).status,
    ).toBe(401);

    // Outsider -> 403 FORBIDDEN
    expect(
      (
        await publishPOST(
          makeJsonRequest(
            "http://localhost:3000/api/publish",
            "POST",
            { projectId: p1.project.id },
            outsider.cookie,
          ),
        )
      ).status,
    ).toBe(403);

    // Viewer -> 403 INSUFFICIENT_ROLE on POST, 200 on GET
    const viewerPost = await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: p1.project.id },
        viewer.cookie,
      ),
    );
    expect(viewerPost.status).toBe(403);
    expect(
      (
        await publishGET(
          makeJsonRequest(
            `http://localhost:3000/api/publish?projectId=${p1.project.id}`,
            "GET",
            undefined,
            viewer.cookie,
          ),
        )
      ).status,
    ).toBe(200);

    // Publish p1 & p2
    const p1Pub = (await (
      await publishPOST(
        makeJsonRequest(
          "http://localhost:3000/api/publish",
          "POST",
          { projectId: p1.project.id },
          owner.cookie,
        ),
      )
    ).json()) as { release: { id: string } };
    const p2Pub = (await (
      await publishPOST(
        makeJsonRequest(
          "http://localhost:3000/api/publish",
          "POST",
          { projectId: p2.project.id },
          owner.cookie,
        ),
      )
    ).json()) as { release: { id: string } };

    // Cross-project rollback IDOR -> 404 RELEASE_NOT_FOUND
    const idorRes = await rollbackPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish/rollback",
        "POST",
        { projectId: p1.project.id, targetReleaseId: p2Pub.release.id },
        owner.cookie,
      ),
    );
    expect(idorRes.status).toBe(404);
    expect((await idorRes.json()).code).toBe("RELEASE_NOT_FOUND");

    // Corrupt snapshot -> 422 CORRUPT_RELEASE_SNAPSHOT
    db.update(releases)
      .set({ assetHash: "0".repeat(64) })
      .where(eq(releases.id, p1Pub.release.id))
      .run();
    const corruptRes = await rollbackPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish/rollback",
        "POST",
        { projectId: p1.project.id, targetReleaseId: p1Pub.release.id },
        owner.cookie,
      ),
    );
    expect(corruptRes.status).toBe(422);
    expect((await corruptRes.json()).code).toBe("CORRUPT_RELEASE_SNAPSHOT");

    // Storage quota exceeded -> 402 STORAGE_QUOTA_EXCEEDED
    db.update(workspaces)
      .set({ storageBytesUsed: PLANS.free.maxStorageBytes - 10 })
      .where(eq(workspaces.id, owner.workspace.id))
      .run();
    const quotaRes = await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: p1.project.id },
        owner.cookie,
      ),
    );
    expect(quotaRes.status).toBe(402);
    expect((await quotaRes.json()).code).toBe("STORAGE_QUOTA_EXCEEDED");

    // Delete sole scene -> 400 NO_SCENES_TO_PUBLISH
    db.update(workspaces)
      .set({ storageBytesUsed: 0 })
      .where(eq(workspaces.id, owner.workspace.id))
      .run();
    const delScene = await deleteSceneDELETE(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${p1.project.id}/scenes/${p1.scenes[0].id}`,
        "DELETE",
        undefined,
        owner.cookie,
      ),
      {
        params: Promise.resolve({
          projectId: p1.project.id,
          sceneId: p1.scenes[0].id,
        }),
      },
    );
    expect(delScene.status).toBe(200);
    const emptyPub = await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: p1.project.id },
        owner.cookie,
      ),
    );
    expect(emptyPub.status).toBe(400);
    expect((await emptyPub.json()).code).toBe("NO_SCENES_TO_PUBLISH");
  });

  it("enforces single-flight publish lock (409 DEPLOY_IN_PROGRESS), checks RBAC before lock (H1), and releases cleanly in finally", async () => {
    const owner = await signupUser("lock@example.com", "Lock Tester");
    const outsider = await signupUser("lock-outsider@example.com", "Lock Outsider");
    const viewer = await signupUser("lock-viewer@example.com", "Lock Viewer");

    const dbForRole = getDb();
    dbForRole
      .insert(workspaceMembers)
      .values({
        id: "wm_lock_viewer",
        workspaceId: owner.workspace.id,
        userId: viewer.user.id,
        role: "viewer",
        invitedEmail: viewer.user.email,
        createdAt: new Date().toISOString(),
      })
      .run();

    const createRes = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        { title: "Concurrent Release Test", seedStarter: true },
        owner.cookie,
      ),
    );
    const created = (await createRes.json()) as { project: { id: string } };

    let releaseFirstWrite!: () => void;
    const firstWriteGate = new Promise<void>((resolve) => {
      releaseFirstWrite = resolve;
    });
    const realAdapter = new LocalFsStorageAdapter(storageDir);
    let startedPut!: () => void;
    const putStarted = new Promise<void>((resolve) => {
      startedPut = resolve;
    });

    const delayedAdapter: ObjectStorageAdapter = {
      driver: "local",
      putObject: async (key, body, options) => {
        startedPut();
        await firstWriteGate;
        return realAdapter.putObject(key, body, options);
      },
      getObject: (key) => realAdapter.getObject(key),
      deleteObject: (key) => realAdapter.deleteObject(key),
      headObject: (key) => realAdapter.headObject(key),
    };

    const firstPromise = publishProject(
      created.project.id,
      owner.user.id,
      "First",
      { storage: delayedAdapter },
    );

    await putStarted;

    // Unauthorized outsider / viewer MUST receive 403 BEFORE lock (never 409 oracle)
    await expect(
      publishProject(created.project.id, outsider.user.id, "Outsider attempt"),
    ).rejects.toMatchObject({
      status: 403,
      code: "FORBIDDEN",
    });
    await expect(
      publishProject(created.project.id, viewer.user.id, "Viewer attempt"),
    ).rejects.toMatchObject({
      status: 403,
      code: "INSUFFICIENT_ROLE",
    });
    await expect(
      rollbackProject(created.project.id, "rel_fake", outsider.user.id),
    ).rejects.toMatchObject({
      status: 403,
      code: "FORBIDDEN",
    });

    // Authorized second concurrent publish fails immediately with 409 DEPLOY_IN_PROGRESS
    await expect(
      publishProject(created.project.id, owner.user.id, "Second"),
    ).rejects.toMatchObject({
      status: 409,
      code: "DEPLOY_IN_PROGRESS",
    });

    releaseFirstWrite();
    const firstResult = await firstPromise;
    expect(firstResult.release.versionNumber).toBe(1);

    // Lock released cleanly: third publish succeeds as v2
    const thirdResult = await publishProject(
      created.project.id,
      owner.user.id,
      "Third",
    );
    expect(thirdResult.release.versionNumber).toBe(2);

    // Confirm project points to v2
    const db = getDb();
    const row = db
      .select()
      .from(projects)
      .where(eq(projects.id, created.project.id))
      .get();
    expect(row?.activeReleaseId).toBe(thirdResult.release.id);
  });
});
