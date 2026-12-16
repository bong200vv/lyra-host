import os from "node:os";
import path from "node:path";

export const DEFAULT_E2E_PORT = 3100;
export const E2E_SESSION_SECRET =
  "lyra-e2e-deterministic-session-secret-0123456789";

export interface E2eRuntimePaths {
  externalBaseUrl: string | null;
  port: number;
  baseUrl: string;
  tmpDir: string;
  databaseUrl: string;
  storageDir: string;
}

export function getE2ePort(): number {
  const raw = process.env.E2E_PORT?.trim();
  if (!raw) {
    return DEFAULT_E2E_PORT;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 1024 || parsed > 65535) {
    throw new Error(
      `Invalid E2E_PORT "${raw}". Expected an integer between 1024 and 65535.`,
    );
  }
  return parsed;
}

export function getE2eRuntimePaths(): E2eRuntimePaths {
  const externalRaw = process.env.E2E_BASE_URL?.trim();
  const externalBaseUrl = externalRaw ? externalRaw.replace(/\/+$/, "") : null;
  const port = getE2ePort();
  const baseUrl = externalBaseUrl ?? `http://127.0.0.1:${port}`;
  const tmpDir =
    process.env.E2E_TMP_DIR?.trim() ||
    path.join(os.tmpdir(), `lyra-e2e-p${port}`);
  const databaseUrl =
    process.env.E2E_DATABASE_URL?.trim() || path.join(tmpDir, "lyra.db");
  const storageDir =
    process.env.E2E_STORAGE_DIR?.trim() || path.join(tmpDir, "storage");

  return {
    externalBaseUrl,
    port,
    baseUrl,
    tmpDir,
    databaseUrl,
    storageDir,
  };
}
