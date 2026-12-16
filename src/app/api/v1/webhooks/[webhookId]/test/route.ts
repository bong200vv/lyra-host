import {
  requireApiAuth,
  resolveScopedWebhookForV1,
  toV1ErrorResponse,
  v1Json,
  type RateLimitResult,
} from "@/lib/api-keys";
import { sendWebhookTestPing } from "@/lib/webhooks";

export const dynamic = "force-dynamic";

export async function POST(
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
      "admin",
    );

    const result = await sendWebhookTestPing(webhook.id, workspace.id);

    return v1Json(result, { status: 200 }, rateLimit);
  } catch (error) {
    return toV1ErrorResponse(error, rateLimit);
  }
}
