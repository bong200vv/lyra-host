import { desc, eq, inArray } from "drizzle-orm";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { StudioEmptyStarter } from "@/components/studio";
import { SiteFooter } from "@/components/ui/SiteFooter";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { getDb } from "@/db";
import { projects } from "@/db/schema";
import {
  getCurrentSession,
  hasRequiredRole,
  resolveSafeRedirect,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Studio",
};

export default async function StudioIndexPage() {
  const session = await getCurrentSession();
  if (!session) {
    const nextPath = resolveSafeRedirect("/studio");
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }

  const db = getDb();

  // Prefer most recently updated project in the active workspace
  let latest = db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.workspaceId, session.workspace.id))
    .orderBy(desc(projects.updatedAt), desc(projects.createdAt))
    .limit(1)
    .get();

  // Fallback to any workspace the user belongs to
  if (!latest && session.workspaces.length > 0) {
    const wsIds = session.workspaces.map((ws) => ws.id);
    latest = db
      .select({ id: projects.id })
      .from(projects)
      .where(inArray(projects.workspaceId, wsIds))
      .orderBy(desc(projects.updatedAt), desc(projects.createdAt))
      .limit(1)
      .get();
  }

  if (latest) {
    redirect(`/studio/${latest.id}`);
  }

  return (
    <div className="flex min-h-screen flex-col bg-paper-ground">
      <SiteHeader />
      <main id="main-content" className="flex-1">
        <StudioEmptyStarter
          workspaceId={session.workspace.id}
          workspaceName={session.workspace.name}
          role={session.role}
          canEdit={hasRequiredRole(session.role, "editor")}
        />
      </main>
      <SiteFooter />
    </div>
  );
}
