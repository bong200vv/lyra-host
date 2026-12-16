import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as loginPOST } from "@/app/api/auth/login/route";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { POST as generatePOST } from "@/app/api/generate/route";
import { POST as createProjectPOST } from "@/app/api/projects/route";
import { POST as forkProjectPOST } from "@/app/api/projects/[projectId]/fork/route";
import {
  GET as listScenesGET,
  POST as createScenePOST,
} from "@/app/api/projects/[projectId]/scenes/route";
import { POST as publishPOST } from "@/app/api/publish/route";
import { getDb } from "@/db";
import {
  projects,
  users,
  workspaceMembers,
  workspaces,
} from "@/db/schema";
import {
  resetPublishLocksForTests,
  resetWebhookEventDispatcherForTests,
} from "@/lib/publishing";
import { resetStorageAdapterCacheForTests } from "@/lib/storage";
import {
  createIsolatedTestDb,
  extractCookieHeader,
  makeJsonRequest,
  type IsolatedTestDb,
} from "./helpers/test-db";

async function signupUser(
  email: string,
  displayName: string,
  password = "Password123!",
) {
  const res = await signupPOST(
    makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
      email,
      password,
      displayName,
    }),
  );
  expect(res.status).toBe(201);
  const body = (await res.json()) as {
    user: { id: string; email: string; handle: string };
    workspace: { id: string; plan: string };
  };
  return {
    cookie: extractCookieHeader(res),
    userId: body.user.id,
    workspaceId: body.workspace.id,
  };
}

