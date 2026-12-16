import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const REPO_ROOT = path.resolve(__dirname, "..", "..");

export interface IsolatedE2eEnv {
  rootDir: string;
  dbPath: string;
  storageDir: string;
  cleanup: () => void;
}

export function createIsolatedE2eStorage(prefix = "lyra-e2e-"): IsolatedE2eEnv {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const dbPath = path.join(rootDir, "lyra.db");
  const storageDir = path.join(rootDir, "storage");
  fs.mkdirSync(storageDir, { recursive: true });

  return {
    rootDir,
    dbPath,
    storageDir,
    cleanup: () => {
      fs.rmSync(rootDir, { recursive: true, force: true });
    },
  };
}

export function removeSqliteArtifacts(dbPath: string): void {
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    fs.rmSync(`${dbPath}${suffix}`, { force: true });
  }
}

export function seedDatabaseAt(dbPath: string, storageDir?: string): void {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  if (storageDir) {
    fs.mkdirSync(storageDir, { recursive: true });
  }

  try {
    execFileSync("npx", ["tsx", "src/db/seed.ts"], {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        DATABASE_URL: dbPath,
        ...(storageDir ? { LOCAL_STORAGE_DIR: storageDir } : {}),
      },
      stdio: "pipe",
      encoding: "utf8",
    });
  } catch (error) {
    const execErr = error as { stderr?: string | Buffer; stdout?: string | Buffer; message?: string };
    const stderrText =
      typeof execErr.stderr === "string"
        ? execErr.stderr
        : execErr.stderr?.toString("utf8") ?? "";
    const stdoutText =
      typeof execErr.stdout === "string"
        ? execErr.stdout
        : execErr.stdout?.toString("utf8") ?? "";
    throw new Error(
      `Failed to seed isolated E2E database at ${dbPath}: ${execErr.message ?? "unknown error"}\nSTDOUT: ${stdoutText}\nSTDERR: ${stderrText}`,
    );
  }
}

export function resetAndSeedDatabase(dbPath: string, storageDir?: string): void {
  removeSqliteArtifacts(dbPath);
  if (storageDir) {
    fs.rmSync(storageDir, { recursive: true, force: true });
    fs.mkdirSync(storageDir, { recursive: true });
  }
  seedDatabaseAt(dbPath, storageDir);
}
