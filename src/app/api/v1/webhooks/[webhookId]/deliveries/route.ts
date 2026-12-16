import { AuthError } from "@/lib/auth/errors";
import {
  requireApiAuth,
  resolveScopedWebhookForV1,
  toV1ErrorResponse,
  v1Json,
  type RateLimitResult,
} from "@/lib/api-keys";
import { listWebhookDeliveries } from "@/lib/webhooks";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ webhookId: string }> },
) {
  let rateLimit: RateLimitResult | null = null;
  try {
    const { webhookId } = await context.params;
    const auth = await requireApiAuth(req, { requiredScope: "webhooks:write" });
    rateLimit = auth.rateLimit;

    const { webhook, workspace } = await resolveScopedWebhookForV1(
      auth,
      webhookId,
      "viewer",
    );

    const { searchParams } = new URL(req.url);
    const rawLimit = searchParams.get("limit");
    let limit = 50;
    if (rawLimit !== null && rawLimit.trim() !== "") {
      if (!/^\d+$/.test(rawLimit.trim())) {
        throw new AuthError(
          "limit must be an integer between 1 and 100.",
          400,
          "VALIDATION_ERROR",
        );
      }
      const parsed = Number.parseInt(rawLimit.trim(), 10);
      if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 100) {
        throw new AuthError(
          "limit must be an integer between 1 and 100.",
          400,
          "VALIDATION_ERROR",
        );
      }
      limit = parsed;
    }

    const deliveries = listWebhookDeliveries(workspace.id, {
      webhookId: webhook.id,
      limit,
    });

    return v1Json(
      {
        webhookId: webhook.id,
        deliveries,
      },
      { status: 200 },
      rateLimit,
    );
  } catch (error) {
    return toV1ErrorResponse(error, rateLimit);
  }
}
