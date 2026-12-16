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

export const dynamic = "force-dynamic";

export async function DELETE(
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

    await requireWorkspaceRole(existing.workspaceId, session.user.id, "admin");

    db.delete(customDomains).where(eq(customDomains.id, existing.id)).run();

    return NextResponse.json(
      {
        ok: true,
        deletedDomainId: existing.id,
      },
      { status: 200 },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
