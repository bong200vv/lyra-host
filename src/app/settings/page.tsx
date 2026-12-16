import type { Metadata } from "next";
import { asc, count, eq, inArray } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getWorkspaceBillingSummary } from "@/app/api/billing/service";
import {
  SettingsClient,
  type SettingsTabId,
} from "@/components/dashboard/SettingsClient";
import type { WorkspaceWithCounts } from "@/components/dashboard/types";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { getDb } from "@/db";
import { projects, users, workspaceMembers, workspaces } from "@/db/schema";
import { getCurrentSession, resolveSafeRedirect } from "@/lib/auth";
import { getPlanConfig } from "@/lib/plans";
import type { WorkspaceMemberWithUser } from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Account & Workspace Settings",
  description:
    "Manage your creator profile, password security, multi-tenant workspaces, team RBAC roles, and commercial billing plans.",
};

interface SettingsPageProps {
  searchParams: Promise<{ tab?: string; workspace?: string }>;
}

function normalizeSettingsTab(raw: string | undefined): SettingsTabId {
  const cleaned = (raw ?? "").trim().toLowerCase();
  if (cleaned === "workspace" || cleaned === "team") {
    return "workspace";
  }
  if (cleaned === "billing" || cleaned === "plans") {
    return "billing";
  }
  return "profile";
}

export default async function SettingsPage({
  searchParams,
}: SettingsPageProps) {
  const params = await searchParams;
  const initialTab = normalizeSettingsTab(params.tab);

  const session = await getCurrentSession();
  if (!session) {
    const target = params.tab
      ? `/settings?tab=${encodeURIComponent(initialTab)}`
      : "/settings";
    redirect(`/login?next=${encodeURIComponent(resolveSafeRedirect(target))}`);
  }

  const requestedWorkspaceId =
    typeof params.workspace === "string" ? params.workspace.trim() : "";

  const activeWorkspace =
    (requestedWorkspaceId
      ? session.workspaces.find((ws) => ws.id === requestedWorkspaceId)
      : undefined) ?? session.workspace;

  const db = getDb();
  const workspaceIds = session.workspaces.map((ws) => ws.id);

  const memberCountMap = new Map<string, number>();
  const projectCountMap = new Map<string, number>();

  if (workspaceIds.length > 0) {
    const memberCounts = db
      .select({ workspaceId: workspaceMembers.workspaceId, total: count() })
      .from(workspaceMembers)
      .where(inArray(workspaceMembers.workspaceId, workspaceIds))
      .groupBy(workspaceMembers.workspaceId)
      .all();
    for (const row of memberCounts) {
      memberCountMap.set(row.workspaceId, row.total);
    }

    const projCounts = db
      .select({ workspaceId: projects.workspaceId, total: count() })
      .from(projects)
      .where(inArray(projects.workspaceId, workspaceIds))
      .groupBy(projects.workspaceId)
      .all();
    for (const row of projCounts) {
      projectCountMap.set(row.workspaceId, row.total);
    }
  }

  const workspacesWithCounts: WorkspaceWithCounts[] = session.workspaces.map(
    (ws) => ({
      ...ws,
      memberCount: memberCountMap.get(ws.id) ?? 1,
      projectCount: projectCountMap.get(ws.id) ?? 0,
      planLimits: getPlanConfig(ws.plan),
    }),
  );

  const memberRows = db
    .select({
      id: workspaceMembers.id,
      workspaceId: workspaceMembers.workspaceId,
      userId: workspaceMembers.userId,
      role: workspaceMembers.role,
      invitedEmail: workspaceMembers.invitedEmail,
      createdAt: workspaceMembers.createdAt,
      userEmail: users.email,
      userDisplayName: users.displayName,
      userHandle: users.handle,
      userBio: users.bio,
      userAvatarPalette: users.avatarPalette,
      userCreatedAt: users.createdAt,
      userUpdatedAt: users.updatedAt,
    })
    .from(workspaceMembers)
    .leftJoin(users, eq(workspaceMembers.userId, users.id))
    .where(eq(workspaceMembers.workspaceId, activeWorkspace.id))
    .orderBy(asc(workspaceMembers.createdAt))
    .all();

  const initialMembers: WorkspaceMemberWithUser[] = memberRows.map((row) => ({
    id: row.id,
    workspaceId: row.workspaceId,
    userId: row.userId,
    role: row.role,
    invitedEmail: row.invitedEmail,
    status: row.userId ? "active" : "invited",
    createdAt: row.createdAt,
    user:
      row.userId && row.userEmail
        ? {
            id: row.userId,
            email: row.userEmail,
            displayName: row.userDisplayName ?? "",
            handle: row.userHandle ?? "",
            bio: row.userBio ?? "",
            avatarPalette: row.userAvatarPalette ?? "vermilion",
            createdAt: row.userCreatedAt ?? row.createdAt,
            updatedAt: row.userUpdatedAt ?? row.createdAt,
          }
        : null,
  }));

  const freshWorkspaceRow =
    db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, activeWorkspace.id))
      .get() ?? activeWorkspace;

  const initialBilling = getWorkspaceBillingSummary(
    freshWorkspaceRow,
    activeWorkspace.role,
  );

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-paper-ground text-ink-primary">
      <MarketingHeader theme="paper" activePath="/settings" />

      <main
        id="main-content"
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8"
      >
        <SettingsClient
          initialUser={session.user}
          initialWorkspaces={workspacesWithCounts}
          initialActiveWorkspaceId={activeWorkspace.id}
          initialMembers={initialMembers}
          initialBilling={initialBilling}
          initialTab={initialTab}
        />
      </main>

      <MarketingFooter theme="paper" />
    </div>
  );
}
