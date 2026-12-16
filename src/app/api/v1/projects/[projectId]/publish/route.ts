import { z } from "zod";
import { parseOptionalJsonBody } from "@/app/api/projects/_helpers";
import {
  requireApiAuth,
  resolveProjectForV1,
  toV1ErrorResponse,
  v1Json,
  type RateLimitResult,
} from "@/lib/api-keys";
import { publishProject } from "@/lib/publishing";

export const dynamic = "force-dynamic";

const publishV1BodySchema = z.object({
  commitMessage: z.string().trim().max(200).optional(),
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
    const rawBody = await parseOptionalJsonBody(req);
    const parsed = publishV1BodySchema.parse(rawBody);

    const result = await publishProject(
      project.id,
      auth.actorUserId,
      parsed.commitMessage,
    );

    return v1Json(result, { status: 201 }, rateLimit);
  } catch (error) {
    return toV1ErrorResponse(error, rateLimit);
  }
}