describe("M6 Carryover Security & Contract Regression Matrices", () => {
  let testDb: IsolatedTestDb;
  let storageDir: string;
  let prevStorageDriver: string | undefined;
  let prevStorageDir: string | undefined;

  beforeEach(() => {
    testDb = createIsolatedTestDb();
    storageDir = fs.mkdtempSync(path.join(os.tmpdir(), "lyra-m6-sec-"));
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
    testDb.cleanup();
  });

  async function createProject(
    cookie: string,
    payload: Record<string, unknown>,
  ) {
    const res = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        payload,
        cookie,
      ),
    );
    expect(res.status).toBe(201);
    return (await res.json()) as {
      project: {
        id: string;
        slug: string;
        status: string;
        visibility: string;
        hasAccessPassword: boolean;
      };
      scenes: Array<{ id: string; title: string; orderIndex: number }>;
      characters: Array<{ id: string; name: string }>;
    };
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
    return (await res.json()) as {
      release: { id: string; versionNumber: number };
    };
  }

  async function invokeFork(
    projectId: string,
    cookie?: string,
    body?: Record<string, unknown>,
  ) {
    return forkProjectPOST(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${projectId}/fork`,
        "POST",
        body,
        cookie,
      ),
      { params: Promise.resolve({ projectId }) },
    );
  }

  describe("1. P0 Fork Security Matrix (all 12 cases)", () => {
    it("enforces unauthenticated rejection, cross-tenant anti-enumeration, published public guard, and ex-author revocation", async () => {
      const owner = await signupUser("owner-fork@lyra.host", "Owner Creator");
      const outsider = await signupUser(
        "outsider-fork@lyra.host",
        "Outsider Fan",
      );
      const db = getDb();

      // Upgrade owner workspace to studio so all visibilities and >3 projects work cleanly
      db.update(workspaces)
        .set({ plan: "studio" })
        .where(eq(workspaces.id, owner.workspaceId))
        .run();

      // Create draft public project (allowFork = true)
      const draftPublic = await createProject(owner.cookie, {
        title: "Secret Draft Shrine",
        visibility: "public",
        allowFork: true,
        seedStarter: true,
      });

      // Case 1: Unauthenticated fork -> 401
      const unauthRes = await invokeFork(draftPublic.project.id);
      expect(unauthRes.status).toBe(401);

      // Case 2: Cross-tenant public + draft (allowFork=true) -> 404 PROJECT_NOT_FOUND
      const crossDraftRes = await invokeFork(
        draftPublic.project.id,
        outsider.cookie,
      );
      expect(crossDraftRes.status).toBe(404);
      expect(((await crossDraftRes.json()) as { code: string }).code).toBe(
        "PROJECT_NOT_FOUND",
      );

      // Case 3: Cross-tenant public + paused (allowFork=true, even with activeReleaseId) -> 404
      const pausedProj = await createProject(owner.cookie, {
        title: "Paused Public Story",
        visibility: "public",
        allowFork: true,
        seedStarter: true,
      });
      await publishProject(owner.cookie, pausedProj.project.id);
      db.update(projects)
        .set({ status: "paused" })
        .where(eq(projects.id, pausedProj.project.id))
        .run();

      const pausedRes = await invokeFork(
        pausedProj.project.id,
        outsider.cookie,
      );
      expect(pausedRes.status).toBe(404);
      expect(((await pausedRes.json()) as { code: string }).code).toBe(
        "PROJECT_NOT_FOUND",
      );

      // Case 4: Cross-tenant public + published + activeReleaseId=null -> 404
      const nullReleaseProj = await createProject(owner.cookie, {
        title: "Corrupt Null Release Story",
        visibility: "public",
        allowFork: true,
        seedStarter: true,
      });
      db.update(projects)
        .set({ status: "published", activeReleaseId: null })
        .where(eq(projects.id, nullReleaseProj.project.id))
        .run();

      const nullRelRes = await invokeFork(
        nullReleaseProj.project.id,
        outsider.cookie,
      );
      expect(nullRelRes.status).toBe(404);
      expect(((await nullRelRes.json()) as { code: string }).code).toBe(
        "PROJECT_NOT_FOUND",
      );

      // Case 5: Cross-tenant public + draft + allowFork=false -> 404 (anti-enumeration, NOT 403!)
      const draftNoFork = await createProject(owner.cookie, {
        title: "Draft No Fork",
        visibility: "public",
        allowFork: false,
        seedStarter: true,
      });
      const draftNoForkRes = await invokeFork(
        draftNoFork.project.id,
        outsider.cookie,
      );
      expect(draftNoForkRes.status).toBe(404);
      expect(((await draftNoForkRes.json()) as { code: string }).code).toBe(
        "PROJECT_NOT_FOUND",
      );

      // Case 6: Cross-tenant public + published + valid activeReleaseId + allowFork=false -> 403 FORK_DISABLED
      const pubNoFork = await createProject(owner.cookie, {
        title: "Published No Fork",
        visibility: "public",
        allowFork: false,
        seedStarter: true,
      });
      await publishProject(owner.cookie, pubNoFork.project.id);
      const pubNoForkRes = await invokeFork(
        pubNoFork.project.id,
        outsider.cookie,
      );
      expect(pubNoForkRes.status).toBe(403);
      expect(((await pubNoForkRes.json()) as { code: string }).code).toBe(
        "FORK_DISABLED",
      );

      // Case 7: Cross-tenant published non-public visibilities (private, unlisted, password, email_gate) -> 404
      const nonPublicConfigs: Array<Record<string, unknown>> = [
        { title: "Published Private", visibility: "private" },
        { title: "Published Unlisted", visibility: "unlisted" },
        {
          title: "Published Password",
          visibility: "password",
          accessPassword: "gate-password-99",
        },
        { title: "Published Email Gate", visibility: "email_gate" },
      ];
      for (const cfg of nonPublicConfigs) {
        const created = await createProject(owner.cookie, {
          ...cfg,
          allowFork: true,
          seedStarter: true,
        });
        await publishProject(owner.cookie, created.project.id);
        const res = await invokeFork(created.project.id, outsider.cookie);
        expect(res.status).toBe(404);
        expect(((await res.json()) as { code: string }).code).toBe(
          "PROJECT_NOT_FOUND",
        );
      }

      // Case 8: Removed ex-author (source.authorId === actor after removal from workspace_members) on draft -> 404
      const exAuthor = await signupUser("ex-author@lyra.host", "Ex Author");
      db.insert(workspaceMembers)
        .values({
          id: "wsm_temp_ex_author",
          workspaceId: owner.workspaceId,
          userId: exAuthor.userId,
          role: "editor",
          invitedEmail: "ex-author@lyra.host",
          createdAt: new Date().toISOString(),
        })
        .run();
      const exAuthorDraft = await createProject(exAuthor.cookie, {
        workspaceId: owner.workspaceId,
        title: "Ex Author Draft",
        visibility: "public",
        allowFork: true,
        seedStarter: true,
      });
      // Remove ex-author from workspace_members while source.authorId still points to exAuthor.userId
      db.delete(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, owner.workspaceId),
            eq(workspaceMembers.userId, exAuthor.userId),
          ),
        )
        .run();
      const exAuthorRes = await invokeFork(
        exAuthorDraft.project.id,
        exAuthor.cookie,
      );
      expect(exAuthorRes.status).toBe(404);
      expect(((await exAuthorRes.json()) as { code: string }).code).toBe(
        "PROJECT_NOT_FOUND",
      );

      // Case 9: Valid cross-tenant published public allowFork=true -> 201 (clones scenes & characters, remaps IDs)
      const pubForkable = await createProject(owner.cookie, {
        title: "Open Shrine World",
        visibility: "public",
        allowFork: true,
        seedStarter: true,
      });
      await publishProject(owner.cookie, pubForkable.project.id);
      const validForkRes = await invokeFork(
        pubForkable.project.id,
        outsider.cookie,
      );
      expect(validForkRes.status).toBe(201);
      const validFork = (await validForkRes.json()) as {
        project: {
          id: string;
          status: string;
          visibility: string;
          forkedFromProjectId: string;
          workspaceId: string;
        };
        scenes: Array<{ id: string; title: string }>;
        characters: Array<{ id: string; name: string }>;
      };
      expect(validFork.project.id).not.toBe(pubForkable.project.id);
      expect(validFork.project.status).toBe("draft");
      expect(validFork.project.visibility).toBe("public");
      expect(validFork.project.forkedFromProjectId).toBe(
        pubForkable.project.id,
      );
      expect(validFork.project.workspaceId).toBe(outsider.workspaceId);
      expect(validFork.scenes).toHaveLength(1);
      expect(validFork.scenes[0]?.id).not.toBe(pubForkable.scenes[0]?.id);
      expect(validFork.characters).toHaveLength(1);
      expect(validFork.characters[0]?.id).not.toBe(
        pubForkable.characters[0]?.id,
      );

      // Case 12: Nonexistent projectId -> 404 PROJECT_NOT_FOUND
      const missingRes = await invokeFork(
        "prj_does_not_exist_999",
        outsider.cookie,
      );
      expect(missingRes.status).toBe(404);
      expect(((await missingRes.json()) as { code: string }).code).toBe(
        "PROJECT_NOT_FOUND",
      );
    });

    it("enforces owner own-draft quota and safe non-public visibility preservation across Free vs Paid workspaces", async () => {
      const freeOwner = await signupUser(
        "free-quota-fork@lyra.host",
        "Free Owner",
      );
      const paidMember = await signupUser(
        "paid-member-fork@lyra.host",
        "Paid Member",
      );
      const db = getDb();

      // Case 10: Owner forking own draft -> 201 under Free quota (3), 402 at quota
      const draft1 = await createProject(freeOwner.cookie, {
        title: "Own Draft 1",
        visibility: "public",
        seedStarter: true,
      });
      const forkOwn1 = await invokeFork(draft1.project.id, freeOwner.cookie);
      expect(forkOwn1.status).toBe(201);
      const forkOwn2 = await invokeFork(draft1.project.id, freeOwner.cookie);
      expect(forkOwn2.status).toBe(201);
      // Now at 3/3 projects on Free plan -> 4th must fail with 402 PROJECT_QUOTA_EXCEEDED
      const forkQuotaHit = await invokeFork(
        draft1.project.id,
        freeOwner.cookie,
      );
      expect(forkQuotaHit.status).toBe(402);
      expect(((await forkQuotaHit.json()) as { code: string }).code).toBe(
        "PROJECT_QUOTA_EXCEEDED",
      );

      // Case 11: Workspace member forking non-public projects into Free vs Paid workspace
      // Create a studio source workspace owned by paidMember, and add a fresh Free-plan collaborator
      db.update(workspaces)
        .set({ plan: "studio" })
        .where(eq(workspaces.id, paidMember.workspaceId))
        .run();

      const freeCollab = await signupUser(
        "free-collab-fork@lyra.host",
        "Free Collaborator",
      );
      db.insert(workspaceMembers)
        .values({
          id: "wsm_free_collab_in_studio",
          workspaceId: paidMember.workspaceId,
          userId: freeCollab.userId,
          role: "editor",
          invitedEmail: "free-collab-fork@lyra.host",
          createdAt: new Date().toISOString(),
        })
        .run();

      const privateSrc = await createProject(paidMember.cookie, {
        title: "Studio Private Lore",
        visibility: "private",
        allowEmbed: false,
        allowFork: false,
        seedStarter: true,
      });
      const passwordSrc = await createProject(paidMember.cookie, {
        title: "Studio Password Cut",
        visibility: "password",
        accessPassword: "client-secret-pass",
        allowEmbed: false,
        allowFork: false,
        seedStarter: true,
      });
      const emailGateSrc = await createProject(paidMember.cookie, {
        title: "Studio Email Gate",
        visibility: "email_gate",
        allowEmbed: false,
        allowFork: false,
        seedStarter: true,
      });

      // Fork into PAID (studio) workspace
      const paidPrivRes = await invokeFork(
        privateSrc.project.id,
        paidMember.cookie,
      );
      expect(paidPrivRes.status).toBe(201);
      const paidPriv = (await paidPrivRes.json()) as {
        project: {
          id: string;
          visibility: string;
          allowEmbed: boolean;
          allowFork: boolean;
        };
      };
      expect(paidPriv.project.visibility).toBe("private");
      expect(paidPriv.project.allowEmbed).toBe(false);
      expect(paidPriv.project.allowFork).toBe(false);

      const paidPassRes = await invokeFork(
        passwordSrc.project.id,
        paidMember.cookie,
      );
      expect(paidPassRes.status).toBe(201);
      const paidPass = (await paidPassRes.json()) as {
        project: {
          id: string;
          visibility: string;
          hasAccessPassword: boolean;
        };
      };
      expect(paidPass.project.visibility).toBe("private");
      expect(paidPass.project.hasAccessPassword).toBe(false);
      const paidPassRow = db
        .select({ accessPasswordHash: projects.accessPasswordHash })
        .from(projects)
        .where(eq(projects.id, paidPass.project.id))
        .get();
      expect(paidPassRow?.accessPasswordHash).toBeNull();

      const paidEmailRes = await invokeFork(
        emailGateSrc.project.id,
        paidMember.cookie,
      );
      expect(paidEmailRes.status).toBe(201);
      expect(
        ((await paidEmailRes.json()) as { project: { visibility: string } })
          .project.visibility,
      ).toBe("email_gate");

      // Fork the same 3 non-public projects into collaborator's FREE personal workspace
      for (const src of [privateSrc, passwordSrc, emailGateSrc]) {
        const freeForkRes = await invokeFork(
          src.project.id,
          freeCollab.cookie,
          { workspaceId: freeCollab.workspaceId },
        );
        expect(freeForkRes.status).toBe(201);
        const freeFork = (await freeForkRes.json()) as {
          project: {
            id: string;
            visibility: string;
            hasAccessPassword: boolean;
            allowEmbed: boolean;
            allowFork: boolean;
          };
        };
        // Never downgraded to public; safely preserved as unlisted on Free plan
        expect(freeFork.project.visibility).toBe("unlisted");
        expect(freeFork.project.hasAccessPassword).toBe(false);
        expect(freeFork.project.allowEmbed).toBe(false);
        expect(freeFork.project.allowFork).toBe(false);
        const row = db
          .select({ accessPasswordHash: projects.accessPasswordHash })
          .from(projects)
          .where(eq(projects.id, freeFork.project.id))
          .get();
        expect(row?.accessPasswordHash).toBeNull();
      }
    });
  });

  describe("2. Signup Whitespace-Only Password Matrix", () => {
    it("rejects ASCII/Unicode whitespace-only and >128-char passwords without creating users, while preserving spaces in valid passphrases", async () => {
      const db = getDb();
      const badPasswords = [
        "        ",
        "\t\n\r     ",
        "\u00a0\u2003\u3000     ",
        "a".repeat(129),
      ];

      for (let i = 0; i < badPasswords.length; i += 1) {
        const email = `bad-pass-${i}@lyra.host`;
        const res = await signupPOST(
          makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
            email,
            password: badPasswords[i],
            displayName: `Bad Pass ${i}`,
          }),
        );
        expect(res.status).toBe(400);
        const body = (await res.json()) as { code: string };
        expect(body.code).toBe("VALIDATION_ERROR");

        const inserted = db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, email))
          .get();
        expect(inserted).toBeUndefined();
      }

      // Accept spaced passphrase without trimming
      const phraseRes = await signupPOST(
        makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
          email: "phrase-user@lyra.host",
          password: "my pass phrase 123",
          displayName: "Phrase User",
        }),
      );
      expect(phraseRes.status).toBe(201);

      const paddedEmail = "padded-pass@lyra.host";
      const paddedPassword = "  spaced pass 42  ";
      const paddedRes = await signupPOST(
        makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
          email: paddedEmail,
          password: paddedPassword,
          displayName: "Padded User",
        }),
      );
      expect(paddedRes.status).toBe(201);

      // Login must require exact leading/trailing spaces and reject trimmed version
      const trimmedLoginRes = await loginPOST(
        makeJsonRequest("http://localhost:3000/api/auth/login", "POST", {
          email: paddedEmail,
          password: "spaced pass 42",
        }),
      );
      expect(trimmedLoginRes.status).toBe(401);

      const exactLoginRes = await loginPOST(
        makeJsonRequest("http://localhost:3000/api/auth/login", "POST", {
          email: paddedEmail,
          password: paddedPassword,
        }),
      );
      expect(exactLoginRes.status).toBe(200);
    });
  });

  describe("3. Clean Project Creation (seedStarter) & Explicit orderIndex Matrix", () => {
    it("defaults to empty projects unless seedStarter=true and handles append, front/middle shift, clamp, and invalid orderIndex", async () => {
      const creator = await signupUser("scenes-order@lyra.host", "Scene Editor");

      // Default omitted seedStarter -> empty scenes & characters
      const emptyDefault = await createProject(creator.cookie, {
        title: "Clean Default Project",
      });
      expect(emptyDefault.scenes).toEqual([]);
      expect(emptyDefault.characters).toEqual([]);

      // Explicit seedStarter: false -> empty scenes & characters
      const emptyExplicit = await createProject(creator.cookie, {
        title: "Clean Explicit False Project",
        seedStarter: false,
      });
      expect(emptyExplicit.scenes).toEqual([]);
      expect(emptyExplicit.characters).toEqual([]);

      // Explicit seedStarter: true -> Opening Cut + Sora Takahashi
      const seeded = await createProject(creator.cookie, {
        title: "Seeded Starter Project",
        seedStarter: true,
      });
      expect(seeded.scenes).toHaveLength(1);
      expect(seeded.scenes[0]?.title).toBe("Opening Cut");
      expect(seeded.characters).toHaveLength(1);
      expect(seeded.characters[0]?.name).toBe("Sora Takahashi");

      const projectId = emptyDefault.project.id;

      async function postScene(payload: Record<string, unknown>) {
        return createScenePOST(
          makeJsonRequest(
            `http://localhost:3000/api/projects/${projectId}/scenes`,
            "POST",
            payload,
            creator.cookie,
          ),
          { params: Promise.resolve({ projectId }) },
        );
      }

      async function getOrderedScenes() {
        const res = await listScenesGET(
          makeJsonRequest(
            `http://localhost:3000/api/projects/${projectId}/scenes`,
            "GET",
            undefined,
            creator.cookie,
          ),
          { params: Promise.resolve({ projectId }) },
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
          scenes: Array<{ title: string; orderIndex: number }>;
        };
        return body.scenes.map((s) => ({
          title: s.title,
          orderIndex: s.orderIndex,
        }));
      }

      // Append without orderIndex -> 0, 1
      expect((await postScene({ title: "Scene A" })).status).toBe(201);
      expect((await postScene({ title: "Scene B" })).status).toBe(201);
      expect(await getOrderedScenes()).toEqual([
        { title: "Scene A", orderIndex: 0 },
        { title: "Scene B", orderIndex: 1 },
      ]);

      // Insert at front (orderIndex: 0) -> shifts A, B to 1, 2
      expect(
        (await postScene({ title: "Prologue", orderIndex: 0 })).status,
      ).toBe(201);
      expect(await getOrderedScenes()).toEqual([
        { title: "Prologue", orderIndex: 0 },
        { title: "Scene A", orderIndex: 1 },
        { title: "Scene B", orderIndex: 2 },
      ]);

      // Insert in middle (orderIndex: 2) -> shifts B to 3
      expect(
        (await postScene({ title: "Interlude", orderIndex: 2 })).status,
      ).toBe(201);
      expect(await getOrderedScenes()).toEqual([
        { title: "Prologue", orderIndex: 0 },
        { title: "Scene A", orderIndex: 1 },
        { title: "Interlude", orderIndex: 2 },
        { title: "Scene B", orderIndex: 3 },
      ]);

      // High-value orderIndex clamps cleanly to existing length (4)
      const clampedRes = await postScene({ title: "Epilogue", orderIndex: 50 });
      expect(clampedRes.status).toBe(201);
      expect(await getOrderedScenes()).toEqual([
        { title: "Prologue", orderIndex: 0 },
        { title: "Scene A", orderIndex: 1 },
        { title: "Interlude", orderIndex: 2 },
        { title: "Scene B", orderIndex: 3 },
        { title: "Epilogue", orderIndex: 4 },
      ]);

      // Out-of-bounds orderIndex (-1, 101) -> 400 VALIDATION_ERROR
      const negRes = await postScene({ title: "Negative", orderIndex: -1 });
      expect(negRes.status).toBe(400);
      expect(((await negRes.json()) as { code: string }).code).toBe(
        "VALIDATION_ERROR",
      );

      const overMaxRes = await postScene({
        title: "Over Limit",
        orderIndex: 101,
      });
      expect(overMaxRes.status).toBe(400);
      expect(((await overMaxRes.json()) as { code: string }).code).toBe(
        "VALIDATION_ERROR",
      );
    });
  });

  describe("4. POST /api/generate Alias & Top-Level Context Matrix", () => {
    it("resolves kind aliases, merges top-level context with nested override precedence, and rejects missing mode+kind without burning credits", async () => {
      const creator = await signupUser("gen-alias@lyra.host", "Gen Author");
      const db = getDb();

      // Missing both mode and kind -> 400 VALIDATION_ERROR, zero AI credits burned
      const missingRes = await generatePOST(
        makeJsonRequest(
          "http://localhost:3000/api/generate",
          "POST",
          {
            prompt: "Two couriers compare waxed envelopes on a wooden table",
          },
          creator.cookie,
        ),
      );
      expect(missingRes.status).toBe(400);
      expect(((await missingRes.json()) as { code: string }).code).toBe(
        "VALIDATION_ERROR",
      );
      const wsBefore = db
        .select({ aiCreditsUsed: workspaces.aiCreditsUsed })
        .from(workspaces)
        .where(eq(workspaces.id, creator.workspaceId))
        .get();
      expect(wsBefore?.aiCreditsUsed).toBe(0);

      // Verify all kind aliases resolve to canonical GenerationMode
      const aliasExpectations: ReadonlyArray<{
        kind: string;
        expectedMode: string;
      }> = [
        { kind: "scene", expectedMode: "scene_script" },
        { kind: "character", expectedMode: "character_concept" },
        { kind: "dialogue", expectedMode: "dialogue_branches" },
        { kind: "branches", expectedMode: "dialogue_branches" },
        { kind: "art", expectedMode: "art_direction" },
        { kind: "backdrop", expectedMode: "art_direction" },
      ];

      for (let i = 0; i < aliasExpectations.length; i += 1) {
        const { kind, expectedMode } = aliasExpectations[i]!;
        const res = await generatePOST(
          makeJsonRequest(
            "http://localhost:3000/api/generate",
            "POST",
            {
              kind,
              prompt:
                "Two couriers compare waxed envelopes on a wooden table",
            },
            creator.cookie,
          ),
        );
        expect(res.status).toBe(200);
        const data = (await res.json()) as {
          providerUsed: string;
          draft: { mode: string };
          credits: { used: number };
        };
        expect(data.draft.mode).toBe(expectedMode);
        expect(data.providerUsed).toBe("lyra_cel");
        expect(data.credits.used).toBe(i + 1);
      }

      // Top-level worldPack/timeOfDay/atmosphere propagate when prompt has no conflicting keywords
      const topLevelRes = await generatePOST(
        makeJsonRequest(
          "http://localhost:3000/api/generate",
          "POST",
          {
            kind: "scene",
            prompt:
              "Two couriers compare waxed envelopes on a wooden table",
            worldPack: "astral_library",
            timeOfDay: "dawn",
            atmosphere: "embers",
          },
          creator.cookie,
        ),
      );
      expect(topLevelRes.status).toBe(200);
      const topLevelBody = (await topLevelRes.json()) as {
        draft: {
          worldPack: string;
          timeOfDay: string;
          atmosphere: string;
        };
      };
      expect(topLevelBody.draft.worldPack).toBe("astral_library");
      expect(topLevelBody.draft.timeOfDay).toBe("dawn");
      expect(topLevelBody.draft.atmosphere).toBe("embers");

      // Nested context overrides top-level fields when both are supplied
      const overrideRes = await generatePOST(
        makeJsonRequest(
          "http://localhost:3000/api/generate",
          "POST",
          {
            kind: "scene",
            prompt:
              "Two couriers compare waxed envelopes on a wooden table",
            worldPack: "astral_library",
            timeOfDay: "dawn",
            atmosphere: "embers",
            context: {
              worldPack: "coastal_hilltown",
              timeOfDay: "day",
              atmosphere: "sakura",
            },
          },
          creator.cookie,
        ),
      );
      expect(overrideRes.status).toBe(200);
      const overrideBody = (await overrideRes.json()) as {
        draft: {
          worldPack: string;
          timeOfDay: string;
          atmosphere: string;
        };
      };
      expect(overrideBody.draft.worldPack).toBe("coastal_hilltown");
      expect(overrideBody.draft.timeOfDay).toBe("day");
      expect(overrideBody.draft.atmosphere).toBe("sakura");
    });
  });
});
