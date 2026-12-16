import crypto from "node:crypto";
import { desc, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { projects, reactions } from "@/db/schema";
import { AuthError, parseJsonBody } from "@/lib/auth";
import { evaluateProjectAccess } from "@/lib/publishing";
import { REACTION_KINDS, type ReactionKind } from "@/lib/types";
import {
  computeDailyVisitorHash,
  lookupProjectByIdOrSlug,
  stripControlChars,
  toPublishErrorResponse,
} from "../_helpers";

export const dynamic = "force-dynamic";

const createReactionSchema = z.object({
  projectId: z.string().trim().min(1).max(80).optional(),
  slug: z.string().trim().min(1).max(80).optional(),
  kind: z.enum(REACTION_KINDS).default("applause"),
  comment: z.string().max(280).optional(),
});

function loadReactionsSummary(projectId: string, projectReactionCount: number) {
  const db = getDb();
  const grouped = db
    .select({
      kind: reactions.kind,
      count: sql<number>`COUNT(*)`,
    })
    .from(reactions)
    .where(eq(reactions.projectId, projectId))
    .groupBy(reactions.kind)
    .all();

  const countsByKind: Record<ReactionKind, number> = {
    applause: 0,
    spark: 0,
    bookmark: 0,
  };

  for (const row of grouped) {
    if (
      row.kind === "applause" ||
      row.kind === "spark" ||
      row.kind === "bookmark"
    ) {
      countsByKind[row.kind] = Number(row.count) || 0;
    }
  }

  const latestRows = db
    .select({
      id: reactions.id,
      kind: reactions.kind,
      comment: reactions.comment,
      createdAt: reactions.createdAt,
    })
    .from(reactions)
    .where(eq(reactions.projectId, projectId))
    .orderBy(desc(reactions.createdAt))
    .limit(30)
    .all();

  const rowSum =
    countsByKind.applause + countsByKind.spark + countsByKind.bookmark;
  const totalCount = Math.max(projectReactionCount, rowSum);

  return {
    totalCount,
    countsByKind,
    counts: {
      applause: countsByKind.applause,
      spark: countsByKind.spark,
      bookmark: countsByKind.bookmark,
      total: totalCount,
    },
    reactions: latestRows,
    recent: latestRows,
  };
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const projectId = url.searchParams.get("projectId")?.trim() || undefined;
    const slug = url.searchParams.get("slug")?.trim() || undefined;

    if (!projectId && !slug) {
      throw new AuthError(
        "Either projectId or slug query parameter is required.",
        400,
        "VALIDATION_ERROR",
      );
    }

    const project = lookupProjectByIdOrSlug({ projectId, slug });
    if (!project) {
      throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
    }

    const access = await evaluateProjectAccess(project, req);
    if (!access.allowed && !access.isWorkspaceMember) {
      if (access.reason === "draft") {
        throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
      }
      if (access.reason === "paused") {
        throw new AuthError(
          "This showcase is currently paused.",
          403,
          "PROJECT_PAUSED",
        );
      }
      if (
        access.reason === "password_required" ||
        access.reason === "email_gate_required"
      ) {
        throw new AuthError(
          "Unlock this showcase before viewing reactions.",
          403,
          "ACCESS_LOCKED",
        );
      }
      throw new AuthError(
        "You do not have access to this showcase.",
        403,
        "ACCESS_DENIED",
      );
    }

    const summary = loadReactionsSummary(project.id, project.reactionCount);

    return NextResponse.json(
      {
        projectId: project.id,
        ...summary,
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
    const parsed = createReactionSchema.parse(rawBody);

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
    if (!project) {
      throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
    }

    const access = await evaluateProjectAccess(project, req);
    if (!access.allowed) {
      if (access.reason === "draft") {
        throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
      }
      if (access.reason === "paused") {
        throw new AuthError(
          "Reactions are paused while this showcase is paused.",
          403,
          "PROJECT_PAUSED",
        );
      }
      if (
        access.reason === "password_required" ||
        access.reason === "email_gate_required"
      ) {
        throw new AuthError(
          "Unlock this showcase before submitting a reaction.",
          403,
          "ACCESS_LOCKED",
        );
      }
      throw new AuthError(
        "You do not have access to react to this showcase.",
        403,
        "ACCESS_DENIED",
      );
    }

    const visitorHash = computeDailyVisitorHash(req, project.id);
    const cleanComment = stripControlChars(parsed.comment ?? "", 280);
    const reactionId = `rxn_${crypto.randomUUID().replace(/-/g, "")}`;
    const createdAt = new Date().toISOString();

    const db = getDb();
    const updatedReactionCount = db.transaction(
      (tx) => {
        tx.insert(reactions)
          .values({
            id: reactionId,
            projectId: project.id,
            visitorHash,
            kind: parsed.kind,
            comment: cleanComment,
            createdAt,
          })
          .run();

        const updated = tx
          .update(projects)
          .set({
            reactionCount: sql`${projects.reactionCount} + 1`,
            updatedAt: createdAt,
          })
          .where(eq(projects.id, project.id))
          .returning({ reactionCount: projects.reactionCount })
          .get();

        return updated?.reactionCount ?? project.reactionCount + 1;
      },
      { behavior: "immediate" },
    );

    const summary = loadReactionsSummary(project.id, updatedReactionCount);

    return NextResponse.json(
      {
        reaction: {
          id: reactionId,
          projectId: project.id,
          kind: parsed.kind,
          comment: cleanComment,
          createdAt,
        },
        ...summary,
      },
      { status: 201 },
    );
  } catch (error) {
    return toPublishErrorResponse(error);
  }
}
