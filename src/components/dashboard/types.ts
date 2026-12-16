import type { BillingSummaryPayload } from "@/app/api/billing/service";
import type { ProjectDto } from "@/app/api/projects/_helpers";
import {
  firstSearchParam,
  type SearchParamValue,
} from "@/components/marketing/showcase-types";
import type { BadgeTone } from "@/components/ui/Badge";
import type { ProjectAnalyticsSummary } from "@/lib/analytics/service";
import type { CustomDomainDto } from "@/lib/domains/verifier";
import type { ReleaseSummaryDto } from "@/lib/publishing/engine";
import {
  WORKSPACE_ROLE_RANK,
  type AvatarPalette,
  type DeployLogLevel,
  type PlanConfig,
  type PlanId,
  type Visibility,
  type WorkspaceMemberWithUser,
  type WorkspaceRole,
  type WorkspaceSummary,
} from "@/lib/types";

export interface DashboardProjectItem extends ProjectDto {
  sceneCount: number;
  characterCount: number;
  releaseCount: number;
}

export interface WorkspaceWithCounts extends WorkspaceSummary {
  memberCount: number;
  projectCount: number;
  planLimits: PlanConfig;
}

export interface DashboardInitialData {
  currentUser: {
    id: string;
    email: string;
    displayName: string;
    handle: string;
    bio: string;
    avatarPalette: string;
  };
  workspaces: WorkspaceSummary[];
  activeWorkspace: WorkspaceSummary;
  billing: BillingSummaryPayload;
  projects: DashboardProjectItem[];
  projectCount: number;
  hostBaseDomain: string;
}

export interface DeployLogDto {
  id: string;
  releaseId: string;
  projectId: string;
  level: DeployLogLevel;
  step: string;
  message: string;
  createdAt: string;
}

export interface PublishPanelData {
  project: {
    id: string;
    slug: string;
    title: string;
    status: ProjectDto["status"];
    visibility: Visibility;
    activeReleaseId: string | null;
    liveUrl: string;
    subdomainUrl: string;
    embedUrl: string;
  };
  activeRelease: ReleaseSummaryDto | null;
  releases: ReleaseSummaryDto[];
  logs: DeployLogDto[];
  storage: {
    driver: string;
    usedBytes: number;
    limitBytes: number;
  };
  role: WorkspaceRole;
}

export interface LeadCaptureDto {
  id: string;
  projectId: string;
  email: string;
  note: string;
  createdAt: string;
}

export interface LeadsResponseDto {
  projectId: string;
  slug: string;
  total: number;
  leads: LeadCaptureDto[];
}

export interface DomainsResponseDto {
  domains: CustomDomainDto[];
  plan: PlanId;
  customDomainsEnabled: boolean;
}

export type AnalyticsSummaryDto = ProjectAnalyticsSummary;

export interface ApiErrorInfo {
  message: string;
  code: string | null;
  status: number;
}

export function canEditWorkspace(role: WorkspaceRole): boolean {
  return WORKSPACE_ROLE_RANK[role] >= WORKSPACE_ROLE_RANK.editor;
}

export function canAdminWorkspace(role: WorkspaceRole): boolean {
  return WORKSPACE_ROLE_RANK[role] >= WORKSPACE_ROLE_RANK.admin;
}

export function isOwnerRole(role: WorkspaceRole): boolean {
  return role === "owner";
}

/**
 * Matches DELETE /api/projects/[projectId] exact RBAC rule:
 * requires editor+ AND (admin+ OR authorId === currentUserId).
 */
export function canDeleteProject(
  role: WorkspaceRole,
  authorId: string,
  currentUserId: string,
): boolean {
  if (!canEditWorkspace(role)) {
    return false;
  }
  return canAdminWorkspace(role) || authorId === currentUserId;
}

export const AVATAR_PALETTE_STYLE: Readonly<
  Record<AvatarPalette, { label: string; swatchClass: string }>
> = {
  vermilion: {
    label: "Vermilion",
    swatchClass: "bg-vermilion text-paper-elevated",
  },
  aizome: {
    label: "Aizome",
    swatchClass: "bg-aizome text-paper-elevated",
  },
  jade: {
    label: "Jade",
    swatchClass: "bg-status-success text-paper-elevated",
  },
  amber: {
    label: "Amber",
    swatchClass: "bg-status-warning text-paper-elevated",
  },
  slate: {
    label: "Sumi Slate",
    swatchClass: "bg-ink-primary text-paper-elevated",
  },
};

