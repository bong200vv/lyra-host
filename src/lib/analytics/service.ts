import crypto from "node:crypto";
import { and, asc, count, eq, gte, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  analyticsEvents,
  leadCaptures,
  projects,
  reactions,
  releases,
  scenes,
  workspaceMembers,
  workspaces,
  type ProjectRow,
} from "@/db/schema";
import { AuthError } from "@/lib/auth/errors";
import { hasMonthlyVisitsQuota } from "@/lib/plans";
import { parseReleaseSnapshot } from "@/lib/publishing/snapshot";
import { hasValidProjectUnlockCookie } from "@/lib/publishing/unlock-cookie";
import type { AnalyticsEventType } from "@/lib/types";
import { getUtcDayBucket, hashDntVisitor, hashVisitor } from "./hash";
import { sanitizeReferrer, sanitizeUtmSource } from "./sanitize";

export interface RecordAnalyticsInput {
  projectId?: string;
  slug?: string;
  eventType: AnalyticsEventType;
  sceneId?: string | null;
  referrer?: string | null;
  utmSource?: string | null;
  country?: string | null;
  ip?: string;
  userAgent?: string;
  dnt?: boolean;
  actorUserId?: string | null;
  unlocked?: boolean;
  req?: Request;
  now?: Date;
  secret?: string;
}

export interface RecordAnalyticsResult {
  ok: true;
  recorded: boolean;
  eventId: string | null;
  dntRespected: boolean;
  reason?: string;
}

export interface DailyAnalyticsBucket {
  date: string;
  views: number;
  embedViews: number;
  uniqueVisitors: number;
  sceneViews: number;
  choiceClicks: number;
}

export interface ProjectAnalyticsSummary {
  projectId: string;
  days: number;
  totalViews: number;
  lifetimeViews: number;
  uniqueVisitors: number;
  embedViews: number;
  reactionsCount: number;
  leadsCount: number;
  dailySeries: DailyAnalyticsBucket[];
  topReferrers: Array<{ referrer: string; count: number }>;
  topUtmSources: Array<{ utmSource: string; count: number }>;
  sceneFunnel: Array<{
    sceneId: string;
    title: string;
    orderIndex: number;
    views: number;
    choiceClicks: number;
  }>;
}

function isUserWorkspaceMember(workspaceId: string, userId: string): boolean {
  const db = getDb();
  const membership = db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId),
      ),
    )
    .get();
  return Boolean(membership);
}

function resolveAnalyticsProject(
  projectId?: string,
  slug?: string,
): ProjectRow {
  const db = getDb();
  const cleanId = projectId?.trim();
  const cleanSlug = slug?.trim().toLowerCase();

  if (!cleanId && !cleanSlug) {
    throw new AuthError(
      "Either projectId or slug is required.",
      400,
      "VALIDATION_ERROR",
    );
  }

  let project: ProjectRow | undefined;
  if (cleanId) {
    project = db
      .select()
      .from(projects)
      .where(eq(projects.id, cleanId))
      .get();
    if (!project) {
      throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
    }
    if (cleanSlug && project.slug !== cleanSlug) {
      throw new AuthError(
        "projectId and slug do not refer to the same project.",
        400,
        "PROJECT_SLUG_MISMATCH",
      );
    }
    return project;
  }

  project = db
    .select()
    .from(projects)
    .where(eq(projects.slug, cleanSlug as string))
    .get();

  if (!project) {
    throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
  }
  return project;
}

function resolveValidSceneId(
  project: ProjectRow,
  candidateSceneId: string | null | undefined,
): string | null {
  const trimmed = candidateSceneId?.trim();
  if (!trimmed) {
    return null;
  }

  const db = getDb();
  const liveScene = db
    .select({ id: scenes.id })
    .from(scenes)
    .where(and(eq(scenes.id, trimmed), eq(scenes.projectId, project.id)))
    .get();

  if (liveScene) {
    return liveScene.id;
  }

  if (project.activeReleaseId) {
    const release = db
      .select({ snapshotJson: releases.snapshotJson })
      .from(releases)
      .where(
        and(
          eq(releases.id, project.activeReleaseId),
          eq(releases.projectId, project.id),
        ),
      )
      .get();
    if (release) {
      const snapshot = parseReleaseSnapshot(release.snapshotJson);
      if (snapshot?.scenes.some((s) => s.id === trimmed)) {
        return trimmed;
      }
    }
  }

  return null;
}

