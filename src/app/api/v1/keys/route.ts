import { and, count, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { apiKeys } from "@/db/schema";
import { AuthError, parseJsonBody } from "@/lib/auth/errors";
import {
  canApiKeyGrantScopes,
  DEFAULT_API_KEY_SCOPES,
  EXTENDED_API_KEY_SCOPES,
  generateApiKeyId,
  generateRawApiKey,
  MAX_ACTIVE_KEYS_PER_WORKSPACE,
  normalizeApiKeyScopes,
  requireApiAuth,
  resolveWorkspaceForV1,
  serializeApiKey,
  toV1ErrorResponse,
  v1Json,
  type RateLimitResult,
} from "@/lib/api-keys";

export const dynamic = "force-dynamic";

const createApiKeySchema = z.object({
  workspaceId: z.string().trim().min(1).max(80).optional(),
  name: z
    .string()
    .trim()
    .min(1, "API key name is required.")
    .max(80, "API key name must be at most 80 characters."),
  scopes: z
    .array(z.enum(EXTENDED_API_KEY_SCOPES))
    .min(1, "Select at least one API key scope.")
    .max(EXTENDED_API_KEY_SCOPES.length)
    .optional(),
});

export async function GET(req: Request) {
  let rateLimit: RateLimitResult | null = null;
  try {
    const auth = await requireApiAuth(req, { requiredScope: "keys:write" });
    rateLimit = auth.rateLimit;

    const { searchParams } = new URL(req.url);
    const requestedWorkspaceId = searchParams.get("workspaceId");
    const includeRevokedParam = searchParams.get("includeRevoked")?.trim();
    const includeRevoked =
      includeRevokedParam !== "false" && includeRevokedParam !== "0";

    const { workspace } = await resolveWorkspaceForV1(
      auth,
      requestedWorkspaceId,
      "viewer",
    );

    const db = getDb();
    const whereClause = includeRevoked
      ? eq(apiKeys.workspaceId, workspace.id)
      : and(eq(apiKeys.workspaceId, workspace.id), isNull(apiKeys.revokedAt));

    const rows = db
      .select()
      .from(apiKeys)
      .where(whereClause)
      .orderBy(desc(apiKeys.createdAt), desc(apiKeys.id))
      .all();

    return v1Json(
      {
        workspaceId: workspace.id,
        keys: rows.map(serializeApiKey),
        availableScopes: [...EXTENDED_API_KEY_SCOPES],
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

export async function POST(req: Request) {
  let rateLimit: RateLimitResult | null = null;
  try {
    const auth = await requireApiAuth(req, { requiredScope: "keys:write" });
    rateLimit = auth.rateLimit;

    const rawBody = await parseJsonBody<unknown>(req);
    const parsed = createApiKeySchema.parse(rawBody);

    const { workspace } = await resolveWorkspaceForV1(
      auth,
      parsed.workspaceId,
      "admin",
    );

    const resolvedScopes = normalizeApiKeyScopes(
      parsed.scopes ?? DEFAULT_API_KEY_SCOPES,
    );
    if (resolvedScopes.length === 0) {
      throw new AuthError(
        "Select at least one valid API key scope.",
        400,
        "VALIDATION_ERROR",
      );
    }

    if (
      auth.mode === "api_key" &&
      !canApiKeyGrantScopes(auth.scopes, resolvedScopes)
    ) {
      throw new AuthError(
        "API key cannot create a child key with scopes outside its own granted scopes.",
        403,
        "SCOPE_ESCALATION_DENIED",
      );
    }

    const generated = generateRawApiKey();
    const keyId = generateApiKeyId();
    const nowIso = new Date().toISOString();
    const db = getDb();

    const inserted = db.transaction(
      (tx) => {
        const activeCountRow = tx
          .select({ value: count() })
          .from(apiKeys)
          .where(
            and(
              eq(apiKeys.workspaceId, workspace.id),
              isNull(apiKeys.revokedAt),
            ),
          )
          .get();

        if ((activeCountRow?.value ?? 0) >= MAX_ACTIVE_KEYS_PER_WORKSPACE) {
          throw new AuthError(
            `A workspace can have at most ${MAX_ACTIVE_KEYS_PER_WORKSPACE} active API keys. Revoke an unused key first.`,
            400,
            "API_KEY_LIMIT_REACHED",
          );
        }

        return tx
          .insert(apiKeys)
          .values({
            id: keyId,
            workspaceId: workspace.id,
            createdById: auth.actorUserId,
            name: parsed.name,
            keyPrefix: generated.keyPrefix,
            keyHash: generated.keyHash,
            scopesJson: JSON.stringify(resolvedScopes),
            lastUsedAt: null,
            revokedAt: null,
            createdAt: nowIso,
          })
          .returning()
          .get();
      },
      { behavior: "immediate" },
    );

    return v1Json(
      {
        apiKey: serializeApiKey(inserted),
        key: generated.rawKey,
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