export const VISIBILITY_BADGE_META: Readonly<
  Record<Visibility, { label: string; tone: BadgeTone }>
> = {
  public: { label: "Public", tone: "aizome" },
  unlisted: { label: "Unlisted", tone: "neutral" },
  private: { label: "Private", tone: "warning" },
  password: { label: "Password", tone: "warning" },
  email_gate: { label: "Email gate", tone: "vermilion" },
};

export const ROLE_LABELS: Readonly<Record<WorkspaceRole, string>> = {
  owner: "Owner",
  admin: "Admin",
  editor: "Editor",
  viewer: "Viewer",
};

export const DASHBOARD_CONTROL_CLASSES = [
  "min-h-11 w-full min-w-0 rounded-md border border-line-strong bg-paper-elevated px-3 py-2.5 text-base text-ink-primary",
  "placeholder:text-ink-muted",
  "focus:border-aizome focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome",
  "disabled:cursor-not-allowed disabled:bg-paper-subtle disabled:opacity-60",
].join(" ");

export async function readApiError(
  res: Response,
  fallback: string,
): Promise<ApiErrorInfo> {
  try {
    const body = (await res.json()) as { error?: unknown; code?: unknown };
    return {
      message:
        typeof body?.error === "string" && body.error.trim().length > 0
          ? body.error
          : fallback,
      code: typeof body?.code === "string" ? body.code : null,
      status: res.status,
    };
  } catch {
    return {
      message: fallback,
      code: null,
      status: res.status,
    };
  }
}

export function formatUtcTimestamp(iso: string | null | undefined): string {
  if (!iso) {
    return "Never";
  }
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) {
    return iso;
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(new Date(ts));
}

export type SettingsTabId = "profile" | "workspace" | "billing";

export type ProjectOperationsTabId = "releases" | "analytics" | "domains";

export function normalizeSettingsTab(raw: SearchParamValue): SettingsTabId {
  const cleaned = firstSearchParam(raw).trim().toLowerCase();
  if (cleaned === "workspace" || cleaned === "team") {
    return "workspace";
  }
  if (cleaned === "billing" || cleaned === "plans") {
    return "billing";
  }
  return "profile";
}

export function buildSettingsSearchParams(
  tab: SettingsTabId,
  workspaceId: string,
): string {
  return new URLSearchParams({
    tab,
    workspace: workspaceId,
  }).toString();
}

export function buildSettingsUrl(
  tab: SettingsTabId,
  workspaceId: string,
): string {
  return `/settings?${buildSettingsSearchParams(tab, workspaceId)}`;
}

export interface ResolvedSettingsUrlWorkspace {
  workspaceId: string;
  status: "none" | "known" | "unknown";
  requestedWorkspaceId: string | null;
}

/**
 * Classifies the URL `?workspace=` query parameter against the currently loaded
 * workspace list:
 * - `"none"`: absent or whitespace-only -> keep fallback (server/cookie workspace)
 * - `"known"`: matches a workspace in `workspaces` -> reconcile immediately
 * - `"unknown"`: non-empty ID not yet in `workspaces` -> probe GET /api/workspaces
 *   first so newly created workspaces reconcile on Browser Back while bogus IDs
 *   never trigger 403/404 errors.
 */
export function resolveSettingsWorkspaceFromUrl(
  rawUrlWorkspaceId: string | null | undefined,
  workspaces: ReadonlyArray<{ id: string }>,
  fallbackWorkspaceId: string,
): ResolvedSettingsUrlWorkspace {
  const requested = rawUrlWorkspaceId?.trim() || null;
  if (!requested) {
    return {
      workspaceId: fallbackWorkspaceId,
      status: "none",
      requestedWorkspaceId: null,
    };
  }
  const matched = workspaces.find((ws) => ws.id === requested);
  if (matched) {
    return {
      workspaceId: matched.id,
      status: "known",
      requestedWorkspaceId: requested,
    };
  }
  return {
    workspaceId: fallbackWorkspaceId,
    status: "unknown",
    requestedWorkspaceId: requested,
  };
}

