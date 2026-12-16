import { NextResponse } from "next/server";
import { z } from "zod";
import { AuthError, parseJsonBody, requireAuth } from "@/lib/auth";
import { rollbackProject } from "@/lib/publishing";
import { toPublishErrorResponse } from "../_helpers";

export const dynamic = "force-dynamic";

const rollbackBodySchema = z.object({
  projectId: z.string().trim().min(1, "projectId is required.").max(80),
  targetReleaseId: z.string().trim().min(1).max(80).optional(),
  releaseId: z.string().trim().min(1).max(80).optional(),
});

export async function POST(req: Request) {
  try {
    const session = await requireAuth(req);
    const rawBody = await parseJsonBody<unknown>(req);
    const parsed = rollbackBodySchema.parse(rawBody);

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

    const resolvedTargetId = parsed.targetReleaseId ?? parsed.releaseId;
    if (!resolvedTargetId) {
      throw new AuthError(
        "targetReleaseId (or releaseId) is required.",
        400,
        "VALIDATION_ERROR",
      );
    }

    const result = await rollbackProject(
      parsed.projectId,
      resolvedTargetId,
      session.user.id,
    );

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toPublishErrorResponse(error);
  }
}
