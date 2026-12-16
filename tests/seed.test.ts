import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb, getSqlite } from "@/db";
import { INITIAL_SCHEMA_SQL } from "@/db/bootstrap-sql";
import {
  SCHEMA_TABLES,
  analyticsEvents,
  characters,
  deployLogs,
  projects,
  reactions,
  releases,
  scenes,
  users,
  workspaceMembers,
  workspaces,
} from "@/db/schema";
import { DEMO_PASSWORD, seedDatabase } from "@/db/seed";
import { verifyPassword } from "@/lib/auth/password";
import {
  PROJECT_FORMATS,
  WORLD_PACKS,
  type SceneChoice,
} from "@/lib/types";
import { createIsolatedTestDb, type IsolatedTestDb } from "./helpers/test-db";

describe("database schema parity and idempotent seed", () => {
  let ctx: IsolatedTestDb;

  beforeEach(() => {
    ctx = createIsolatedTestDb();
  });

  afterEach(() => {
    ctx.cleanup();
  });

  it("keeps 0001_initial.sql byte-aligned with INITIAL_SCHEMA_SQL and free of PRAGMAs", () => {
    const migrationPath = path.resolve(
      process.cwd(),
      "src/db/migrations/0001_initial.sql",
    );
    const sqlFromFile = fs.readFileSync(migrationPath, "utf8");

    const normalize = (s: string) => s.replace(/\r\n/g, "\n").trim();
    expect(normalize(INITIAL_SCHEMA_SQL)).toBe(normalize(sqlFromFile));
    const sqlStatements = sqlFromFile
      .split("\n")
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n");
    expect(sqlStatements.toUpperCase()).not.toMatch(/\bPRAGMA\b/);

    const sqlite = getSqlite();
    const fkPragma = sqlite.pragma("foreign_keys", { simple: true });
    expect(fkPragma).toBe(1);

    const tables = sqlite
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all() as Array<{ name: string }>;

    expect(tables.map((t) => t.name).sort()).toEqual([...SCHEMA_TABLES].sort());
  });

  it("seeds 2 creators and 6 published showcases across all 4 formats and 6 world packs idempotently", async () => {
    const firstSummary = await seedDatabase();
    const secondSummary = await seedDatabase();

    expect(firstSummary).toEqual({
      users: 2,
      workspaces: 2,
      workspaceMembers: 2,
      projects: 6,
      scenes: 21,
      characters: 15,
      releases: 6,
      deployLogs: 18,
      analyticsEvents: 96,
      reactions: 12,
    });
    expect(secondSummary).toEqual(firstSummary);

    const db = getDb();
    const allUsers = db.select().from(users).all();
    const allWorkspaces = db.select().from(workspaces).all();
    const allMembers = db.select().from(workspaceMembers).all();
    const allProjects = db.select().from(projects).all();
    const allScenes = db.select().from(scenes).all();
    const allCharacters = db.select().from(characters).all();
    const allReleases = db.select().from(releases).all();
    const allLogs = db.select().from(deployLogs).all();
    const allEvents = db.select().from(analyticsEvents).all();
    const allReactions = db.select().from(reactions).all();

    expect(allUsers).toHaveLength(2);
    expect(allWorkspaces).toHaveLength(2);
    expect(allMembers).toHaveLength(2);
    expect(allProjects).toHaveLength(6);
    expect(allScenes).toHaveLength(21);
    expect(allCharacters).toHaveLength(15);
    expect(allReleases).toHaveLength(6);
    expect(allLogs).toHaveLength(18);
    expect(allEvents).toHaveLength(96);
    expect(allReactions).toHaveLength(12);

    // Verify both seeded creator credentials
    const akira = allUsers.find((u) => u.email === "akira@lyra.host");
    const hana = allUsers.find((u) => u.email === "hana@lyra.host");
    expect(akira?.displayName).toBe("Akira Takahashi");
    expect(hana?.displayName).toBe("Hana Sato");
    expect(await verifyPassword(DEMO_PASSWORD, akira!.passwordHash)).toBe(true);
    expect(await verifyPassword(DEMO_PASSWORD, hana!.passwordHash)).toBe(true);

    // Verify all 4 formats and 6 world packs are represented
    const seededFormats = new Set(allProjects.map((p) => p.format));
    const seededPacks = new Set(allProjects.map((p) => p.coverWorldPack));
    for (const format of PROJECT_FORMATS) {
      expect(seededFormats.has(format)).toBe(true);
    }
    for (const pack of WORLD_PACKS) {
      expect(seededPacks.has(pack)).toBe(true);
    }

    // Verify referential integrity of choices, speakers, and SHA-256 release hashes
    const sceneIds = new Set(allScenes.map((s) => s.id));
    const charIds = new Set(allCharacters.map((c) => c.id));
    for (const s of allScenes) {
      if (s.speakerCharacterId) {
        expect(charIds.has(s.speakerCharacterId)).toBe(true);
      }
      const choices = JSON.parse(s.choicesJson) as SceneChoice[];
      for (const ch of choices) {
        if (ch.targetSceneId) {
          expect(sceneIds.has(ch.targetSceneId)).toBe(true);
        }
      }
    }

    for (const rel of allReleases) {
      const expectedHash = crypto
        .createHash("sha256")
        .update(rel.snapshotJson)
        .digest("hex");
      expect(rel.assetHash).toBe(expectedHash);
      expect(rel.sizeBytes).toBe(Buffer.byteLength(rel.snapshotJson, "utf8"));
    }

    // Verify deleting a published project with activeReleaseId set cascades with zero FK deadlock
    const targetProject = allProjects[0];
    expect(targetProject.activeReleaseId).toBeTruthy();
    db.delete(projects).where(eq(projects.id, targetProject.id)).run();

    expect(
      db.select().from(scenes).where(eq(scenes.projectId, targetProject.id)).all(),
    ).toHaveLength(0);
    expect(
      db
        .select()
        .from(releases)
        .where(eq(releases.projectId, targetProject.id))
        .all(),
    ).toHaveLength(0);
  });
});
