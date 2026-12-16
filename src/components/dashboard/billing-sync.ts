import type { BillingSummaryPayload } from "@/app/api/billing/service";
import type { WorkspaceSummary } from "@/lib/types";

export const MAX_BILLING_CACHE_ENTRIES = 64;

export type WorkspaceBillingListener = (billing: BillingSummaryPayload) => void;

export interface WorkspaceBillingSyncStore {
  record: (billing: BillingSummaryPayload) => boolean;
  get: (workspaceId: string) => BillingSummaryPayload | null;
  getAll: () => BillingSummaryPayload[];
  reconcileServerSnapshot: (
    serverBilling: BillingSummaryPayload,
  ) => BillingSummaryPayload;
  pruneStaleFromSummaries: (summaries: readonly WorkspaceSummary[]) => void;
  subscribe: (listener: WorkspaceBillingListener) => () => void;
  clear: () => void;
}

/**
 * Returns true strictly when both timestamps parse to finite epochs and
 * `candidateIso` is strictly later than `baselineIso`.
 */
export function isTimestampStrictlyNewer(
  candidateIso: string | null | undefined,
  baselineIso: string | null | undefined,
): boolean {
  if (!candidateIso || !baselineIso) {
    return false;
  }
  const candidateMs = Date.parse(candidateIso);
  const baselineMs = Date.parse(baselineIso);
  if (!Number.isFinite(candidateMs) || !Number.isFinite(baselineMs)) {
    return false;
  }
  return candidateMs > baselineMs;
}

/**
 * Returns true when `candidate` is for the exact same workspace as `baseline`
 * and carries a strictly newer server-authoritative `workspace.updatedAt`.
 */
export function isBillingSnapshotNewer(
  candidate: BillingSummaryPayload | null | undefined,
  baseline: BillingSummaryPayload | null | undefined,
): boolean {
  if (!candidate || !baseline) {
    return false;
  }
  if (candidate.workspace.id !== baseline.workspace.id) {
    return false;
  }
  return isTimestampStrictlyNewer(
    candidate.workspace.updatedAt,
    baseline.workspace.updatedAt,
  );
}

/**
 * Reconciles `current` billing state against a `cached` mutation snapshot.
 * Returns the exact `current` reference when `cached` is not strictly newer
 * (preserving React state updater bailout), and preserves `current.workspace.role`
 * when applying a strictly newer snapshot.
 */
export function reconcileBillingSnapshot(
  current: BillingSummaryPayload,
  cached: BillingSummaryPayload | null | undefined,
): BillingSummaryPayload {
  if (!cached || !isBillingSnapshotNewer(cached, current)) {
    return current;
  }
  return {
    ...cached,
    workspace: {
      ...cached.workspace,
      role: current.workspace.role,
    },
  };
}

/**
 * Applies a strictly newer billing snapshot to a workspace summary while
 * preserving `workspace.role` and any caller-specific fields (e.g., counts).
 * Returns the exact `workspace` reference when not strictly newer.
 */
export function applyBillingToWorkspaceSummary<T extends WorkspaceSummary>(
  workspace: T,
  billing: BillingSummaryPayload | null | undefined,
): T {
  if (!billing || billing.workspace.id !== workspace.id) {
    return workspace;
  }
  if (
    !isTimestampStrictlyNewer(billing.workspace.updatedAt, workspace.updatedAt)
  ) {
    return workspace;
  }
  return {
    ...workspace,
    plan: billing.plan,
    spendingCapCents: billing.spendingCapCents,
    updatedAt: billing.workspace.updatedAt,
  };
}

/**
 * Creates a bounded, monotone, non-destructive workspace billing sync store.
 * Guarded by `isEnabled` so Node SSR requests never read or retain cross-request
 * state while browser tabs synchronize cross-page billing updates immediately.
 */
export function createWorkspaceBillingSyncStore(
  isEnabled: () => boolean,
): WorkspaceBillingSyncStore {
  const entries = new Map<string, BillingSummaryPayload>();
  const listeners = new Set<WorkspaceBillingListener>();

  return {
    record(billing) {
      if (!isEnabled()) {
        return false;
      }
      const workspaceId = billing.workspace.id;
      if (!workspaceId || !Number.isFinite(Date.parse(billing.workspace.updatedAt))) {
        return false;
      }
      const existing = entries.get(workspaceId);
      if (existing && !isBillingSnapshotNewer(billing, existing)) {
        return false;
      }
      if (entries.has(workspaceId)) {
        entries.delete(workspaceId);
      } else if (entries.size >= MAX_BILLING_CACHE_ENTRIES) {
        const oldestKey = entries.keys().next().value;
        if (oldestKey !== undefined) {
          entries.delete(oldestKey);
        }
      }
      entries.set(workspaceId, billing);
      for (const listener of Array.from(listeners)) {
        listener(billing);
      }
      return true;
    },

    get(workspaceId) {
      if (!isEnabled()) {
        return null;
      }
      return entries.get(workspaceId) ?? null;
    },

    getAll() {
      if (!isEnabled()) {
        return [];
      }
      return Array.from(entries.values());
    },

    reconcileServerSnapshot(serverBilling) {
      if (!isEnabled()) {
        return serverBilling;
      }
      const cached = entries.get(serverBilling.workspace.id);
      if (!cached) {
        return serverBilling;
      }
      if (isBillingSnapshotNewer(serverBilling, cached)) {
        entries.delete(serverBilling.workspace.id);
        return serverBilling;
      }
      return reconcileBillingSnapshot(serverBilling, cached);
    },

    pruneStaleFromSummaries(summaries) {
      if (!isEnabled()) {
        return;
      }
      for (const summary of summaries) {
        const cached = entries.get(summary.id);
        if (
          cached &&
          isTimestampStrictlyNewer(summary.updatedAt, cached.workspace.updatedAt)
        ) {
          entries.delete(summary.id);
        }
      }
    },

    subscribe(listener) {
      if (!isEnabled()) {
        return () => {};
      }
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    clear() {
      entries.clear();
    },
  };
}

const browserBillingSyncStore = createWorkspaceBillingSyncStore(
  () => typeof window !== "undefined",
);

export function recordWorkspaceBillingUpdate(
  billing: BillingSummaryPayload,
): boolean {
  return browserBillingSyncStore.record(billing);
}

export function getRecentWorkspaceBillingUpdate(
  workspaceId: string,
): BillingSummaryPayload | null {
  return browserBillingSyncStore.get(workspaceId);
}

export function getAllRecentWorkspaceBillingUpdates(): BillingSummaryPayload[] {
  return browserBillingSyncStore.getAll();
}

export function reconcileServerBillingCache(
  serverBilling: BillingSummaryPayload,
): BillingSummaryPayload {
  return browserBillingSyncStore.reconcileServerSnapshot(serverBilling);
}

export function pruneStaleWorkspaceBillingEntries(
  summaries: readonly WorkspaceSummary[],
): void {
  browserBillingSyncStore.pruneStaleFromSummaries(summaries);
}

export function subscribeWorkspaceBillingUpdates(
  listener: WorkspaceBillingListener,
): () => void {
  return browserBillingSyncStore.subscribe(listener);
}

export function clearWorkspaceBillingCache(): void {
  browserBillingSyncStore.clear();
}
