import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { workspaces } from "@/db/schema";
import { POST as signupPost } from "@/app/api/auth/signup/route";
import { GET as workspacesGet, POST as workspacesPost } from "@/app/api/workspaces/route";
import {
  GET as membersGet,
  POST as membersPost,
} from "@/app/api/workspaces/[id]/members/route";
import {
  DELETE as memberDelete,
  PATCH as memberPatch,
} from "@/app/api/workspaces/[id]/members/[memberId]/route";
import {
  createIsolatedTestDb,
  extractCookieHeader,
  makeJsonRequest,
  type IsolatedTestDb,
} from "./helpers/test-db";

async function registerUser(
  email: string,
  displayName: string,
  handle: string,
) {
  const res = await signupPost(
    makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
      email,
      password: "LyraPassword2026!",
      displayName,
      handle,
    }),
  );
  expect(res.status).toBe(201);
  const body = await res.json();
  return {
    user: body.user as { id: string; email: string; handle: string },
    workspace: body.workspace as { id: string; slug: string },
    cookie: extractCookieHeader(res),
  };
}

describe("workspaces and RBAC permissions", () => {
  let ctx: IsolatedTestDb;

  beforeEach(() => {
    ctx = createIsolatedTestDb();
  });

  afterEach(() => {
    ctx.cleanup();
  });

  it("enforces workspace creation, plan member quotas, pending invites, RBAC hierarchy, and last-owner protection", async () => {
    const owner = await registerUser("owner@lyra.host", "Studio Owner", "ws-owner");
    const admin = await registerUser("admin@lyra.host", "Studio Admin", "ws-admin");
    const editor = await registerUser("editor@lyra.host", "Studio Editor", "ws-editor");
    const viewer = await registerUser("viewer@lyra.host", "Studio Viewer", "ws-viewer");
    const outsider = await registerUser("outsider@lyra.host", "Outside User", "ws-outsider");

    // Create a team workspace
    const createWsRes = await workspacesPost(
      makeJsonRequest(
        "http://localhost:3000/api/workspaces",
        "POST",
        { name: "Cel Room Tokyo", slug: "cel-room-tokyo" },
        owner.cookie,
      ),
    );
    expect(createWsRes.status).toBe(201);
    const teamWs = (await createWsRes.json()).workspace as {
      id: string;
      slug: string;
      plan: string;
    };
    expect(teamWs.slug).toBe("cel-room-tokyo");

    // Reject duplicate and reserved workspace slugs
    const dupWsRes = await workspacesPost(
      makeJsonRequest(
        "http://localhost:3000/api/workspaces",
        "POST",
        { name: "Duplicate", slug: "cel-room-tokyo" },
        owner.cookie,
      ),
    );
    expect(dupWsRes.status).toBe(409);

    const reservedWsRes = await workspacesPost(
      makeJsonRequest(
        "http://localhost:3000/api/workspaces",
        "POST",
        { name: "Bad Slug", slug: "pricing" },
        owner.cookie,
      ),
    );
    expect(reservedWsRes.status).toBe(400);

    // List workspaces
    const listWsRes = await workspacesGet(
      makeJsonRequest("http://localhost:3000/api/workspaces", "GET", undefined, owner.cookie),
    );
    expect(listWsRes.status).toBe(200);
    const listWsData = await listWsRes.json();
    expect(listWsData.workspaces).toHaveLength(2);

    // Free plan (maxTeamMembers = 1) blocks inviting a 2nd member
    const quotaBlocked = await membersPost(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${teamWs.id}/members`,
        "POST",
        { email: admin.user.email, role: "admin" },
        owner.cookie,
      ),
      { params: Promise.resolve({ id: teamWs.id }) },
    );
    expect(quotaBlocked.status).toBe(403);
    expect((await quotaBlocked.json()).code).toBe("TEAM_MEMBER_QUOTA_EXCEEDED");

    // Upgrade workspace to studio plan (maxTeamMembers = 10)
    getDb()
      .update(workspaces)
      .set({ plan: "studio" })
      .where(eq(workspaces.id, teamWs.id))
      .run();

    // Cannot directly invite as owner
    const ownerInviteBlocked = await membersPost(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${teamWs.id}/members`,
        "POST",
        { email: admin.user.email, role: "owner" },
        owner.cookie,
      ),
      { params: Promise.resolve({ id: teamWs.id }) },
    );
    expect(ownerInviteBlocked.status).toBe(400);

    // Owner invites Admin (active)
    const inviteAdmin = await membersPost(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${teamWs.id}/members`,
        "POST",
        { email: admin.user.email, role: "admin" },
        owner.cookie,
      ),
      { params: Promise.resolve({ id: teamWs.id }) },
    );
    expect(inviteAdmin.status).toBe(201);
    const adminMember = (await inviteAdmin.json()).member;
    expect(adminMember.status).toBe("active");
    expect(adminMember.role).toBe("admin");

    // Duplicate invite blocked
    const dupInvite = await membersPost(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${teamWs.id}/members`,
        "POST",
        { email: admin.user.email, role: "editor" },
        owner.cookie,
      ),
      { params: Promise.resolve({ id: teamWs.id }) },
    );
    expect(dupInvite.status).toBe(409);

    // Admin invites Editor, Viewer, and an unregistered pending email invite
    const inviteEditor = await membersPost(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${teamWs.id}/members`,
        "POST",
        { email: editor.user.email, role: "editor" },
        admin.cookie,
      ),
      { params: Promise.resolve({ id: teamWs.id }) },
    );
    expect(inviteEditor.status).toBe(201);

    const inviteViewer = await membersPost(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${teamWs.id}/members`,
        "POST",
        { email: viewer.user.email, role: "viewer" },
        admin.cookie,
      ),
      { params: Promise.resolve({ id: teamWs.id }) },
    );
    expect(inviteViewer.status).toBe(201);
    const viewerMember = (await inviteViewer.json()).member;

    const invitePending = await membersPost(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${teamWs.id}/members`,
        "POST",
        { email: "guest@lyra.host", role: "editor" },
        admin.cookie,
      ),
      { params: Promise.resolve({ id: teamWs.id }) },
    );
    expect(invitePending.status).toBe(201);
    const pendingMember = (await invitePending.json()).member;
    expect(pendingMember.status).toBe("invited");
    expect(pendingMember.userId).toBeNull();

    // Unregistered invitee signs up -> automatically linked to the workspace
    const guest = await registerUser("guest@lyra.host", "Guest Artist", "guest-artist");
    const guestMembersCheck = await membersGet(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${teamWs.id}/members`,
        "GET",
        undefined,
        guest.cookie,
      ),
      { params: Promise.resolve({ id: teamWs.id }) },
    );
    expect(guestMembersCheck.status).toBe(200);
    const guestMembersData = await guestMembersCheck.json();
    const linkedGuest = guestMembersData.members.find(
      (m: { invitedEmail: string | null }) => m.invitedEmail === "guest@lyra.host",
    );
    expect(linkedGuest.status).toBe("active");
    expect(linkedGuest.userId).toBe(guest.user.id);

    // Editor, Viewer, and Outsider cannot invite members
    for (const actor of [editor, viewer, outsider]) {
      const denied = await membersPost(
        makeJsonRequest(
          `http://localhost:3000/api/workspaces/${teamWs.id}/members`,
          "POST",
          { email: "someone-else@lyra.host", role: "viewer" },
          actor.cookie,
        ),
        { params: Promise.resolve({ id: teamWs.id }) },
      );
      expect(denied.status).toBe(403);
    }

    // Outsider cannot read members; unknown workspace returns 404
    const outsiderRead = await membersGet(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${teamWs.id}/members`,
        "GET",
        undefined,
        outsider.cookie,
      ),
      { params: Promise.resolve({ id: teamWs.id }) },
    );
    expect(outsiderRead.status).toBe(403);

    const missingWsRead = await membersGet(
      makeJsonRequest(
        "http://localhost:3000/api/workspaces/ws_missing/members",
        "GET",
        undefined,
        owner.cookie,
      ),
      { params: Promise.resolve({ id: "ws_missing" }) },
    );
    expect(missingWsRead.status).toBe(404);

    // Find owner membership row id
    const ownerMember = guestMembersData.members.find(
      (m: { userId: string | null }) => m.userId === owner.user.id,
    );
    expect(ownerMember).toBeTruthy();

    // Admin can upgrade Viewer -> Editor, cannot modify Owner/Admin, cannot promote to Owner
    const adminUpgradeViewer = await memberPatch(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${teamWs.id}/members/${viewerMember.id}`,
        "PATCH",
        { role: "editor" },
        admin.cookie,
      ),
      { params: Promise.resolve({ id: teamWs.id, memberId: viewerMember.id }) },
    );
    expect(adminUpgradeViewer.status).toBe(200);

    const adminTouchOwner = await memberPatch(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${teamWs.id}/members/${ownerMember.id}`,
        "PATCH",
        { role: "viewer" },
        admin.cookie,
      ),
      { params: Promise.resolve({ id: teamWs.id, memberId: ownerMember.id }) },
    );
    expect(adminTouchOwner.status).toBe(403);

    const adminPromoteOwner = await memberPatch(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${teamWs.id}/members/${viewerMember.id}`,
        "PATCH",
        { role: "owner" },
        admin.cookie,
      ),
      { params: Promise.resolve({ id: teamWs.id, memberId: viewerMember.id }) },
    );
    expect(adminPromoteOwner.status).toBe(403);

    // Last-owner protection on PATCH and DELETE
    const demoteLastOwner = await memberPatch(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${teamWs.id}/members/${ownerMember.id}`,
        "PATCH",
        { role: "admin" },
        owner.cookie,
      ),
      { params: Promise.resolve({ id: teamWs.id, memberId: ownerMember.id }) },
    );
    expect(demoteLastOwner.status).toBe(400);
    expect((await demoteLastOwner.json()).code).toBe("LAST_OWNER_PROTECTED");

    const deleteLastOwner = await memberDelete(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${teamWs.id}/members/${ownerMember.id}`,
        "DELETE",
        undefined,
        owner.cookie,
      ),
      { params: Promise.resolve({ id: teamWs.id, memberId: ownerMember.id }) },
    );
    expect(deleteLastOwner.status).toBe(400);
    expect((await deleteLastOwner.json()).code).toBe("LAST_OWNER_PROTECTED");

    // Owner promotes Admin -> Owner, then original Owner steps down to Admin -> ownerId transfers cleanly
    const promoteAdmin = await memberPatch(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${teamWs.id}/members/${adminMember.id}`,
        "PATCH",
        { role: "owner" },
        owner.cookie,
      ),
      { params: Promise.resolve({ id: teamWs.id, memberId: adminMember.id }) },
    );
    expect(promoteAdmin.status).toBe(200);

    const stepDown = await memberPatch(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${teamWs.id}/members/${ownerMember.id}`,
        "PATCH",
        { role: "admin" },
        owner.cookie,
      ),
      { params: Promise.resolve({ id: teamWs.id, memberId: ownerMember.id }) },
    );
    expect(stepDown.status).toBe(200);

    const refreshedWs = getDb()
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, teamWs.id))
      .get();
    expect(refreshedWs?.ownerId).toBe(admin.user.id);

    // Admin removes Viewer (now Editor) cleanly
    const removeViewer = await memberDelete(
      makeJsonRequest(
        `http://localhost:3000/api/workspaces/${teamWs.id}/members/${viewerMember.id}`,
        "DELETE",
        undefined,
        owner.cookie,
      ),
      { params: Promise.resolve({ id: teamWs.id, memberId: viewerMember.id }) },
    );
    expect(removeViewer.status).toBe(200);
  });
});
