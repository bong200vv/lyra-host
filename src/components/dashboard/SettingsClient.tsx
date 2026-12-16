"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import type { BillingSummaryPayload } from "@/app/api/billing/service";
import { setActiveWorkspaceAction } from "@/app/settings/actions";
import { Badge } from "@/components/ui/Badge";
import type {
  PublicUser,
  WorkspaceMemberWithUser,
  WorkspaceRole,
} from "@/lib/types";
import { BillingPlansTab } from "./BillingPlansTab";
import { ProfileSettingsTab } from "./ProfileSettingsTab";
import { WorkspaceTeamTab } from "./WorkspaceTeamTab";
import {
  applyBillingToWorkspaceSummary,
  getAllRecentWorkspaceBillingUpdates,
  getRecentWorkspaceBillingUpdate,
  pruneStaleWorkspaceBillingEntries,
  reconcileBillingSnapshot,
  reconcileServerBillingCache,
  subscribeWorkspaceBillingUpdates,
} from "./billing-sync";
import {
  ROLE_LABELS,
  buildSettingsSearchParams,
  isHashOnlyUrlChange,
  isSameOriginNavigationClick,
  normalizeSettingsTab,
  readApiError,
  resolveSettingsWorkspaceFromUrl,
  type SettingsTabId,
  type WorkspaceWithCounts,
} from "./types";

export type { SettingsTabId };

export interface SettingsClientProps {
  initialUser: PublicUser;
  initialWorkspaces: WorkspaceWithCounts[];
  initialActiveWorkspaceId: string;
  initialMembers: WorkspaceMemberWithUser[];
  initialBilling: BillingSummaryPayload;
  initialTab: SettingsTabId;
}

const SETTINGS_TABS: ReadonlyArray<{ id: SettingsTabId; label: string }> = [
  { id: "profile", label: "Profile" },
  { id: "workspace", label: "Workspace & Team" },
  { id: "billing", label: "Billing & Plans" },
];

