import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { webhooks } from "@/db/schema";
import { AuthError } from "@/lib/auth/errors";
import {
  requireApiAuth,
  resolveScopedWebhookForV1,
  toV1ErrorResponse,
  v1Json,
  type RateLimitResult,
} from "@/lib/api-keys";
import {
  generateWebhookSecret,
  maskWebhookSecret,
  serializeWebhook,
} from "@/lib/webhooks";

export const dynamic = "force-dynamic";

/**
 * On-demand signing secret reveal endpoint for admin+ portal operators and
 * authorized `webhooks:write` API clients. Never cached.
 */
export async function GET(
  req: Request,
  context: { params: Promise<{ webhookId: string }> },
) {
  let rateLimit: RateLimitResult | null = null;
  try {
    const { webhookId } = await context.params;
    const auth = await requireApiAuth(req, { requiredScope: "webhooks:write" });
    rateLimit = auth.rateLimit;

    const { webhook } = await resolveScopedWebhookForV1(
      auth,
      webhookId,
      "admin",
    );

    return v1Json(
      {
        webhookId: webhook.id,
        secret: webhook.secret,
        secretPreview: maskWebhookSecret(webhook.secret),
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
      rateLimit,
    );
  } catch (error) {
    return toV1ErrorResponse(error, rateLimit);
  }
}

/**
 * Secret rotation alias matching `POST /api/v1/webhooks/[webhookId]/rotate-secret`.
 */
export async function POST(
  req: Request,
  context: { params: Promise<{ webhookId: string }> },
) {
  let rateLimit: RateLimitResult | null = null;
  try {
    const { webhookId } = await context.params;
    const auth = await requireApiAuth(req, { requiredScope: "webhooks:write" });
    rateLimit = auth.rateLimit;

    const { webhook } = await resolveScopedWebhookForV1(
      auth,
      webhookId,
      "admin",
    );

    const nextSecret = generateWebhookSecret();
    const nowIso = new Date().toISOString();
    const db = getDb();

    const updated =
      db
        .update(webhooks)
        .set({
          secret: nextSecret,
          updatedAt: nowIso,
        })
        .where(eq(webhooks.id, webhook.id))
        .returning()
        .get() ?? null;

    if (!updated) {
      throw new AuthError("Webhook not found", 404, "WEBHOOK_NOT_FOUND");
    }

    return v1Json(
      {
        webhook: serializeWebhook(updated, { includeSecret: true }),
        secret: updated.secret,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
      rateLimit,
    );
  } catch (error) {
    return toV1ErrorResponse(error, rateLimit);
  }
}
