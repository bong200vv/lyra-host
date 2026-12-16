import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { projects } from "@/db/schema";
import {
  AuthError,
  requireAuth,
  requireWorkspaceRole,
  toErrorResponse,
} from "@/lib/auth";
import {
  assertProjectQuotaInTx,
  cloneProjectTreeInTx,
  finalizeSlugInTx,
  parseOptionalJsonBody,
  preallocateAutoSlug,
  serializeCharacter,
  serializeProject,
  serializeScene,
  validateExplicitSlug,
} from "../../_helpers";

export const dynamic = "force-dynamic";

const forkProjectSchema = z.object({
  workspaceId: z.string().trim().min(1).max(80).optional(),
  title: z.string().trim().min(1).max(120).optional(),
  slug: z.string().trim().toLowerCase().optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  try {
    const { projectId } = await context.params;
    const session = await requireAuth(req);
    const rawBody = await parseOptionalJsonBody(req);
    const parsed = forkProjectSchema.parse(rawBody);

    const targetWorkspaceId = parsed.workspaceId ?? session.workspace.id;
    const { workspace: targetWorkspace, role: targetRole } =
      await requireWorkspaceRole(targetWorkspaceId, session.user.id, "editor");

    const db = getDb();
    const sourcePreview = db
      .select()
      .from(projects)
      .where(eq(projects.id, projectId))
      .get();

    // Strictly hide existence of non-public projects (anti-enumeration 404)
    if (!sourcePreview || sourcePreview.visibility !== "public") {
      throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
    }

    if (sourcePreview.allowFork !== 1) {
      throw new AuthError(
        "Forking is disabled for this project.",
        403,
        "FORK_DISABLED",
      );
    }

    const nextTitle =
      parsed.title ?? `${sourcePreview.title.slice(0, 112).trimEnd()} (Remix)`;

    const hasExplicitSlug =
      typeof parsed.slug === "string" && parsed.slug.length > 0;
    const explicitSlug = hasExplicitSlug
      ? validateExplicitSlug(parsed.slug as string)
      : undefined;
    const preallocatedSlug = hasExplicitSlug
      ? undefined
      : await preallocateAutoSlug(`${sourcePreview.slug}-remix`);

    const nowIso = new Date().toISOString();

    const forked = db.transaction(
      (tx) => {
        const source = tx
          .select()
          .from(projects)
          .where(eq(projects.id, projectId))
          .get();

        if (!source || source.visibility !== "public") {
          throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
        }
        if (source.allowFork !== 1) {
          throw new AuthError(
            "Forking is disabled for this project.",
            403,
            "FORK_DISABLED",
          );
        }

        assertProjectQuotaInTx(tx, targetWorkspace.id);

        const resolvedSlug = finalizeSlugInTx(tx, {
          explicitSlug,
          preallocatedSlug,
          baseInput: `${source.slug}-remix`,
        });

        return cloneProjectTreeInTx(tx, {
          source,
          targetWorkspaceId: targetWorkspace.id,
          authorId: session.user.id,
          title: nextTitle,
          slug: resolvedSlug,
          visibility: "public",
          forkedFromProjectId: source.id,
          allowEmbed: 1,
          allowFork: 1,
          nowIso,
        });
      },
      { behavior: "immediate" },
    );

    return NextResponse.json(
      {
        project: serializeProject(forked.project),
        scenes: forked.scenes.map(serializeScene),
        characters: forked.characters.map(serializeCharacter),
        role: targetRole,
      },
      { status: 201 },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
