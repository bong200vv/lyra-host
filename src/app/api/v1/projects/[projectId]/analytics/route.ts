import { getProjectAnalyticsSummary } from "@/lib/analytics";
import { AuthError } from "@/lib/auth/errors";
import {
  requireApiAuth,
  resolveProjectForV1,
  toV1ErrorResponse,
  v1Json,
  type RateLimitResult,
} from "@/lib/api-keys";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  let rateLimit: RateLimitResult | null = null;
  try {
    const { projectId } = await context.params;
    const auth = await requireApiAuth(req, { requiredScope: "analytics:read" });
    rateLimit = auth.rateLimit;

    const { project } = await resolveProjectForV1(auth, projectId, "viewer");
    const { searchParams } = new URL(req.url);
    const rawDays = searchParams.get("days");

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
      if (
        !Number.isInteger(parsedDays) ||
        parsedDays < 1 ||
        parsedDays > 365
      ) {
        throw new AuthError(
          "days must be an integer between 1 and 365.",
          400,
          "VALIDATION_ERROR",
        );
      }
      days = parsedDays;
    }

    const summary = getProjectAnalyticsSummary(project.id, days);
    return v1Json(summary, { status: 200 }, rateLimit);
  } catch (error) {
    return toV1ErrorResponse(error, rateLimit);
  }
}
