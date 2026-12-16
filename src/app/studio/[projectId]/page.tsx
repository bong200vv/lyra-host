import fs from "node:fs";
import path from "node:path";
import { and, asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import {
  parseChoicesJson,
  parseStatsJson,
  parseTagsJson,
  StudioAccessDenied,
  StudioWorkspace,
  type StudioCharacterDTO,
  type StudioProjectDTO,
  type StudioSceneDTO,
} from "@/components/studio";
import { SiteFooter } from "@/components/ui/SiteFooter";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { getDb } from "@/db";
import {
  characters,
  projects,
  scenes,
  workspaceMembers,
  workspaces,
} from "@/db/schema";
import {
  getCurrentSession,
  hasRequiredRole,
  resolveSafeRedirect,
} from "@/lib/auth";
import { getHostBaseDomain } from "@/lib/env";
import { getPlanConfig } from "@/lib/plans";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>;
}): Promise<Metadata> {
  const { projectId } = await params;
  const session = await getCurrentSession();
  if (!session) {
    return { title: "Studio" };
  }

  const db = getDb();
  const project = db
    .select({
      id: projects.id,
      title: projects.title,
      workspaceId: projects.workspaceId,
    })
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();

  if (!project) {
    return { title: "Studio" };
  }

  const membership = db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, project.workspaceId),
        eq(workspaceMembers.userId, session.user.id),
      ),
    )
    .get();

  if (!membership) {
    return { title: "Studio" };
  }

  return {
    title: `${project.title} · Studio`,
  };
}

export default async function StudioProjectPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const session = await getCurrentSession();

  if (!session) {
    const safeNext = resolveSafeRedirect(
      `/studio/${encodeURIComponent(projectId)}`,
    );
    redirect(`/login?next=${encodeURIComponent(safeNext)}`);
  }

  const db = getDb();
  const project = db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();

  if (!project) {
    notFound();
  }

  const memberRow = db
    .select({
      role: workspaceMembers.role,
      workspace: workspaces,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(
      and(
        eq(workspaceMembers.workspaceId, project.workspaceId),
        eq(workspaceMembers.userId, session.user.id),
      ),
    )
    .get();

  if (!memberRow) {
    return (
      <div className="flex min-h-screen flex-col bg-paper-ground">
        <SiteHeader />
        <main id="main-content" className="flex-1">
          <StudioAccessDenied />
        </main>
        <SiteFooter />
      </div>
    );
  }

  const sceneRows = db
    .select()
    .from(scenes)
    .where(eq(scenes.projectId, project.id))
    .orderBy(asc(scenes.orderIndex), asc(scenes.createdAt), asc(scenes.id))
    .all();

  const characterRows = db
    .select()
    .from(characters)
    .where(eq(characters.projectId, project.id))
    .orderBy(asc(characters.createdAt), asc(characters.id))
    .all();

  // Explicit allowlist DTO — NEVER pass accessPasswordHash to client components
  const projectDto: StudioProjectDTO = {
    id: project.id,
    workspaceId: project.workspaceId,
    title: project.title,
    slug: project.slug,
    tagline: project.tagline,
    description: project.description,
    format: project.format,
    genre: project.genre,
    tags: parseTagsJson(project.tagsJson),
    coverWorldPack: project.coverWorldPack,
    coverAccent: project.coverAccent,
    visibility: project.visibility,
    hasAccessPassword: Boolean(project.accessPasswordHash),
    status: project.status,
    activeReleaseId: project.activeReleaseId,
    allowEmbed: project.allowEmbed === 1,
    allowFork: project.allowFork === 1,
    updatedAt: project.updatedAt,
  };

  const sceneDtos: StudioSceneDTO[] = sceneRows.map((row) => ({
    id: row.id,
    projectId: row.projectId,
    orderIndex: row.orderIndex,
    title: row.title,
    worldPack: row.worldPack,
    timeOfDay: row.timeOfDay,
    atmosphere: row.atmosphere,
    speakerName: row.speakerName,
    speakerCharacterId: row.speakerCharacterId,
    speakerEmotion: row.speakerEmotion,
    speakerPosition: row.speakerPosition,
    narration: row.narration,
    dialogue: row.dialogue,
    choices: parseChoicesJson(row.choicesJson),
    cameraNote: row.cameraNote,
  }));

  const characterDtos: StudioCharacterDTO[] = characterRows.map((row) => ({
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    epithet: row.epithet,
    japaneseName: row.japaneseName,
    role: row.role,
    bio: row.bio,
    hairStyle: row.hairStyle,
    hairColor: row.hairColor,
    eyeColor: row.eyeColor,
    accentColor: row.accentColor,
    outfitStyle: row.outfitStyle,
    defaultEmotion: row.defaultEmotion,
    stats: parseStatsJson(row.statsJson),
  }));

  const planConfig = getPlanConfig(memberRow.workspace.plan);
  const canEdit = hasRequiredRole(memberRow.role, "editor");
  const publishEndpointReady =
    fs.existsSync(path.join(process.cwd(), "src/app/api/publish/route.ts")) ||
    fs.existsSync(
      path.join(process.cwd(), ".next/server/app/api/publish/route.js"),
    );

  return (
    <StudioWorkspace
      initialData={{
        project: projectDto,
        scenes: sceneDtos,
        characters: characterDtos,
        workspace: {
          id: memberRow.workspace.id,
          name: memberRow.workspace.name,
          slug: memberRow.workspace.slug,
          plan: memberRow.workspace.plan,
          aiCreditsUsed: memberRow.workspace.aiCreditsUsed,
          storageBytesUsed: memberRow.workspace.storageBytesUsed,
          monthlyVisitsUsed: memberRow.workspace.monthlyVisitsUsed,
        },
        planConfig,
        role: memberRow.role,
        canEdit,
        hostBaseDomain: getHostBaseDomain(),
        publishEndpointReady,
      }}
    />
  );
}