export function normalizeProjectOperationsTab(
  raw: SearchParamValue,
): ProjectOperationsTabId {
  const cleaned = firstSearchParam(raw).trim().toLowerCase();
  if (cleaned === "analytics" || cleaned === "leads") {
    return "analytics";
  }
  if (cleaned === "domains") {
    return "domains";
  }
  return "releases";
}

const PAID_ONLY_VISIBILITIES: ReadonlySet<Visibility> = new Set<Visibility>([
  "private",
  "password",
  "email_gate",
]);

/**
 * Reconciles a visibility selection against the active workspace plan's
 * privateVisibility capability. Falls back to `"public"` whenever a paid-only
 * visibility is selected on a plan that does not permit it.
 */
export function reconcileVisibilityForPlan(
  visibility: Visibility,
  allowPrivateVisibility: boolean,
): Visibility {
  if (!allowPrivateVisibility && PAID_ONLY_VISIBILITIES.has(visibility)) {
    return "public";
  }
  return visibility;
}

export interface DashboardProjectFilters {
  search: string;
  format: string;
  status: string;
}

export const DEFAULT_PROJECT_FILTERS: Readonly<DashboardProjectFilters> = {
  search: "",
  format: "all",
  status: "all",
};

/**
 * Compares two dashboard filter states using the same trimmed search semantics
 * serialized to GET /api/projects query parameters.
 */
export function areProjectFiltersEqual(
  a: DashboardProjectFilters,
  b: DashboardProjectFilters,
): boolean {
  return (
    a.search.trim() === b.search.trim() &&
    a.format === b.format &&
    a.status === b.status
  );
}

export interface BuildProjectQuickEditPayloadInput {
  title: string;
  tagline: string;
  visibility: Visibility;
  currentVisibility: Visibility;
  accessPassword: string;
}

export interface ProjectQuickEditPayload {
  title: string;
  tagline: string;
  visibility?: Visibility;
  accessPassword?: string;
}

/**
 * Builds the PATCH /api/projects/[projectId] body for inline Quick Edit.
 * Omits `visibility` unless the user explicitly changed it or entered a new
 * access password, so editing title/tagline on an existing private showcase
 * after a workspace downgrade to Free succeeds cleanly.
 */
export function buildProjectQuickEditPayload(
  input: BuildProjectQuickEditPayloadInput,
): ProjectQuickEditPayload {
  const payload: ProjectQuickEditPayload = {
    title: input.title.trim(),
    tagline: input.tagline.trim(),
  };

  const hasNewPassword =
    input.visibility === "password" && input.accessPassword.trim().length > 0;

  if (input.visibility !== input.currentVisibility || hasNewPassword) {
    payload.visibility = input.visibility;
  }

  if (hasNewPassword) {
    payload.accessPassword = input.accessPassword;
  }

  return payload;
}

export interface DashboardInFlightProjectRequest {
  workspaceId: string;
  filters: DashboardProjectFilters;
}

/**
 * Merges incoming server-provided workspaces with any previously discovered
 * workspace matching `preserveWorkspaceId`, preventing stale cached history
 * payloads on Browser Back/Forward from dropping newly created workspaces.
 */
export function mergeWorkspaceSummaries(
  incoming: readonly WorkspaceSummary[],
  previous: readonly WorkspaceSummary[],
  preserveWorkspaceId: string,
): WorkspaceSummary[] {
  const trimmedId = preserveWorkspaceId.trim();
  if (!trimmedId || incoming.some((ws) => ws.id === trimmedId)) {
    return [...incoming];
  }
  const preserved = previous.find((ws) => ws.id === trimmedId);
  return preserved ? [...incoming, preserved] : [...incoming];
}

/**
 * Returns true when an incoming `initialData` prop's active workspace conflicts
 * with an explicit `?workspace=` URL parameter matching another known workspace.
 * On any fresh `/dashboard?workspace=<KNOWN_ID>` server render, DashboardPage
 * resolves `activeWorkspace.id === <KNOWN_ID>`, so a mismatch proves `initialData`
 * came from a stale cached history.state tree after `window.history.replaceState`.
 */
