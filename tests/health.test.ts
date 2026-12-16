import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { seedDatabase } from "@/db/seed";
import { GET as healthGet } from "@/app/api/health/route";
import { createIsolatedTestDb, type IsolatedTestDb } from "./helpers/test-db";

describe("GET /api/health", () => {
  let ctx: IsolatedTestDb;

  beforeEach(() => {
    ctx = createIsolatedTestDb();
  });

  afterEach(() => {
    ctx.cleanup();
  });

  it("returns HTTP 200 with healthy database, storage status, and seeded counts", async () => {
    await seedDatabase();

    const res = await healthGet();
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body).toMatchObject({
      status: "ok",
      service: "lyra.host",
      counts: {
        projects: 6,
        users: 2,
      },
      checks: {
        database: "ok",
        tables: 16,
        storage: {
          driver: "local",
          status: "ok",
        },
      },
    });
    expect(typeof body.uptimeSeconds).toBe("number");
    expect(body.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });
});
