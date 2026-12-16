import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { apiKeys } from "@/db/schema";
import {
  requireApiAuth,
  resolveScopedApiKeyForV1,
  serializeApiKey,
  toV1ErrorResponse,
  v1Json,
  type RateLimitResult,
} from "@/lib/api-keys";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: Request,
  context: { params: Promise<{ keyId: string }> },
) {
  let rateLimit: RateLimitResult | null = null;
  try {
    const { keyId } = await context.params;
    const auth = await requireApiAuth(req, { requiredScope: "keys:write" });
    rateLimit = auth.rateLimit;

    const { apiKey } = await resolveScopedApiKeyForV1(auth, keyId, "admin");

    if (apiKey.revokedAt !== null) {
      return v1Json(
        {
          ok: true,
          revokedKeyId: apiKey.id,
          apiKey: serializeApiKey(apiKey),
        },
        { status: 200 },
        rateLimit,
      );
    }

    const nowIso = new Date().toISOString();
    const db = getDb();
    const updated =
      db
        .update(apiKeys)
        .set({ revokedAt: nowIso })
        .where(eq(apiKeys.id, apiKey.id))
        .returning()
        .get() ?? { ...apiKey, revokedAt: nowIso };

    return v1Json(
      {
        ok: true,
        revokedKeyId: updated.id,
        apiKey: serializeApiKey(updated),
      },
      { status: 200 },
      rateLimit,
    );
  } catch (error) {
    return toV1ErrorResponse(error, rateLimit);
  }
}
