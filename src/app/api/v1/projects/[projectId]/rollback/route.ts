import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { releases } from "@/db/schema";
import { AuthError, parseJsonBody } from "@/lib/auth/errors";
import {
  requireApiAuth,
  resolveProjectForV1,
  toV1ErrorResponse,
  v1Json,
  type RateLimitResult,
} from "@/lib/api-keys";
import { rollbackProject } from "@/lib/publishing";

export const dynamic = "force-dynamic";

const rollbackV1BodySchema = z.object({
  targetReleaseId: z.string().trim().min(1).max(80).optional(),
  releaseId: z.string().trim().min(1).max(80).optional(),
  versionNumber: z.number().int().positive().max(1_000_000).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  let rateLimit: RateLimitResult | null = null;
  try {
    const { projectId } = await context.params;
    const auth = await requireApiAuth(req, { requiredScope: "publish:write" });
    rateLimit = auth.rateLimit;

    const { project } = await resolveProjectForV1(auth, projectId, "editor");
    const rawBody = await parseJsonBody<unknown>(req);
    const parsed = rollbackV1BodySchema.parse(rawBody);

    if (
      parsed.targetReleaseId &&
      parsed.releaseId &&
      parsed.targetReleaseId !== parsed.releaseId
    ) {
      throw new AuthError(
        "targetReleaseId and releaseId must match when both are provided.",
        400,
        "VALIDATION_ERROR",
      );
    }

    let resolvedTargetId = parsed.targetReleaseId ?? parsed.releaseId;

    if (parsed.versionNumber !== undefined) {
      const db = getDb();
      const byVersion = db
        .select({ id: releases.id })
        .from(releases)
        .where(
          and(
            eq(releases.projectId, project.id),
            eq(releases.versionNumber, parsed.versionNumber),
          ),
        )
        .get();

      if (!byVersion) {
        throw new AuthError(
          `Release v${parsed.versionNumber} not found for this project.`,
          404,
          "RELEASE_NOT_FOUND",
        );
      }

      if (resolvedTargetId && resolvedTargetId !== byVersion.id) {
        throw new AuthError(
          "versionNumber does not match the provided releaseId/targetReleaseId.",
          400,
          "VALIDATION_ERROR",
        );
      }
      resolvedTargetId = byVersion.id;
    }

    if (!resolvedTargetId) {
      throw new AuthError(
        "Provide targetReleaseId, releaseId, or versionNumber to roll back.",
        400,
        "VALIDATION_ERROR",
      );
    }

    const result = await rollbackProject(
      project.id,
      resolvedTargetId,
      auth.actorUserId,
    );

    return v1Json(result, { status: 200 }, rateLimit);
  } catch (error) {
    return toV1ErrorResponse(error, rateLimit);
  }
}
