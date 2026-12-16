import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { POST as forkPOST } from "@/app/api/projects/[projectId]/fork/route";
import { POST as createProjectPOST } from "@/app/api/projects/route";
import { POST as publishPOST } from "@/app/api/publish/route";
import {
  FALLBACK_HERO_DEMO,
  filterAndSortPublicShowcases,
  firstSearchParam,
  loadHeroShowcaseDemo,
  normalizeExploreFormat,
  normalizeExploreQuery,
  normalizeExploreSort,
  queryCreatorProfileByHandle,
  queryPublicShowcases,
} from "@/components/marketing/showcase-queries";
import { getDb } from "@/db";
import { projects, workspaces } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { resetPublishLocksForTests } from "@/lib/publishing";
import { resetStorageAdapterCacheForTests } from "@/lib/storage";
import {
  createIsolatedTestDb,
  extractCookieHeader,
  makeJsonRequest,
  type IsolatedTestDb,
} from "./helpers/test-db";

describe("M4 Public Explore, Creator Profiles (/u/[handle]), Hero Demo & Fork (F17 & F19)", () => {
  let isolated: IsolatedTestDb;
  let storageDir: string;
  let prevStorageDriver: string | undefined;
  let prevStorageDir: string | undefined;

  beforeEach(() => {
    isolated = createIsolatedTestDb();
    storageDir = fs.mkdtempSync(path.join(os.tmpdir(), "lyra-m4-exp-"));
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

  it("enforces strict public+published+activeRelease visibility across Explore and Creator Profiles", async () => {
    const signupRes = await signupPOST(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email: "visibility-check@lyra.test",
        password: "Password123!",
        displayName: "Visibility Director",
      }),
    );
    expect(signupRes.status).toBe(201);
    const cookie = extractCookieHeader(signupRes);
    const signupData = (await signupRes.json()) as {
      user: { handle: string };
      workspace: { id: string };
    };

    const db = getDb();
    db.update(workspaces)
      .set({ plan: "studio" })
      .where(eq(workspaces.id, signupData.workspace.id))
      .run();

    async function createAndMaybePublish(opts: {
      slug: string;
      visibility: "public" | "unlisted" | "private" | "password" | "email_gate";
      publish: boolean;
      overrideStatus?: "paused";
      clearRelease?: boolean;
    }) {
      const res = await createProjectPOST(
        makeJsonRequest(
          "http://localhost:3000/api/projects",
          "POST",
          {
            title: `Title ${opts.slug}`,
            slug: opts.slug,
            visibility: opts.visibility,
            seedStarter: true,
            ...(opts.visibility === "password"
              ? { accessPassword: "secret-pass-2026" }
              : {}),
          },
          cookie,
        ),
      );
      expect(res.status).toBe(201);
      const { project } = (await res.json()) as { project: { id: string } };

      if (opts.publish) {
        const pubRes = await publishPOST(
          makeJsonRequest(
            "http://localhost:3000/api/publish",
            "POST",
            { projectId: project.id },
            cookie,
          ),
        );
        expect(pubRes.status).toBe(201);
      }

      if (opts.overrideStatus) {
        db.update(projects)
          .set({ status: opts.overrideStatus })
          .where(eq(projects.id, project.id))
          .run();
      }

      if (opts.clearRelease) {
        db.update(projects)
          .set({ status: "published", activeReleaseId: null })
          .where(eq(projects.id, project.id))
          .run();
      }
    }

    await createAndMaybePublish({
      slug: "vis-public-live",
      visibility: "public",
      publish: true,
    });
    await createAndMaybePublish({
      slug: "vis-unlisted-live",
      visibility: "unlisted",
      publish: true,
    });
    await createAndMaybePublish({
      slug: "vis-private-live",
      visibility: "private",
      publish: true,
    });
    await createAndMaybePublish({
      slug: "vis-password-live",
      visibility: "password",
      publish: true,
    });
    await createAndMaybePublish({
      slug: "vis-email-gate-live",
      visibility: "email_gate",
      publish: true,
    });
    await createAndMaybePublish({
      slug: "vis-draft-public",
      visibility: "public",
      publish: false,
    });
    await createAndMaybePublish({
      slug: "vis-paused-public",
      visibility: "public",
      publish: true,
      overrideStatus: "paused",
    });
    await createAndMaybePublish({
      slug: "vis-null-release",
      visibility: "public",
      publish: false,
      clearRelease: true,
    });

    const exploreResults = queryPublicShowcases({ limit: 100 });
    expect(exploreResults.map((p) => p.slug)).toEqual(["vis-public-live"]);

    const profile = queryCreatorProfileByHandle(signupData.user.handle);
    expect(profile).not.toBeNull();
    expect(profile!.showcases.map((p) => p.slug)).toEqual(["vis-public-live"]);
  });

  it("never leaks creator email, passwordHash, or accessPasswordHash in Explore or Profile payloads", async () => {
    await seedDatabase();

    const explore = queryPublicShowcases({ limit: 100 });
    const akira = queryCreatorProfileByHandle("akira");
    const hana = queryCreatorProfileByHandle("hana");

    expect(akira).not.toBeNull();
    expect(hana).not.toBeNull();

    const serialized = JSON.stringify({ explore, akira, hana });
    expect(serialized).not.toContain("akira@lyra.host");
    expect(serialized).not.toContain("hana@lyra.host");
    expect(serialized).not.toContain("passwordHash");
    expect(serialized).not.toContain("accessPasswordHash");
    expect(serialized).not.toContain("scrypt$");
    expect(serialized).not.toContain('"email"');

    expect(Object.keys(akira!.creator).sort()).toEqual([
      "avatarPalette",
      "bio",
      "createdAt",
      "displayName",
      "handle",
      "id",
    ]);
  });

  it("filters Explore by search, format, worldPack, and sort accurately on seeded data", async () => {
    await seedDatabase();

    const all = queryPublicShowcases({ sort: "popular", limit: 100 });
    expect(all.length).toBe(6);

    // Popular sort is strictly non-increasing by viewCount
    for (let i = 1; i < all.length; i += 1) {
      expect(all[i - 1]!.viewCount).toBeGreaterThanOrEqual(all[i]!.viewCount);
    }

    const codices = queryPublicShowcases({ format: "character_codex" });
    expect(codices.map((p) => p.slug).sort()).toEqual([
      "codex-of-the-astral-archive",
      "kamakura-saltwind-summer",
    ]);

    const storyboards = queryPublicShowcases({ format: "storyboard" });
    expect(storyboards.map((p) => p.slug)).toEqual(["shibuya-rain-requiem"]);

    const kyoto = queryPublicShowcases({ worldPack: "kyoto_shrine" });
    expect(kyoto.map((p) => p.slug)).toEqual(["vermilion-torii-oath"]);

    const searchMatch = queryPublicShowcases({ q: "SHIBUYA" });
    expect(searchMatch.map((p) => p.slug)).toEqual(["shibuya-rain-requiem"]);

    const emptySearch = queryPublicShowcases({ q: "zzz-no-match-999" });
    expect(emptySearch).toEqual([]);

    // Garbage format falls back cleanly without throwing
    const garbageFormat = queryPublicShowcases({ format: "not_a_format" });
    expect(garbageFormat.length).toBe(6);
  });

  it("handles case-insensitive @handle normalization and returns null (404) for unknown/reserved handles", async () => {
    await seedDatabase();

    const akiraMixed = queryCreatorProfileByHandle("@Akira");
    expect(akiraMixed).not.toBeNull();
    expect(akiraMixed!.creator.handle).toBe("akira");
    expect(akiraMixed!.showcases.length).toBe(4);

    const hanaProfile = queryCreatorProfileByHandle("hana");
    expect(hanaProfile).not.toBeNull();
    expect(hanaProfile!.showcases.length).toBe(2);

    expect(queryCreatorProfileByHandle("nobody-exists-404")).toBeNull();
    expect(queryCreatorProfileByHandle("pricing")).toBeNull();
    expect(queryCreatorProfileByHandle("admin")).toBeNull();
    expect(queryCreatorProfileByHandle("INVALID!!HANDLE")).toBeNull();
  });

  it("loads branching seeded hero demo on seeded DB and falls back deterministically on empty DB", async () => {
    const emptyHero = loadHeroShowcaseDemo();
    expect(emptyHero.isFallback).toBe(true);
    expect(emptyHero.title).toBe(FALLBACK_HERO_DEMO.title);
    expect(emptyHero.scenes.length).toBeGreaterThanOrEqual(2);
    expect(emptyHero.scenes[0]!.choices.length).toBeGreaterThanOrEqual(1);

    await seedDatabase();
    const seededHero = loadHeroShowcaseDemo();
    expect(seededHero.isFallback).toBe(false);
    expect(seededHero.slug).toBe("vermilion-torii-oath");
    expect(seededHero.scenes.length).toBeGreaterThanOrEqual(2);
    expect(seededHero.scenes[0]!.choices.length).toBeGreaterThanOrEqual(1);
  });

  it("supports 1-click Fork/Remix isolation while respecting allowFork=false", async () => {
    await seedDatabase();

    const fanRes = await signupPOST(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email: "remixer@lyra.test",
        password: "Password123!",
        displayName: "Remix Creator",
      }),
    );
    expect(fanRes.status).toBe(201);
    const fanCookie = extractCookieHeader(fanRes);
    const fanData = (await fanRes.json()) as { user: { handle: string } };

    // Fork seeded vermilion-torii-oath (prj_seed_01)
    const forkRes = await forkPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects/prj_seed_01/fork",
        "POST",
        {},
        fanCookie,
      ),
      { params: Promise.resolve({ projectId: "prj_seed_01" }) },
    );
    expect(forkRes.status).toBe(201);
    const forked = (await forkRes.json()) as {
      project: { id: string; slug: string; forkedFromProjectId: string };
    };
    expect(forked.project.forkedFromProjectId).toBe("prj_seed_01");

    // Publish the fork so it appears on fan's public profile
    const pubFork = await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: forked.project.id },
        fanCookie,
      ),
    );
    expect(pubFork.status).toBe(201);

    const fanProfile = queryCreatorProfileByHandle(fanData.user.handle);
    expect(fanProfile?.showcases.some((s) => s.id === forked.project.id)).toBe(
      true,
    );

    // Disable allowFork on prj_seed_02 and confirm 403 FORK_DISABLED
    const db = getDb();
    db.update(projects)
      .set({ allowFork: 0 })
      .where(eq(projects.id, "prj_seed_02"))
      .run();

    const blockedFork = await forkPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects/prj_seed_02/fork",
        "POST",
        {},
        fanCookie,
      ),
      { params: Promise.resolve({ projectId: "prj_seed_02" }) },
    );
    expect(blockedFork.status).toBe(403);
  });

  it("coerces duplicate array-valued Explore searchParams safely without throwing (C1 regression)", async () => {
    expect(firstSearchParam(undefined)).toBe("");
    expect(firstSearchParam("single")).toBe("single");
    expect(firstSearchParam(["first", "second"])).toBe("first");
    expect(firstSearchParam([])).toBe("");

    expect(normalizeExploreFormat(["visual_novel", "storyboard"])).toBe(
      "visual_novel",
    );
    expect(normalizeExploreFormat(["  STORYBOARD ", "visual_novel"])).toBe(
      "storyboard",
    );
    expect(normalizeExploreFormat(["bogus", "storyboard"])).toBe("all");
    expect(normalizeExploreFormat([])).toBe("all");

    expect(normalizeExploreSort(["newest", "popular"])).toBe("newest");
    expect(normalizeExploreSort(["popular", "newest"])).toBe("popular");
    expect(normalizeExploreSort(["invalid", "newest"])).toBe("popular");
    expect(normalizeExploreSort([])).toBe("popular");

    expect(normalizeExploreQuery(["  shibuya ", "kyoto"])).toBe("shibuya");
    expect(normalizeExploreQuery(["a".repeat(150), "b"])).toHaveLength(100);
    expect(normalizeExploreQuery([])).toBe("");

    await seedDatabase();
    const seeded = queryPublicShowcases({ limit: 100 });
    const filtered = filterAndSortPublicShowcases(seeded, {
      q: ["shibuya", "kyoto"],
      format: ["storyboard", "visual_novel"],
      sort: ["newest", "popular"],
      worldPack: ["shibuya_rain", "kyoto_shrine"],
    });
    expect(filtered.map((p) => p.slug)).toEqual(["shibuya-rain-requiem"]);

    const queried = queryPublicShowcases({
      q: ["shibuya", "other"],
      format: ["storyboard", "visual_novel"],
      sort: ["newest", "popular"],
    });
    expect(queried.map((p) => p.slug)).toEqual(["shibuya-rain-requiem"]);
  });
});
