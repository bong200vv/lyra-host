import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { customDomains } from "@/db/schema";
import {
  AuthError,
  requireAuth,
  requireWorkspaceRole,
  toErrorResponse,
} from "@/lib/auth";
import { verifyCustomDomain } from "@/lib/domains";
import { canUseCustomDomains } from "@/lib/plans";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const session = await requireAuth(req);

    const db = getDb();
    const existing = db
      .select()
      .from(customDomains)
      .where(eq(customDomains.id, id))
      .get();

    if (!existing) {
      throw new AuthError("Custom domain not found", 404, "DOMAIN_NOT_FOUND");
    }

    const { workspace } = await requireWorkspaceRole(
      existing.workspaceId,
      session.user.id,
      "editor",
    );

    if (!canUseCustomDomains(workspace.plan)) {
      throw new AuthError(
        "Custom domain verification requires the Creator plan or higher.",
        403,
        "PLAN_UPGRADE_REQUIRED",
        { plan: workspace.plan, feature: "customDomains" },
      );
    }

    const result = await verifyCustomDomain(existing.id);

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
