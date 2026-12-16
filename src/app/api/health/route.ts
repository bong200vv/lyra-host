import { NextResponse } from "next/server";
import { checkDbHealth, getSqlite } from "@/db";
import { getS3Config, getStorageDriver, isS3Configured } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  const dbHealth = checkDbHealth();
  const driver = getStorageDriver();
  const s3Cfg = getS3Config();
  const storageStatus =
    driver === "local"
      ? "ok"
      : isS3Configured() && (s3Cfg.endpoint || s3Cfg.region)
        ? "ok"
        : "degraded";

  if (!dbHealth.ok) {
    return NextResponse.json(
      {
        status: "error",
        service: "lyra.host",
        version: process.env.npm_package_version || "1.0.0",
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
        checks: {
          database: "error",
          storage: { driver, status: storageStatus },
        },
      },
      { status: 503 },
    );
  }

  try {
    const sqlite = getSqlite();
    const projectRow = sqlite
      .prepare("SELECT COUNT(*) AS count FROM projects")
      .get() as { count: number } | undefined;
    const userRow = sqlite
      .prepare("SELECT COUNT(*) AS count FROM users")
      .get() as { count: number } | undefined;

    return NextResponse.json(
      {
        status: "ok",
        service: "lyra.host",
        version: process.env.npm_package_version || "1.0.0",
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
        counts: {
          projects: projectRow?.count ?? 0,
          users: userRow?.count ?? 0,
        },
        checks: {
          database: "ok",
          tables: dbHealth.tableCount,
          storage: { driver, status: storageStatus },
        },
      },
      { status: 200 },
    );
  } catch {
    return NextResponse.json(
      {
        status: "error",
        service: "lyra.host",
        version: process.env.npm_package_version || "1.0.0",
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
        checks: {
          database: "error",
          storage: { driver, status: storageStatus },
        },
      },
      { status: 503 },
    );
  }
}
