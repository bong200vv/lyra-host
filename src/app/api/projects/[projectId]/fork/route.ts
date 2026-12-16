import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import {
  projects,
  workspaceMembers,
  type ProjectRow,
} from "@/db/schema";
import {
  AuthError,
  requireAuth,
  requireWorkspaceRole,
  toErrorResponse,
} from "@/lib/auth";
import { canUseVisibility } from "@/lib/plans";
import type { Visibility } from "@/lib/types";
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
  type DbOrTx,
} from "../../_helpers";

export const dynamic = "force-dynamic";

const forkProjectSchema = z.object({
  workspaceId: z.string().trim().min(1).max(80).optional(),
  title: z.string().trim().min(1).max(120).optional(),
  slug: z.string().trim().toLowerCase().optional(),
});

function isSourceWorkspaceMember(
  dbOrTx: DbOrTx,
  workspaceId: string,
  userId: string,
): boolean {
  const membership = dbOrTx
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId),
      ),
    )
    .get();
  return Boolean(membership);
}

function assertSourceForkable(
  dbOrTx: DbOrTx,
  source: ProjectRow | undefined,
  actorUserId: string,
): asserts source is ProjectRow {
  if (!source) {
    throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
  }

  // Active workspace members may fork projects within their own workspace (never via authorId).
  if (isSourceWorkspaceMember(dbOrTx, source.workspaceId, actorUserId)) {
    return;
  }

  // Strictly hide existence of unpublished, paused, release-less, or non-public projects
  // BEFORE checking allowFork to prevent anti-enumeration 403 leaks.
  const isPubliclyPublished =
    source.visibility === "public" &&
    source.status === "published" &&
    Boolean(source.activeReleaseId);

  if (!isPubliclyPublished) {
    throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
  }

  if (source.allowFork !== 1) {
    throw new AuthError(
      "Forking is disabled for this project.",
      403,
      "FORK_DISABLED",
    );
  }
}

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

    assertSourceForkable(db, sourcePreview, session.user.id);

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

        assertSourceForkable(tx, source, session.user.id);

        const freshTargetWorkspace = assertProjectQuotaInTx(
          tx,
          targetWorkspace.id,
        );

        const resolvedSlug = finalizeSlugInTx(tx, {
          explicitSlug,
          preallocatedSlug,
          baseInput: `${source.slug}-remix`,
        });

        let clonedVisibility: Visibility;
        if (source.visibility === "public") {
          clonedVisibility = "public";
        } else if (source.visibility === "password") {
          clonedVisibility = canUseVisibility(
            freshTargetWorkspace.plan,
            "private",
          )
            ? "private"
            : "unlisted";
        } else if (
          canUseVisibility(freshTargetWorkspace.plan, source.visibility)
        ) {
          clonedVisibility = source.visibility;
        } else {
          clonedVisibility = "unlisted";
        }

        const isPublicSource = source.visibility === "public";

        return cloneProjectTreeInTx(tx, {
          source,
          targetWorkspaceId: targetWorkspace.id,
          authorId: session.user.id,
          title: nextTitle,
          slug: resolvedSlug,
          visibility: clonedVisibility,
          forkedFromProjectId: source.id,
          allowEmbed: isPublicSource ? 1 : source.allowEmbed,
          allowFork: isPublicSource ? 1 : source.allowFork,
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
