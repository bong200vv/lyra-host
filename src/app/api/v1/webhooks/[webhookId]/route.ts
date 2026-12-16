import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { webhooks } from "@/db/schema";
import { AuthError, parseJsonBody } from "@/lib/auth/errors";
import {
  requireApiAuth,
  resolveScopedWebhookForV1,
  toV1ErrorResponse,
  v1Json,
  type RateLimitResult,
} from "@/lib/api-keys";
import {
  assertValidWebhookUrl,
  listWebhookDeliveries,
  normalizeWebhookEvents,
  serializeWebhook,
  SUBSCRIBABLE_WEBHOOK_EVENTS,
} from "@/lib/webhooks";

export const dynamic = "force-dynamic";

const updateWebhookSchema = z.object({
  url: z
    .string()
    .refine(
      (value) => !/[\u0000-\u001f\u007f]/.test(value),
      "Webhook URL contains disallowed control characters.",
    )
    .transform((value) => value.trim())
    .pipe(z.string().min(1, "Webhook URL cannot be empty.").max(2048))
    .optional(),
  events: z
    .array(z.enum(SUBSCRIBABLE_WEBHOOK_EVENTS))
    .min(1, "Select at least one webhook event.")
    .max(SUBSCRIBABLE_WEBHOOK_EVENTS.length)
    .optional(),
  active: z.boolean().optional(),
});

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

    const deliveries = listWebhookDeliveries(workspace.id, {
      webhookId: webhook.id,
      limit: 50,
    });

    return v1Json(
      {
        webhook: serializeWebhook(webhook, { includeSecret: false }),
        deliveries,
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

export async function PATCH(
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

    const rawBody = await parseJsonBody<unknown>(req);
    const parsed = updateWebhookSchema.parse(rawBody);

    let nextUrl = webhook.url;
    if (parsed.url !== undefined) {
      nextUrl = assertValidWebhookUrl(parsed.url).normalizedUrl;
    }

    let nextEventsJson = webhook.eventsJson;
    if (parsed.events !== undefined) {
      const normalized = normalizeWebhookEvents(parsed.events);
      if (normalized.length === 0) {
        throw new AuthError(
          "Select at least one valid webhook event.",
          400,
          "VALIDATION_ERROR",
        );
      }
      nextEventsJson = JSON.stringify(normalized);
    }

    const nextActive =
      parsed.active !== undefined ? (parsed.active ? 1 : 0) : webhook.active;
    const nowIso = new Date().toISOString();

    const db = getDb();
    const updated =
      db
        .update(webhooks)
        .set({
          url: nextUrl,
          eventsJson: nextEventsJson,
          active: nextActive,
          updatedAt: nowIso,
        })
        .where(eq(webhooks.id, webhook.id))
        .returning()
        .get() ?? null;

    if (!updated) {
      throw new AuthError("Webhook not found", 404, "WEBHOOK_NOT_FOUND");
    }

    return v1Json(
      { webhook: serializeWebhook(updated, { includeSecret: false }) },
      { status: 200 },
      rateLimit,
    );
  } catch (error) {
    return toV1ErrorResponse(error, rateLimit);
  }
}

export async function DELETE(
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

    const db = getDb();
    db.delete(webhooks).where(eq(webhooks.id, webhook.id)).run();

    return v1Json(
      { ok: true, deletedWebhookId: webhook.id },
      { status: 200 },
      rateLimit,
    );
  } catch (error) {
    return toV1ErrorResponse(error, rateLimit);
  }
}
