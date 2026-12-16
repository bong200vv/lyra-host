import crypto from "node:crypto";
import { and, asc, eq, max, ne, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  characters,
  deployLogs,
  projects,
  releases,
  scenes,
  users,
  workspaceMembers,
  workspaces,
  type DeployLogRow,
  type ProjectRow,
  type ReleaseRow,
} from "@/db/schema";
import { hasRequiredRole, requireWorkspaceRole } from "@/lib/auth/rbac";
import {
  buildEmbedProjectUrl,
  buildHostedProjectUrl,
  buildSubdomainUrl,
} from "@/lib/env";
import { canUseStorage } from "@/lib/plans";
import {
  buildReleaseStorageKey,
  getStorageAdapter,
  type ObjectStorageAdapter,
} from "@/lib/storage";
import type { ProjectStatus, ReleaseStatus, StorageDriver } from "@/lib/types";
import { mapStorageErrorToPublishError, PublishError } from "./errors";
import { withPublishLock } from "./lock";
import {
  buildReleaseSnapshot,
  parseReleaseSnapshot,
  verifyReleaseIntegrity,
} from "./snapshot";
import { emitPublishWebhookEvent } from "./webhook-bridge";

export interface ReleaseSummaryDto {
  id: string;
  projectId: string;
  versionNumber: number;
  commitMessage: string;
  assetHash: string;
  sizeBytes: number;
  status: ReleaseStatus;
  publishedById: string | null;
  createdAt: string;
}

export interface PublishedProjectSummary {
  id: string;
  slug: string;
  status: ProjectStatus;
  activeReleaseId: string | null;
}

export interface PublishProjectResult {
  release: ReleaseSummaryDto;
  liveUrl: string;
  subdomainUrl: string;
  embedUrl: string;
  storageKey: string;
  storageDriver: StorageDriver;
  logs: DeployLogRow[];
  project: PublishedProjectSummary;
}

export interface RollbackProjectResult {
  release: ReleaseSummaryDto;
  previousReleaseId: string | null;
  liveUrl: string;
  subdomainUrl: string;
  embedUrl: string;
  logs: DeployLogRow[];
  project: PublishedProjectSummary;
}

export function serializeRelease(row: ReleaseRow): ReleaseSummaryDto {
  return {
    id: row.id,
    projectId: row.projectId,
    versionNumber: row.versionNumber,
    commitMessage: row.commitMessage,
    assetHash: row.assetHash,
    sizeBytes: row.sizeBytes,
    status: row.status,
    publishedById: row.publishedById,
    createdAt: row.createdAt,
  };
}

function normalizeCommitMessage(
  raw: string | undefined,
  versionNumber: number,
): string {
  const trimmed = (raw ?? "").trim().slice(0, 200);
  if (trimmed.length > 0) {
    return trimmed;
  }
  return versionNumber === 1
    ? "Initial studio publish"
    : `Release v${versionNumber}`;
}

