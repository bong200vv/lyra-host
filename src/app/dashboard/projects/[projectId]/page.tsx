import type { Metadata } from "next";
import { and, count, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { serializeProject } from "@/app/api/projects/_helpers";
import { ProjectOperationsView } from "@/components/dashboard/ProjectOperationsView";
import {
  normalizeProjectOperationsTab,
  type SearchParamValue,
} from "@/components/dashboard/types";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { buttonClasses } from "@/components/ui/Button";
import { getDb } from "@/db";
import {
  characters,
  projects,
  releases,
  scenes,
  workspaceMembers,
  workspaces,
} from "@/db/schema";
import { getCurrentSession, resolveSafeRedirect } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Showcase Operations",
  description:
    "Manage immutable releases, rollback history, privacy-first analytics, captured leads, and custom domain DNS verification.",
};

interface ProjectOperationsPageProps {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ tab?: SearchParamValue }>;
}

export default async function ProjectOperationsPage({
  params,
  searchParams,
}: ProjectOperationsPageProps) {
  const { projectId } = await params;
  const query = await searchParams;

  const session = await getCurrentSession();
  if (!session) {
    redirect(
      `/login?next=${encodeURIComponent(
        resolveSafeRedirect(`/dashboard/projects/${projectId}`),
      )}`,
    );
  }

  const db = getDb();
  const projectRow = db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();

  if (!projectRow) {
    notFound();
  }

  const membership = db
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, projectRow.workspaceId),
        eq(workspaceMembers.userId, session.user.id),
      ),
    )
    .get();

  if (!membership) {
    return (
      <div className="flex min-h-screen flex-col overflow-x-clip bg-paper-ground text-ink-primary">
        <MarketingHeader theme="paper" activePath="/dashboard" />
        <main
          id="main-content"
          className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-16 sm:px-6 lg:px-8"
        >
          <h1 className="font-display text-2xl font-bold text-ink-primary sm:text-3xl">
            Workspace access required
          </h1>
          <p className="mt-3 max-w-[60ch] text-base text-ink-secondary">
            You do not have membership permissions for the workspace that owns
            this showcase.
          </p>
          <div className="mt-6">
            <Link
              href="/dashboard"
              className={buttonClasses({ variant: "primary", size: "md" })}
            >
              Return to Creator Dashboard
            </Link>
          </div>
        </main>
        <MarketingFooter theme="paper" />
      </div>
    );
  }

  const workspaceRow = db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, projectRow.workspaceId))
    .get();

  const sceneTotal =
    db
      .select({ value: count() })
      .from(scenes)
      .where(eq(scenes.projectId, projectRow.id))
      .get()?.value ?? 0;

  const charTotal =
    db
      .select({ value: count() })
      .from(characters)
      .where(eq(characters.projectId, projectRow.id))
      .get()?.value ?? 0;

  const releaseTotal =
    db
      .select({ value: count() })
      .from(releases)
      .where(eq(releases.projectId, projectRow.id))
      .get()?.value ?? 0;

  const initialTab = normalizeProjectOperationsTab(query.tab);

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-paper-ground text-ink-primary">
      <MarketingHeader theme="paper" activePath="/dashboard" />

      <main
        id="main-content"
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8"
      >
        <ProjectOperationsView
          project={{
            ...serializeProject(projectRow),
            sceneCount: sceneTotal,
            characterCount: charTotal,
            releaseCount: releaseTotal,
          }}
          workspaceName={workspaceRow?.name ?? "Creator Dashboard"}
          role={membership.role}
          initialTab={initialTab}
        />
      </main>

      <MarketingFooter theme="paper" />
    </div>
  );
}