export async function recordAnalyticsEvent(
  input: RecordAnalyticsInput,
): Promise<RecordAnalyticsResult> {
  const project = resolveAnalyticsProject(input.projectId, input.slug);
  const dnt = Boolean(input.dnt);
  const isWorkspaceMember =
    Boolean(input.actorUserId) &&
    isUserWorkspaceMember(project.workspaceId, input.actorUserId as string);

  if (project.status === "paused") {
    return {
      ok: true,
      recorded: false,
      eventId: null,
      dntRespected: dnt,
      reason: "project_paused",
    };
  }

  if (project.status === "draft") {
    if (!isWorkspaceMember) {
      throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
    }
  }

  if (project.visibility === "private") {
    if (!isWorkspaceMember) {
      throw new AuthError(
        "Analytics cannot be recorded for a private showcase without workspace access.",
        403,
        "FORBIDDEN",
      );
    }
  }

  if (
    project.visibility === "password" ||
    project.visibility === "email_gate"
  ) {
    const isUnlocked =
      input.unlocked === true ||
      (input.unlocked === undefined && input.req
        ? await hasValidProjectUnlockCookie(project, input.req)
        : false);

    if (!isUnlocked && !isWorkspaceMember) {
      throw new AuthError(
        "Access unlock is required before recording analytics for this showcase.",
        403,
        "ACCESS_LOCKED",
      );
    }
  }

  const db = getDb();
  const workspace = db
    .select({
      plan: workspaces.plan,
      monthlyVisitsUsed: workspaces.monthlyVisitsUsed,
    })
    .from(workspaces)
    .where(eq(workspaces.id, project.workspaceId))
    .get();

  if (
    workspace &&
    !hasMonthlyVisitsQuota(workspace.plan, workspace.monthlyVisitsUsed).allowed
  ) {
    return {
      ok: true,
      recorded: false,
      eventId: null,
      dntRespected: dnt,
      reason: "quota_exceeded",
    };
  }

  const validSceneId = resolveValidSceneId(project, input.sceneId);
  const now = input.now ?? new Date();
  const nowIso = now.toISOString();
  const dayBucket = getUtcDayBucket(now);
  const visitorHash = dnt
    ? hashDntVisitor(dayBucket, input.secret)
    : hashVisitor(
        input.ip ?? "0.0.0.0",
        input.userAgent ?? "",
        dayBucket,
        input.secret,
      );

  const referrer = sanitizeReferrer(input.referrer);
  const utmSource = sanitizeUtmSource(input.utmSource);
  const country =
    typeof input.country === "string" &&
    /^[A-Z]{2}$/.test(input.country.trim().toUpperCase())
      ? input.country.trim().toUpperCase()
      : "";

  const eventId = `evt_${crypto.randomUUID().replace(/-/g, "")}`;
  const isViewEvent =
    input.eventType === "pageview" || input.eventType === "embed_view";

  const txOutcome = db.transaction(
    (tx) => {
      const freshProject = tx
        .select({
          status: projects.status,
          activeReleaseId: projects.activeReleaseId,
          workspaceId: projects.workspaceId,
        })
        .from(projects)
        .where(eq(projects.id, project.id))
        .get();

      if (!freshProject || freshProject.status === "paused") {
        return "project_paused" as const;
      }

      const freshWorkspace = tx
        .select({
          plan: workspaces.plan,
          monthlyVisitsUsed: workspaces.monthlyVisitsUsed,
        })
        .from(workspaces)
        .where(eq(workspaces.id, freshProject.workspaceId))
        .get();

      if (
        freshWorkspace &&
        !hasMonthlyVisitsQuota(
          freshWorkspace.plan,
          freshWorkspace.monthlyVisitsUsed,
        ).allowed
      ) {
        return "quota_exceeded" as const;
      }

      tx.insert(analyticsEvents)
        .values({
          id: eventId,
          projectId: project.id,
          releaseId: freshProject.activeReleaseId,
          eventType: input.eventType,
          sceneId: validSceneId,
          visitorHash,
          referrer,
          utmSource,
          country,
          createdAt: nowIso,
        })
        .run();

      if (isViewEvent) {
        tx.update(projects)
          .set({
            viewCount: sql`${projects.viewCount} + 1`,
          })
          .where(eq(projects.id, project.id))
          .run();

        tx.update(workspaces)
          .set({
            monthlyVisitsUsed: sql`${workspaces.monthlyVisitsUsed} + 1`,
          })
          .where(eq(workspaces.id, freshProject.workspaceId))
          .run();
      }

      return "recorded" as const;
    },
    { behavior: "immediate" },
  );

  if (txOutcome !== "recorded") {
    return {
      ok: true,
      recorded: false,
      eventId: null,
      dntRespected: dnt,
      reason: txOutcome,
    };
  }

  return {
    ok: true,
    recorded: true,
    eventId,
    dntRespected: dnt,
  };
}