export function SettingsClient({
  initialUser,
  initialWorkspaces,
  initialActiveWorkspaceId,
  initialMembers,
  initialBilling,
  initialTab,
}: SettingsClientProps) {
  const searchParams = useSearchParams();
  const searchParamsString = searchParams ? searchParams.toString() : "";
  const urlTab = searchParams
    ? normalizeSettingsTab(searchParams.get("tab") ?? undefined)
    : initialTab;
  const urlWsId = searchParams
    ? searchParams.get("workspace")?.trim() || null
    : null;

  const initialUrlWorkspace = resolveSettingsWorkspaceFromUrl(
    urlWsId,
    initialWorkspaces,
    initialActiveWorkspaceId,
  );
  const hasPendingUrlWorkspaceMismatch =
    initialUrlWorkspace.workspaceId !== initialActiveWorkspaceId;

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const syncedInitialWorkspaceIdRef = useRef(initialActiveWorkspaceId);
  const activeWorkspaceIdRef = useRef(initialUrlWorkspace.workspaceId);
  // Tracks the workspace whose members & billing have settled (initialized to
  // initialActiveWorkspaceId, NOT initialUrlWorkspace.workspaceId, so Browser Back
  // with stale history.state immediately shows Frame-1 urlWsId metadata AND
  // triggers loadWorkspaceDetails(urlWsId) on mount).
  const syncedDetailsWorkspaceIdRef = useRef(initialActiveWorkspaceId);
  const workspacesRef = useRef<WorkspaceWithCounts[]>(initialWorkspaces);
  const attemptedUnknownUrlWsRef = useRef<string | null>(null);
  const activeTabRef = useRef<SettingsTabId>(urlTab);
  const actionInFlightRef = useRef(false);
  const passwordActionInFlightRef = useRef(false);
  const passwordActionNavIntentRef = useRef(0);
  const pendingTabSyncRef = useRef(false);
  const switchingWorkspaceRef = useRef(false);
  const workspaceSwitchSeqRef = useRef(0);
  const loadAbortRef = useRef<AbortController | null>(null);
  const unmountedRef = useRef(false);
  const ownReplaceSearchesRef = useRef<Set<string>>(new Set());
  const lastCommittedSearchRef = useRef(searchParamsString);
  const serverPropsCommitCountRef = useRef(0);
  const navigationIntentSeqRef = useRef(0);
  const lastWindowHrefRef = useRef("");
  const actionCommitResolverRef = useRef<(() => void) | null>(null);

  const [user, setUser] = useState<PublicUser>(initialUser);
  const [workspaces, setWorkspaces] =
    useState<WorkspaceWithCounts[]>(initialWorkspaces);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState(
    initialUrlWorkspace.workspaceId,
  );
  const [members, setMembers] = useState<WorkspaceMemberWithUser[]>(
    hasPendingUrlWorkspaceMismatch ? [] : initialMembers,
  );
  const [billing, setBilling] =
    useState<BillingSummaryPayload>(initialBilling);
  const [activeTab, setActiveTab] = useState<SettingsTabId>(urlTab);
  const [loadingWorkspaceData, setLoadingWorkspaceData] = useState(
    hasPendingUrlWorkspaceMismatch,
  );
  const [switchingWorkspace, setSwitchingWorkspace] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const replaceSettingsAddressBar = useCallback(
    (tab: SettingsTabId, workspaceId: string) => {
      if (
        typeof window === "undefined" ||
        window.location.pathname !== "/settings"
      ) {
        return;
      }
      const nextSearch = buildSettingsSearchParams(tab, workspaceId);
      const nextUrl = `/settings?${nextSearch}`;
      if (`${window.location.pathname}${window.location.search}` === nextUrl) {
        return;
      }
      ownReplaceSearchesRef.current.add(nextSearch);
      window.history.replaceState(null, "", nextUrl);
      lastWindowHrefRef.current = window.location.href;
    },
    [],
  );

  const reconcileWorkspacesWithBillingCache = useCallback(
    (list: WorkspaceWithCounts[]): WorkspaceWithCounts[] => {
      pruneStaleWorkspaceBillingEntries(list);
      return list.map((ws) => {
        const cached = getRecentWorkspaceBillingUpdate(ws.id);
        if (!cached) {
          return ws;
        }
        const updated = applyBillingToWorkspaceSummary(ws, cached);
        if (updated === ws) {
          return ws;
        }
        return {
          ...updated,
          planLimits: cached.planConfig,
        };
      });
    },
    [],
  );

  const applyCachedBillingToSettings = useCallback(
    (incoming?: BillingSummaryPayload) => {
      const updates = incoming
        ? [incoming]
        : getAllRecentWorkspaceBillingUpdates();
      if (updates.length === 0) {
        return;
      }
      const byId = new Map(updates.map((item) => [item.workspace.id, item]));

      setWorkspaces((prev) => {
        let changed = false;
        const next = prev.map((ws) => {
          const cached = byId.get(ws.id);
          if (!cached) {
            return ws;
          }
          const updatedSummary = applyBillingToWorkspaceSummary(ws, cached);
          if (updatedSummary === ws) {
            return ws;
          }
          changed = true;
          return {
            ...updatedSummary,
            planLimits: cached.planConfig,
          };
        });
        if (!changed) {
          return prev;
        }
        workspacesRef.current = next;
        return next;
      });

      setBilling((prev) => {
        const cached = byId.get(prev.workspace.id);
        if (!cached) {
          return prev;
        }
        return reconcileBillingSnapshot(prev, cached);
      });
    },
    [],
  );

  const handlePasswordActionStateChange = useCallback(
    (busy: boolean) => {
      passwordActionInFlightRef.current = busy;
      if (busy) {
        passwordActionNavIntentRef.current = navigationIntentSeqRef.current;
        return;
      }
      if (navigationIntentSeqRef.current !== passwordActionNavIntentRef.current) {
        pendingTabSyncRef.current = false;
        return;
      }
      if (
        !actionInFlightRef.current &&
        !unmountedRef.current &&
        pendingTabSyncRef.current
      ) {
        pendingTabSyncRef.current = false;
        replaceSettingsAddressBar(
          activeTabRef.current,
          activeWorkspaceIdRef.current,
        );
      }
    },
    [replaceSettingsAddressBar],
  );

  const loadWorkspaceDetails = useCallback(async (workspaceId: string) => {
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    setLoadingWorkspaceData(true);
    setGlobalError(null);
    try {
      const [wsListRes, membersRes, billingRes] = await Promise.all([
        fetch("/api/workspaces", {
          signal: controller.signal,
          cache: "no-store",
        }),
        fetch(
          `/api/workspaces/${encodeURIComponent(workspaceId)}/members`,
          { signal: controller.signal, cache: "no-store" },
        ),
        fetch(
          `/api/billing?workspaceId=${encodeURIComponent(workspaceId)}`,
          { signal: controller.signal, cache: "no-store" },
        ),
      ]);
      if (controller.signal.aborted) {
        return;
      }

      if (wsListRes.ok) {
        const wsData = (await wsListRes.json()) as {
          workspaces: WorkspaceWithCounts[];
        };
        if (controller.signal.aborted) {
          return;
        }
        const reconciledWorkspaces = reconcileWorkspacesWithBillingCache(
          wsData.workspaces,
        );
        workspacesRef.current = reconciledWorkspaces;
        setWorkspaces(reconciledWorkspaces);
      }

      if (membersRes.ok) {
        const memData = (await membersRes.json()) as {
          members: WorkspaceMemberWithUser[];
          currentUserRole: WorkspaceRole;
        };
        if (controller.signal.aborted) {
          return;
        }
        setMembers(memData.members);
      } else {
        const err = await readApiError(
          membersRes,
          "Unable to load workspace members.",
        );
        if (controller.signal.aborted) {
          return;
        }
        setGlobalError(err.message);
      }

      if (billingRes.ok) {
        const billData = (await billingRes.json()) as BillingSummaryPayload;
        if (controller.signal.aborted) {
          return;
        }
        const reconciledBilling = reconcileBillingSnapshot(
          reconcileServerBillingCache(billData),
          getRecentWorkspaceBillingUpdate(billData.workspace.id),
        );
        setBilling(reconciledBilling);
      }
    } catch (err) {
      if (
        !controller.signal.aborted &&
        (err as { name?: string })?.name !== "AbortError"
      ) {
        setGlobalError("Network error while refreshing workspace settings.");
      }
    } finally {
      if (loadAbortRef.current === controller) {
        loadAbortRef.current = null;
      }
      if (!controller.signal.aborted) {
        syncedDetailsWorkspaceIdRef.current = workspaceId;
        setLoadingWorkspaceData(false);
      }
    }
  }, [reconcileWorkspacesWithBillingCache]);

  const reconcileUnknownUrlWorkspace = useCallback(
    async (candidateWorkspaceId: string) => {
      loadAbortRef.current?.abort();
      const controller = new AbortController();
      loadAbortRef.current = controller;
      setLoadingWorkspaceData(true);
      setGlobalError(null);
      let matchedWorkspaceId: string | null = null;

      try {
        const wsListRes = await fetch("/api/workspaces", {
          signal: controller.signal,
          cache: "no-store",
        });
        if (controller.signal.aborted || !wsListRes.ok) {
          return;
        }

        const wsData = (await wsListRes.json()) as {
          workspaces: WorkspaceWithCounts[];
        };
        if (controller.signal.aborted) {
          return;
        }
        const reconciledWorkspaces = reconcileWorkspacesWithBillingCache(
          wsData.workspaces,
        );
        workspacesRef.current = reconciledWorkspaces;
        setWorkspaces(reconciledWorkspaces);

        const matched = reconciledWorkspaces.find(
          (ws) => ws.id === candidateWorkspaceId,
        );
        if (!matched) {
          attemptedUnknownUrlWsRef.current = candidateWorkspaceId;
          return;
        }

        matchedWorkspaceId = matched.id;
        attemptedUnknownUrlWsRef.current = null;
        activeWorkspaceIdRef.current = matched.id;
        setActiveWorkspaceId(matched.id);
        if (syncedDetailsWorkspaceIdRef.current !== matched.id) {
          setMembers([]);
        }

        const [membersRes, billingRes] = await Promise.all([
          fetch(
            `/api/workspaces/${encodeURIComponent(matched.id)}/members`,
            { signal: controller.signal, cache: "no-store" },
          ),
          fetch(
            `/api/billing?workspaceId=${encodeURIComponent(matched.id)}`,
            { signal: controller.signal, cache: "no-store" },
          ),
        ]);
        if (controller.signal.aborted) {
          return;
        }

        if (membersRes.ok) {
          const memData = (await membersRes.json()) as {
            members: WorkspaceMemberWithUser[];
            currentUserRole: WorkspaceRole;
          };
          if (controller.signal.aborted) {
            return;
          }
          setMembers(memData.members);
        } else {
          const err = await readApiError(
            membersRes,
            "Unable to load workspace members.",
          );
          if (controller.signal.aborted) {
            return;
          }
          setGlobalError(err.message);
        }

        if (billingRes.ok) {
          const billData = (await billingRes.json()) as BillingSummaryPayload;
          if (controller.signal.aborted) {
            return;
          }
          const reconciledBilling = reconcileBillingSnapshot(
            reconcileServerBillingCache(billData),
            getRecentWorkspaceBillingUpdate(billData.workspace.id),
          );
          setBilling(reconciledBilling);
        }
      } catch (err) {
        if (
          !controller.signal.aborted &&
          (err as { name?: string })?.name !== "AbortError"
        ) {
          setGlobalError("Network error while refreshing workspace settings.");
        }
      } finally {
        if (loadAbortRef.current === controller) {
          loadAbortRef.current = null;
        }
        if (!controller.signal.aborted) {
          if (matchedWorkspaceId) {
            syncedDetailsWorkspaceIdRef.current = matchedWorkspaceId;
          }
          setLoadingWorkspaceData(false);
        }
      }
    },
    [reconcileWorkspacesWithBillingCache],
  );

  // Effect 0: Keep workspacesRef synced on commit
  useEffect(() => {
    workspacesRef.current = workspaces;
  }, [workspaces]);

  // Effect 1: Mount/unmount, Strict Mode cleanup, and capture-phase SPA navigation intent guard
  useEffect(() => {
    unmountedRef.current = false;
    lastWindowHrefRef.current = window.location.href;

    const markNavigationIntent = () => {
      navigationIntentSeqRef.current += 1;
      pendingTabSyncRef.current = false;
      const resolve = actionCommitResolverRef.current;
      if (resolve) {
        actionCommitResolverRef.current = null;
        resolve();
      }
    };

    const handleDocumentClickCapture = (event: MouseEvent) => {
      lastWindowHrefRef.current = window.location.href;
      if (event.defaultPrevented) {
        return;
      }
      const rawTarget = event.target;
      const targetEl =
        rawTarget instanceof Element
          ? rawTarget
          : rawTarget instanceof Node
            ? rawTarget.parentElement
            : null;
      const anchor = targetEl?.closest("a[href]") ?? null;
      if (!anchor) {
        return;
      }
      if (
        isSameOriginNavigationClick(
          {
            hrefAttr: anchor.getAttribute("href"),
            targetAttr: anchor.getAttribute("target"),
            hasDownload: anchor.hasAttribute("download"),
            button: event.button,
            metaKey: event.metaKey,
            ctrlKey: event.ctrlKey,
            shiftKey: event.shiftKey,
            altKey: event.altKey,
          },
          window.location.href,
        )
      ) {
        markNavigationIntent();
      }
    };

    const handlePopState = (event: PopStateEvent) => {
      const prevHref = lastWindowHrefRef.current;
      const nextHref = window.location.href;
      lastWindowHrefRef.current = nextHref;
      if (
        !event.state ||
        (prevHref && isHashOnlyUrlChange(prevHref, nextHref))
      ) {
        return;
      }
      markNavigationIntent();
    };

    document.addEventListener("click", handleDocumentClickCapture, true);
    window.addEventListener("popstate", handlePopState, true);

    return () => {
      unmountedRef.current = true;
      document.removeEventListener("click", handleDocumentClickCapture, true);
      window.removeEventListener("popstate", handlePopState, true);
      actionCommitResolverRef.current?.();
      actionCommitResolverRef.current = null;
      loadAbortRef.current?.abort();
      loadAbortRef.current = null;
    };
  }, []);

  // Track RSC Flight prop commits so replaceSettingsAddressBar only runs after
  // HistoryUpdater (useInsertionEffect) updates window.history.state.__PRIVATE_NEXTJS_INTERNALS_TREE.
  useEffect(() => {
    serverPropsCommitCountRef.current += 1;
    const resolve = actionCommitResolverRef.current;
    if (resolve) {
      actionCommitResolverRef.current = null;
      resolve();
    }
  }, [
    initialActiveWorkspaceId,
    initialWorkspaces,
    initialMembers,
    initialBilling,
  ]);

  // Effect 2: Reactive URL -> Tab sync (S-3 / R8 / D4 / popstate / external nav)
  useEffect(() => {
    if (typeof window !== "undefined") {
      lastWindowHrefRef.current = window.location.href;
    }
    const prevSearch = lastCommittedSearchRef.current;
    const isOwnEcho = ownReplaceSearchesRef.current.has(searchParamsString);
    if (isOwnEcho) {
      ownReplaceSearchesRef.current.delete(searchParamsString);
    }

    if (actionInFlightRef.current || passwordActionInFlightRef.current) {
      if (isOwnEcho || searchParamsString === prevSearch) {
        lastCommittedSearchRef.current = searchParamsString;
        return;
      }
      // Genuine external navigation (e.g., top-nav <Link href="/settings"> or popstate)
      // occurred while a Server Action was in flight -> supersede any pending URL flush
      if (actionInFlightRef.current) {
        workspaceSwitchSeqRef.current += 1;
        actionInFlightRef.current = false;
        switchingWorkspaceRef.current = false;
        setSwitchingWorkspace(false);
      }
      pendingTabSyncRef.current = false;
    } else {
      ownReplaceSearchesRef.current.clear();
    }

    lastCommittedSearchRef.current = searchParamsString;

    if (
      typeof window !== "undefined" &&
      window.location.pathname === "/settings"
    ) {
      const windowTab = normalizeSettingsTab(
        new URLSearchParams(window.location.search).get("tab") ?? undefined,
      );
      if (windowTab !== urlTab) {
        // Stale low-priority startTransition from an earlier rapid ArrowRight/click
        return;
      }
    }

    if (urlTab !== activeTabRef.current) {
      activeTabRef.current = urlTab;
      setActiveTab(urlTab);
    }
  }, [searchParamsString, urlTab]);

  // Effect 3: Server prop initialActiveWorkspaceId sync (runs BEFORE Effect 4;
  // guards against stale cookie-revalidated SA flight props — S-4)
  useEffect(() => {
    if (initialActiveWorkspaceId === syncedInitialWorkspaceIdRef.current) {
      return;
    }
    syncedInitialWorkspaceIdRef.current = initialActiveWorkspaceId;
    if (actionInFlightRef.current || switchingWorkspaceRef.current) {
      return;
    }
    if (urlWsId && urlWsId !== initialActiveWorkspaceId) {
      return;
    }
    if (initialActiveWorkspaceId !== activeWorkspaceIdRef.current) {
      workspaceSwitchSeqRef.current += 1;
      actionInFlightRef.current = false;
      pendingTabSyncRef.current = false;
      switchingWorkspaceRef.current = false;
      setSwitchingWorkspace(false);
      loadAbortRef.current?.abort();
      loadAbortRef.current = null;
      setLoadingWorkspaceData(false);
      const reconciledWorkspaces =
        reconcileWorkspacesWithBillingCache(initialWorkspaces);
      const reconciledBilling = reconcileBillingSnapshot(
        reconcileServerBillingCache(initialBilling),
        getRecentWorkspaceBillingUpdate(initialBilling.workspace.id),
      );
      activeWorkspaceIdRef.current = initialActiveWorkspaceId;
      syncedDetailsWorkspaceIdRef.current = initialActiveWorkspaceId;
      workspacesRef.current = reconciledWorkspaces;
      setActiveWorkspaceId(initialActiveWorkspaceId);
      setWorkspaces(reconciledWorkspaces);
      setMembers(initialMembers);
      setBilling(reconciledBilling);
    }
  }, [
    initialActiveWorkspaceId,
    initialWorkspaces,
    initialMembers,
    initialBilling,
    urlWsId,
    reconcileWorkspacesWithBillingCache,
  ]);

  // Effect 4: Reactive URL -> Workspace sync (R6-Settings Browser Back & popstate)
  useEffect(() => {
    if (actionInFlightRef.current || switchingWorkspaceRef.current) {
      return;
    }
    if (!urlWsId) {
      attemptedUnknownUrlWsRef.current = null;
      return;
    }
    if (
      typeof window !== "undefined" &&
      window.location.pathname === "/settings"
    ) {
      const windowWsId =
        new URLSearchParams(window.location.search).get("workspace")?.trim() ||
        null;
      if (windowWsId !== urlWsId) {
        return;
      }
    }

    const resolved = resolveSettingsWorkspaceFromUrl(
      urlWsId,
      workspacesRef.current,
      activeWorkspaceIdRef.current,
    );

    if (resolved.status === "known") {
      attemptedUnknownUrlWsRef.current = null;
      if (
        resolved.workspaceId !== activeWorkspaceIdRef.current ||
        syncedDetailsWorkspaceIdRef.current !== resolved.workspaceId
      ) {
        activeWorkspaceIdRef.current = resolved.workspaceId;
        setActiveWorkspaceId(resolved.workspaceId);
        if (syncedDetailsWorkspaceIdRef.current !== resolved.workspaceId) {
          setMembers([]);
          setLoadingWorkspaceData(true);
        }
        void loadWorkspaceDetails(resolved.workspaceId);
      }
      return;
    }

    if (
      resolved.status === "unknown" &&
      resolved.requestedWorkspaceId &&
      attemptedUnknownUrlWsRef.current !== resolved.requestedWorkspaceId
    ) {
      void reconcileUnknownUrlWorkspace(resolved.requestedWorkspaceId);
    }
  }, [urlWsId, loadWorkspaceDetails, reconcileUnknownUrlWorkspace]);

  // Post-Effect-4a: Live subscription to cross-page billing updates (M4-I5-C3)
  useEffect(() => {
    return subscribeWorkspaceBillingUpdates((updatedBilling) => {
      if (unmountedRef.current) {
        return;
      }
      applyCachedBillingToSettings(updatedBilling);
    });
  }, [applyCachedBillingToSettings]);

  // Post-Effect-4b: Reconcile cached cross-page billing on mount / initial props change (M4-I5-C3)
  useEffect(() => {
    reconcileServerBillingCache(initialBilling);
    pruneStaleWorkspaceBillingEntries(initialWorkspaces);
    applyCachedBillingToSettings();
  }, [initialBilling, initialWorkspaces, applyCachedBillingToSettings]);

  const activeWorkspace =
    workspaces.find((ws) => ws.id === activeWorkspaceId) ?? workspaces[0];

  const activePlanConfig = activeWorkspace
    ? billing.workspace.id === activeWorkspace.id
      ? billing.planConfig
      : activeWorkspace.planLimits
    : billing.planConfig;

  async function handleSwitchWorkspace(
    nextWorkspaceId: string,
  ): Promise<boolean> {
    if (
      nextWorkspaceId === activeWorkspaceIdRef.current ||
      switchingWorkspace ||
      switchingWorkspaceRef.current
    ) {
      return false;
    }

    const switchSeq = ++workspaceSwitchSeqRef.current;
    actionInFlightRef.current = true;
    pendingTabSyncRef.current = false;
    switchingWorkspaceRef.current = true;
    loadAbortRef.current?.abort();
    loadAbortRef.current = null;
    setLoadingWorkspaceData(false);
    setSwitchingWorkspace(true);
    setGlobalError(null);

    const commitsBeforeAction = serverPropsCommitCountRef.current;
    const navIntentBeforeAction = navigationIntentSeqRef.current;

    const flushPendingTabAfterFailedAction = async () => {
      // Wait one macrotask so Next.js 15 finishes clearing ACTION_SERVER_ACTION
      // from actionQueue.pending before replaceState dispatches ACTION_RESTORE.
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
      if (
        switchSeq !== workspaceSwitchSeqRef.current ||
        unmountedRef.current ||
        navigationIntentSeqRef.current !== navIntentBeforeAction
      ) {
        pendingTabSyncRef.current = false;
        return;
      }
      actionInFlightRef.current = false;
      if (pendingTabSyncRef.current && !passwordActionInFlightRef.current) {
        pendingTabSyncRef.current = false;
        replaceSettingsAddressBar(
          activeTabRef.current,
          activeWorkspaceIdRef.current,
        );
      }
    };

    try {
      const result = await setActiveWorkspaceAction(nextWorkspaceId);
      if (
        switchSeq !== workspaceSwitchSeqRef.current ||
        unmountedRef.current ||
        navigationIntentSeqRef.current !== navIntentBeforeAction
      ) {
        pendingTabSyncRef.current = false;
        return false;
      }

      if (!result.ok) {
        setGlobalError(result.error);
        await flushPendingTabAfterFailedAction();
        return false;
      }

      // Wait until Next.js commits the cookie-revalidated RSC Flight response
      // (so HistoryUpdater's useInsertionEffect writes the new cache-matching
      // __PRIVATE_NEXTJS_INTERNALS_TREE into window.history.state) before
      // replaceState dispatches ACTION_RESTORE; prevents cache-miss lazyData
      // suspension on subsequent Browser Back. If a preempting <Link> or
      // popstate discarded the Server Action, serverPropsCommitCountRef never
      // increments (or navigationIntentSeqRef advances), so abort cleanly.
      if (serverPropsCommitCountRef.current === commitsBeforeAction) {
        await new Promise<void>((resolve) => {
          let settled = false;
          const done = () => {
            if (settled) {
              return;
            }
            settled = true;
            clearTimeout(fallbackTimer);
            if (actionCommitResolverRef.current === done) {
              actionCommitResolverRef.current = null;
            }
            resolve();
          };
          const fallbackTimer = setTimeout(done, 350);
          actionCommitResolverRef.current = done;
        });
      }
      if (
        switchSeq !== workspaceSwitchSeqRef.current ||
        unmountedRef.current ||
        navigationIntentSeqRef.current !== navIntentBeforeAction ||
        serverPropsCommitCountRef.current === commitsBeforeAction
      ) {
        pendingTabSyncRef.current = false;
        return false;
      }
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
      if (
        switchSeq !== workspaceSwitchSeqRef.current ||
        unmountedRef.current ||
        navigationIntentSeqRef.current !== navIntentBeforeAction ||
        serverPropsCommitCountRef.current === commitsBeforeAction
      ) {
        pendingTabSyncRef.current = false;
        return false;
      }

      activeWorkspaceIdRef.current = nextWorkspaceId;
      setActiveWorkspaceId(nextWorkspaceId);
      if (syncedDetailsWorkspaceIdRef.current !== nextWorkspaceId) {
        setMembers([]);
        setLoadingWorkspaceData(true);
      }

      actionInFlightRef.current = false;
      if (passwordActionInFlightRef.current) {
        pendingTabSyncRef.current = true;
      } else {
        pendingTabSyncRef.current = false;
        replaceSettingsAddressBar(activeTabRef.current, nextWorkspaceId);
      }

      // Phase 2: actionInFlightRef is now false, so tab clicks during
      // loadWorkspaceDetails sync the address bar immediately.
      await loadWorkspaceDetails(nextWorkspaceId);
      return (
        switchSeq === workspaceSwitchSeqRef.current &&
        !unmountedRef.current &&
        navigationIntentSeqRef.current === navIntentBeforeAction
      );
    } catch {
      if (
        switchSeq !== workspaceSwitchSeqRef.current ||
        unmountedRef.current ||
        navigationIntentSeqRef.current !== navIntentBeforeAction
      ) {
        pendingTabSyncRef.current = false;
        return false;
      }
      setGlobalError("Network error while switching workspaces.");
      await flushPendingTabAfterFailedAction();
      return false;
    } finally {
      if (switchSeq === workspaceSwitchSeqRef.current) {
        actionInFlightRef.current = false;
        switchingWorkspaceRef.current = false;
        if (!unmountedRef.current) {
          setSwitchingWorkspace(false);
        }
      }
    }
  }

  function handleSelectTab(nextTab: SettingsTabId) {
    if (nextTab === activeTabRef.current) {
      return;
    }
    activeTabRef.current = nextTab;
    setActiveTab(nextTab);
    if (actionInFlightRef.current || passwordActionInFlightRef.current) {
      pendingTabSyncRef.current = true;
    } else {
      pendingTabSyncRef.current = false;
      replaceSettingsAddressBar(nextTab, activeWorkspaceIdRef.current);
    }
  }

  function handleTabKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) {
    let nextIdx: number | null = null;
    if (event.key === "ArrowRight") {
      nextIdx = (idx + 1) % SETTINGS_TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIdx = (idx - 1 + SETTINGS_TABS.length) % SETTINGS_TABS.length;
    } else if (event.key === "Home") {
      nextIdx = 0;
    } else if (event.key === "End") {
      nextIdx = SETTINGS_TABS.length - 1;
    }

    if (nextIdx !== null) {
      event.preventDefault();
      const target = SETTINGS_TABS[nextIdx];
      if (target) {
        handleSelectTab(target.id);
        tabRefs.current[nextIdx]?.focus();
      }
    }
  }

  function handleBillingUpdated(nextBilling: BillingSummaryPayload) {
    if (nextBilling.workspace.id === activeWorkspaceIdRef.current) {
      setBilling(nextBilling);
    }
    setWorkspaces((prev) =>
      prev.map((ws) =>
        ws.id === nextBilling.workspace.id
          ? {
              ...ws,
              plan: nextBilling.plan,
              spendingCapCents: nextBilling.spendingCapCents,
              updatedAt: nextBilling.workspace.updatedAt,
              planLimits: nextBilling.planConfig,
            }
          : ws,
      ),
    );
  }

  if (!activeWorkspace) {
    return null;
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/dashboard?workspace=${encodeURIComponent(activeWorkspace.id)}`}
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-aizome underline-offset-4 hover:text-aizome-hover hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Back to Creator Dashboard</span>
        </Link>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink-primary sm:text-3xl">
              Account &amp; Workspace Settings
            </h1>
            <Badge tone="aizome">{activePlanConfig.name} plan</Badge>
            <Badge tone="neutral">{ROLE_LABELS[activeWorkspace.role]}</Badge>
          </div>
          <p className="mt-2 max-w-[65ch] break-words [overflow-wrap:anywhere] text-sm text-ink-secondary">
            Manage profile identity for @{user.handle} and workspace settings
            for {activeWorkspace.name}.
          </p>
        </div>

        {workspaces.length > 1 ? (
          <div className="min-w-0 shrink-0">
            <label htmlFor="settings-workspace-select" className="sr-only">
              Active workspace
            </label>
            <select
              id="settings-workspace-select"
              value={activeWorkspace.id}
              disabled={switchingWorkspace}
              onChange={(event) =>
                void handleSwitchWorkspace(event.target.value)
              }
              className="min-h-11 max-w-[16rem] rounded-md border border-line-strong bg-paper-elevated px-3 py-2 text-sm font-medium text-ink-primary focus:border-aizome focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome disabled:cursor-not-allowed disabled:opacity-60"
            >
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name} ({ROLE_LABELS[ws.role]})
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      {globalError ? (
        <div
          role="alert"
          className="rounded-lg border border-status-danger bg-status-danger-soft px-4 py-3 text-sm font-medium text-status-danger"
        >
          {globalError}
        </div>
      ) : null}

      {/* Horizontal WAI-ARIA Tabs directly on bg-paper-ground (ZERO nested cards!) */}
      <div
        role="tablist"
        aria-label="Settings sections"
        className="flex flex-wrap gap-1 border-b border-line-hairline"
      >
        {SETTINGS_TABS.map((tab, idx) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`settings-tab-${tab.id}`}
              role="tab"
              type="button"
              aria-selected={selected}
              aria-controls={`settings-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => handleSelectTab(tab.id)}
              onKeyDown={(event) => handleTabKeyDown(event, idx)}
              className={[
                "inline-flex min-h-11 items-center border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors duration-150 ease-editorial focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome",
                selected
                  ? "border-vermilion text-ink-primary"
                  : "border-transparent text-ink-secondary hover:text-ink-primary",
              ].join(" ")}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        id={`settings-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`settings-tab-${activeTab}`}
      >
        {activeTab === "profile" ? (
          <ProfileSettingsTab
            user={user}
            switchingWorkspace={switchingWorkspace}
            onUserUpdated={setUser}
            onPasswordActionStateChange={handlePasswordActionStateChange}
          />
        ) : null}

        {activeTab === "workspace" ? (
          <WorkspaceTeamTab
            currentUserId={user.id}
            workspaces={workspaces}
            activeWorkspace={activeWorkspace}
            members={members}
            planConfig={activePlanConfig}
            loadingMembers={loadingWorkspaceData}
            switchingWorkspace={switchingWorkspace}
            onSwitchWorkspace={handleSwitchWorkspace}
            onWorkspaceCreated={handleSwitchWorkspace}
            onReloadMembers={async (targetWsId) => {
              if (targetWsId === activeWorkspaceIdRef.current) {
                await loadWorkspaceDetails(targetWsId);
              }
            }}
            onOpenBillingTab={() => handleSelectTab("billing")}
          />
        ) : null}

        {activeTab === "billing" ? (
          <BillingPlansTab
            billing={billing}
            workspaceName={activeWorkspace.name}
            loadingBilling={billing.workspace.id !== activeWorkspace.id}
            billingLoadFailed={
              billing.workspace.id !== activeWorkspace.id &&
              !loadingWorkspaceData &&
              !switchingWorkspace
            }
            switchingWorkspace={
              switchingWorkspace ||
              loadingWorkspaceData ||
              billing.workspace.id !== activeWorkspace.id
            }
            onBillingUpdated={handleBillingUpdated}
          />
        ) : null}
      </div>
    </div>
  );
}
