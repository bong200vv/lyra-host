import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as loginPOST } from "@/app/api/auth/login/route";
import { GET as meGET, PATCH as mePATCH } from "@/app/api/auth/me/route";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { PATCH as billingPATCH } from "@/app/api/billing/route";
import {
  DELETE as deleteProjectDELETE,
  PATCH as patchProjectPATCH,
} from "@/app/api/projects/[projectId]/route";
import {
  GET as listProjectsGET,
  POST as createProjectPOST,
} from "@/app/api/projects/route";
import {
  GET as membersGET,
  POST as membersPOST,
} from "@/app/api/workspaces/[id]/members/route";
import {
  DELETE as memberDELETE,
  PATCH as memberPATCH,
} from "@/app/api/workspaces/[id]/members/[memberId]/route";
import { POST as createWorkspacePOST } from "@/app/api/workspaces/route";
import {
  DEFAULT_PROJECT_FILTERS,
  areProjectFiltersEqual,
  buildProjectQuickEditPayload,
  buildSettingsSearchParams,
  buildSettingsUrl,
  canAdminWorkspace,
  canDeleteProject,
  canEditWorkspace,
  firstSearchParam,
  isProjectFetchSatisfiedByInFlight,
  isStaleInitialWorkspaceForUrl,
  mergeWorkspaceSummaries,
  normalizeProjectOperationsTab,
  normalizeSettingsTab,
  reconcileVisibilityForPlan,
  resolveSettingsWorkspaceFromUrl,
} from "@/components/dashboard/types";
import type { WorkspaceSummary } from "@/lib/types";
import { getDb } from "@/db";
import { sessions } from "@/db/schema";
import {
  createIsolatedTestDb,
  extractCookieHeader,
  makeJsonRequest,
  type IsolatedTestDb,
} from "./helpers/test-db";

const mockedCookieMap = new Map<string, string>();
const mockedCookieSetCalls: Array<{
  name: string;
  value: string;
  options: Record<string, unknown>;
}> = [];

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = mockedCookieMap.get(name);
      return value !== undefined ? { name, value } : undefined;
    },
    set: (name: string, value: string, options: Record<string, unknown> = {}) => {
      mockedCookieMap.set(name, value);
      mockedCookieSetCalls.push({ name, value, options });
    },
    delete: (name: string) => {
      mockedCookieMap.delete(name);
    },
  }),
}));

import {
  changePasswordAction,
  setActiveWorkspaceAction,
} from "@/app/settings/actions";

function applyCookieHeaderToMock(cookieHeader: string) {
  mockedCookieMap.clear();
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) {
      continue;
    }
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      mockedCookieMap.set(key, val);
    }
  }
}

