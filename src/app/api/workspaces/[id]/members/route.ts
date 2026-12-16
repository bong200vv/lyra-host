import crypto from "node:crypto";
import { and, asc, count, eq, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { users, workspaceMembers } from "@/db/schema";
import {
  AuthError,
  WORKSPACE_ROLE_RANK,
  parseJsonBody,
  requireAuth,
  requireWorkspaceRole,
  toErrorResponse,
  toPublicUser,
} from "@/lib/auth";
import { canAddTeamMember, getPlanConfig } from "@/lib/plans";

export const dynamic = "force-dynamic";

const inviteMemberSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Enter a valid teammate email address")
    .max(254),
  role: z.enum(["viewer", "editor", "admin"]),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuth(req);
    const { id: workspaceId } = await context.params;
    const { workspace, role } = await requireWorkspaceRole(
      workspaceId,
      session.user.id,
      "viewer",
    );

    const db = getDb();
    const rows = db
      .select({
        member: workspaceMembers,
        user: users,
      })
      .from(workspaceMembers)
      .leftJoin(users, eq(workspaceMembers.userId, users.id))
      .where(eq(workspaceMembers.workspaceId, workspaceId))
      .orderBy(asc(workspaceMembers.createdAt))
      .all();

    rows.sort((a, b) => {
      const rankDiff =
        WORKSPACE_ROLE_RANK[b.member.role] - WORKSPACE_ROLE_RANK[a.member.role];
      if (rankDiff !== 0) {
        return rankDiff;
      }
      return a.member.createdAt.localeCompare(b.member.createdAt);
    });

    const plan = getPlanConfig(workspace.plan);

    return NextResponse.json(
      {
        workspace: {
          id: workspace.id,
          name: workspace.name,
          slug: workspace.slug,
          plan: workspace.plan,
          maxTeamMembers: plan.maxTeamMembers,
        },
        currentUserRole: role,
        members: rows.map((r) => ({
          id: r.member.id,
          workspaceId: r.member.workspaceId,
          userId: r.member.userId,
          role: r.member.role,
          invitedEmail: r.member.invitedEmail,
          status: r.member.userId ? ("active" as const) : ("invited" as const),
          user: r.user ? toPublicUser(r.user) : null,
          createdAt: r.member.createdAt,
        })),
      },
      { status: 200 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuth(req);
    const { id: workspaceId } = await context.params;
    const { workspace } = await requireWorkspaceRole(
      workspaceId,
      session.user.id,
      "admin",
    );

    const rawBody = await parseJsonBody<Record<string, unknown>>(req);
    if (rawBody && typeof rawBody === "object" && rawBody.role === "owner") {
      throw new AuthError(
        "Cannot directly invite a member as owner. Invite as admin, then transfer ownership.",
        400,
        "CANNOT_ASSIGN_OWNER",
      );
    }

    const parsed = inviteMemberSchema.parse(rawBody);
    const db = getDb();

    const countRow = db
      .select({ total: count() })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.workspaceId, workspaceId))
      .get();
    const currentCount = countRow?.total ?? 0;
    const quota = canAddTeamMember(workspace.plan, currentCount);

    if (!quota.allowed) {
      throw new AuthError(
        `Your ${workspace.plan} plan allows up to ${quota.limit} workspace member(s). Upgrade your plan to invite more teammates.`,
        403,
        "TEAM_MEMBER_QUOTA_EXCEEDED",
        {
          plan: workspace.plan,
          limit: quota.limit,
          current: currentCount,
        },
      );
    }

    const existingUser = db
      .select()
      .from(users)
      .where(eq(users.email, parsed.email))
      .get();

    const duplicateCondition = existingUser
      ? and(
          eq(workspaceMembers.workspaceId, workspaceId),
          or(
            eq(workspaceMembers.invitedEmail, parsed.email),
            eq(workspaceMembers.userId, existingUser.id),
          ),
        )
      : and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.invitedEmail, parsed.email),
        );

    const duplicate = db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(duplicateCondition)
      .get();

    if (duplicate) {
      throw new AuthError(
        "This email is already a member or pending invite in this workspace.",
        409,
        "ALREADY_MEMBER",
      );
    }

    const memberId = `wsm_${crypto.randomUUID().replace(/-/g, "")}`;
    const createdAt = new Date().toISOString();

    db.insert(workspaceMembers)
      .values({
        id: memberId,
        workspaceId,
        userId: existingUser?.id ?? null,
        role: parsed.role,
        invitedEmail: parsed.email,
        createdAt,
      })
      .run();

    return NextResponse.json(
      {
        member: {
          id: memberId,
          workspaceId,
          userId: existingUser?.id ?? null,
          role: parsed.role,
          invitedEmail: parsed.email,
          status: existingUser ? ("active" as const) : ("invited" as const),
          user: existingUser ? toPublicUser(existingUser) : null,
          createdAt,
        },
      },
      { status: 201 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
