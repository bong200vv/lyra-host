import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as signupRoute } from "@/app/api/auth/signup/route";
import {
  GET as listProjectsRoute,
  POST as createProjectRoute,
} from "@/app/api/projects/route";
import {
  DELETE as deleteProjectRoute,
  GET as getProjectRoute,
  PATCH as patchProjectRoute,
} from "@/app/api/projects/[projectId]/route";
import { POST as duplicateProjectRoute } from "@/app/api/projects/[projectId]/duplicate/route";
import { POST as forkProjectRoute } from "@/app/api/projects/[projectId]/fork/route";
import {
  GET as listScenesRoute,
  POST as createSceneRoute,
} from "@/app/api/projects/[projectId]/scenes/route";
import {
  DELETE as deleteSceneRoute,
  PATCH as patchSceneRoute,
} from "@/app/api/projects/[projectId]/scenes/[sceneId]/route";
import { POST as reorderScenesRoute } from "@/app/api/projects/[projectId]/scenes/reorder/route";
import {
  GET as listCharactersRoute,
  POST as createCharacterRoute,
} from "@/app/api/projects/[projectId]/characters/route";
import {
  DELETE as deleteCharacterRoute,
  PATCH as patchCharacterRoute,
} from "@/app/api/projects/[projectId]/characters/[characterId]/route";
import { getDb } from "@/db";
import {
  characters,
  deployLogs,
  projects,
  releases,
  scenes,
  workspaceMembers,
  workspaces,
} from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { parseAndValidateDraft } from "@/lib/providers";
import {
  createIsolatedTestDb,
  extractCookieHeader,
  makeJsonRequest,
  type IsolatedTestDb,
} from "./helpers/test-db";

