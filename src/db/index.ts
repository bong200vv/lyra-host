import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { resolveSqlitePath } from "@/lib/env";
import * as schema from "./schema";
import { INITIAL_SCHEMA_SQL } from "./bootstrap-sql";

export type LyraDb = BetterSQLite3Database<typeof schema>;

interface CachedDbEntry {
  sqlite: Database.Database;
  db: LyraDb;
  resolvedPath: string;
}

const globalForDb = globalThis as typeof globalThis & {
  __lyraDbCache?: Map<string, CachedDbEntry>;
};

function getCache(): Map<string, CachedDbEntry> {
  if (!globalForDb.__lyraDbCache) {
    globalForDb.__lyraDbCache = new Map<string, CachedDbEntry>();
  }
  return globalForDb.__lyraDbCache;
}

function initializeDatabase(resolvedPath: string): CachedDbEntry {
  if (resolvedPath !== ":memory:") {
    const parentDir = path.dirname(resolvedPath);
    if (!fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }
  }

  const sqlite = new Database(resolvedPath);
  sqlite.pragma("foreign_keys = ON");

  if (resolvedPath !== ":memory:") {
    sqlite.pragma("journal_mode = WAL");
    sqlite.pragma("busy_timeout = 5000");
    sqlite.pragma("synchronous = NORMAL");
  }

  sqlite.exec(INITIAL_SCHEMA_SQL);

  const db = drizzle(sqlite, { schema });
  return { sqlite, db, resolvedPath };
}

function getOrCreateEntry(overrideUrl?: string): CachedDbEntry {
  const resolvedPath = resolveSqlitePath(overrideUrl);
  const cache = getCache();
  const existing = cache.get(resolvedPath);
  if (existing && existing.sqlite.open) {
    return existing;
  }
  const entry = initializeDatabase(resolvedPath);
  cache.set(resolvedPath, entry);
  return entry;
}

export function getDb(overrideUrl?: string): LyraDb {
  return getOrCreateEntry(overrideUrl).db;
}

export function getSqlite(overrideUrl?: string): Database.Database {
  return getOrCreateEntry(overrideUrl).sqlite;
}

export function closeDb(overrideUrl?: string): void {
  const resolvedPath = resolveSqlitePath(overrideUrl);
  const cache = getCache();
  const existing = cache.get(resolvedPath);
  if (existing) {
    if (existing.sqlite.open) {
      existing.sqlite.close();
    }
    cache.delete(resolvedPath);
  }
}

export function closeDbForTests(overrideUrl?: string): void {
  if (overrideUrl) {
    closeDb(overrideUrl);
    return;
  }
  resetDbForTests();
}

export function resetDbForTests(): void {
  const cache = getCache();
  for (const entry of cache.values()) {
    if (entry.sqlite.open) {
      entry.sqlite.close();
    }
  }
  cache.clear();
}

export interface DbHealthReport {
  ok: boolean;
  driver: "sqlite";
  latencyMs: number;
  tableCount: number;
  error?: string;
}

export function checkDbHealth(overrideUrl?: string): DbHealthReport {
  const start = performance.now();
  try {
    const sqlite = getSqlite(overrideUrl);
    sqlite.prepare("SELECT 1").get();
    const row = sqlite
      .prepare(
        "SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
      )
      .get() as { count: number } | undefined;
    return {
      ok: true,
      driver: "sqlite",
      latencyMs: Number((performance.now() - start).toFixed(2)),
      tableCount: row?.count ?? 0,
    };
  } catch (err) {
    return {
      ok: false,
      driver: "sqlite",
      latencyMs: Number((performance.now() - start).toFixed(2)),
      tableCount: 0,
      error: err instanceof Error ? err.message : "Unknown database error",
    };
  }
}

export { schema };
