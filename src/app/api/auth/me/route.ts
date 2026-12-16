import { and, eq, ne } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import {
  AuthError,
  parseJsonBody,
  requireAuth,
  toErrorResponse,
  toPublicUser,
} from "@/lib/auth";
import { validateHandle } from "@/lib/slugs";
import { AVATAR_PALETTES } from "@/lib/types";

export const dynamic = "force-dynamic";

const updateMeSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Display name must be at least 2 characters")
    .max(60)
    .optional(),
  handle: z.string().trim().toLowerCase().optional(),
  bio: z.string().trim().max(280, "Bio must be 280 characters or fewer").optional(),
  avatarPalette: z.enum(AVATAR_PALETTES).optional(),
});

export async function GET(req: Request) {
  try {
    const session = await requireAuth(req);
    return NextResponse.json(
      {
        user: session.user,
        workspace: session.workspace,
        workspaces: session.workspaces,
        role: session.role,
      },
      { status: 200 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const session = await requireAuth(req);
    const rawBody = await parseJsonBody(req);
    const parsed = updateMeSchema.parse(rawBody);
    const db = getDb();

    let nextHandle = session.user.handle;
    if (parsed.handle !== undefined) {
      const cleaned = parsed.handle.replace(/^@+/, "").trim();
      if (cleaned !== session.user.handle) {
        const check = validateHandle(cleaned);
        if (!check.valid) {
          throw new AuthError(
            check.error ?? "Invalid handle",
            400,
            check.code === "RESERVED_SLUG" ? "RESERVED_HANDLE" : "INVALID_HANDLE",
          );
        }
        const conflict = db
          .select({ id: users.id })
          .from(users)
          .where(
            and(eq(users.handle, check.normalized), ne(users.id, session.user.id)),
          )
          .get();
        if (conflict) {
          throw new AuthError(
            `Handle "@${check.normalized}" is already taken.`,
            409,
            "HANDLE_TAKEN",
          );
        }
        nextHandle = check.normalized;
      }
    }

    const updatedAt = new Date().toISOString();
    db.update(users)
      .set({
        displayName: parsed.displayName ?? session.user.displayName,
        handle: nextHandle,
        bio: parsed.bio ?? session.user.bio,
        avatarPalette: parsed.avatarPalette ?? session.user.avatarPalette,
        updatedAt,
      })
      .where(eq(users.id, session.user.id))
      .run();

    const updated = db
      .select()
      .from(users)
      .where(eq(users.id, session.user.id))
      .get();

    if (!updated) {
      throw new AuthError("User not found", 404, "USER_NOT_FOUND");
    }

    return NextResponse.json({ user: toPublicUser(updated) }, { status: 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
