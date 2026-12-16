import { NextResponse } from "next/server";
import {
  hasRequiredRole,
  requireAuth,
  requireWorkspaceRole,
  toErrorResponse,
} from "@/lib/auth";
import { getPlanConfig } from "@/lib/plans";
import { GENERATION_MODES, getProviderStatuses } from "@/lib/providers";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const session = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const requestedWorkspaceId = searchParams.get("workspaceId")?.trim() || undefined;
    const targetWorkspaceId = requestedWorkspaceId ?? session.workspace.id;

    // Fetch fresh workspace row & verify at least viewer role
    const { workspace, role } = await requireWorkspaceRole(
      targetWorkspaceId,
      session.user.id,
      "viewer",
    );

    const planConfig = getPlanConfig(workspace.plan);
    const { providers, defaultProvider } = getProviderStatuses();
    const used = Math.max(0, workspace.aiCreditsUsed);
    const limit = planConfig.maxAiCredits;
    const remaining = Math.max(0, limit - used);

    return NextResponse.json({
      providers,
      defaultProvider,
      modes: [...GENERATION_MODES],
      workspaceId: workspace.id,
      role,
      canGenerate: hasRequiredRole(role, "editor"),
      credits: {
        plan: workspace.plan,
        used,
        limit,
        remaining,
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
