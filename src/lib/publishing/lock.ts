import { PublishError } from "./errors";

export interface PublishLockEntry {
  actorUserId: string;
  startedAtMs: number;
}

export const LOCK_STALE_TTL_MS = 120_000;

const globalForPublishLocks = globalThis as typeof globalThis & {
  __lyraPublishLocks?: Map<string, PublishLockEntry>;
};

function getLocksMap(): Map<string, PublishLockEntry> {
  if (!globalForPublishLocks.__lyraPublishLocks) {
    globalForPublishLocks.__lyraPublishLocks = new Map();
  }
  return globalForPublishLocks.__lyraPublishLocks;
}

function purgeIfStale(projectId: string, nowMs = Date.now()): void {
  const locks = getLocksMap();
  const existing = locks.get(projectId);
  if (existing && nowMs - existing.startedAtMs > LOCK_STALE_TTL_MS) {
    locks.delete(projectId);
  }
}

export function acquirePublishLock(
  projectId: string,
  actorUserId: string,
): boolean {
  const nowMs = Date.now();
  purgeIfStale(projectId, nowMs);
  const locks = getLocksMap();
  if (locks.has(projectId)) {
    return false;
  }
  locks.set(projectId, { actorUserId, startedAtMs: nowMs });
  return true;
}

export function releasePublishLock(projectId: string): void {
  getLocksMap().delete(projectId);
}

export function isPublishInProgress(projectId: string): boolean {
  purgeIfStale(projectId);
  return getLocksMap().has(projectId);
}

export async function withPublishLock<T>(
  projectId: string,
  actorUserId: string,
  fn: () => Promise<T>,
): Promise<T> {
  const acquired = acquirePublishLock(projectId, actorUserId);
  if (!acquired) {
    throw new PublishError(
      "A deployment is already in progress for this project.",
      409,
      "DEPLOY_IN_PROGRESS",
      { projectId },
    );
  }
  try {
    return await fn();
  } finally {
    releasePublishLock(projectId);
  }
}

export function resetPublishLocksForTests(): void {
  getLocksMap().clear();
}
