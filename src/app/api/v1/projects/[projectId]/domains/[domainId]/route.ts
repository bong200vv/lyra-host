import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { customDomains } from "@/db/schema";
import {
  requireApiAuth,
  resolveScopedDomainForV1,
  toV1ErrorResponse,
  v1Json,
  type RateLimitResult,
} from "@/lib/api-keys";

export const dynamic = "force-dynamic";

export async function DELETE(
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
      "admin",
    );

    const db = getDb();
    db.delete(customDomains).where(eq(customDomains.id, domain.id)).run();

    return v1Json(
      { ok: true, deletedDomainId: domain.id },
      { status: 200 },
      rateLimit,
    );
  } catch (error) {
    return toV1ErrorResponse(error, rateLimit);
  }
}
