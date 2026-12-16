import type { Metadata } from "next";
import { count, desc, eq, inArray } from "drizzle-orm";
import { redirect } from "next/navigation";
import {
  firstSearchParam,
  type SearchParamValue,
  type WorkspaceWithCounts,
} from "@/components/dashboard/types";
import { DevelopersClient } from "@/components/developers/DevelopersClient";
import {
  normalizeDevelopersTab,
  type DeveloperProjectOptionDto,
} from "@/components/developers/types";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { getDb } from "@/db";
import {
  apiKeys,
  projects,
  webhooks,
  workspaceMembers,
} from "@/db/schema";
import {
  parseApiKeyScopesJson,
  type ApiKeyDto,
} from "@/lib/api-keys";
import { getCurrentSession, resolveSafeRedirect } from "@/lib/auth";
import { getAppUrl } from "@/lib/env";
import { getPlanConfig } from "@/lib/plans";
import {
  listWebhookDeliveries,
  serializeWebhook,
} from "@/lib/webhooks";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Developer Portal",
  description:
    "Manage scoped workspace API keys, HMAC-SHA256 signed webhooks, OpenAPI 3.1 integration, and the interactive HTTP MCP playground.",
};

interface DevelopersPageProps {
  searchParams: Promise<{
    tab?: SearchParamValue;
    workspace?: SearchParamValue;
  }>;
}

export default async function DevelopersPage({
  searchParams,
}: DevelopersPageProps) {
  const params = await searchParams;
  const rawTab = firstSearchParam(params.tab).trim();
  const initialTab = normalizeDevelopersTab(params.tab);

  const session = await getCurrentSession();
  if (!session) {
    const target = rawTab
      ? `/dashboard/developers?tab=${encodeURIComponent(initialTab)}`
      : "/dashboard/developers";
    redirect(`/login?next=${encodeURIComponent(resolveSafeRedirect(target))}`);
  }

  const requestedWorkspaceId = firstSearchParam(params.workspace).trim();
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

  // Explicit allowlist select — NEVER query or serialize `keyHash` into SSR HTML or RSC Flight
  const keyRows = db
    .select({
      id: apiKeys.id,
      workspaceId: apiKeys.workspaceId,
      createdById: apiKeys.createdById,
      name: apiKeys.name,
      keyPrefix: apiKeys.keyPrefix,
      scopesJson: apiKeys.scopesJson,
      lastUsedAt: apiKeys.lastUsedAt,
      revokedAt: apiKeys.revokedAt,
      createdAt: apiKeys.createdAt,
    })
    .from(apiKeys)
    .where(eq(apiKeys.workspaceId, activeWorkspace.id))
    .orderBy(desc(apiKeys.createdAt), desc(apiKeys.id))
    .all();

  const initialApiKeys: ApiKeyDto[] = keyRows.map((row) => ({
    id: row.id,
    workspaceId: row.workspaceId,
    createdById: row.createdById,
    name: row.name,
    keyPrefix: row.keyPrefix,
    scopes: parseApiKeyScopesJson(row.scopesJson),
    lastUsedAt: row.lastUsedAt,
    revokedAt: row.revokedAt,
    active: row.revokedAt === null,
    createdAt: row.createdAt,
  }));

  // ZERO SSR raw secret exposure: always pass `includeSecret: false` (secret: null, secretPreview only)
  const webhookRows = db
    .select()
    .from(webhooks)
    .where(eq(webhooks.workspaceId, activeWorkspace.id))
    .orderBy(desc(webhooks.createdAt), desc(webhooks.id))
    .all();

  const initialWebhooks = webhookRows.map((row) =>
    serializeWebhook(row, { includeSecret: false }),
  );

  const initialDeliveries = listWebhookDeliveries(activeWorkspace.id, {
    limit: 50,
  });

  const projectRows = db
    .select({
      id: projects.id,
      title: projects.title,
      slug: projects.slug,
      status: projects.status,
      format: projects.format,
      visibility: projects.visibility,
      activeReleaseId: projects.activeReleaseId,
    })
    .from(projects)
    .where(eq(projects.workspaceId, activeWorkspace.id))
    .orderBy(desc(projects.updatedAt), desc(projects.createdAt))
    .all();

  const initialProjects: DeveloperProjectOptionDto[] = projectRows;

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-paper-ground text-ink-primary">
      <MarketingHeader theme="paper" activePath="/dashboard/developers" />

      <main
        id="main-content"
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8"
      >
        <DevelopersClient
          initialUser={session.user}
          initialWorkspaces={workspacesWithCounts}
          initialActiveWorkspaceId={activeWorkspace.id}
          initialApiKeys={initialApiKeys}
          initialWebhooks={initialWebhooks}
          initialDeliveries={initialDeliveries}
          initialProjects={initialProjects}
          initialTab={initialTab}
          appUrl={getAppUrl()}
        />
      </main>

      <MarketingFooter theme="paper" />
    </div>
  );
}
