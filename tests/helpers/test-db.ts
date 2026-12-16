import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDbForTests, getDb, resetDbForTests } from "@/db";

export interface IsolatedTestDb {
  dbPath: string;
  cleanup: () => void;
}

export function createIsolatedTestDb(): IsolatedTestDb {
  const dbPath = path.join(
    os.tmpdir(),
    `lyra-host-test-${crypto.randomUUID()}.db`,
  );

  const prevDatabaseUrl = process.env.DATABASE_URL;
  const prevSessionSecret = process.env.SESSION_SECRET;
  const prevAppUrl = process.env.APP_URL;
  const prevTurnstileSecret = process.env.TURNSTILE_SECRET_KEY;

  process.env.DATABASE_URL = dbPath;
  process.env.SESSION_SECRET = "lyra-test-session-secret-0123456789abcdef";
  process.env.APP_URL = "http://localhost:3000";
  delete process.env.TURNSTILE_SECRET_KEY;

  resetDbForTests();
  getDb();

  return {
    dbPath,
    cleanup: () => {
      closeDbForTests(dbPath);
      resetDbForTests();

      for (const file of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) {
        fs.rmSync(file, { force: true });
      }

      if (prevDatabaseUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = prevDatabaseUrl;
      }

      if (prevSessionSecret === undefined) {
        delete process.env.SESSION_SECRET;
      } else {
        process.env.SESSION_SECRET = prevSessionSecret;
      }

      if (prevAppUrl === undefined) {
        delete process.env.APP_URL;
      } else {
        process.env.APP_URL = prevAppUrl;
      }

      if (prevTurnstileSecret === undefined) {
        delete process.env.TURNSTILE_SECRET_KEY;
      } else {
        process.env.TURNSTILE_SECRET_KEY = prevTurnstileSecret;
      }
    },
  };
}

export function extractCookieHeader(res: Response): string {
  const setCookies =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : [];

  return setCookies
    .map((entry) => entry.split(";")[0]?.trim())
    .filter((pair): pair is string => Boolean(pair))
    .join("; ");
}

export function makeJsonRequest(
  url: string,
  method: string,
  body?: unknown,
  cookie?: string,
): Request {
  const headers = new Headers();
  if (body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  if (cookie) {
    headers.set("Cookie", cookie);
  }

  return new Request(url, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}
