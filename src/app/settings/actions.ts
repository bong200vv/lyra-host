"use server";

import { and, eq, ne } from "drizzle-orm";
import { cookies } from "next/headers";
import { z } from "zod";
import { getDb } from "@/db";
import { sessions, users } from "@/db/schema";
import {
  AuthError,
  SESSION_TTL_SECONDS,
  WORKSPACE_COOKIE_NAME,
  getCurrentSession,
  hashPassword,
  isSecureCookie,
  requireWorkspaceRole,
  verifyPassword,
} from "@/lib/auth";
import type { WorkspaceRole } from "@/lib/types";

const changePasswordSchema = z.object({
  currentPassword: z
    .string()
    .min(1, "Enter your current password.")
    .max(128, "Password must be at most 128 characters."),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters.")
    .max(128, "New password must be at most 128 characters.")
    .refine(
      (val) => val.trim().length > 0,
      "New password cannot be whitespace only.",
    ),
});

const workspaceIdSchema = z
  .string()
  .trim()
  .min(1, "Workspace ID is required.")
  .max(80, "Workspace ID is invalid.");

export type ChangePasswordActionResult =
  | { ok: true }
  | { ok: false; error: string; code: string };

export type SetActiveWorkspaceActionResult =
  | { ok: true; activeWorkspaceId: string; role: WorkspaceRole }
  | { ok: false; error: string; code: string };

/**
 * Verifies current session and password, updates passwordHash with scrypt,
 * and revokes all other sessions belonging to the user.
 */
export async function changePasswordAction(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<ChangePasswordActionResult> {
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid password input.",
      code: "VALIDATION_ERROR",
    };
  }

  const session = await getCurrentSession();
  if (!session) {
    return {
      ok: false,
      error: "Authentication required. Sign in again to update your password.",
      code: "UNAUTHORIZED",
    };
  }

  const { currentPassword, newPassword } = parsed.data;
  if (currentPassword === newPassword) {
    return {
      ok: false,
      error: "Choose a new password that differs from your current password.",
      code: "SAME_PASSWORD",
    };
  }

  const db = getDb();
  const userRow = db
    .select({
      id: users.id,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(eq(users.id, session.user.id))
    .get();

  if (!userRow) {
    return {
      ok: false,
      error: "Account not found.",
      code: "USER_NOT_FOUND",
    };
  }

  const matchesCurrent = await verifyPassword(
    currentPassword,
    userRow.passwordHash,
  );
  if (!matchesCurrent) {
    return {
      ok: false,
      error: "Current password is incorrect.",
      code: "INVALID_CURRENT_PASSWORD",
    };
  }

  const nextHash = await hashPassword(newPassword);
  const nowIso = new Date().toISOString();

  db.transaction(
    (tx) => {
      tx.update(users)
        .set({
          passwordHash: nextHash,
          updatedAt: nowIso,
        })
        .where(eq(users.id, userRow.id))
        .run();

      tx.delete(sessions)
        .where(
          and(
            eq(sessions.userId, userRow.id),
            ne(sessions.id, session.sessionId),
          ),
        )
        .run();
    },
    { behavior: "immediate" },
  );

  return { ok: true };
}

/**
 * Verifies workspace membership and updates the httpOnly lyra_workspace cookie
 * so /dashboard, /settings, /studio, and /explore Fork remain synchronized.
 */
export async function setActiveWorkspaceAction(
  workspaceId: string,
): Promise<SetActiveWorkspaceActionResult> {
  const parsed = workspaceIdSchema.safeParse(workspaceId);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid workspace ID.",
      code: "VALIDATION_ERROR",
    };
  }

  const session = await getCurrentSession();
  if (!session) {
    return {
      ok: false,
      error: "Authentication required.",
      code: "UNAUTHORIZED",
    };
  }

  try {
    const { workspace, role } = await requireWorkspaceRole(
      parsed.data,
      session.user.id,
      "viewer",
    );

    const cookieStore = await cookies();
    cookieStore.set(WORKSPACE_COOKIE_NAME, workspace.id, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: isSecureCookie(),
      maxAge: SESSION_TTL_SECONDS,
    });

    return {
      ok: true,
      activeWorkspaceId: workspace.id,
      role,
    };
  } catch (error) {
    if (error instanceof AuthError) {
      return {
        ok: false,
        error: error.message,
        code: error.code,
      };
    }
    return {
      ok: false,
      error: "Unable to switch workspace right now.",
      code: "INTERNAL_ERROR",
    };
  }
}
