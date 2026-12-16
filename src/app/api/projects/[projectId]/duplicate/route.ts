import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { projects } from "@/db/schema";
import { AuthError, requireAuth, toErrorResponse } from "@/lib/auth";
import { canUseVisibility } from "@/lib/plans";
import type { Visibility } from "@/lib/types";
import {
  assertProjectQuotaInTx,
  cloneProjectTreeInTx,
  finalizeSlugInTx,
  parseOptionalJsonBody,
  preallocateAutoSlug,
  requireProjectAccess,
  serializeCharacter,
  serializeProject,
  serializeScene,
  validateExplicitSlug,
} from "../../_helpers";

export const dynamic = "force-dynamic";

const duplicateProjectSchema = z.object({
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
    const { project: sourcePreview, role } = await requireProjectAccess(
      projectId,
      session.user.id,
      "editor",
    );

    const rawBody = await parseOptionalJsonBody(req);
    const parsed = duplicateProjectSchema.parse(rawBody);

    const nextTitle =
      parsed.title ?? `${sourcePreview.title.slice(0, 113).trimEnd()} (Copy)`;

    const hasExplicitSlug =
      typeof parsed.slug === "string" && parsed.slug.length > 0;
    const explicitSlug = hasExplicitSlug
      ? validateExplicitSlug(parsed.slug as string)
      : undefined;
    const preallocatedSlug = hasExplicitSlug
      ? undefined
      : await preallocateAutoSlug(`${sourcePreview.slug}-copy`);

    const nowIso = new Date().toISOString();
    const db = getDb();

    const duplicated = db.transaction(
      (tx) => {
        const freshWorkspace = assertProjectQuotaInTx(
          tx,
          sourcePreview.workspaceId,
        );

        const source = tx
          .select()
          .from(projects)
          .where(eq(projects.id, projectId))
          .get();
        if (!source) {
          throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
        }

        const resolvedSlug = finalizeSlugInTx(tx, {
          explicitSlug,
          preallocatedSlug,
          baseInput: `${source.slug}-copy`,
        });

        let clonedVisibility: Visibility;
        if (source.visibility === "password") {
          clonedVisibility = canUseVisibility(freshWorkspace.plan, "private")
            ? "private"
            : "unlisted";
        } else if (canUseVisibility(freshWorkspace.plan, source.visibility)) {
          clonedVisibility = source.visibility;
        } else {
          clonedVisibility = "unlisted";
        }

        return cloneProjectTreeInTx(tx, {
          source,
          targetWorkspaceId: source.workspaceId,
          authorId: session.user.id,
          title: nextTitle,
          slug: resolvedSlug,
          visibility: clonedVisibility,
          forkedFromProjectId: null,
          allowEmbed: source.allowEmbed,
          allowFork: source.allowFork,
          nowIso,
        });
      },
      { behavior: "immediate" },
    );

    return NextResponse.json(
      {
        project: serializeProject(duplicated.project),
        scenes: duplicated.scenes.map(serializeScene),
        characters: duplicated.characters.map(serializeCharacter),
        role,
      },
      { status: 201 },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
