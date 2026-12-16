import {
  requireApiAuth,
  resolveScopedDomainForV1,
  toV1ErrorResponse,
  v1Json,
  type RateLimitResult,
} from "@/lib/api-keys";
import { verifyCustomDomain } from "@/lib/domains";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ projectId: string; domainId: string }> },
) {
  let rateLimit: RateLimitResult | null = null;
  try {
    const { projectId, domainId } = await context.params;
    const auth = await requireApiAuth(req, { requiredScope: "domains:write" });
    rateLimit = auth.rateLimit;

    const { domain } = await resolveScopedDomainForV1(
      auth,
      projectId,
      domainId,
      "editor",
    );

    const result = await verifyCustomDomain(domain.id);
    return v1Json(result, { status: 200 }, rateLimit);
  } catch (error) {
    return toV1ErrorResponse(error, rateLimit);
  }
}