export function isStaleInitialWorkspaceForUrl(
  initialWorkspaceId: string,
  urlWorkspaceId: string,
  workspaces: readonly WorkspaceSummary[],
): boolean {
  const trimmedUrlId = urlWorkspaceId.trim();
  return (
    trimmedUrlId.length > 0 &&
    trimmedUrlId !== initialWorkspaceId &&
    workspaces.some((ws) => ws.id === trimmedUrlId)
  );
}

/**
 * Resolves the initial Dashboard active workspace synchronously from the URL
 * `?workspace=` parameter against `workspaces`, falling back to
 * `fallbackWorkspace` when absent, matching `fallbackWorkspace.id`, or unknown.
 * Returning `fallbackWorkspace` directly on ID match preserves exact object
 * identity on fresh SSR while enabling Frame-1 workspace resolution on stale
 * Browser Back cache hits.
 */
export function resolveDashboardWorkspaceFromUrl(
  rawUrlWorkspaceId: string | null | undefined,
  workspaces: readonly WorkspaceSummary[],
  fallbackWorkspace: WorkspaceSummary,
): WorkspaceSummary {
  const requested = rawUrlWorkspaceId?.trim() ?? "";
  if (!requested || requested === fallbackWorkspace.id) {
    return fallbackWorkspace;
  }
  return workspaces.find((ws) => ws.id === requested) ?? fallbackWorkspace;
}

/**
 * Returns true when an active in-flight GET /api/projects request already
 * matches the target workspace and trimmed filter tuple, preventing programmatic
 * filter resets during URL reconciliation from aborting and duplicating it.
 */
export function isProjectFetchSatisfiedByInFlight(
  inFlight: DashboardInFlightProjectRequest | null,
  workspaceId: string,
  filters: DashboardProjectFilters,
): boolean {
  return (
    inFlight !== null &&
    inFlight.workspaceId === workspaceId &&
    areProjectFiltersEqual(inFlight.filters, filters)
  );
}

export interface NavigationAnchorInput {
  hrefAttr: string | null;
  targetAttr: string | null;
  hasDownload: boolean;
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/**
 * Returns true when an anchor click represents an unmodified primary-button
 * same-origin navigation (excluding same-page hash jumps, downloads, and
 * non-`_self` targets) that may preempt an in-flight Next.js Server Action.
 */
export function isSameOriginNavigationClick(
  input: NavigationAnchorInput,
  currentHref: string,
): boolean {
  if (
    input.button !== 0 ||
    input.metaKey ||
    input.ctrlKey ||
    input.shiftKey ||
    input.altKey ||
    input.hasDownload
  ) {
    return false;
  }

  const target = (input.targetAttr ?? "").trim();
  if (target && target !== "_self") {
    return false;
  }

  const rawHref = (input.hrefAttr ?? "").trim();
  if (!rawHref || rawHref.startsWith("#")) {
    return false;
  }

  try {
    const currentUrl = new URL(currentHref);
    const nextUrl = new URL(rawHref, currentUrl);
    if (nextUrl.protocol !== "http:" && nextUrl.protocol !== "https:") {
      return false;
    }
    if (nextUrl.origin !== currentUrl.origin) {
      return false;
    }
    if (
      nextUrl.pathname === currentUrl.pathname &&
      nextUrl.search === currentUrl.search &&
      nextUrl.hash !== currentUrl.hash
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns true when two URLs share identical origin, pathname, and search
 * query and differ only in their fragment hash (e.g., clicking a skip link
 * like `<a href="#main-content">`). Used so hash-only `popstate` events never
 * cancel an in-flight Server Action workspace switch.
 */
export function isHashOnlyUrlChange(
  prevHref: string,
  nextHref: string,
): boolean {
  try {
    const prevUrl = new URL(prevHref);
    const nextUrl = new URL(nextHref);
    return (
      prevUrl.origin === nextUrl.origin &&
      prevUrl.pathname === nextUrl.pathname &&
      prevUrl.search === nextUrl.search &&
      prevUrl.hash !== nextUrl.hash
    );
  } catch {
    return false;
  }
}

export { firstSearchParam, type SearchParamValue };
export type { WorkspaceMemberWithUser };
