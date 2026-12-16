import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { projects } from "@/db/schema";
import {
  AuthError,
  getCurrentSession,
  requireAuth,
  requireWorkspaceRole,
  toErrorResponse,
} from "@/lib/auth";
import {
  extractClientIp,
  extractCountryCode,
  getProjectAnalyticsSummary,
  isDntEnabled,
  recordAnalyticsEvent,
} from "@/lib/analytics";
import { ANALYTICS_EVENT_TYPES } from "@/lib/types";

export const dynamic = "force-dynamic";

const ingestAnalyticsSchema = z
  .object({
    projectId: z.string().trim().min(1).max(80).optional(),
    slug: z.string().trim().min(1).max(64).optional(),
    eventType: z.enum(ANALYTICS_EVENT_TYPES),
    sceneId: z.string().trim().max(80).nullable().optional(),
    referrer: z.string().trim().max(1024).nullable().optional(),
    utmSource: z.string().trim().max(128).nullable().optional(),
    utm_source: z.string().trim().max(128).nullable().optional(),
  })
  .refine((value) => Boolean(value.projectId || value.slug), {
    message: "Either projectId or slug is required.",
  });

async function parseAnalyticsBody(req: Request): Promise<unknown> {
  const raw = await req.text();
  if (!raw || raw.trim().length === 0) {
    throw new AuthError("Request body must be valid JSON", 400, "INVALID_JSON");
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new AuthError("Request body must be valid JSON", 400, "INVALID_JSON");
  }
}

export async function POST(req: Request) {
  try {
    const rawBody = await parseAnalyticsBody(req);
    const parsed = ingestAnalyticsSchema.parse(rawBody);

    // Only resolve optional session if project might be draft/private
    let actorUserId: string | null = null;
    try {
      const session = await getCurrentSession(req);
      actorUserId = session?.user.id ?? null;
    } catch {
      actorUserId = null;
    }

    const result = await recordAnalyticsEvent({
      projectId: parsed.projectId,
      slug: parsed.slug,
      eventType: parsed.eventType,
      sceneId: parsed.sceneId ?? null,
      referrer: parsed.referrer ?? req.headers.get("referer"),
      utmSource: parsed.utmSource ?? parsed.utm_source ?? null,
      country: extractCountryCode(req.headers),
      ip: extractClientIp(req.headers),
      userAgent: req.headers.get("user-agent") ?? "",
      dnt: isDntEnabled(req.headers),
      actorUserId,
      req,
    });

    return NextResponse.json(result, {
      status: result.recorded ? 201 : 200,
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function GET(req: Request) {
  try {
    const session = await requireAuth(req);
    const url = new URL(req.url);
    const projectId = url.searchParams.get("projectId")?.trim();
    const rawDays = url.searchParams.get("days");

    if (!projectId) {
      throw new AuthError(
        "projectId query parameter is required.",
        400,
        "VALIDATION_ERROR",
      );
    }

    let days = 30;
    if (rawDays !== null && rawDays.trim() !== "") {
      if (!/^\d+$/.test(rawDays.trim())) {
        throw new AuthError(
          "days must be an integer between 1 and 365.",
          400,
          "VALIDATION_ERROR",
        );
      }
      const parsedDays = Number.parseInt(rawDays.trim(), 10);
      if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 365) {
        throw new AuthError(
          "days must be an integer between 1 and 365.",
          400,
          "VALIDATION_ERROR",
        );
      }
      days = parsedDays;
    }

    const db = getDb();
    const project = db
      .select()
      .from(projects)
      .where(eq(projects.id, projectId))
      .get();

    if (!project) {
      throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
    }

    await requireWorkspaceRole(project.workspaceId, session.user.id, "viewer");

    const summary = getProjectAnalyticsSummary(project.id, days);

    return NextResponse.json(summary, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
