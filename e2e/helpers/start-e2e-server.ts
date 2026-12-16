import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { resetAndSeedDatabase, seedDatabaseAt } from "./db";
import { E2E_SESSION_SECRET, getE2eRuntimePaths } from "./runtime-paths";

const REPO_ROOT = path.resolve(__dirname, "..", "..");

function main(): void {
  const runtime = getE2eRuntimePaths();
  const keepDb = process.env.E2E_KEEP_DB === "1";
  const keepTmp = process.env.E2E_KEEP_TMP === "1";
  const serverMode = process.env.E2E_SERVER_MODE?.trim() === "dev" ? "dev" : "start";

  if (serverMode !== "dev") {
    const buildIdPath = path.join(REPO_ROOT, ".next", "BUILD_ID");
    if (!fs.existsSync(buildIdPath)) {
      process.stderr.write(
        "Missing .next/BUILD_ID. Run 'npm run build' first, set E2E_SERVER_MODE=dev, or point E2E_BASE_URL to an isolated server.\n",
      );
      process.exit(1);
    }
  }

  fs.mkdirSync(path.dirname(runtime.databaseUrl), { recursive: true });
  fs.mkdirSync(runtime.storageDir, { recursive: true });

  if (keepDb) {
    seedDatabaseAt(runtime.databaseUrl, runtime.storageDir);
  } else {
    resetAndSeedDatabase(runtime.databaseUrl, runtime.storageDir);
  }

  const nextBin = path.join(REPO_ROOT, "node_modules", ".bin", "next");
  const nextArgs =
    serverMode === "dev"
      ? ["dev", "-H", "127.0.0.1", "-p", String(runtime.port)]
      : ["start", "-H", "127.0.0.1", "-p", String(runtime.port)];

  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    DATABASE_URL: runtime.databaseUrl,
    LOCAL_STORAGE_DIR: runtime.storageDir,
    STORAGE_DRIVER: "local",
    SESSION_SECRET: process.env.E2E_SESSION_SECRET ?? E2E_SESSION_SECRET,
    SESSION_COOKIE_NAME: process.env.SESSION_COOKIE_NAME ?? "lyra_session",
    APP_URL: runtime.baseUrl,
    NEXT_PUBLIC_APP_URL: runtime.baseUrl,
    HOST_BASE_DOMAIN: process.env.HOST_BASE_DOMAIN ?? "lyra.host",
    NEXT_PUBLIC_HOST_BASE_DOMAIN:
      process.env.NEXT_PUBLIC_HOST_BASE_DOMAIN ?? "lyra.host",
    COMPANY_LEGAL_NAME:
      process.env.COMPANY_LEGAL_NAME ?? "Lyra Creative Labs LLC",
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
    TURNSTILE_SECRET_KEY: "",
  };

  const child: ChildProcess = spawn(nextBin, nextArgs, {
    cwd: REPO_ROOT,
    env: childEnv,
    stdio: "inherit",
    detached: true,
  });

  let shuttingDown = false;

  const cleanupTmpDir = (): void => {
    if (!keepTmp) {
      fs.rmSync(runtime.tmpDir, { recursive: true, force: true });
    }
  };

  const killChildGroup = (signal: NodeJS.Signals): void => {
    const pid = child.pid;
    if (!pid) {
      return;
    }
    try {
      process.kill(-pid, signal);
    } catch {
      try {
        child.kill(signal);
      } catch {
        // Already exited
      }
    }
  };

  const shutdown = (signal: NodeJS.Signals): void => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;

    const forceTimer = setTimeout(() => {
      killChildGroup("SIGKILL");
      cleanupTmpDir();
      process.exit(0);
    }, 4_000);
    forceTimer.unref();

    killChildGroup(signal);
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  child.on("exit", (code) => {
    cleanupTmpDir();
    if (shuttingDown) {
      process.exit(0);
    }
    process.exit(code ?? 1);
  });
}

main();
