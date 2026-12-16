"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
  ROLE_LABELS,
  readApiError,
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
  const router = useRouter();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const syncedInitialWorkspaceIdRef = useRef(initialActiveWorkspaceId);
  const activeWorkspaceIdRef = useRef(initialActiveWorkspaceId);
  const activeTabRef = useRef<SettingsTabId>(initialTab);
  const switchingWorkspaceRef = useRef(false);
  const workspaceSwitchSeqRef = useRef(0);
  const loadAbortRef = useRef<AbortController | null>(null);
  const unmountedRef = useRef(false);

  const [user, setUser] = useState<PublicUser>(initialUser);
  const [workspaces, setWorkspaces] =
    useState<WorkspaceWithCounts[]>(initialWorkspaces);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState(
    initialActiveWorkspaceId,
  );
  const [members, setMembers] =
    useState<WorkspaceMemberWithUser[]>(initialMembers);
  const [billing, setBilling] =
    useState<BillingSummaryPayload>(initialBilling);
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);
  const [loadingWorkspaceData, setLoadingWorkspaceData] = useState(false);
  const [switchingWorkspace, setSwitchingWorkspace] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  activeWorkspaceIdRef.current = activeWorkspaceId;
  activeTabRef.current = activeTab;

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      loadAbortRef.current?.abort();
      loadAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    activeTabRef.current = initialTab;
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (initialActiveWorkspaceId === syncedInitialWorkspaceIdRef.current) {
      return;
    }
    syncedInitialWorkspaceIdRef.current = initialActiveWorkspaceId;
    if (initialActiveWorkspaceId !== activeWorkspaceIdRef.current) {
      workspaceSwitchSeqRef.current += 1;
      switchingWorkspaceRef.current = false;
      setSwitchingWorkspace(false);
      loadAbortRef.current?.abort();
      loadAbortRef.current = null;
      setLoadingWorkspaceData(false);
      activeWorkspaceIdRef.current = initialActiveWorkspaceId;
      setActiveWorkspaceId(initialActiveWorkspaceId);
      setWorkspaces(initialWorkspaces);
      setMembers(initialMembers);
      setBilling(initialBilling);
    }
  }, [
    initialActiveWorkspaceId,
    initialWorkspaces,
    initialMembers,
    initialBilling,
  ]);

  const activeWorkspace =
    workspaces.find((ws) => ws.id === activeWorkspaceId) ?? workspaces[0];

  const activePlanConfig = activeWorkspace
    ? billing.workspace.id === activeWorkspace.id
      ? billing.planConfig
      : activeWorkspace.planLimits
    : billing.planConfig;

  const syncUrl = useCallback(
    (tab: SettingsTabId, workspaceId: string) => {
      router.replace(
        `/settings?tab=${encodeURIComponent(tab)}&workspace=${encodeURIComponent(workspaceId)}`,
        { scroll: false },
      );
    },
    [router],
  );

  const replaceSettingsAddressBar = useCallback(
    (tab: SettingsTabId, workspaceId: string) => {
      if (
        typeof window === "undefined" ||
        window.location.pathname !== "/settings"
      ) {
        return;
      }
      window.history.replaceState(
        null,
        "",
        `/settings?tab=${encodeURIComponent(tab)}&workspace=${encodeURIComponent(workspaceId)}`,
      );
    },
    [],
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
        setWorkspaces(wsData.workspaces);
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
        setBilling(billData);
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
        setLoadingWorkspaceData(false);
      }
    }
  }, []);

  async function handleSwitchWorkspace(nextWorkspaceId: string) {
    if (
      nextWorkspaceId === activeWorkspaceIdRef.current ||
      switchingWorkspace ||
      switchingWorkspaceRef.current
    ) {
      return;
    }

    const switchSeq = ++workspaceSwitchSeqRef.current;
    switchingWorkspaceRef.current = true;
    loadAbortRef.current?.abort();
    loadAbortRef.current = null;
    setLoadingWorkspaceData(false);
    setSwitchingWorkspace(true);
    setGlobalError(null);

    try {
      const result = await setActiveWorkspaceAction(nextWorkspaceId);
      if (switchSeq !== workspaceSwitchSeqRef.current || unmountedRef.current) {
        return;
      }

      if (!result.ok) {
        setGlobalError(result.error);
        return;
      }

      activeWorkspaceIdRef.current = nextWorkspaceId;
      setActiveWorkspaceId(nextWorkspaceId);

      // Yield a macrotask so Next.js 15 finishes clearing ACTION_SERVER_ACTION
      // from actionQueue.pending before replaceState(null, ...) runs
      // synchronous ACTION_RESTORE to update canonicalUrl with zero RSC fetch.
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
      if (switchSeq !== workspaceSwitchSeqRef.current || unmountedRef.current) {
        return;
      }
      replaceSettingsAddressBar(activeTabRef.current, nextWorkspaceId);

      await loadWorkspaceDetails(nextWorkspaceId);
    } catch {
      if (switchSeq !== workspaceSwitchSeqRef.current || unmountedRef.current) {
        return;
      }
      setGlobalError("Network error while switching workspaces.");
    } finally {
      if (switchSeq === workspaceSwitchSeqRef.current) {
        switchingWorkspaceRef.current = false;
        setSwitchingWorkspace(false);
      }
    }
  }

  function handleSelectTab(nextTab: SettingsTabId) {
    activeTabRef.current = nextTab;
    setActiveTab(nextTab);
    if (!switchingWorkspaceRef.current) {
      syncUrl(nextTab, activeWorkspaceIdRef.current);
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
    setBilling(nextBilling);
    setWorkspaces((prev) =>
      prev.map((ws) =>
        ws.id === nextBilling.workspace.id
          ? {
              ...ws,
              plan: nextBilling.plan,
              spendingCapCents: nextBilling.spendingCapCents,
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
          <ProfileSettingsTab user={user} onUserUpdated={setUser} />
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
            onReloadMembers={loadWorkspaceDetails}
            onOpenBillingTab={() => handleSelectTab("billing")}
          />
        ) : null}

        {activeTab === "billing" ? (
          <BillingPlansTab
            billing={billing}
            onBillingUpdated={handleBillingUpdated}
          />
        ) : null}
      </div>
    </div>
  );
}