export async function publishProject(
  projectId: string,
  actorUserId: string,
  commitMessage?: string,
  options?: { storage?: ObjectStorageAdapter },
): Promise<PublishProjectResult> {
  const db = getDb();

  const initialProject = db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();

  if (!initialProject) {
    throw new PublishError("Project not found", 404, "PROJECT_NOT_FOUND");
  }

  await requireWorkspaceRole(initialProject.workspaceId, actorUserId, "editor");

  return withPublishLock(projectId, actorUserId, async () => {
    const project = db
      .select()
      .from(projects)
      .where(eq(projects.id, projectId))
      .get();

    if (!project) {
      throw new PublishError("Project not found", 404, "PROJECT_NOT_FOUND");
    }

    const { workspace } = await requireWorkspaceRole(
      project.workspaceId,
      actorUserId,
      "editor",
    );

    const projectScenes = db
      .select()
      .from(scenes)
      .where(eq(scenes.projectId, project.id))
      .orderBy(asc(scenes.orderIndex), asc(scenes.createdAt), asc(scenes.id))
      .all();

    if (projectScenes.length === 0) {
      throw new PublishError(
        "Add at least one scene before publishing.",
        400,
        "NO_SCENES_TO_PUBLISH",
      );
    }

    const projectCharacters = db
      .select()
      .from(characters)
      .where(eq(characters.projectId, project.id))
      .orderBy(asc(characters.createdAt), asc(characters.id))
      .all();

    const author = db
      .select({
        id: users.id,
        displayName: users.displayName,
        handle: users.handle,
        avatarPalette: users.avatarPalette,
      })
      .from(users)
      .where(eq(users.id, project.authorId))
      .get();

    if (!author) {
      throw new PublishError(
        "Project author record could not be loaded.",
        500,
        "AUTHOR_NOT_FOUND",
      );
    }

    const maxVerRow = db
      .select({ maxVersion: max(releases.versionNumber) })
      .from(releases)
      .where(eq(releases.projectId, project.id))
      .get();

    const nextVersionNumber = (maxVerRow?.maxVersion ?? 0) + 1;
    const baseMs = Date.now();
    const publishedAt = new Date(baseMs).toISOString();
    const resolvedMessage = normalizeCommitMessage(
      commitMessage,
      nextVersionNumber,
    );

    const { snapshotJson, assetHash, sizeBytes } = buildReleaseSnapshot({
      project,
      author,
      scenes: projectScenes,
      characters: projectCharacters,
      versionNumber: nextVersionNumber,
      publishedAt,
    });

    const preQuota = canUseStorage(
      workspace.plan,
      workspace.storageBytesUsed,
      sizeBytes,
    );
    if (!preQuota.allowed) {
      throw new PublishError(
        preQuota.reason ?? "Workspace storage quota exceeded.",
        402,
        "STORAGE_QUOTA_EXCEEDED",
        {
          plan: workspace.plan,
          limit: preQuota.limit,
          used: preQuota.used,
          remaining: preQuota.remaining,
          additionalBytes: sizeBytes,
        },
      );
    }

    const releaseId = `rel_${crypto.randomUUID().replace(/-/g, "")}`;
    const storageKey = buildReleaseStorageKey(
      project.id,
      nextVersionNumber,
      assetHash,
    );
    const storage = options?.storage ?? getStorageAdapter();

    let storageResult;
    try {
      storageResult = await storage.putObject(storageKey, snapshotJson, {
        contentType: "application/json",
        cacheControl: "public, max-age=31536000, immutable",
        metadata: {
          projectId: project.id,
          releaseId,
          versionNumber: String(nextVersionNumber),
        },
        quota: {
          plan: workspace.plan,
          currentStorageBytes: workspace.storageBytesUsed,
        },
      });
    } catch (err) {
      mapStorageErrorToPublishError(err);
    }

    let committed: {
      release: ReleaseRow;
      project: ProjectRow;
      logs: DeployLogRow[];
    };

    try {
      committed = db.transaction(
        (tx) => {
          const freshProject = tx
            .select()
            .from(projects)
            .where(eq(projects.id, project.id))
            .get();
          if (!freshProject) {
            throw new PublishError(
              "Project not found",
              404,
              "PROJECT_NOT_FOUND",
            );
          }

          const freshWorkspace = tx
            .select()
            .from(workspaces)
            .where(eq(workspaces.id, freshProject.workspaceId))
            .get();
          if (!freshWorkspace) {
            throw new PublishError(
              "Workspace not found",
              404,
              "WORKSPACE_NOT_FOUND",
            );
          }

          const freshMembership = tx
            .select({ role: workspaceMembers.role })
            .from(workspaceMembers)
            .where(
              and(
                eq(workspaceMembers.workspaceId, freshWorkspace.id),
                eq(workspaceMembers.userId, actorUserId),
              ),
            )
            .get();
          if (!freshMembership) {
            throw new PublishError(
              "You do not have access to this workspace",
              403,
              "FORBIDDEN",
            );
          }
          if (!hasRequiredRole(freshMembership.role, "editor")) {
            throw new PublishError(
              "This action requires the editor role or higher",
              403,
              "INSUFFICIENT_ROLE",
            );
          }

          const quotaInTx = canUseStorage(
            freshWorkspace.plan,
            freshWorkspace.storageBytesUsed,
            sizeBytes,
          );
          if (!quotaInTx.allowed) {
            throw new PublishError(
              quotaInTx.reason ?? "Workspace storage quota exceeded.",
              402,
              "STORAGE_QUOTA_EXCEEDED",
              {
                plan: freshWorkspace.plan,
                limit: quotaInTx.limit,
                used: quotaInTx.used,
                remaining: quotaInTx.remaining,
                additionalBytes: sizeBytes,
              },
            );
          }

          const txMaxRow = tx
            .select({ maxVersion: max(releases.versionNumber) })
            .from(releases)
            .where(eq(releases.projectId, freshProject.id))
            .get();
          const currentMax = txMaxRow?.maxVersion ?? 0;
          if (currentMax !== nextVersionNumber - 1) {
            throw new PublishError(
              "A concurrent release changed the project version sequence. Please retry.",
              409,
              "DEPLOY_CONFLICT",
            );
          }

          tx.update(releases)
            .set({ status: "superseded" })
            .where(
              and(
                eq(releases.projectId, freshProject.id),
                eq(releases.status, "live"),
              ),
            )
            .run();

          const newRelease: ReleaseRow = {
            id: releaseId,
            projectId: freshProject.id,
            versionNumber: nextVersionNumber,
            commitMessage: resolvedMessage,
            snapshotJson,
            assetHash,
            sizeBytes,
            status: "live",
            publishedById: actorUserId,
            createdAt: publishedAt,
          };

          tx.insert(releases).values(newRelease).run();

          const updatedProject = tx
            .update(projects)
            .set({
              activeReleaseId: releaseId,
              status: "published",
              updatedAt: publishedAt,
            })
            .where(eq(projects.id, freshProject.id))
            .returning()
            .get();

          tx.update(workspaces)
            .set({
              storageBytesUsed: sql`${workspaces.storageBytesUsed} + ${sizeBytes}`,
              updatedAt: publishedAt,
            })
            .where(eq(workspaces.id, freshWorkspace.id))
            .run();

          const stepDefs: Array<{ step: string; message: string }> = [
            {
              step: "validate",
              message: `Validated ${projectScenes.length} scene(s) and ${projectCharacters.length} character(s) for /s/${freshProject.slug}.`,
            },
            {
              step: "snapshot",
              message: `Built immutable release v${nextVersionNumber} snapshot (${sizeBytes} bytes, sha256:${assetHash.slice(0, 12)}).`,
            },
            {
              step: "store",
              message: `Stored immutable bundle at ${storageKey} (${storageResult.driver} storage).`,
            },
            {
              step: "activate",
              message: `Activated release v${nextVersionNumber} live at /s/${freshProject.slug}.`,
            },
          ];

          const insertedLogs: DeployLogRow[] = stepDefs.map((entry, idx) => {
            const logRow: DeployLogRow = {
              id: `dlog_${crypto.randomUUID().replace(/-/g, "")}`,
              releaseId,
              projectId: freshProject.id,
              level: "info",
              step: entry.step,
              message: entry.message,
              createdAt: new Date(baseMs + idx).toISOString(),
            };
            tx.insert(deployLogs).values(logRow).run();
            return logRow;
          });

          return {
            release: newRelease,
            project: updatedProject,
            logs: insertedLogs,
          };
        },
        { behavior: "immediate" },
      );
    } catch (err) {
      await storage.deleteObject(storageKey).catch(() => undefined);
      throw err;
    }

    const liveUrl = buildHostedProjectUrl(committed.project.slug);
    const subdomainUrl = buildSubdomainUrl(committed.project.slug);
    const embedUrl = buildEmbedProjectUrl(committed.project.slug);

    await emitPublishWebhookEvent(workspace.id, "release.published", {
      projectId: committed.project.id,
      slug: committed.project.slug,
      releaseId: committed.release.id,
      versionNumber: committed.release.versionNumber,
      assetHash,
      sizeBytes,
      liveUrl,
      subdomainUrl,
      embedUrl,
      actorUserId,
    });

    return {
      release: serializeRelease(committed.release),
      liveUrl,
      subdomainUrl,
      embedUrl,
      storageKey,
      storageDriver: storageResult.driver,
      logs: committed.logs,
      project: {
        id: committed.project.id,
        slug: committed.project.slug,
        status: committed.project.status,
        activeReleaseId: committed.project.activeReleaseId,
      },
    };
  });
}