describe("F09 Project, Scene, Character, Duplicate & Fork CRUD APIs", () => {
  let testDb: IsolatedTestDb;

  beforeEach(() => {
    testDb = createIsolatedTestDb();
  });

  afterEach(() => {
    testDb.cleanup();
  });

  async function signupUser(email: string, displayName: string) {
    const res = await signupRoute(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email,
        password: "Password123!",
        displayName,
      }),
    );
    expect(res.status).toBe(201);
    const cookie = extractCookieHeader(res);
    const body = (await res.json()) as {
      user: { id: string };
      workspace: { id: string };
    };
    return { cookie, userId: body.user.id, workspaceId: body.workspace.id };
  }

  function makeRawRequest(
    url: string,
    method: string,
    rawBody: string,
    cookie: string,
  ): Request {
    return new Request(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
      },
      body: rawBody,
    });
  }

  it("executes full project CRUD lifecycle, filters, password state machine, and never leaks accessPasswordHash", async () => {
    const creator = await signupUser("studio-owner@lyra.host", "Studio Owner");
    const db = getDb();

    // Upgrade creator workspace to studio so password visibility can be tested
    db.update(workspaces)
      .set({ plan: "studio" })
      .where(eq(workspaces.id, creator.workspaceId))
      .run();

    // POST /api/projects seeds 1 starter character + 1 starter scene
    const createRes = await createProjectRoute(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        {
          title: "Twilight Shrine Story",
          format: "visual_novel",
          genre: "Mystery",
          tags: ["Kyoto", "kyoto", "Lanterns"],
          visibility: "password",
          accessPassword: "secret-pass",
          coverAccent: "#C50516",
          seedStarter: true,
        },
        creator.cookie,
      ),
    );
    expect(createRes.status).toBe(201);
    const createdText = await createRes.text();
    expect(createdText).not.toContain("accessPasswordHash");
    expect(createdText).not.toContain("secret-pass");

    const created = JSON.parse(createdText) as {
      project: {
        id: string;
        slug: string;
        tags: string[];
        coverAccent: string;
        hasAccessPassword: boolean;
        visibility: string;
      };
      scenes: Array<{ id: string }>;
      characters: Array<{ id: string }>;
    };
    expect(created.project.hasAccessPassword).toBe(true);
    expect(created.project.coverAccent).toBe("#c50516");
    expect(created.project.tags).toEqual(["Kyoto", "Lanterns"]);
    expect(created.scenes).toHaveLength(1);
    expect(created.characters).toHaveLength(1);

    // GET /api/projects with search & format filter + counts
    const listRes = await listProjectsRoute(
      makeJsonRequest(
        "http://localhost:3000/api/projects?search=lanterns&format=visual_novel&status=draft",
        "GET",
        undefined,
        creator.cookie,
      ),
    );
    expect(listRes.status).toBe(200);
    const listText = await listRes.text();
    expect(listText).not.toContain("accessPasswordHash");
    const listData = JSON.parse(listText) as {
      projectCount: number;
      projects: Array<{ id: string; sceneCount: number; characterCount: number }>;
    };
    expect(listData.projectCount).toBe(1);
    expect(listData.projects).toHaveLength(1);
    expect(listData.projects[0]).toMatchObject({
      id: created.project.id,
      sceneCount: 1,
      characterCount: 1,
    });

    // PATCH unrelated field while keeping password visibility preserves existing hash
    const keepPassRes = await patchProjectRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${created.project.id}`,
        "PATCH",
        { title: "Twilight Shrine Revised", accessPassword: "" },
        creator.cookie,
      ),
      { params: Promise.resolve({ projectId: created.project.id }) },
    );
    expect(keepPassRes.status).toBe(200);
    const keepPassData = (await keepPassRes.json()) as {
      project: { title: string; hasAccessPassword: boolean };
    };
    expect(keepPassData.project.title).toBe("Twilight Shrine Revised");
    expect(keepPassData.project.hasAccessPassword).toBe(true);

    // PATCH switching away from password clears accessPasswordHash
    const toPublicRes = await patchProjectRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${created.project.id}`,
        "PATCH",
        { visibility: "public" },
        creator.cookie,
      ),
      { params: Promise.resolve({ projectId: created.project.id }) },
    );
    expect(toPublicRes.status).toBe(200);
    const toPublicData = (await toPublicRes.json()) as {
      project: { visibility: string; hasAccessPassword: boolean };
    };
    expect(toPublicData.project.hasAccessPassword).toBe(false);

    // Switching BACK to password without providing a password -> 400 ACCESS_PASSWORD_REQUIRED
    const missingPassRes = await patchProjectRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${created.project.id}`,
        "PATCH",
        { visibility: "password" },
        creator.cookie,
      ),
      { params: Promise.resolve({ projectId: created.project.id }) },
    );
    expect(missingPassRes.status).toBe(400);
    expect(((await missingPassRes.json()) as { code: string }).code).toBe(
      "ACCESS_PASSWORD_REQUIRED",
    );

    // Reserved slug rejected with 400 RESERVED_SLUG
    const reservedSlugRes = await patchProjectRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${created.project.id}`,
        "PATCH",
        { slug: "admin" },
        creator.cookie,
      ),
      { params: Promise.resolve({ projectId: created.project.id }) },
    );
    expect(reservedSlugRes.status).toBe(400);
    expect(((await reservedSlugRes.json()) as { code: string }).code).toBe(
      "RESERVED_SLUG",
    );

    // Malformed JSON returns 400 INVALID_JSON (never 500)
    const malformedRes = await patchProjectRoute(
      makeRawRequest(
        `http://localhost:3000/api/projects/${created.project.id}`,
        "PATCH",
        "{bad json",
        creator.cookie,
      ),
      { params: Promise.resolve({ projectId: created.project.id }) },
    );
    expect(malformedRes.status).toBe(400);
    expect(((await malformedRes.json()) as { code: string }).code).toBe(
      "INVALID_JSON",
    );
  });

  it("enforces full RBAC matrix across owner, admin, editor (author vs non-author), viewer, outsider, and unauthenticated", async () => {
    const owner = await signupUser("rbac-owner@lyra.host", "Owner");
    const admin = await signupUser("rbac-admin@lyra.host", "Admin");
    const editor = await signupUser("rbac-editor@lyra.host", "Editor");
    const viewer = await signupUser("rbac-viewer@lyra.host", "Viewer");
    const outsider = await signupUser("rbac-outsider@lyra.host", "Outsider");

    const db = getDb();
    db.update(workspaces)
      .set({ plan: "team" })
      .where(eq(workspaces.id, owner.workspaceId))
      .run();

    const now = new Date().toISOString();
    db.insert(workspaceMembers)
      .values([
        {
          id: "mem_admin",
          workspaceId: owner.workspaceId,
          userId: admin.userId,
          role: "admin",
          invitedEmail: "rbac-admin@lyra.host",
          createdAt: now,
        },
        {
          id: "mem_editor",
          workspaceId: owner.workspaceId,
          userId: editor.userId,
          role: "editor",
          invitedEmail: "rbac-editor@lyra.host",
          createdAt: now,
        },
        {
          id: "mem_viewer",
          workspaceId: owner.workspaceId,
          userId: viewer.userId,
          role: "viewer",
          invitedEmail: "rbac-viewer@lyra.host",
          createdAt: now,
        },
      ])
      .run();

    // Unauthenticated -> 401
    expect(
      (
        await listProjectsRoute(
          new Request("http://localhost:3000/api/projects"),
        )
      ).status,
    ).toBe(401);

    // Owner creates project A
    const projARes = await createProjectRoute(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        { workspaceId: owner.workspaceId, title: "Owner Project A" },
        owner.cookie,
      ),
    );
    expect(projARes.status).toBe(201);
    const projAId = ((await projARes.json()) as { project: { id: string } })
      .project.id;

    // Editor creates project B
    const projBRes = await createProjectRoute(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        { workspaceId: owner.workspaceId, title: "Editor Project B" },
        editor.cookie,
      ),
    );
    expect(projBRes.status).toBe(201);
    const projBId = ((await projBRes.json()) as { project: { id: string } })
      .project.id;

    // Viewer can GET, cannot POST/PATCH/DELETE
    expect(
      (
        await getProjectRoute(
          makeJsonRequest(
            `http://localhost:3000/api/projects/${projAId}`,
            "GET",
            undefined,
            viewer.cookie,
          ),
          { params: Promise.resolve({ projectId: projAId }) },
        )
      ).status,
    ).toBe(200);

    expect(
      (
        await patchProjectRoute(
          makeJsonRequest(
            `http://localhost:3000/api/projects/${projAId}`,
            "PATCH",
            { title: "Nope" },
            viewer.cookie,
          ),
          { params: Promise.resolve({ projectId: projAId }) },
        )
      ).status,
    ).toBe(403);

    // Outsider gets 403 on GET
    expect(
      (
        await getProjectRoute(
          makeJsonRequest(
            `http://localhost:3000/api/projects/${projAId}`,
            "GET",
            undefined,
            outsider.cookie,
          ),
          { params: Promise.resolve({ projectId: projAId }) },
        )
      ).status,
    ).toBe(403);

    // Editor CANNOT delete Owner's project A (403 INSUFFICIENT_ROLE)
    expect(
      (
        await deleteProjectRoute(
          makeJsonRequest(
            `http://localhost:3000/api/projects/${projAId}`,
            "DELETE",
            undefined,
            editor.cookie,
          ),
          { params: Promise.resolve({ projectId: projAId }) },
        )
      ).status,
    ).toBe(403);

    // Editor CAN delete their own authored project B (200)
    expect(
      (
        await deleteProjectRoute(
          makeJsonRequest(
            `http://localhost:3000/api/projects/${projBId}`,
            "DELETE",
            undefined,
            editor.cookie,
          ),
          { params: Promise.resolve({ projectId: projBId }) },
        )
      ).status,
    ).toBe(200);

    // Admin CAN delete Owner's project A (200)
    expect(
      (
        await deleteProjectRoute(
          makeJsonRequest(
            `http://localhost:3000/api/projects/${projAId}`,
            "DELETE",
            undefined,
            admin.cookie,
          ),
          { params: Promise.resolve({ projectId: projAId }) },
        )
      ).status,
    ).toBe(200);
  });

  it("blocks a demoted viewer from patching or deleting a project they previously authored (FIX-1 regression)", async () => {
    const owner = await signupUser("demote-owner@lyra.host", "Demote Owner");
    const member = await signupUser("demote-member@lyra.host", "Demote Member");

    const db = getDb();
    db.update(workspaces)
      .set({ plan: "team" })
      .where(eq(workspaces.id, owner.workspaceId))
      .run();

    // Invite member as editor
    db.insert(workspaceMembers)
      .values({
        id: "mem_demote_author",
        workspaceId: owner.workspaceId,
        userId: member.userId,
        role: "editor",
        invitedEmail: "demote-member@lyra.host",
        createdAt: new Date().toISOString(),
      })
      .run();

    // Editor creates a project (becomes project.authorId)
    const createdRes = await createProjectRoute(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        {
          workspaceId: owner.workspaceId,
          title: "Authored Before Demotion",
        },
        member.cookie,
      ),
    );
    expect(createdRes.status).toBe(201);
    const projectId = (
      (await createdRes.json()) as { project: { id: string } }
    ).project.id;

    // Owner demotes member from editor -> viewer
    db.update(workspaceMembers)
      .set({ role: "viewer" })
      .where(eq(workspaceMembers.id, "mem_demote_author"))
      .run();

    // Demoted viewer CANNOT PATCH
    const patchRes = await patchProjectRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${projectId}`,
        "PATCH",
        { title: "Unauthorized Edit" },
        member.cookie,
      ),
      { params: Promise.resolve({ projectId }) },
    );
    expect(patchRes.status).toBe(403);
    expect(((await patchRes.json()) as { code: string }).code).toBe(
      "INSUFFICIENT_ROLE",
    );

    // Demoted viewer CANNOT DELETE even though project.authorId === member.userId
    const delRes = await deleteProjectRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${projectId}`,
        "DELETE",
        undefined,
        member.cookie,
      ),
      { params: Promise.resolve({ projectId }) },
    );
    expect(delRes.status).toBe(403);
    expect(((await delRes.json()) as { code: string }).code).toBe(
      "INSUFFICIENT_ROLE",
    );

    // Project must remain intact in DB and readable
    const getRes = await getProjectRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${projectId}`,
        "GET",
        undefined,
        owner.cookie,
      ),
      { params: Promise.resolve({ projectId }) },
    );
    expect(getRes.status).toBe(200);
    const intact = (await getRes.json()) as {
      project: { id: string; title: string };
    };
    expect(intact.project.id).toBe(projectId);
    expect(intact.project.title).toBe("Authored Before Demotion");
  });

  it("enforces Free-plan maxProjects (402) and privateVisibility gating (403)", async () => {
    const freeUser = await signupUser("free-cap@lyra.host", "Free Cap");

    // Private/password/email_gate blocked on Free -> 403 PLAN_UPGRADE_REQUIRED
    for (const vis of ["private", "password", "email_gate"] as const) {
      const res = await createProjectRoute(
        makeJsonRequest(
          "http://localhost:3000/api/projects",
          "POST",
          {
            title: `Blocked ${vis}`,
            visibility: vis,
            ...(vis === "password" ? { accessPassword: "pass1234" } : {}),
          },
          freeUser.cookie,
        ),
      );
      expect(res.status).toBe(403);
      expect(((await res.json()) as { code: string }).code).toBe(
        "PLAN_UPGRADE_REQUIRED",
      );
    }

    // Create 3 projects (Free plan limit = 3)
    let firstId = "";
    for (let i = 1; i <= 3; i += 1) {
      const res = await createProjectRoute(
        makeJsonRequest(
          "http://localhost:3000/api/projects",
          "POST",
          { title: `Free Project ${i}`, visibility: i === 2 ? "unlisted" : "public" },
          freeUser.cookie,
        ),
      );
      expect(res.status).toBe(201);
      if (i === 1) {
        firstId = ((await res.json()) as { project: { id: string } }).project.id;
      }
    }

    // 4th project via POST -> 402 PROJECT_QUOTA_EXCEEDED
    const fourth = await createProjectRoute(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        { title: "Fourth Project" },
        freeUser.cookie,
      ),
    );
    expect(fourth.status).toBe(402);
    expect(((await fourth.json()) as { code: string }).code).toBe(
      "PROJECT_QUOTA_EXCEEDED",
    );

    // Duplicate at quota -> 402 PROJECT_QUOTA_EXCEEDED
    const dupOver = await duplicateProjectRoute(
      new Request(`http://localhost:3000/api/projects/${firstId}/duplicate`, {
        method: "POST",
        headers: { Cookie: freeUser.cookie },
      }),
      { params: Promise.resolve({ projectId: firstId }) },
    );
    expect(dupOver.status).toBe(402);

    // Fork at quota -> 402 PROJECT_QUOTA_EXCEEDED
    const forkOver = await forkProjectRoute(
      new Request(`http://localhost:3000/api/projects/${firstId}/fork`, {
        method: "POST",
        headers: { Cookie: freeUser.cookie },
      }),
      { params: Promise.resolve({ projectId: firstId }) },
    );
    expect(forkOver.status).toBe(402);
  });

  it("remaps all character/scene IDs and choices on duplicate & fork, enforces anti-enumeration 404, and cascades project delete cleanly", async () => {
    await seedDatabase();
    const db = getDb();

    // Sign up a fresh user to fork seeded public project prj_seed_01
    const remixer = await signupUser("remixer@lyra.host", "Remixer");

    // Empty body fork on public seeded project prj_seed_01
    const forkRes = await forkProjectRoute(
      new Request("http://localhost:3000/api/projects/prj_seed_01/fork", {
        method: "POST",
        headers: { Cookie: remixer.cookie },
      }),
      { params: Promise.resolve({ projectId: "prj_seed_01" }) },
    );
    expect(forkRes.status).toBe(201);
    const forkData = (await forkRes.json()) as {
      project: { id: string; forkedFromProjectId: string; status: string };
      scenes: Array<{
        id: string;
        speakerCharacterId: string | null;
        choices: Array<{ id: string; targetSceneId: string | null }>;
      }>;
      characters: Array<{ id: string }>;
    };

    expect(forkData.project.forkedFromProjectId).toBe("prj_seed_01");
    expect(forkData.project.status).toBe("draft");
    expect(forkData.scenes).toHaveLength(4);
    expect(forkData.characters).toHaveLength(3);

    const newSceneIds = new Set(forkData.scenes.map((s) => s.id));
    const newCharIds = new Set(forkData.characters.map((c) => c.id));
    for (const sc of forkData.scenes) {
      expect(sc.id.startsWith("scn_seed_")).toBe(false);
      if (sc.speakerCharacterId) {
        expect(newCharIds.has(sc.speakerCharacterId)).toBe(true);
        expect(sc.speakerCharacterId.startsWith("chr_seed_")).toBe(false);
      }
      for (const ch of sc.choices) {
        if (ch.targetSceneId) {
          expect(newSceneIds.has(ch.targetSceneId)).toBe(true);
          expect(ch.targetSceneId.startsWith("scn_seed_")).toBe(false);
        }
      }
    }

    // Empty body duplicate on the forked project
    const dupRes = await duplicateProjectRoute(
      new Request(
        `http://localhost:3000/api/projects/${forkData.project.id}/duplicate`,
        {
          method: "POST",
          headers: { Cookie: remixer.cookie },
        },
      ),
      { params: Promise.resolve({ projectId: forkData.project.id }) },
    );
    expect(dupRes.status).toBe(201);
    const dupData = (await dupRes.json()) as {
      project: { id: string; forkedFromProjectId: string | null };
      scenes: Array<{ id: string }>;
    };
    expect(dupData.project.forkedFromProjectId).toBeNull();
    expect(dupData.scenes.every((s) => !newSceneIds.has(s.id))).toBe(true);

    // Non-public project fork -> 404 anti-enumeration
    db.update(projects)
      .set({ visibility: "private" })
      .where(eq(projects.id, "prj_seed_02"))
      .run();
    const privateFork = await forkProjectRoute(
      new Request("http://localhost:3000/api/projects/prj_seed_02/fork", {
        method: "POST",
        headers: { Cookie: remixer.cookie },
      }),
      { params: Promise.resolve({ projectId: "prj_seed_02" }) },
    );
    expect(privateFork.status).toBe(404);

    // Public project with allowFork = 0 -> 403 FORK_DISABLED
    db.update(projects)
      .set({ allowFork: 0 })
      .where(eq(projects.id, "prj_seed_03"))
      .run();
    const disabledFork = await forkProjectRoute(
      new Request("http://localhost:3000/api/projects/prj_seed_03/fork", {
        method: "POST",
        headers: { Cookie: remixer.cookie },
      }),
      { params: Promise.resolve({ projectId: "prj_seed_03" }) },
    );
    expect(disabledFork.status).toBe(403);
    expect(((await disabledFork.json()) as { code: string }).code).toBe(
      "FORK_DISABLED",
    );

    // Deleting seeded parent prj_seed_01 scrubs child fork's forkedFromProjectId and cascades all child rows
    const akira = await signupUser("akira-admin@lyra.host", "Akira Admin");
    db.insert(workspaceMembers)
      .values({
        id: "mem_akira_admin",
        workspaceId: "ws_seed_studio_takahashi",
        userId: akira.userId,
        role: "admin",
        invitedEmail: "akira-admin@lyra.host",
        createdAt: new Date().toISOString(),
      })
      .run();

    const delSeedRes = await deleteProjectRoute(
      makeJsonRequest(
        "http://localhost:3000/api/projects/prj_seed_01",
        "DELETE",
        undefined,
        akira.cookie,
      ),
      { params: Promise.resolve({ projectId: "prj_seed_01" }) },
    );
    expect(delSeedRes.status).toBe(200);

    // Verify 0 orphan rows in scenes, characters, releases, deploy_logs
    expect(
      db.select().from(scenes).where(eq(scenes.projectId, "prj_seed_01")).all(),
    ).toHaveLength(0);
    expect(
      db
        .select()
        .from(characters)
        .where(eq(characters.projectId, "prj_seed_01"))
        .all(),
    ).toHaveLength(0);
    expect(
      db
        .select()
        .from(releases)
        .where(eq(releases.projectId, "prj_seed_01"))
        .all(),
    ).toHaveLength(0);
    expect(
      db
        .select()
        .from(deployLogs)
        .where(eq(deployLogs.projectId, "prj_seed_01"))
        .all(),
    ).toHaveLength(0);

    // Verify child fork's forkedFromProjectId was cleanly scrubbed to null
    const updatedFork = db
      .select()
      .from(projects)
      .where(eq(projects.id, forkData.project.id))
      .get();
    expect(updatedFork?.forkedFromProjectId).toBeNull();
  });

  it("validates scene/character CRUD, IDOR guards, choice target scrubbing, orderIndex compaction, and speakerCharacterId clearing", async () => {
    const user = await signupUser("director@lyra.host", "Director");
    const db = getDb();
    db.update(workspaces)
      .set({ plan: "studio" })
      .where(eq(workspaces.id, user.workspaceId))
      .run();

    // Create two projects to verify cross-project IDOR guards
    const p1Res = await createProjectRoute(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        { title: "Project One", seedStarter: true },
        user.cookie,
      ),
    );
    const p1 = (await p1Res.json()) as {
      project: { id: string };
      scenes: Array<{ id: string }>;
      characters: Array<{ id: string }>;
    };

    const p2Res = await createProjectRoute(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        { title: "Project Two", seedStarter: true },
        user.cookie,
      ),
    );
    const p2 = (await p2Res.json()) as {
      project: { id: string };
      scenes: Array<{ id: string }>;
      characters: Array<{ id: string }>;
    };

    const s1 = p1.scenes[0].id;
    const c1 = p1.characters[0].id;

    // Cross-project speakerCharacterId -> 400 INVALID_SPEAKER_CHARACTER
    const badSpeakerRes = await createSceneRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${p1.project.id}/scenes`,
        "POST",
        { title: "Bad Speaker", speakerCharacterId: p2.characters[0].id },
        user.cookie,
      ),
      { params: Promise.resolve({ projectId: p1.project.id }) },
    );
    expect(badSpeakerRes.status).toBe(400);
    expect(((await badSpeakerRes.json()) as { code: string }).code).toBe(
      "INVALID_SPEAKER_CHARACTER",
    );

    // Cross-project targetSceneId -> 400 INVALID_TARGET_SCENE
    const badTargetRes = await createSceneRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${p1.project.id}/scenes`,
        "POST",
        {
          title: "Bad Target",
          choices: [{ label: "Jump cross project", targetSceneId: p2.scenes[0].id }],
        },
        user.cookie,
      ),
      { params: Promise.resolve({ projectId: p1.project.id }) },
    );
    expect(badTargetRes.status).toBe(400);
    expect(((await badTargetRes.json()) as { code: string }).code).toBe(
      "INVALID_TARGET_SCENE",
    );

    // Duplicate choice IDs -> 400 DUPLICATE_CHOICE_ID
    const dupChoiceRes = await patchSceneRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${p1.project.id}/scenes/${s1}`,
        "PATCH",
        {
          choices: [
            { id: "dup", label: "First", targetSceneId: null },
            { id: "dup", label: "Second", targetSceneId: null },
          ],
        },
        user.cookie,
      ),
      { params: Promise.resolve({ projectId: p1.project.id, sceneId: s1 }) },
    );
    expect(dupChoiceRes.status).toBe(400);
    expect(((await dupChoiceRes.json()) as { code: string }).code).toBe(
      "DUPLICATE_CHOICE_ID",
    );

    // Create Scene 2 & Scene 3 in Project 1
    const s2Res = await createSceneRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${p1.project.id}/scenes`,
        "POST",
        { title: "Scene Two", speakerCharacterId: c1 },
        user.cookie,
      ),
      { params: Promise.resolve({ projectId: p1.project.id }) },
    );
    expect(s2Res.status).toBe(201);
    const s2 = ((await s2Res.json()) as { scene: { id: string } }).scene.id;

    const s3Res = await createSceneRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${p1.project.id}/scenes`,
        "POST",
        { title: "Scene Three" },
        user.cookie,
      ),
      { params: Promise.resolve({ projectId: p1.project.id }) },
    );
    expect(s3Res.status).toBe(201);
    const s3 = ((await s3Res.json()) as { scene: { id: string } }).scene.id;

    // Link Scene 1 choice -> Scene 2
    const linkRes = await patchSceneRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${p1.project.id}/scenes/${s1}`,
        "PATCH",
        { choices: [{ label: "Go to Scene 2", targetSceneId: s2 }] },
        user.cookie,
      ),
      { params: Promise.resolve({ projectId: p1.project.id, sceneId: s1 }) },
    );
    expect(linkRes.status).toBe(200);

    // Reorder exact permutation validation
    const badReorder = await reorderScenesRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${p1.project.id}/scenes/reorder`,
        "POST",
        { sceneIds: [s1, s2] }, // missing s3
        user.cookie,
      ),
      { params: Promise.resolve({ projectId: p1.project.id }) },
    );
    expect(badReorder.status).toBe(400);
    expect(((await badReorder.json()) as { code: string }).code).toBe(
      "INVALID_SCENE_ORDER",
    );

    const okReorder = await reorderScenesRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${p1.project.id}/scenes/reorder`,
        "POST",
        { sceneIds: [s3, s1, s2] },
        user.cookie,
      ),
      { params: Promise.resolve({ projectId: p1.project.id }) },
    );
    expect(okReorder.status).toBe(200);
    const reordered = (await okReorder.json()) as {
      scenes: Array<{ id: string; orderIndex: number }>;
    };
    expect(reordered.scenes.map((x) => [x.id, x.orderIndex])).toEqual([
      [s3, 0],
      [s1, 1],
      [s2, 2],
    ]);

    // Deleting Scene 2 scrubs Scene 1's dangling targetSceneId -> null & compacts orderIndex 0..1
    const delS2Res = await deleteSceneRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${p1.project.id}/scenes/${s2}`,
        "DELETE",
        undefined,
        user.cookie,
      ),
      { params: Promise.resolve({ projectId: p1.project.id, sceneId: s2 }) },
    );
    expect(delS2Res.status).toBe(200);
    const delS2Data = (await delS2Res.json()) as {
      scenes: Array<{
        id: string;
        orderIndex: number;
        choices: Array<{ targetSceneId: string | null }>;
      }>;
    };
    expect(delS2Data.scenes.map((x) => x.orderIndex)).toEqual([0, 1]);
    const s1After = delS2Data.scenes.find((x) => x.id === s1);
    expect(s1After?.choices[0]?.targetSceneId).toBeNull();

    // Character CRUD: reject SVG injection color & out-of-bounds stat
    const badCharColor = await createCharacterRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${p1.project.id}/characters`,
        "POST",
        { name: "Injected", hairColor: 'red" onload="alert(1)' },
        user.cookie,
      ),
      { params: Promise.resolve({ projectId: p1.project.id }) },
    );
    expect(badCharColor.status).toBe(400);

    const badCharStat = await createCharacterRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${p1.project.id}/characters`,
        "POST",
        { name: "Overpowered", stats: [{ label: "Power", value: 999 }] },
        user.cookie,
      ),
      { params: Promise.resolve({ projectId: p1.project.id }) },
    );
    expect(badCharStat.status).toBe(400);

    // Valid character create + PATCH + list
    const charCreateRes = await createCharacterRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${p1.project.id}/characters`,
        "POST",
        {
          name: "Haru Sato",
          hairColor: "#ABC",
          stats: [{ label: "Resolve", value: 88 }],
        },
        user.cookie,
      ),
      { params: Promise.resolve({ projectId: p1.project.id }) },
    );
    expect(charCreateRes.status).toBe(201);
    const createdChar = (
      (await charCreateRes.json()) as {
        character: { id: string; hairColor: string };
      }
    ).character;
    expect(createdChar.hairColor).toBe("#aabbcc");

    const charPatchRes = await patchCharacterRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${p1.project.id}/characters/${createdChar.id}`,
        "PATCH",
        { role: "Archivist" },
        user.cookie,
      ),
      {
        params: Promise.resolve({
          projectId: p1.project.id,
          characterId: createdChar.id,
        }),
      },
    );
    expect(charPatchRes.status).toBe(200);

    const charsListRes = await listCharactersRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${p1.project.id}/characters`,
        "GET",
        undefined,
        user.cookie,
      ),
      { params: Promise.resolve({ projectId: p1.project.id }) },
    );
    expect(charsListRes.status).toBe(200);
    expect(
      ((await charsListRes.json()) as { characters: unknown[] }).characters,
    ).toHaveLength(2);

    // Deleting starter character c1 nulls scenes.speakerCharacterId on referencing scene s1
    const delCharRes = await deleteCharacterRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${p1.project.id}/characters/${c1}`,
        "DELETE",
        undefined,
        user.cookie,
      ),
      {
        params: Promise.resolve({
          projectId: p1.project.id,
          characterId: c1,
        }),
      },
    );
    expect(delCharRes.status).toBe(200);
    const delCharData = (await delCharRes.json()) as {
      clearedSceneCount: number;
    };
    expect(delCharData.clearedSceneCount).toBe(1);

    const scenesCheckRes = await listScenesRoute(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${p1.project.id}/scenes`,
        "GET",
        undefined,
        user.cookie,
      ),
      { params: Promise.resolve({ projectId: p1.project.id }) },
    );
    const scenesList = (
      (await scenesCheckRes.json()) as {
        scenes: Array<{ id: string; speakerCharacterId: string | null }>;
      }
    ).scenes;
    expect(scenesList.find((x) => x.id === s1)?.speakerCharacterId).toBeNull();

    // F08 -> F09 integration: AI character_concept draft with rgb/oklch/#rrggbbaa/#abc passes POST /characters (201)
    const aiDraft = parseAndValidateDraft(
      "character_concept",
      JSON.stringify({
        mode: "character_concept",
        name: "Aoi Mizuki",
        epithet: "Tide Watcher",
        japaneseName: "水木 葵",
        role: "Navigator",
        bio: "Maps coastal currents by lantern light.",
        hairStyle: "ponytail",
        hairColor: "rgb(31, 36, 48)",
        eyeColor: "#1a9",
        accentColor: "oklch(0.52 0.21 27)",
        outfitStyle: "aviator",
        defaultEmotion: "determined",
        stats: [{ label: "Navigation", value: 91 }],
      }),
      "bedrock",
    );
    expect(aiDraft.mode).toBe("character_concept");
    if (aiDraft.mode === "character_concept") {
      const fromAiRes = await createCharacterRoute(
        makeJsonRequest(
          `http://localhost:3000/api/projects/${p1.project.id}/characters`,
          "POST",
          {
            name: aiDraft.name,
            epithet: aiDraft.epithet,
            japaneseName: aiDraft.japaneseName,
            role: aiDraft.role,
            bio: aiDraft.bio,
            hairStyle: aiDraft.hairStyle,
            hairColor: aiDraft.hairColor,
            eyeColor: aiDraft.eyeColor,
            accentColor: aiDraft.accentColor,
            outfitStyle: aiDraft.outfitStyle,
            defaultEmotion: aiDraft.defaultEmotion,
            stats: aiDraft.stats,
          },
          user.cookie,
        ),
        { params: Promise.resolve({ projectId: p1.project.id }) },
      );
      expect(fromAiRes.status).toBe(201);
      const savedAiChar = (
        (await fromAiRes.json()) as {
          character: { hairColor: string; eyeColor: string; accentColor: string };
        }
      ).character;
      expect(savedAiChar.hairColor).toBe("#1f2430");
      expect(savedAiChar.eyeColor).toBe("#11aa99");
      expect(savedAiChar.accentColor).toBe("#c50516");
    }
  });
});
