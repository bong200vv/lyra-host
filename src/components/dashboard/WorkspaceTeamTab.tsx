"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Plus, Trash2, UserPlus } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import type {
  PlanConfig,
  WorkspaceMemberWithUser,
  WorkspaceRole,
} from "@/lib/types";
import {
  DASHBOARD_CONTROL_CLASSES,
  ROLE_LABELS,
  canAdminWorkspace,
  isOwnerRole,
  readApiError,
  type WorkspaceWithCounts,
} from "./types";

export interface WorkspaceTeamTabProps {
  currentUserId: string;
  workspaces: WorkspaceWithCounts[];
  activeWorkspace: WorkspaceWithCounts;
  members: WorkspaceMemberWithUser[];
  planConfig: PlanConfig;
  loadingMembers: boolean;
  switchingWorkspace?: boolean;
  onSwitchWorkspace: (workspaceId: string) => Promise<boolean | void>;
  onWorkspaceCreated: (workspaceId: string) => Promise<boolean | void>;
  onReloadMembers: (workspaceId: string) => Promise<void>;
  onOpenBillingTab: () => void;
}

export function WorkspaceTeamTab({
  currentUserId,
  workspaces,
  activeWorkspace,
  members,
  planConfig,
  loadingMembers,
  switchingWorkspace = false,
  onSwitchWorkspace,
  onWorkspaceCreated,
  onReloadMembers,
  onOpenBillingTab,
}: WorkspaceTeamTabProps) {
  const activeWorkspaceIdRef = useRef(activeWorkspace.id);
  const unmountedRef = useRef(false);

  const [wsName, setWsName] = useState("");
  const [wsSlug, setWsSlug] = useState("");
  const [creatingWs, setCreatingWs] = useState(false);
  const [wsStatus, setWsStatus] = useState<string | null>(null);
  const [wsError, setWsError] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"viewer" | "editor" | "admin">(
    "editor",
  );
  const [inviting, setInviting] = useState(false);
  const [teamStatus, setTeamStatus] = useState<string | null>(null);
  const [teamError, setTeamError] = useState<string | null>(null);
  const [updatingMemberId, setUpdatingMemberId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingMemberId, setRemovingMemberId] = useState<string | null>(null);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  useEffect(() => {
    activeWorkspaceIdRef.current = activeWorkspace.id;
    setConfirmRemoveId(null);
    setTeamStatus(null);
    setTeamError(null);
    setInviteEmail("");
  }, [activeWorkspace.id]);

  const actorRole = activeWorkspace.role;
  const canAdmin = canAdminWorkspace(actorRole);
  const isOwner = isOwnerRole(actorRole);
  const seatsReached = members.length >= planConfig.maxTeamMembers;
  const ownerCount = members.filter((m) => m.role === "owner").length;

  async function handleCreateWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creatingWs || switchingWorkspace) {
      return;
    }

    const trimmedName = wsName.trim();
    if (trimmedName.length < 2) {
      setWsError("Workspace name must be at least 2 characters.");
      return;
    }

    setCreatingWs(true);
    setWsStatus(null);
    setWsError(null);

    try {
      const payload: Record<string, string> = { name: trimmedName };
      if (wsSlug.trim()) {
        payload.slug = wsSlug.trim().toLowerCase();
      }

      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (unmountedRef.current) {
        return;
      }

      if (!res.ok) {
        const err = await readApiError(res, "Unable to create workspace.");
        if (!unmountedRef.current) {
          setWsError(err.message);
        }
        return;
      }

      const data = (await res.json()) as {
        workspace: { id: string; name: string };
      };
      if (unmountedRef.current) {
        return;
      }
      setWsName("");
      setWsSlug("");
      const switched = await onWorkspaceCreated(data.workspace.id);
      if (!unmountedRef.current) {
        setWsStatus(
          switched === false
            ? `Created workspace "${data.workspace.name}".`
            : `Created workspace "${data.workspace.name}" and switched to it.`,
        );
      }
    } catch {
      if (!unmountedRef.current) {
        setWsError("Network error while creating workspace.");
      }
    } finally {
      if (!unmountedRef.current) {
        setCreatingWs(false);
      }
    }
  }

  async function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !canAdmin ||
      inviting ||
      seatsReached ||
      loadingMembers ||
      switchingWorkspace
    ) {
      return;
    }

    const email = inviteEmail.trim().toLowerCase();
    if (!email) {
      setTeamError("Enter a teammate email address.");
      return;
    }

    const targetWorkspaceId = activeWorkspace.id;
    const targetWorkspaceName = activeWorkspace.name;
    const targetRole = inviteRole;
    setInviting(true);
    setTeamStatus(null);
    setTeamError(null);

    try {
      const res = await fetch(
        `/api/workspaces/${encodeURIComponent(targetWorkspaceId)}/members`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email,
            role: targetRole,
          }),
        },
      );
      if (unmountedRef.current) {
        return;
      }

      if (!res.ok) {
        const err = await readApiError(res, "Unable to invite teammate.");
        if (
          !unmountedRef.current &&
          targetWorkspaceId === activeWorkspaceIdRef.current
        ) {
          setTeamError(err.message);
        }
        return;
      }

      if (targetWorkspaceId === activeWorkspaceIdRef.current) {
        setInviteEmail("");
        setTeamStatus(
          `Added ${email} to ${targetWorkspaceName} as ${ROLE_LABELS[targetRole]}.`,
        );
        await onReloadMembers(targetWorkspaceId);
      }
    } catch {
      if (
        !unmountedRef.current &&
        targetWorkspaceId === activeWorkspaceIdRef.current
      ) {
        setTeamError("Network error while inviting teammate.");
      }
    } finally {
      if (!unmountedRef.current) {
        setInviting(false);
      }
    }
  }

  async function handleRoleChange(
    member: WorkspaceMemberWithUser,
    nextRole: WorkspaceRole,
  ) {
    if (nextRole === member.role || updatingMemberId || switchingWorkspace) {
      return;
    }

    const targetWorkspaceId = activeWorkspace.id;
    setUpdatingMemberId(member.id);
    setTeamStatus(null);
    setTeamError(null);

    try {
      const res = await fetch(
        `/api/workspaces/${encodeURIComponent(targetWorkspaceId)}/members/${encodeURIComponent(member.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: nextRole }),
        },
      );
      if (unmountedRef.current) {
        return;
      }

      if (!res.ok) {
        const err = await readApiError(res, "Unable to update member role.");
        if (
          !unmountedRef.current &&
          targetWorkspaceId === activeWorkspaceIdRef.current
        ) {
          setTeamError(err.message);
        }
        return;
      }

      if (targetWorkspaceId === activeWorkspaceIdRef.current) {
        setTeamStatus(
          `Updated ${member.user?.displayName ?? member.invitedEmail ?? "member"} to ${ROLE_LABELS[nextRole]}.`,
        );
        await onReloadMembers(targetWorkspaceId);
      }
    } catch {
      if (
        !unmountedRef.current &&
        targetWorkspaceId === activeWorkspaceIdRef.current
      ) {
        setTeamError("Network error while updating member role.");
      }
    } finally {
      if (!unmountedRef.current) {
        setUpdatingMemberId(null);
      }
    }
  }

  async function handleRemoveMember(member: WorkspaceMemberWithUser) {
    if (removingMemberId || switchingWorkspace) {
      return;
    }

    const targetWorkspaceId = activeWorkspace.id;
    const targetWorkspaceName = activeWorkspace.name;
    setRemovingMemberId(member.id);
    setTeamStatus(null);
    setTeamError(null);

    try {
      const res = await fetch(
        `/api/workspaces/${encodeURIComponent(targetWorkspaceId)}/members/${encodeURIComponent(member.id)}`,
        {
          method: "DELETE",
        },
      );
      if (unmountedRef.current) {
        return;
      }

      if (!res.ok) {
        const err = await readApiError(res, "Unable to remove member.");
        if (
          !unmountedRef.current &&
          targetWorkspaceId === activeWorkspaceIdRef.current
        ) {
          setTeamError(err.message);
        }
        return;
      }

      if (targetWorkspaceId === activeWorkspaceIdRef.current) {
        setConfirmRemoveId(null);
        setTeamStatus(
          `Removed ${member.user?.displayName ?? member.invitedEmail ?? "member"} from ${targetWorkspaceName}.`,
        );
        await onReloadMembers(targetWorkspaceId);
      }
    } catch {
      if (
        !unmountedRef.current &&
        targetWorkspaceId === activeWorkspaceIdRef.current
      ) {
        setTeamError("Network error while removing member.");
      }
    } finally {
      if (!unmountedRef.current) {
        setRemovingMemberId(null);
      }
    }
  }

  function canModifyMemberRow(member: WorkspaceMemberWithUser): boolean {
    if (!canAdmin) {
      return false;
    }
    if (isOwner) {
      if (member.role === "owner" && ownerCount <= 1) {
        return false;
      }
      return true;
    }
    return member.role === "viewer" || member.role === "editor";
  }

  return (
    <div className="space-y-8">
      {/* Workspaces List & Create Workspace */}
      <section className="rounded-lg border border-line-hairline bg-paper-elevated p-5 sm:p-6">
        <h2 className="font-display text-lg font-bold text-ink-primary">
          Your workspaces
        </h2>
        <p className="mt-2 max-w-[65ch] text-sm text-ink-secondary">
          Switch between personal and studio workspaces or create a new team
          workspace. Switching syncs your active workspace across Dashboard,
          Studio, and Settings.
        </p>

        {wsStatus ? (
          <div
            role="status"
            className="mt-4 border-y border-status-success/40 py-3 text-sm font-medium text-status-success"
          >
            {wsStatus}
          </div>
        ) : null}

        {wsError ? (
          <div
            role="alert"
            className="mt-4 border-y border-status-danger/40 py-3 text-sm font-medium text-status-danger"
          >
            {wsError}
          </div>
        ) : null}

        <ul className="mt-5 divide-y divide-line-hairline border-y border-line-hairline">
          {workspaces.map((ws) => {
            const isActive = ws.id === activeWorkspace.id;
            return (
              <li
                key={ws.id}
                className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 break-words [overflow-wrap:anywhere] font-display text-base font-semibold text-ink-primary">
                      {ws.name}
                    </span>
                    <Badge tone="aizome">{ws.planLimits.name}</Badge>
                    <Badge tone="neutral">{ROLE_LABELS[ws.role]}</Badge>
                    {isActive ? <Badge tone="success">Active</Badge> : null}
                  </div>
                  <p className="break-all font-mono text-xs tabular-nums text-ink-secondary">
                    {ws.slug} · {ws.projectCount}{" "}
                    {ws.projectCount === 1 ? "showcase" : "showcases"} ·{" "}
                    {ws.memberCount}{" "}
                    {ws.memberCount === 1 ? "member" : "members"}
                  </p>
                </div>

                <div className="shrink-0">
                  {isActive ? (
                    <Button variant="secondary" size="sm" disabled>
                      Current workspace
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={switchingWorkspace}
                      onClick={() => void onSwitchWorkspace(ws.id)}
                    >
                      Switch
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        <form onSubmit={handleCreateWorkspace} className="mt-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-ink-primary">
            Create new workspace
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Workspace name"
              required
              minLength={2}
              maxLength={60}
              disabled={creatingWs || switchingWorkspace}
              value={wsName}
              onChange={(event) => setWsName(event.target.value)}
              placeholder="Example: Aoi Animation Collective"
            />
            <Input
              label="Workspace slug (optional)"
              maxLength={48}
              disabled={creatingWs || switchingWorkspace}
              value={wsSlug}
              onChange={(event) => setWsSlug(event.target.value)}
              placeholder="aoi-collective"
            />
          </div>
          <Button
            type="submit"
            variant="secondary"
            size="sm"
            disabled={switchingWorkspace}
            loading={creatingWs}
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            Create workspace
          </Button>
        </form>
      </section>

      {/* Team Members & RBAC Sheet */}
      <section className="rounded-lg border border-line-hairline bg-paper-elevated p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-ink-primary">
            Workspace members
          </h2>
          <span className="text-xs font-semibold tabular-nums text-ink-secondary">
            {loadingMembers
              ? "Syncing seats..."
              : `${members.length} / ${planConfig.maxTeamMembers} ${planConfig.maxTeamMembers === 1 ? "seat" : "seats"} used`}
          </span>
        </div>

        <p className="mt-2 max-w-[65ch] text-sm text-ink-secondary">
          Manage Owner, Admin, Editor, and Viewer roles for{" "}
          <strong className="font-semibold text-ink-primary">
            {activeWorkspace.name}
          </strong>
          . Existing Lyra accounts join immediately; new emails activate
          automatically upon signup.
        </p>

        {!loadingMembers && !switchingWorkspace && seatsReached ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-y border-status-warning/40 py-3 text-sm font-medium text-status-warning">
            <p className="min-w-0 break-words [overflow-wrap:anywhere]">
              Your {planConfig.name} plan includes {planConfig.maxTeamMembers}{" "}
              workspace {planConfig.maxTeamMembers === 1 ? "seat" : "seats"}.
              Upgrade to Creator (3 seats), Studio (10 seats), or Team (50
              seats) to invite more teammates.
            </p>
            <button
              type="button"
              onClick={onOpenBillingTab}
              className="shrink-0 font-semibold text-status-warning underline underline-offset-4"
            >
              View upgrade plans
            </button>
          </div>
        ) : null}

        {teamStatus ? (
          <div
            role="status"
            className="mt-4 border-y border-status-success/40 py-3 text-sm font-medium text-status-success"
          >
            {teamStatus}
          </div>
        ) : null}

        {teamError ? (
          <div
            role="alert"
            className="mt-4 border-y border-status-danger/40 py-3 text-sm font-medium text-status-danger"
          >
            {teamError}
          </div>
        ) : null}

        {canAdmin ? (
          <form
            onSubmit={handleInvite}
            className="mt-5 grid grid-cols-1 gap-3 border-b border-line-hairline pb-5 sm:grid-cols-12 sm:items-end"
          >
            <div className="min-w-0 sm:col-span-6">
              <Input
                label="Teammate email"
                type="email"
                required
                disabled={
                  seatsReached ||
                  inviting ||
                  loadingMembers ||
                  switchingWorkspace
                }
                value={inviteEmail}
                onChange={(event) => setInviteEmail(event.target.value)}
                placeholder="director@studio.example"
              />
            </div>
            <div className="min-w-0 sm:col-span-3">
              <label
                htmlFor="settings-invite-role"
                className="mb-1.5 block text-sm font-semibold text-ink-primary"
              >
                Role
              </label>
              <select
                id="settings-invite-role"
                disabled={
                  seatsReached ||
                  inviting ||
                  loadingMembers ||
                  switchingWorkspace
                }
                value={inviteRole}
                onChange={(event) =>
                  setInviteRole(
                    event.target.value as "viewer" | "editor" | "admin",
                  )
                }
                className={DASHBOARD_CONTROL_CLASSES}
              >
                <option value="viewer">Viewer</option>
                <option value="editor">Editor</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <Button
                type="submit"
                variant="primary"
                size="md"
                fullWidth
                disabled={seatsReached || loadingMembers || switchingWorkspace}
                loading={inviting}
              >
                <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                Send invite
              </Button>
            </div>
          </form>
        ) : (
          <p className="mt-4 text-xs font-medium text-ink-secondary">
            Only workspace Admins and Owners can invite members or modify team
            roles.
          </p>
        )}

        {loadingMembers ? (
          <p role="status" className="mt-5 text-sm text-ink-secondary">
            Loading team roster...
          </p>
        ) : (
          <div className="mt-5 max-w-full overflow-x-auto">
            <table className="w-full min-w-[540px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line-hairline bg-paper-subtle">
                  <th
                    scope="col"
                    className="px-3 py-2.5 text-xs font-semibold text-ink-primary"
                  >
                    Member
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2.5 text-xs font-semibold text-ink-primary"
                  >
                    Status
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2.5 text-xs font-semibold text-ink-primary"
                  >
                    Role
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2.5 text-right text-xs font-semibold text-ink-primary"
                  >
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-hairline">
                {members.map((member) => {
                  const canModify = canModifyMemberRow(member);
                  const isLastOwner = member.role === "owner" && ownerCount <= 1;
                  const isSelf = member.userId === currentUserId;
                  const roleOptions: WorkspaceRole[] = isOwner
                    ? member.status === "invited"
                      ? ["viewer", "editor", "admin"]
                      : ["viewer", "editor", "admin", "owner"]
                    : ["viewer", "editor", "admin"];

                  return (
                    <tr key={member.id}>
                      <td className="px-3 py-3">
                        <p className="min-w-0 break-words [overflow-wrap:anywhere] font-semibold text-ink-primary">
                          {member.user?.displayName ?? "Pending signup"}
                          {isSelf ? " (you)" : ""}
                        </p>
                        <p className="min-w-0 break-all font-mono text-xs text-ink-secondary">
                          {member.user
                            ? `@${member.user.handle} · ${member.user.email}`
                            : member.invitedEmail}
                        </p>
                      </td>

                      <td className="px-3 py-3">
                        <Badge
                          tone={
                            member.status === "active" ? "success" : "warning"
                          }
                        >
                          {member.status === "active" ? "Active" : "Invited"}
                        </Badge>
                      </td>

                      <td className="px-3 py-3">
                        {canModify ? (
                          <div>
                            <label
                              htmlFor={`member-role-${member.id}`}
                              className="sr-only"
                            >
                              Role for{" "}
                              {member.user?.displayName ?? member.invitedEmail}
                            </label>
                            <select
                              id={`member-role-${member.id}`}
                              value={member.role}
                              disabled={
                                updatingMemberId === member.id ||
                                switchingWorkspace
                              }
                              onChange={(event) =>
                                void handleRoleChange(
                                  member,
                                  event.target.value as WorkspaceRole,
                                )
                              }
                              className="min-h-10 rounded-md border border-line-strong bg-paper-elevated px-2.5 py-1.5 text-sm text-ink-primary focus:border-aizome focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {roleOptions.map((r) => (
                                <option key={r} value={r}>
                                  {ROLE_LABELS[r]}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <Badge tone="neutral">
                              {ROLE_LABELS[member.role]}
                            </Badge>
                            {isLastOwner ? (
                              <p className="text-xs text-ink-secondary">
                                Promote another owner first
                              </p>
                            ) : null}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-3 text-right">
                        {canModify ? (
                          confirmRemoveId === member.id ? (
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <Button
                                variant="danger"
                                size="sm"
                                disabled={switchingWorkspace}
                                loading={removingMemberId === member.id}
                                onClick={() => void handleRemoveMember(member)}
                              >
                                Confirm remove
                              </Button>
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={
                                  removingMemberId === member.id ||
                                  switchingWorkspace
                                }
                                onClick={() => setConfirmRemoveId(null)}
                              >
                                Cancel
                              </Button>
                            </div>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={switchingWorkspace}
                              onClick={() => setConfirmRemoveId(member.id)}
                            >
                              <Trash2
                                className="h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              Remove
                            </Button>
                          )
                        ) : (
                          <span className="text-xs text-ink-secondary">
                            Protected
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