export async function rollbackProject(
  projectId: string,
  targetReleaseId: string,
  actorUserId: string,
): Promise<RollbackProjectResult> {
  const db = getDb();

  const initialProject = db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();

  if (!initialProject) {
    throw new PublishError("Project not found", 404, "PROJECT_NOT_FOUND");
  }

  await requireWorkspaceRole(initialProject.workspaceId, actorUserId, "editor");

  return withPublishLock(projectId, actorUserId, async () => {
    const project = db
      .select()
      .from(projects)
      .where(eq(projects.id, projectId))
      .get();

    if (!project) {
      throw new PublishError("Project not found", 404, "PROJECT_NOT_FOUND");
    }

    const { workspace } = await requireWorkspaceRole(
      project.workspaceId,
      actorUserId,
      "editor",
    );

    const nowIso = new Date().toISOString();

    const committed = db.transaction(
      (tx) => {
        const freshProject = tx
          .select()
          .from(projects)
          .where(eq(projects.id, project.id))
          .get();

        if (!freshProject) {
          throw new PublishError("Project not found", 404, "PROJECT_NOT_FOUND");
        }

        const freshMembership = tx
          .select({ role: workspaceMembers.role })
          .from(workspaceMembers)
          .where(
            and(
              eq(workspaceMembers.workspaceId, freshProject.workspaceId),
              eq(workspaceMembers.userId, actorUserId),
            ),
          )
          .get();
        if (!freshMembership) {
          throw new PublishError(
            "You do not have access to this workspace",
            403,
            "FORBIDDEN",
          );
        }
        if (!hasRequiredRole(freshMembership.role, "editor")) {
          throw new PublishError(
            "This action requires the editor role or higher",
            403,
            "INSUFFICIENT_ROLE",
          );
        }

        const targetRelease = tx
          .select()
          .from(releases)
          .where(
            and(
              eq(releases.id, targetReleaseId),
              eq(releases.projectId, freshProject.id),
            ),
          )
          .get();

        if (!targetRelease) {
          throw new PublishError(
            "Release not found for this project.",
            404,
            "RELEASE_NOT_FOUND",
          );
        }

        if (
          targetRelease.status === "failed" ||
          targetRelease.status === "building"
        ) {
          throw new PublishError(
            `Cannot roll back to release v${targetRelease.versionNumber} with status "${targetRelease.status}".`,
            400,
            "INVALID_ROLLBACK_TARGET",
          );
        }

        const parsedSnapshot = parseReleaseSnapshot(targetRelease.snapshotJson);
        const integrityOk = verifyReleaseIntegrity(
          targetRelease.snapshotJson,
          targetRelease.assetHash,
        );

        if (!parsedSnapshot || !integrityOk) {
          throw new PublishError(
            "Release snapshot failed integrity verification and cannot be activated.",
            422,
            "CORRUPT_RELEASE_SNAPSHOT",
          );
        }

        const previousReleaseId = freshProject.activeReleaseId;

        tx.update(releases)
          .set({ status: "superseded" })
          .where(
            and(
              eq(releases.projectId, freshProject.id),
              eq(releases.status, "live"),
              ne(releases.id, targetRelease.id),
            ),
          )
          .run();

        const updatedTarget = tx
          .update(releases)
          .set({ status: "live" })
          .where(eq(releases.id, targetRelease.id))
          .returning()
          .get();

        const updatedProject = tx
          .update(projects)
          .set({
            activeReleaseId: targetRelease.id,
            status: "published",
            updatedAt: nowIso,
          })
          .where(eq(projects.id, freshProject.id))
          .returning()
          .get();

        const rollbackLog: DeployLogRow = {
          id: `dlog_${crypto.randomUUID().replace(/-/g, "")}`,
          releaseId: targetRelease.id,
          projectId: freshProject.id,
          level: "info",
          step: "rollback",
          message: `Rolled back live showcase /s/${freshProject.slug} to release v${targetRelease.versionNumber} (sha256:${targetRelease.assetHash.slice(0, 12)}).`,
          createdAt: nowIso,
        };

        tx.insert(deployLogs).values(rollbackLog).run();

        return {
          release: updatedTarget,
          project: updatedProject,
          previousReleaseId,
          log: rollbackLog,
        };
      },
      { behavior: "immediate" },
    );

    const liveUrl = buildHostedProjectUrl(committed.project.slug);
    const subdomainUrl = buildSubdomainUrl(committed.project.slug);
    const embedUrl = buildEmbedProjectUrl(committed.project.slug);

    await emitPublishWebhookEvent(workspace.id, "release.rolled_back", {
      projectId: committed.project.id,
      slug: committed.project.slug,
      releaseId: committed.release.id,
      versionNumber: committed.release.versionNumber,
      previousReleaseId: committed.previousReleaseId,
      liveUrl,
      subdomainUrl,
      embedUrl,
      actorUserId,
    });

    return {
      release: serializeRelease(committed.release),
      previousReleaseId: committed.previousReleaseId,
      liveUrl,
      subdomainUrl,
      embedUrl,
      logs: [committed.log],
      project: {
        id: committed.project.id,
        slug: committed.project.slug,
        status: committed.project.status,
        activeReleaseId: committed.project.activeReleaseId,
      },
    };
  });
}