describe("M4 Creator Dashboard, Settings Actions & Team RBAC (F05-UI & F20)", () => {
  let isolated: IsolatedTestDb;

  beforeEach(() => {
    isolated = createIsolatedTestDb();
    mockedCookieMap.clear();
    mockedCookieSetCalls.length = 0;
  });

  afterEach(() => {
    mockedCookieMap.clear();
    mockedCookieSetCalls.length = 0;
    isolated.cleanup();
  });

  it("matches exact RBAC helpers for project delete, edit, and admin boundaries", () => {
    expect(canEditWorkspace("viewer")).toBe(false);
    expect(canEditWorkspace("editor")).toBe(true);
    expect(canAdminWorkspace("editor")).toBe(false);
    expect(canAdminWorkspace("admin")).toBe(true);

    // Viewer who authored a project still cannot delete it
    expect(canDeleteProject("viewer", "u1", "u1")).toBe(false);
    // Editor can delete own project, cannot delete teammate project
    expect(canDeleteProject("editor", "u1", "u1")).toBe(true);
    expect(canDeleteProject("editor", "u2", "u1")).toBe(false);
    // Admin & Owner can delete any workspace project
    expect(canDeleteProject("admin", "u2", "u1")).toBe(true);
    expect(canDeleteProject("owner", "u2", "u1")).toBe(true);
  });

  it("supports profile editing via PATCH /api/auth/me and password rotation with other-session revocation", async () => {
    const signupRes = await signupPOST(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email: "settings-user@lyra.test",
        password: "InitialPassword2026!",
        displayName: "Initial Name",
      }),
    );
    expect(signupRes.status).toBe(201);
    const sessionOneCookie = extractCookieHeader(signupRes);
    const { user } = (await signupRes.json()) as { user: { id: string } };

    // Create a second login session on another device
    const secondLoginRes = await loginPOST(
      makeJsonRequest("http://localhost:3000/api/auth/login", "POST", {
        email: "settings-user@lyra.test",
        password: "InitialPassword2026!",
      }),
    );
    expect(secondLoginRes.status).toBe(200);
    const sessionTwoCookie = extractCookieHeader(secondLoginRes);

    // Update profile fields
    const patchRes = await mePATCH(
      makeJsonRequest(
        "http://localhost:3000/api/auth/me",
        "PATCH",
        {
          displayName: "Sora Director",
          handle: "sora-director",
          bio: "Directing cel-shaded twilight rail stories.",
          avatarPalette: "aizome",
        },
        sessionOneCookie,
      ),
    );
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as {
      user: { displayName: string; handle: string; bio: string; avatarPalette: string };
    };
    expect(patched.user.displayName).toBe("Sora Director");
    expect(patched.user.handle).toBe("sora-director");
    expect(patched.user.bio).toBe("Directing cel-shaded twilight rail stories.");
    expect(patched.user.avatarPalette).toBe("aizome");

    // Rotate password using Session 1 via changePasswordAction
    applyCookieHeaderToMock(sessionOneCookie);

    const wrongCurr = await changePasswordAction({
      currentPassword: "WrongPassword!",
      newPassword: "RotatedPassword2026!",
    });
    expect(wrongCurr.ok).toBe(false);
    if (!wrongCurr.ok) {
      expect(wrongCurr.code).toBe("INVALID_CURRENT_PASSWORD");
    }

    // Reject whitespace-only new passwords (P4 guard)
    const whitespaceOnly = await changePasswordAction({
      currentPassword: "InitialPassword2026!",
      newPassword: "        ",
    });
    expect(whitespaceOnly.ok).toBe(false);
    if (!whitespaceOnly.ok) {
      expect(whitespaceOnly.code).toBe("VALIDATION_ERROR");
      expect(whitespaceOnly.error).toMatch(/whitespace only/i);
    }

    const whitespaceTabs = await changePasswordAction({
      currentPassword: "InitialPassword2026!",
      newPassword: "\t \n     \r",
    });
    expect(whitespaceTabs.ok).toBe(false);
    if (!whitespaceTabs.ok) {
      expect(whitespaceTabs.code).toBe("VALIDATION_ERROR");
    }

    const rotated = await changePasswordAction({
      currentPassword: "InitialPassword2026!",
      newPassword: "RotatedPassword2026!",
    });
    expect(rotated.ok).toBe(true);

    // Session 2 must be revoked while Session 1 remains valid
    const db = getDb();
    const remainingSessions = db
      .select()
      .from(sessions)
      .where(eq(sessions.userId, user.id))
      .all();
    expect(remainingSessions).toHaveLength(1);

    const meSessionTwo = await meGET(
      makeJsonRequest(
        "http://localhost:3000/api/auth/me",
        "GET",
        undefined,
        sessionTwoCookie,
      ),
    );
    expect(meSessionTwo.status).toBe(401);

    const meSessionOne = await meGET(
      makeJsonRequest(
        "http://localhost:3000/api/auth/me",
        "GET",
        undefined,
        sessionOneCookie,
      ),
    );
    expect(meSessionOne.status).toBe(200);

    // Old password rejected, new password accepted
    const oldLogin = await loginPOST(
      makeJsonRequest("http://localhost:3000/api/auth/login", "POST", {
        email: "settings-user@lyra.test",
        password: "InitialPassword2026!",
      }),
    );
    expect(oldLogin.status).toBe(401);

    const newLogin = await loginPOST(
      makeJsonRequest("http://localhost:3000/api/auth/login", "POST", {
        email: "settings-user@lyra.test",
        password: "RotatedPassword2026!",
      }),
    );
    expect(newLogin.status).toBe(200);
  });

  it("persists active workspace cookie via setActiveWorkspaceAction and isolates dashboard project flows", async () => {
    const ownerRes = await signupPOST(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email: "ws-switch@lyra.test",
        password: "Password123!",
        displayName: "Switch Creator",
      }),
    );
    expect(ownerRes.status).toBe(201);
    const cookie = extractCookieHeader(ownerRes);
    const ownerData = (await ownerRes.json()) as {
      workspace: { id: string };
    };

    const outsiderRes = await signupPOST(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email: "ws-other@lyra.test",
        password: "Password123!",
        displayName: "Other Creator",
      }),
    );
    expect(outsiderRes.status).toBe(201);
    const outsiderData = (await outsiderRes.json()) as {
      workspace: { id: string };
    };

    // Create second workspace for owner
    const secondWsRes = await createWorkspacePOST(
      makeJsonRequest(
        "http://localhost:3000/api/workspaces",
        "POST",
        { name: "Secondary Anime Lab", slug: "secondary-anime-lab" },
        cookie,
      ),
    );
    expect(secondWsRes.status).toBe(201);
    const { workspace: secondWs } = (await secondWsRes.json()) as {
      workspace: { id: string };
    };

    applyCookieHeaderToMock(cookie);

    // Reject switching into outsider's workspace
    const forbiddenSwitch = await setActiveWorkspaceAction(
      outsiderData.workspace.id,
    );
    expect(forbiddenSwitch.ok).toBe(false);

    // Succeed switching into owned second workspace and persist httpOnly cookie
    const okSwitch = await setActiveWorkspaceAction(secondWs.id);
    expect(okSwitch.ok).toBe(true);
    expect(
      mockedCookieSetCalls.some(
        (c) =>
          c.name === "lyra_workspace" &&
          c.value === secondWs.id &&
          c.options.httpOnly === true,
      ),
    ).toBe(true);

    // Dashboard CRUD flow inside secondWs: create, filter, inline quick edit, explicit delete
    const createdRes = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        {
          workspaceId: secondWs.id,
          title: "Kaguya Rail Pilot",
          slug: "kaguya-rail-pilot",
          format: "storyboard",
        },
        cookie,
      ),
    );
    expect(createdRes.status).toBe(201);
    const { project } = (await createdRes.json()) as {
      project: { id: string };
    };

    const filteredRes = await listProjectsGET(
      makeJsonRequest(
        `http://localhost:3000/api/projects?workspaceId=${secondWs.id}&format=storyboard&search=kaguya`,
        "GET",
        undefined,
        cookie,
      ),
    );
    expect(filteredRes.status).toBe(200);
    const listData = (await filteredRes.json()) as {
      projects: Array<{ id: string }>;
      projectCount: number;
    };
    expect(listData.projectCount).toBe(1);
    expect(listData.projects.map((p) => p.id)).toEqual([project.id]);

    const primaryListRes = await listProjectsGET(
      makeJsonRequest(
        `http://localhost:3000/api/projects?workspaceId=${ownerData.workspace.id}`,
        "GET",
        undefined,
        cookie,
      ),
    );
    expect(primaryListRes.status).toBe(200);
    const primaryData = (await primaryListRes.json()) as { projectCount: number };
    expect(primaryData.projectCount).toBe(0);

    // Inline quick metadata edit
    const editRes = await patchProjectPATCH(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${project.id}`,
        "PATCH",
        { title: "Kaguya Rail Director Cut", tagline: "Updated tagline" },
        cookie,
      ),
      { params: Promise.resolve({ projectId: project.id }) },
    );
    expect(editRes.status).toBe(200);

    // Delete project
    const delRes = await deleteProjectDELETE(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${project.id}`,
        "DELETE",
        undefined,
        cookie,
      ),
      { params: Promise.resolve({ projectId: project.id }) },
    );
    expect(delRes.status).toBe(200);
  });

  it("enforces workspace seat quotas, team role changes, and last-owner protection", async () => {
    const ownerRes = await signupPOST(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email: "team-owner@lyra.test",
        password: "Password123!",
        displayName: "Team Owner",
      }),
    );
    const ownerCookie = extractCookieHeader(ownerRes);
    const { workspace } = (await ownerRes.json()) as {
      workspace: { id: string };
    };

    // Free plan (1 seat) rejects inviting a 2nd member
    const freeInvite = await membersPOST(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${workspace.id}/members`,
        "POST",
        { email: "teammate@lyra.test", role: "editor" },
        ownerCookie,
      ),
      { params: Promise.resolve({ id: workspace.id }) },
    );
    expect(freeInvite.status).toBe(403);
    const quotaErr = (await freeInvite.json()) as { code: string };
    expect(quotaErr.code).toBe("TEAM_MEMBER_QUOTA_EXCEEDED");

    // Upgrade to Creator (3 seats), then invite teammate and change role
    const upRes = await billingPATCH(
      makeJsonRequest(
        "http://localhost:3000/api/billing",
        "PATCH",
        { workspaceId: workspace.id, plan: "creator" },
        ownerCookie,
      ),
    );
    expect(upRes.status).toBe(200);

    const inviteRes = await membersPOST(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${workspace.id}/members`,
        "POST",
        { email: "teammate@lyra.test", role: "editor" },
        ownerCookie,
      ),
      { params: Promise.resolve({ id: workspace.id }) },
    );
    expect(inviteRes.status).toBe(201);
    const { member } = (await inviteRes.json()) as { member: { id: string } };

    // Promote invited editor to admin
    const promoteRes = await memberPATCH(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${workspace.id}/members/${member.id}`,
        "PATCH",
        { role: "admin" },
        ownerCookie,
      ),
      { params: Promise.resolve({ id: workspace.id, memberId: member.id }) },
    );
    expect(promoteRes.status).toBe(200);

    // Owner cannot remove themselves while they are the sole owner
    const rosterRes = await membersGET(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${workspace.id}/members`,
        "GET",
        undefined,
        ownerCookie,
      ),
      { params: Promise.resolve({ id: workspace.id }) },
    );
    const roster = (await rosterRes.json()) as {
      members: Array<{ id: string; role: string }>;
    };
    const soleOwnerRow = roster.members.find((m) => m.role === "owner");
    expect(soleOwnerRow).toBeDefined();

    const removeOwner = await memberDELETE(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${workspace.id}/members/${soleOwnerRow!.id}`,
        "DELETE",
        undefined,
        ownerCookie,
      ),
      {
        params: Promise.resolve({
          id: workspace.id,
          memberId: soleOwnerRow!.id,
        }),
      },
    );
    expect(removeOwner.status).toBe(400);
    const lastOwnerErr = (await removeOwner.json()) as { code: string };
    expect(lastOwnerErr.code).toBe("LAST_OWNER_PROTECTED");

    // Removing the invited teammate succeeds
    const removeMember = await memberDELETE(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${workspace.id}/members/${member.id}`,
        "DELETE",
        undefined,
        ownerCookie,
      ),
      { params: Promise.resolve({ id: workspace.id, memberId: member.id }) },
    );
    expect(removeMember.status).toBe(200);
  });

  it("coerces duplicate array-valued Settings and Project Operations query params safely (C1 regression)", () => {
    expect(normalizeSettingsTab(undefined)).toBe("profile");
    expect(normalizeSettingsTab("billing")).toBe("billing");
    expect(normalizeSettingsTab(["billing", "profile"])).toBe("billing");
    expect(normalizeSettingsTab(["  TEAM ", "billing"])).toBe("workspace");
    expect(normalizeSettingsTab(["plans", "profile"])).toBe("billing");
    expect(normalizeSettingsTab(["unknown", "billing"])).toBe("profile");
    expect(normalizeSettingsTab([])).toBe("profile");

    expect(normalizeProjectOperationsTab(undefined)).toBe("releases");
    expect(normalizeProjectOperationsTab("domains")).toBe("domains");
    expect(normalizeProjectOperationsTab("leads")).toBe("analytics");
    expect(normalizeProjectOperationsTab(["  LEADS ", "domains"])).toBe(
      "analytics",
    );
    expect(normalizeProjectOperationsTab(["analytics", "domains"])).toBe(
      "analytics",
    );
    expect(normalizeProjectOperationsTab([" DOMAINS ", "analytics"])).toBe(
      "domains",
    );
    expect(normalizeProjectOperationsTab(["bogus", "domains"])).toBe(
      "releases",
    );
    expect(normalizeProjectOperationsTab([])).toBe("releases");

    expect(firstSearchParam(["ws_seed_studio_takahashi", "ws_other"])).toBe(
      "ws_seed_studio_takahashi",
    );
    expect(firstSearchParam([])).toBe("");
  });

  it("reconciles paid-only visibilities back to public on plans without privateVisibility (R2 regression)", () => {
    // Free plan (allowPrivateVisibility = false)
    expect(reconcileVisibilityForPlan("public", false)).toBe("public");
    expect(reconcileVisibilityForPlan("unlisted", false)).toBe("unlisted");
    expect(reconcileVisibilityForPlan("private", false)).toBe("public");
    expect(reconcileVisibilityForPlan("password", false)).toBe("public");
    expect(reconcileVisibilityForPlan("email_gate", false)).toBe("public");

    // Paid plans (Creator / Studio / Team: allowPrivateVisibility = true)
    expect(reconcileVisibilityForPlan("public", true)).toBe("public");
    expect(reconcileVisibilityForPlan("unlisted", true)).toBe("unlisted");
    expect(reconcileVisibilityForPlan("private", true)).toBe("private");
    expect(reconcileVisibilityForPlan("password", true)).toBe("password");
    expect(reconcileVisibilityForPlan("email_gate", true)).toBe("email_gate");
  });

  it("compares dashboard project filters using trimmed search semantics (R4/R5 regression)", () => {
    expect(
      areProjectFiltersEqual(DEFAULT_PROJECT_FILTERS, {
        search: "",
        format: "all",
        status: "all",
      }),
    ).toBe(true);
    expect(
      areProjectFiltersEqual(DEFAULT_PROJECT_FILTERS, {
        search: "   ",
        format: "all",
        status: "all",
      }),
    ).toBe(true);
    expect(
      areProjectFiltersEqual(
        { search: "torii", format: "all", status: "all" },
        { search: "  torii  ", format: "all", status: "all" },
      ),
    ).toBe(true);
    expect(
      areProjectFiltersEqual(
        { search: "torii", format: "all", status: "all" },
        DEFAULT_PROJECT_FILTERS,
      ),
    ).toBe(false);
    expect(
      areProjectFiltersEqual(
        { search: "", format: "storyboard", status: "all" },
        DEFAULT_PROJECT_FILTERS,
      ),
    ).toBe(false);
    expect(
      areProjectFiltersEqual(
        { search: "", format: "all", status: "draft" },
        DEFAULT_PROJECT_FILTERS,
      ),
    ).toBe(false);
  });

  it("omits unchanged visibility in Quick Edit payloads so downgraded Free workspaces can edit existing private showcases (R2-F regression)", async () => {
    // Pure payload builder verification
    expect(
      buildProjectQuickEditPayload({
        title: "  Updated Title  ",
        tagline: "  Updated Tagline  ",
        visibility: "private",
        currentVisibility: "private",
        accessPassword: "",
      }),
    ).toEqual({
      title: "Updated Title",
      tagline: "Updated Tagline",
    });

    expect(
      buildProjectQuickEditPayload({
        title: "Password Kept",
        tagline: "",
        visibility: "password",
        currentVisibility: "password",
        accessPassword: "   ",
      }),
    ).toEqual({
      title: "Password Kept",
      tagline: "",
    });

    expect(
      buildProjectQuickEditPayload({
        title: "Password Rotated",
        tagline: "Gate note",
        visibility: "password",
        currentVisibility: "password",
        accessPassword: "NewSecret2026!",
      }),
    ).toEqual({
      title: "Password Rotated",
      tagline: "Gate note",
      visibility: "password",
      accessPassword: "NewSecret2026!",
    });

    expect(
      buildProjectQuickEditPayload({
        title: "Downgrade to Public",
        tagline: "",
        visibility: "public",
        currentVisibility: "private",
        accessPassword: "",
      }),
    ).toEqual({
      title: "Downgrade to Public",
      tagline: "",
      visibility: "public",
    });

    expect(
      buildProjectQuickEditPayload({
        title: "Explicit Private Attempt",
        tagline: "",
        visibility: "private",
        currentVisibility: "public",
        accessPassword: "",
      }),
    ).toEqual({
      title: "Explicit Private Attempt",
      tagline: "",
      visibility: "private",
    });

    // End-to-end API verification on a downgraded Free workspace
    const signupRes = await signupPOST(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email: "downgrade-edit@lyra.test",
        password: "Password123!",
        displayName: "Downgrade Creator",
      }),
    );
    expect(signupRes.status).toBe(201);
    const cookie = extractCookieHeader(signupRes);
    const { workspace } = (await signupRes.json()) as {
      workspace: { id: string };
    };

    // Upgrade to Creator and create both a private project and a public project
    const upRes = await billingPATCH(
      makeJsonRequest(
        "http://localhost:3000/api/billing",
        "PATCH",
        { workspaceId: workspace.id, plan: "creator" },
        cookie,
      ),
    );
    expect(upRes.status).toBe(200);

    const privateCreateRes = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        {
          workspaceId: workspace.id,
          title: "Private Kyoto Draft",
          slug: "private-kyoto-draft",
          visibility: "private",
        },
        cookie,
      ),
    );
    expect(privateCreateRes.status).toBe(201);
    const { project: privateProject } = (await privateCreateRes.json()) as {
      project: { id: string; visibility: "private" };
    };

    const publicCreateRes = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        {
          workspaceId: workspace.id,
          title: "Public Harbor Draft",
          slug: "public-harbor-draft",
          visibility: "public",
        },
        cookie,
      ),
    );
    expect(publicCreateRes.status).toBe(201);
    const { project: publicProject } = (await publicCreateRes.json()) as {
      project: { id: string; visibility: "public" };
    };

    // Downgrade workspace back to Free
    const downRes = await billingPATCH(
      makeJsonRequest(
        "http://localhost:3000/api/billing",
        "PATCH",
        { workspaceId: workspace.id, plan: "free" },
        cookie,
      ),
    );
    expect(downRes.status).toBe(200);

    // Quick Edit title/tagline on existing private project succeeds (200) & preserves private visibility
    const editPrivateRes = await patchProjectPATCH(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${privateProject.id}`,
        "PATCH",
        buildProjectQuickEditPayload({
          title: "Private Kyoto Director Cut",
          tagline: "Edited while on Free plan",
          visibility: "private",
          currentVisibility: privateProject.visibility,
          accessPassword: "",
        }),
        cookie,
      ),
      { params: Promise.resolve({ projectId: privateProject.id }) },
    );
    expect(editPrivateRes.status).toBe(200);
    const editPrivateBody = (await editPrivateRes.json()) as {
      project: { title: string; tagline: string; visibility: string };
    };
    expect(editPrivateBody.project.title).toBe("Private Kyoto Director Cut");
    expect(editPrivateBody.project.tagline).toBe("Edited while on Free plan");
    expect(editPrivateBody.project.visibility).toBe("private");

    // Explicitly selecting a paid visibility on a public project in a Free workspace still hits 403
    const forbiddenUpgradeVis = await patchProjectPATCH(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${publicProject.id}`,
        "PATCH",
        buildProjectQuickEditPayload({
          title: "Public Harbor Draft",
          tagline: "",
          visibility: "private",
          currentVisibility: publicProject.visibility,
          accessPassword: "",
        }),
        cookie,
      ),
      { params: Promise.resolve({ projectId: publicProject.id }) },
    );
    expect(forbiddenUpgradeVis.status).toBe(403);
    const forbiddenErr = (await forbiddenUpgradeVis.json()) as { code: string };
    expect(forbiddenErr.code).toBe("PLAN_UPGRADE_REQUIRED");
  });

  it("reconciles Dashboard R6 workspace URL helpers and in-flight fetch satisfaction cleanly", () => {
    const wsStudio: WorkspaceSummary = {
      id: "ws_studio",
      name: "Studio Takahashi",
      slug: "studio-takahashi",
      ownerId: "usr_demo",
      plan: "studio",
      role: "owner",
      monthlyVisitsUsed: 100,
      storageBytesUsed: 1024,
      aiCreditsUsed: 5,
      spendingCapCents: 0,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };
    const wsFree: WorkspaceSummary = {
      id: "ws_free",
      name: "Free Sandbox",
      slug: "free-sandbox",
      ownerId: "usr_demo",
      plan: "free",
      role: "owner",
      monthlyVisitsUsed: 0,
      storageBytesUsed: 0,
      aiCreditsUsed: 0,
      spendingCapCents: 0,
      createdAt: "2026-12-02T00:00:00.000Z",
      updatedAt: "2026-12-02T00:00:00.000Z",
    };
    const wsNewlyCreated: WorkspaceSummary = {
      id: "ws_new",
      name: "New Team Studio",
      slug: "new-team-studio",
      ownerId: "usr_demo",
      plan: "free",
      role: "owner",
      monthlyVisitsUsed: 0,
      storageBytesUsed: 0,
      aiCreditsUsed: 0,
      spendingCapCents: 0,
      createdAt: "2026-12-03T00:00:00.000Z",
      updatedAt: "2026-12-03T00:00:00.000Z",
    };

    // isStaleInitialWorkspaceForUrl
    expect(
      isStaleInitialWorkspaceForUrl("ws_free", "ws_studio", [wsFree, wsStudio]),
    ).toBe(true);
    expect(
      isStaleInitialWorkspaceForUrl("ws_free", "  ws_studio  ", [
        wsFree,
        wsStudio,
      ]),
    ).toBe(true);
    expect(
      isStaleInitialWorkspaceForUrl("ws_studio", "ws_studio", [
        wsFree,
        wsStudio,
      ]),
    ).toBe(false);
    expect(
      isStaleInitialWorkspaceForUrl("ws_studio", "", [wsFree, wsStudio]),
    ).toBe(false);
    expect(
      isStaleInitialWorkspaceForUrl("ws_studio", "   ", [wsFree, wsStudio]),
    ).toBe(false);
    expect(
      isStaleInitialWorkspaceForUrl("ws_studio", "ws_unknown", [
        wsFree,
        wsStudio,
      ]),
    ).toBe(false);

    // mergeWorkspaceSummaries preserves newly discovered workspace missing from stale cached history
    const merged = mergeWorkspaceSummaries(
      [wsStudio, wsFree],
      [wsStudio, wsFree, wsNewlyCreated],
      "ws_new",
    );
    expect(merged.map((w) => w.id)).toEqual(["ws_studio", "ws_free", "ws_new"]);

    // Does not duplicate when already present
    const mergedExisting = mergeWorkspaceSummaries(
      [wsStudio, wsFree, wsNewlyCreated],
      [wsStudio, wsFree, wsNewlyCreated],
      "ws_new",
    );
    expect(mergedExisting.map((w) => w.id)).toEqual([
      "ws_studio",
      "ws_free",
      "ws_new",
    ]);

    // Ignores blank or unknown preserveWorkspaceId
    expect(
      mergeWorkspaceSummaries([wsStudio], [wsStudio, wsFree], "   ").map(
        (w) => w.id,
      ),
    ).toEqual(["ws_studio"]);
    expect(
      mergeWorkspaceSummaries([wsStudio], [wsStudio], "ws_missing").map(
        (w) => w.id,
      ),
    ).toEqual(["ws_studio"]);

    // isProjectFetchSatisfiedByInFlight
    const inFlight = {
      workspaceId: "ws_studio",
      filters: { search: "torii", format: "visual_novel", status: "published" },
    };
    expect(
      isProjectFetchSatisfiedByInFlight(inFlight, "ws_studio", {
        search: "  torii  ",
        format: "visual_novel",
        status: "published",
      }),
    ).toBe(true);
    expect(
      isProjectFetchSatisfiedByInFlight(null, "ws_studio", {
        search: "torii",
        format: "visual_novel",
        status: "published",
      }),
    ).toBe(false);
    expect(
      isProjectFetchSatisfiedByInFlight(inFlight, "ws_free", {
        search: "torii",
        format: "visual_novel",
        status: "published",
      }),
    ).toBe(false);
    expect(
      isProjectFetchSatisfiedByInFlight(inFlight, "ws_studio", {
        search: "shibuya",
        format: "visual_novel",
        status: "published",
      }),
    ).toBe(false);
    expect(
      isProjectFetchSatisfiedByInFlight(inFlight, "ws_studio", {
        search: "torii",
        format: "storyboard",
        status: "published",
      }),
    ).toBe(false);
    expect(
      isProjectFetchSatisfiedByInFlight(inFlight, "ws_studio", {
        search: "torii",
        format: "visual_novel",
        status: "draft",
      }),
    ).toBe(false);
  });

  it("builds exact Settings URL search params and classifies ?workspace= URLs across all 4 branches (S-1..S-4 / R6-Settings)", () => {
    expect(buildSettingsSearchParams("profile", "ws_studio")).toBe(
      "tab=profile&workspace=ws_studio",
    );
    expect(buildSettingsSearchParams("workspace", "ws_free")).toBe(
      "tab=workspace&workspace=ws_free",
    );
    expect(buildSettingsSearchParams("billing", "ws_123")).toBe(
      "tab=billing&workspace=ws_123",
    );
    expect(buildSettingsUrl("billing", "ws_123")).toBe(
      "/settings?tab=billing&workspace=ws_123",
    );

    const list = [{ id: "ws_studio" }, { id: "ws_free" }];

    // Branch 1: absent / empty / whitespace -> "none"
    expect(resolveSettingsWorkspaceFromUrl(null, list, "ws_studio")).toEqual({
      workspaceId: "ws_studio",
      status: "none",
      requestedWorkspaceId: null,
    });
    expect(
      resolveSettingsWorkspaceFromUrl(undefined, list, "ws_studio"),
    ).toEqual({
      workspaceId: "ws_studio",
      status: "none",
      requestedWorkspaceId: null,
    });
    expect(resolveSettingsWorkspaceFromUrl("   ", list, "ws_studio")).toEqual({
      workspaceId: "ws_studio",
      status: "none",
      requestedWorkspaceId: null,
    });

    // Branch 2: known ID (exact) -> "known"
    expect(
      resolveSettingsWorkspaceFromUrl("ws_free", list, "ws_studio"),
    ).toEqual({
      workspaceId: "ws_free",
      status: "known",
      requestedWorkspaceId: "ws_free",
    });

    // Branch 3: known ID with surrounding whitespace -> "known"
    expect(
      resolveSettingsWorkspaceFromUrl("  ws_free  ", list, "ws_studio"),
    ).toEqual({
      workspaceId: "ws_free",
      status: "known",
      requestedWorkspaceId: "ws_free",
    });

    // Branch 4: unknown / newly created / bogus ID -> "unknown" (retains fallback until GET /api/workspaces resolves)
    expect(
      resolveSettingsWorkspaceFromUrl("ws_newly_created", list, "ws_studio"),
    ).toEqual({
      workspaceId: "ws_studio",
      status: "unknown",
      requestedWorkspaceId: "ws_newly_created",
    });
  });
});
