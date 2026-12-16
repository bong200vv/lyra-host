import crypto from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { leadCaptures, projects } from "@/db/schema";
import {
  AuthError,
  parseJsonBody,
  requireAuth,
  requireWorkspaceRole,
} from "@/lib/auth";
import {
  emitPublishWebhookEvent,
  serializeCsv,
  setProjectUnlockCookie,
} from "@/lib/publishing";
import {
  lookupProjectByIdOrSlug,
  stripControlChars,
  toPublishErrorResponse,
} from "../_helpers";

export const dynamic = "force-dynamic";

const createLeadSchema = z.object({
  projectId: z.string().trim().min(1).max(80).optional(),
  slug: z.string().trim().min(1).max(80).optional(),
  email: z.string().trim().email("Enter a valid email address.").max(254),
  note: z.string().max(500).optional(),
});

export async function GET(req: Request) {
  try {
    const session = await requireAuth(req);
    const url = new URL(req.url);
    const projectId = url.searchParams.get("projectId")?.trim();
    const format = (url.searchParams.get("format") ?? "json")
      .trim()
      .toLowerCase();

    if (!projectId) {
      throw new AuthError(
        "projectId query parameter is required.",
        400,
        "VALIDATION_ERROR",
      );
    }

    if (format !== "json" && format !== "csv") {
      throw new AuthError(
        'format must be either "json" or "csv".',
        400,
        "VALIDATION_ERROR",
      );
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

    const leads = db
      .select()
      .from(leadCaptures)
      .where(eq(leadCaptures.projectId, project.id))
      .orderBy(desc(leadCaptures.createdAt))
      .all();

    if (format === "csv") {
      const safeSlug = project.slug.replace(/[^a-z0-9_-]/gi, "-") || "project";
      const csvBody = serializeCsv(
        ["id", "email", "note", "createdAt"],
        leads.map((lead) => [lead.id, lead.email, lead.note, lead.createdAt]),
      );

      return new NextResponse(csvBody, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="lyra-leads-${safeSlug}.csv"`,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json(
      {
        projectId: project.id,
        slug: project.slug,
        total: leads.length,
        leads,
      },
      { status: 200 },
    );
  } catch (error) {
    return toPublishErrorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const rawBody = await parseJsonBody<unknown>(req);
    const parsed = createLeadSchema.parse(rawBody);

    if (!parsed.projectId && !parsed.slug) {
      throw new AuthError(
        "Either projectId or slug is required.",
        400,
        "VALIDATION_ERROR",
      );
    }

    const project = lookupProjectByIdOrSlug({
      projectId: parsed.projectId,
      slug: parsed.slug,
    });

    if (!project || project.status !== "published" || !project.activeReleaseId) {
      throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
    }

    if (project.visibility === "private") {
      throw new AuthError(
        "This showcase is private.",
        403,
        "PRIVATE_PROJECT",
      );
    }

    if (project.visibility !== "email_gate") {
      throw new AuthError(
        "Email gate is not enabled for this showcase.",
        400,
        "EMAIL_GATE_NOT_ENABLED",
      );
    }

    const normalizedEmail = parsed.email.trim().toLowerCase();
    const cleanNote = stripControlChars(parsed.note ?? "", 500);
    const leadId = `lead_${crypto.randomUUID().replace(/-/g, "")}`;
    const createdAt = new Date().toISOString();

    const db = getDb();
    const lead = {
      id: leadId,
      projectId: project.id,
      email: normalizedEmail,
      note: cleanNote,
      createdAt,
    };

    db.insert(leadCaptures).values(lead).run();

    await emitPublishWebhookEvent(project.workspaceId, "lead.captured", {
      projectId: project.id,
      slug: project.slug,
      leadId,
      email: normalizedEmail,
      createdAt,
    });

    const res = NextResponse.json(
      {
        lead,
        unlocked: true,
      },
      { status: 201 },
    );

    setProjectUnlockCookie(res, {
      id: project.id,
      visibility: "email_gate",
      accessPasswordHash: null,
    });

    return res;
  } catch (error) {
    return toPublishErrorResponse(error);
  }
}
