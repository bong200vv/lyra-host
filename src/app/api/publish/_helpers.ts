import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { projects, type ProjectRow } from "@/db/schema";
import { toErrorResponse } from "@/lib/auth/errors";
import { getSessionSecret } from "@/lib/env";
import { StorageError } from "@/lib/storage/types";

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/g;

export function toPublishErrorResponse(error: unknown): NextResponse {
  if (error instanceof StorageError) {
    return NextResponse.json(
      {
        error: error.message,
        code: error.code,
        ...(error.details ? { details: error.details } : {}),
      },
      { status: error.status },
    );
  }
  return toErrorResponse(error);
}

export function extractClientIp(req: Request): string {
  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) {
    return cfIp;
  }
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) {
      return first;
    }
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }
  return "unknown";
}

export function computeDailyVisitorHash(
  req: Request,
  projectId: string,
): string {
  const dayUtc = new Date().toISOString().slice(0, 10);
  const ip = extractClientIp(req);
  const ua = (req.headers.get("user-agent") ?? "").slice(0, 120);
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(`visitor:${dayUtc}:${projectId}:${ip}:${ua}`)
    .digest("hex")
    .slice(0, 24);
}

export function stripControlChars(raw: string, maxLength: number): string {
  return raw.replace(CONTROL_CHAR_RE, " ").trim().slice(0, maxLength);
}

export function lookupProjectByIdOrSlug(opts: {
  projectId?: string;
  slug?: string;
}): ProjectRow | null {
  const db = getDb();
  const projectId = opts.projectId?.trim();
  const slug = opts.slug?.trim().toLowerCase();

  if (!projectId && !slug) {
    return null;
  }

  let row: ProjectRow | undefined;
  if (projectId) {
    row = db
      .select()
      .from(projects)
      .where(eq(projects.id, projectId))
      .get();
    if (!row) {
      return null;
    }
    if (slug && row.slug !== slug) {
      return null;
    }
    return row;
  }

  row = db
    .select()
    .from(projects)
    .where(eq(projects.slug, slug as string))
    .get();
  return row ?? null;
}