export function getProjectAnalyticsSummary(
  projectId: string,
  days = 30,
  now: Date = new Date(),
): ProjectAnalyticsSummary {
  const safeDays = Math.min(365, Math.max(1, Math.floor(days)));
  const db = getDb();

  const project = db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();

  if (!project) {
    throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
  }

  // Build exact contiguous YYYY-MM-DD UTC buckets ending on `now`
  const todayUtcStartMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const dayMs = 24 * 60 * 60 * 1000;
  const windowStartMs = todayUtcStartMs - (safeDays - 1) * dayMs;
  const windowStartIso = new Date(windowStartMs).toISOString();

  const dailyMap = new Map<
    string,
    {
      views: number;
      embedViews: number;
      visitors: Set<string>;
      sceneViews: number;
      choiceClicks: number;
    }
  >();

  const orderedDates: string[] = [];
  for (let i = 0; i < safeDays; i += 1) {
    const dateKey = new Date(windowStartMs + i * dayMs)
      .toISOString()
      .slice(0, 10);
    orderedDates.push(dateKey);
    dailyMap.set(dateKey, {
      views: 0,
      embedViews: 0,
      visitors: new Set<string>(),
      sceneViews: 0,
      choiceClicks: 0,
    });
  }

  const events = db
    .select()
    .from(analyticsEvents)
    .where(
      and(
        eq(analyticsEvents.projectId, project.id),
        gte(analyticsEvents.createdAt, windowStartIso),
      ),
    )
    .all();

  const reactionCountRow = db
    .select({ value: count() })
    .from(reactions)
    .where(eq(reactions.projectId, project.id))
    .get();

  const leadsCountRow = db
    .select({ value: count() })
    .from(leadCaptures)
    .where(eq(leadCaptures.projectId, project.id))
    .get();

  const projectScenes = db
    .select()
    .from(scenes)
    .where(eq(scenes.projectId, project.id))
    .orderBy(asc(scenes.orderIndex), asc(scenes.createdAt))
    .all();

  const uniqueVisitorsSet = new Set<string>();
  const referrerCounts = new Map<string, number>();
  const utmCounts = new Map<string, number>();
  const sceneStats = new Map<string, { views: number; choiceClicks: number }>();

  let totalViews = 0;
  let embedViews = 0;

  for (const evt of events) {
    uniqueVisitorsSet.add(evt.visitorHash);

    const dateKey = evt.createdAt.slice(0, 10);
    const bucket = dailyMap.get(dateKey);

    if (evt.eventType === "pageview") {
      totalViews += 1;
      if (bucket) {
        bucket.views += 1;
        bucket.visitors.add(evt.visitorHash);
      }
    } else if (evt.eventType === "embed_view") {
      totalViews += 1;
      embedViews += 1;
      if (bucket) {
        bucket.views += 1;
        bucket.embedViews += 1;
        bucket.visitors.add(evt.visitorHash);
      }
    } else if (evt.eventType === "scene_view") {
      if (bucket) {
        bucket.sceneViews += 1;
        bucket.visitors.add(evt.visitorHash);
      }
    } else if (evt.eventType === "choice_click") {
      if (bucket) {
        bucket.choiceClicks += 1;
        bucket.visitors.add(evt.visitorHash);
      }
    }

    if (evt.referrer) {
      referrerCounts.set(
        evt.referrer,
        (referrerCounts.get(evt.referrer) ?? 0) + 1,
      );
    }

    if (evt.utmSource) {
      utmCounts.set(evt.utmSource, (utmCounts.get(evt.utmSource) ?? 0) + 1);
    }

    if (evt.sceneId) {
      const existing = sceneStats.get(evt.sceneId) ?? {
        views: 0,
        choiceClicks: 0,
      };
      if (
        evt.eventType === "scene_view" ||
        evt.eventType === "pageview" ||
        evt.eventType === "embed_view"
      ) {
        existing.views += 1;
      } else if (evt.eventType === "choice_click") {
        existing.choiceClicks += 1;
      }
      sceneStats.set(evt.sceneId, existing);
    }
  }

  const dailySeries: DailyAnalyticsBucket[] = orderedDates.map((date) => {
    const bucket = dailyMap.get(date)!;
    return {
      date,
      views: bucket.views,
      embedViews: bucket.embedViews,
      uniqueVisitors: bucket.visitors.size,
      sceneViews: bucket.sceneViews,
      choiceClicks: bucket.choiceClicks,
    };
  });

  const topReferrers = Array.from(referrerCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([referrer, value]) => ({ referrer, count: value }));

  const topUtmSources = Array.from(utmCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([utmSource, value]) => ({ utmSource, count: value }));

  const sceneFunnel = projectScenes.map((scene) => {
    const stat = sceneStats.get(scene.id) ?? { views: 0, choiceClicks: 0 };
    return {
      sceneId: scene.id,
      title: scene.title,
      orderIndex: scene.orderIndex,
      views: stat.views,
      choiceClicks: stat.choiceClicks,
    };
  });

  return {
    projectId: project.id,
    days: safeDays,
    totalViews,
    lifetimeViews: project.viewCount,
    uniqueVisitors: uniqueVisitorsSet.size,
    embedViews,
    reactionsCount: reactionCountRow?.value ?? 0,
    leadsCount: leadsCountRow?.value ?? 0,
    dailySeries,
    topReferrers,
    topUtmSources,
    sceneFunnel,
  };
}
