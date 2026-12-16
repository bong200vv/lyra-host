import type { Metadata } from "next";
import { count, desc, eq, inArray } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getWorkspaceBillingSummary } from "@/app/api/billing/service";
import { serializeProject } from "@/app/api/projects/_helpers";
import { DashboardClient } from "@/components/dashboard/DashboardClient";
import {
  firstSearchParam,
  type DashboardProjectItem,
  type SearchParamValue,
} from "@/components/dashboard/types";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { getDb } from "@/db";
import { characters, projects, releases, scenes, workspaces } from "@/db/schema";
import { getCurrentSession, resolveSafeRedirect } from "@/lib/auth";
import { getHostBaseDomain } from "@/lib/env";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Creator Dashboard",
  description:
    "Manage your interactive anime showcases, immutable releases, privacy-first analytics, captured leads, and custom domains.",
};

interface DashboardPageProps {
  searchParams: Promise<{ workspace?: SearchParamValue }>;
}

export default async function DashboardPage({
  searchParams,
}: DashboardPageProps) {
  const session = await getCurrentSession();
  if (!session) {
    redirect(
      `/login?next=${encodeURIComponent(resolveSafeRedirect("/dashboard"))}`,
    );
  }

  const params = await searchParams;
  const requestedWorkspaceId = firstSearchParam(params.workspace).trim();

  const activeWorkspace =
    (requestedWorkspaceId
      ? session.workspaces.find((ws) => ws.id === requestedWorkspaceId)
      : undefined) ?? session.workspace;

  const db = getDb();
  const freshWorkspaceRow =
    db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, activeWorkspace.id))
      .get() ?? activeWorkspace;

  const billing = getWorkspaceBillingSummary(
    freshWorkspaceRow,
    activeWorkspace.role,
  );

  const projectRows = db
    .select()
    .from(projects)
    .where(eq(projects.workspaceId, activeWorkspace.id))
    .orderBy(desc(projects.updatedAt), desc(projects.createdAt))
    .all();

  const projectIds = projectRows.map((row) => row.id);
  const sceneCountMap = new Map<string, number>();
  const charCountMap = new Map<string, number>();
  const releaseCountMap = new Map<string, number>();

  if (projectIds.length > 0) {
    const sceneCounts = db
      .select({ projectId: scenes.projectId, total: count() })
      .from(scenes)
      .where(inArray(scenes.projectId, projectIds))
      .groupBy(scenes.projectId)
      .all();
    for (const row of sceneCounts) {
      sceneCountMap.set(row.projectId, row.total);
    }

    const charCounts = db
      .select({ projectId: characters.projectId, total: count() })
      .from(characters)
      .where(inArray(characters.projectId, projectIds))
      .groupBy(characters.projectId)
      .all();
    for (const row of charCounts) {
      charCountMap.set(row.projectId, row.total);
    }

    const relCounts = db
      .select({ projectId: releases.projectId, total: count() })
      .from(releases)
      .where(inArray(releases.projectId, projectIds))
      .groupBy(releases.projectId)
      .all();
    for (const row of relCounts) {
      releaseCountMap.set(row.projectId, row.total);
    }
  }

  const projectItems: DashboardProjectItem[] = projectRows.map((row) => ({
    ...serializeProject(row),
    sceneCount: sceneCountMap.get(row.id) ?? 0,
    characterCount: charCountMap.get(row.id) ?? 0,
    releaseCount: releaseCountMap.get(row.id) ?? 0,
  }));

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-paper-ground text-ink-primary">
      <MarketingHeader theme="paper" activePath="/dashboard" />

      <main
        id="main-content"
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8"
      >
        <DashboardClient
          initialData={{
            currentUser: {
              id: session.user.id,
              email: session.user.email,
              displayName: session.user.displayName,
              handle: session.user.handle,
              bio: session.user.bio,
              avatarPalette: session.user.avatarPalette,
            },
            workspaces: session.workspaces,
            activeWorkspace: billing.workspace,
            billing,
            projects: projectItems,
            projectCount: projectItems.length,
            hostBaseDomain: getHostBaseDomain(),
          }}
        />
      </main>

      <MarketingFooter theme="paper" />
    </div>
  );
}
