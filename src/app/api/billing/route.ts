import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { workspaces } from "@/db/schema";
import {
  AuthError,
  parseJsonBody,
  requireAuth,
  requireWorkspaceRole,
  toErrorResponse,
} from "@/lib/auth";
import { PLAN_IDS } from "@/lib/types";
import { getWorkspaceBillingSummary } from "./service";

export const dynamic = "force-dynamic";

const updateBillingSchema = z
  .object({
    workspaceId: z.string().trim().min(1).max(80).optional(),
    plan: z.enum(PLAN_IDS).optional(),
    spendingCapCents: z
      .number()
      .finite("Spending cap must be a finite number.")
      .int("Spending cap must be an integer number of cents.")
      .min(0, "Spending cap cannot be negative.")
      .max(10_000_000, "Spending cap cannot exceed $100,000.")
      .optional(),
  })
  .strict()
  .refine((v) => v.plan !== undefined || v.spendingCapCents !== undefined, {
    message: "Provide plan or spendingCapCents to update billing.",
  });

export async function GET(req: Request) {
  try {
    const session = await requireAuth(req);
    const url = new URL(req.url);
    const requestedWorkspaceId = url.searchParams.get("workspaceId")?.trim();
    const targetWorkspaceId = requestedWorkspaceId || session.workspace.id;

    const { workspace, role } = await requireWorkspaceRole(
      targetWorkspaceId,
      session.user.id,
      "viewer",
    );

    const summary = getWorkspaceBillingSummary(workspace, role);
    return NextResponse.json(summary, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(req: Request) {
  try {
    const session = await requireAuth(req);
    const rawBody = await parseJsonBody<unknown>(req);
    const parsed = updateBillingSchema.parse(rawBody);

    const targetWorkspaceId = parsed.workspaceId ?? session.workspace.id;
    const { workspace: checkedWorkspace, role } = await requireWorkspaceRole(
      targetWorkspaceId,
      session.user.id,
      "admin",
    );

    const db = getDb();

    const { updated, previousPlan } = db.transaction(
      (tx) => {
        const fresh = tx
          .select()
          .from(workspaces)
          .where(eq(workspaces.id, checkedWorkspace.id))
          .get();

        if (!fresh) {
          throw new AuthError(
            "Workspace not found",
            404,
            "WORKSPACE_NOT_FOUND",
          );
        }

        const nextPlan = parsed.plan ?? fresh.plan;
        const nextSpendingCap =
          parsed.spendingCapCents ?? fresh.spendingCapCents;
        const prevUpdatedMs = Date.parse(fresh.updatedAt);
        const nextUpdatedMs = Number.isFinite(prevUpdatedMs)
          ? Math.max(Date.now(), prevUpdatedMs + 1)
          : Date.now();
        const nowIso = new Date(nextUpdatedMs).toISOString();

        const saved = tx
          .update(workspaces)
          .set({
            plan: nextPlan,
            spendingCapCents: nextSpendingCap,
            updatedAt: nowIso,
          })
          .where(eq(workspaces.id, fresh.id))
          .returning()
          .get();

        if (!saved) {
          throw new AuthError(
            "Workspace not found",
            404,
            "WORKSPACE_NOT_FOUND",
          );
        }

        return {
          updated: saved,
          previousPlan: fresh.plan,
        };
      },
      { behavior: "immediate" },
    );

    const summary = getWorkspaceBillingSummary(updated, role);
    return NextResponse.json(
      {
        ...summary,
        previousPlan,
      },
      { status: 200 },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
