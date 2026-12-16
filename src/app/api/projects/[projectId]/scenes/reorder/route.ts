import { and, asc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { projects, scenes } from "@/db/schema";
import {
  AuthError,
  parseJsonBody,
  requireAuth,
  toErrorResponse,
} from "@/lib/auth";
import { requireProjectAccess, serializeScene } from "../../../_helpers";

export const dynamic = "force-dynamic";

const reorderScenesSchema = z.object({
  sceneIds: z.array(z.string().trim().min(1).max(80)),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  try {
    const { projectId } = await context.params;
    const session = await requireAuth(req);
    await requireProjectAccess(projectId, session.user.id, "editor");

    const body = await parseJsonBody(req);
    const { sceneIds } = reorderScenesSchema.parse(body);

    const nowIso = new Date().toISOString();
    const db = getDb();

    const reordered = db.transaction(
      (tx) => {
        const existing = tx
          .select()
          .from(scenes)
          .where(eq(scenes.projectId, projectId))
          .orderBy(asc(scenes.orderIndex), asc(scenes.createdAt), asc(scenes.id))
          .all();

        const existingIds = new Set(existing.map((s) => s.id));
        const requestedSet = new Set(sceneIds);

        if (
          sceneIds.length !== existing.length ||
          requestedSet.size !== sceneIds.length ||
          sceneIds.some((id) => !existingIds.has(id))
        ) {
          throw new AuthError(
            "sceneIds must contain every scene ID in this project exactly once.",
            400,
            "INVALID_SCENE_ORDER",
          );
        }

        for (let idx = 0; idx < sceneIds.length; idx += 1) {
          const id = sceneIds[idx];
          tx.update(scenes)
            .set({ orderIndex: idx, updatedAt: nowIso })
            .where(and(eq(scenes.id, id), eq(scenes.projectId, projectId)))
            .run();
        }

        tx.update(projects)
          .set({ updatedAt: nowIso })
          .where(eq(projects.id, projectId))
          .run();

        return tx
          .select()
          .from(scenes)
          .where(eq(scenes.projectId, projectId))
          .orderBy(asc(scenes.orderIndex), asc(scenes.createdAt), asc(scenes.id))
          .all();
      },
      { behavior: "immediate" },
    );

    return NextResponse.json({
      scenes: reordered.map(serializeScene),
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
