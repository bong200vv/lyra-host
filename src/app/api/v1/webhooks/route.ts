import { count, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { webhooks } from "@/db/schema";
import { AuthError, parseJsonBody } from "@/lib/auth/errors";
import {
  requireApiAuth,
  resolveWorkspaceForV1,
  toV1ErrorResponse,
  v1Json,
  type RateLimitResult,
} from "@/lib/api-keys";
import {
  assertValidWebhookUrl,
  DEFAULT_WEBHOOK_EVENTS,
  generateWebhookId,
  generateWebhookSecret,
  listWebhookDeliveries,
  MAX_WEBHOOKS_PER_WORKSPACE,
  normalizeWebhookEvents,
  serializeWebhook,
  SUBSCRIBABLE_WEBHOOK_EVENTS,
} from "@/lib/webhooks";

export const dynamic = "force-dynamic";

const createWebhookSchema = z.object({
  workspaceId: z.string().trim().min(1).max(80).optional(),
  url: z
    .string()
    .refine(
      (value) => !/[\u0000-\u001f\u007f]/.test(value),
      "Webhook URL contains disallowed control characters.",
    )
    .transform((value) => value.trim())
    .pipe(z.string().min(1, "Webhook URL is required.").max(2048)),
  events: z
    .array(z.enum(SUBSCRIBABLE_WEBHOOK_EVENTS))
    .min(1, "Select at least one webhook event.")
    .max(SUBSCRIBABLE_WEBHOOK_EVENTS.length)
    .optional(),
  active: z.boolean().optional().default(true),
});

function parseDeliveryLimit(raw: string | null): number {
  if (!raw || raw.trim() === "") {
    return 50;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new AuthError(
      "deliveryLimit must be an integer between 1 and 100.",
      400,
      "VALIDATION_ERROR",
    );
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 100) {
    throw new AuthError(
      "deliveryLimit must be an integer between 1 and 100.",
      400,
      "VALIDATION_ERROR",
    );
  }
  return parsed;
}

export async function GET(req: Request) {
  let rateLimit: RateLimitResult | null = null;
  try {
    const auth = await requireApiAuth(req, { requiredScope: "webhooks:write" });
    rateLimit = auth.rateLimit;

    const { searchParams } = new URL(req.url);
    const requestedWorkspaceId = searchParams.get("workspaceId");
    const includeDeliveriesParam = searchParams
      .get("includeDeliveries")
      ?.trim()
      .toLowerCase();
    const includeDeliveries =
      includeDeliveriesParam === "true" || includeDeliveriesParam === "1";
    const deliveryLimit = parseDeliveryLimit(
      searchParams.get("deliveryLimit") ?? searchParams.get("limit"),
    );

    const { workspace } = await resolveWorkspaceForV1(
      auth,
      requestedWorkspaceId,
      "viewer",
    );

    const db = getDb();
    const rows = db
      .select()
      .from(webhooks)
      .where(eq(webhooks.workspaceId, workspace.id))
      .orderBy(desc(webhooks.createdAt), desc(webhooks.id))
      .all();

    const serialized = rows.map((row) =>
      serializeWebhook(row, { includeSecret: false }),
    );

    const payload = includeDeliveries
      ? {
          workspaceId: workspace.id,
          webhooks: serialized,
          deliveries: listWebhookDeliveries(workspace.id, {
            limit: deliveryLimit,
          }),
          availableEvents: [...SUBSCRIBABLE_WEBHOOK_EVENTS],
        }
      : {
          workspaceId: workspace.id,
          webhooks: serialized,
          availableEvents: [...SUBSCRIBABLE_WEBHOOK_EVENTS],
        };

    return v1Json(
      payload,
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

export async function POST(req: Request) {
  let rateLimit: RateLimitResult | null = null;
  try {
    const auth = await requireApiAuth(req, { requiredScope: "webhooks:write" });
    rateLimit = auth.rateLimit;

    const rawBody = await parseJsonBody<unknown>(req);
    const parsed = createWebhookSchema.parse(rawBody);

    const { workspace } = await resolveWorkspaceForV1(
      auth,
      parsed.workspaceId,
      "admin",
    );

    const urlCheck = assertValidWebhookUrl(parsed.url);
    const resolvedEvents = normalizeWebhookEvents(
      parsed.events ?? DEFAULT_WEBHOOK_EVENTS,
    );

    if (resolvedEvents.length === 0) {
      throw new AuthError(
        "Select at least one valid webhook event.",
        400,
        "VALIDATION_ERROR",
      );
    }

    const webhookId = generateWebhookId();
    const secret = generateWebhookSecret();
    const nowIso = new Date().toISOString();
    const db = getDb();

    const inserted = db.transaction(
      (tx) => {
        const countRow = tx
          .select({ value: count() })
          .from(webhooks)
          .where(eq(webhooks.workspaceId, workspace.id))
          .get();

        if ((countRow?.value ?? 0) >= MAX_WEBHOOKS_PER_WORKSPACE) {
          throw new AuthError(
            `A workspace can have at most ${MAX_WEBHOOKS_PER_WORKSPACE} webhook endpoints.`,
            400,
            "WEBHOOK_LIMIT_REACHED",
          );
        }

        return tx
          .insert(webhooks)
          .values({
            id: webhookId,
            workspaceId: workspace.id,
            url: urlCheck.normalizedUrl,
            eventsJson: JSON.stringify(resolvedEvents),
            secret,
            active: parsed.active ? 1 : 0,
            createdAt: nowIso,
            updatedAt: nowIso,
          })
          .returning()
          .get();
      },
      { behavior: "immediate" },
    );

    return v1Json(
      {
        webhook: serializeWebhook(inserted, { includeSecret: true }),
        secret: inserted.secret,
      },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      },
      rateLimit,
    );
  } catch (error) {
    return toV1ErrorResponse(error, rateLimit);
  }
}
