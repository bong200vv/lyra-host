import { and, eq, ne } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { users, workspaceMembers, workspaces } from "@/db/schema";
import {
  AuthError,
  parseJsonBody,
  requireAuth,
  requireWorkspaceRole,
  toErrorResponse,
  toPublicUser,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

const updateMemberRoleSchema = z.object({
  role: z.enum(["viewer", "editor", "admin", "owner"]),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string; memberId: string }> },
) {
  try {
    const session = await requireAuth(req);
    const { id: workspaceId, memberId } = await context.params;
    await requireWorkspaceRole(workspaceId, session.user.id, "admin");

    const rawBody = await parseJsonBody(req);
    const parsed = updateMemberRoleSchema.parse(rawBody);
    const db = getDb();

    const updated = db.transaction(
      (tx) => {
        const freshWorkspace = tx
          .select()
          .from(workspaces)
          .where(eq(workspaces.id, workspaceId))
          .get();

        if (!freshWorkspace) {
          throw new AuthError(
            "Workspace not found",
            404,
            "WORKSPACE_NOT_FOUND",
          );
        }

        const actorMembership = tx
          .select({ role: workspaceMembers.role })
          .from(workspaceMembers)
          .where(
            and(
              eq(workspaceMembers.workspaceId, workspaceId),
              eq(workspaceMembers.userId, session.user.id),
            ),
          )
          .get();

        if (!actorMembership) {
          throw new AuthError(
            "You do not have access to this workspace",
            403,
            "FORBIDDEN",
          );
        }

        const actorRole = actorMembership.role;
        if (actorRole !== "admin" && actorRole !== "owner") {
          throw new AuthError(
            "Workspace role 'admin' or higher is required for this action",
            403,
            "INSUFFICIENT_ROLE",
          );
        }

        const target = tx
          .select()
          .from(workspaceMembers)
          .where(
            and(
              eq(workspaceMembers.id, memberId),
              eq(workspaceMembers.workspaceId, workspaceId),
            ),
          )
          .get();

        if (!target) {
          throw new AuthError(
            "Workspace member not found",
            404,
            "MEMBER_NOT_FOUND",
          );
        }

        if (
          (target.role === "admin" || target.role === "owner") &&
          actorRole !== "owner"
        ) {
          throw new AuthError(
            "Only a workspace owner can change the role of an admin or owner.",
            403,
            "OWNER_REQUIRED",
          );
        }

        if (parsed.role === "owner" && actorRole !== "owner") {
          throw new AuthError(
            "Only a workspace owner can promote another member to owner.",
            403,
            "OWNER_REQUIRED",
          );
        }

        if (parsed.role === "owner" && !target.userId) {
          throw new AuthError(
            "Cannot promote a pending email invite to owner before they create an account.",
            400,
            "CANNOT_PROMOTE_PENDING_INVITE",
          );
        }

        if (target.role === "owner" && parsed.role !== "owner") {
          const owners = tx
            .select({
              id: workspaceMembers.id,
              userId: workspaceMembers.userId,
            })
            .from(workspaceMembers)
            .where(
              and(
                eq(workspaceMembers.workspaceId, workspaceId),
                eq(workspaceMembers.role, "owner"),
              ),
            )
            .all();

          if (owners.length <= 1) {
            throw new AuthError(
              "Cannot demote the last workspace owner. Promote another owner first.",
              400,
              "LAST_OWNER_PROTECTED",
            );
          }
        }

        tx.update(workspaceMembers)
          .set({ role: parsed.role })
          .where(eq(workspaceMembers.id, memberId))
          .run();

        if (
          target.role === "owner" &&
          parsed.role !== "owner" &&
          target.userId &&
          freshWorkspace.ownerId === target.userId
        ) {
          const nextOwner = tx
            .select({ userId: workspaceMembers.userId })
            .from(workspaceMembers)
            .where(
              and(
                eq(workspaceMembers.workspaceId, workspaceId),
                eq(workspaceMembers.role, "owner"),
                ne(workspaceMembers.id, memberId),
              ),
            )
            .get();

          if (nextOwner?.userId) {
            tx.update(workspaces)
              .set({
                ownerId: nextOwner.userId,
                updatedAt: new Date().toISOString(),
              })
              .where(eq(workspaces.id, workspaceId))
              .run();
          }
        }

        return tx
          .select({
            member: workspaceMembers,
            user: users,
          })
          .from(workspaceMembers)
          .leftJoin(users, eq(workspaceMembers.userId, users.id))
          .where(eq(workspaceMembers.id, memberId))
          .get();
      },
      { behavior: "immediate" },
    );

    if (!updated) {
      throw new AuthError("Workspace member not found", 404, "MEMBER_NOT_FOUND");
    }

    return NextResponse.json(
      {
        member: {
          id: updated.member.id,
          workspaceId: updated.member.workspaceId,
          userId: updated.member.userId,
          role: updated.member.role,
          invitedEmail: updated.member.invitedEmail,
          status: updated.member.userId
            ? ("active" as const)
            : ("invited" as const),
          user: updated.user ? toPublicUser(updated.user) : null,
          createdAt: updated.member.createdAt,
        },
      },
      { status: 200 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string; memberId: string }> },
) {
  try {
    const session = await requireAuth(req);
    const { id: workspaceId, memberId } = await context.params;
    await requireWorkspaceRole(workspaceId, session.user.id, "admin");

    const db = getDb();
    db.transaction(
      (tx) => {
        const freshWorkspace = tx
          .select()
          .from(workspaces)
          .where(eq(workspaces.id, workspaceId))
          .get();

        if (!freshWorkspace) {
          throw new AuthError(
            "Workspace not found",
            404,
            "WORKSPACE_NOT_FOUND",
          );
        }

        const actorMembership = tx
          .select({ role: workspaceMembers.role })
          .from(workspaceMembers)
          .where(
            and(
              eq(workspaceMembers.workspaceId, workspaceId),
              eq(workspaceMembers.userId, session.user.id),
            ),
          )
          .get();

        if (!actorMembership) {
          throw new AuthError(
            "You do not have access to this workspace",
            403,
            "FORBIDDEN",
          );
        }

        const actorRole = actorMembership.role;
        if (actorRole !== "admin" && actorRole !== "owner") {
          throw new AuthError(
            "Workspace role 'admin' or higher is required for this action",
            403,
            "INSUFFICIENT_ROLE",
          );
        }

        const target = tx
          .select()
          .from(workspaceMembers)
          .where(
            and(
              eq(workspaceMembers.id, memberId),
              eq(workspaceMembers.workspaceId, workspaceId),
            ),
          )
          .get();

        if (!target) {
          throw new AuthError(
            "Workspace member not found",
            404,
            "MEMBER_NOT_FOUND",
          );
        }

        if (
          (target.role === "admin" || target.role === "owner") &&
          actorRole !== "owner"
        ) {
          throw new AuthError(
            "Only a workspace owner can remove an admin or owner.",
            403,
            "OWNER_REQUIRED",
          );
        }

        if (target.role === "owner") {
          const owners = tx
            .select({ id: workspaceMembers.id })
            .from(workspaceMembers)
            .where(
              and(
                eq(workspaceMembers.workspaceId, workspaceId),
                eq(workspaceMembers.role, "owner"),
              ),
            )
            .all();

          if (owners.length <= 1) {
            throw new AuthError(
              "Cannot remove the last workspace owner.",
              400,
              "LAST_OWNER_PROTECTED",
            );
          }
        }

        tx.delete(workspaceMembers)
          .where(eq(workspaceMembers.id, memberId))
          .run();

        if (target.userId && freshWorkspace.ownerId === target.userId) {
          const nextOwner = tx
            .select({ userId: workspaceMembers.userId })
            .from(workspaceMembers)
            .where(
              and(
                eq(workspaceMembers.workspaceId, workspaceId),
                eq(workspaceMembers.role, "owner"),
              ),
            )
            .get();

          if (nextOwner?.userId) {
            tx.update(workspaces)
              .set({
                ownerId: nextOwner.userId,
                updatedAt: new Date().toISOString(),
              })
              .where(eq(workspaces.id, workspaceId))
              .run();
          }
        }
      },
      { behavior: "immediate" },
    );

    return NextResponse.json(
      { ok: true, removedMemberId: memberId },
      { status: 200 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
