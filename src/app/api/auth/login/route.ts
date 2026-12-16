import { asc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { users, workspaceMembers, workspaces } from "@/db/schema";
import {
  AuthError,
  DUMMY_PASSWORD_HASH,
  createSession,
  extractClientIp,
  parseJsonBody,
  setSessionCookie,
  toErrorResponse,
  toPublicUser,
  verifyPassword,
  verifyTurnstileToken,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Enter a valid email address")
    .max(254),
  password: z.string().min(1, "Enter your password").max(128),
  turnstileToken: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const rawBody = await parseJsonBody(req);
    const parsed = loginSchema.parse(rawBody);

    const turnstile = await verifyTurnstileToken(
      parsed.turnstileToken,
      extractClientIp(req),
    );
    if (!turnstile.ok) {
      throw new AuthError(turnstile.error, 400, "TURNSTILE_FAILED");
    }

    const db = getDb();
    const user = db
      .select()
      .from(users)
      .where(eq(users.email, parsed.email))
      .get();

    if (!user) {
      await verifyPassword(parsed.password, DUMMY_PASSWORD_HASH);
      throw new AuthError("Invalid email or password", 401, "INVALID_CREDENTIALS");
    }

    const validPassword = await verifyPassword(parsed.password, user.passwordHash);
    if (!validPassword) {
      throw new AuthError("Invalid email or password", 401, "INVALID_CREDENTIALS");
    }

    const memberships = db
      .select({
        workspace: workspaces,
        role: workspaceMembers.role,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
      .where(eq(workspaceMembers.userId, user.id))
      .orderBy(asc(workspaces.createdAt))
      .all();

    if (memberships.length === 0) {
      throw new AuthError(
        "No active workspace found for this account",
        403,
        "NO_WORKSPACE",
      );
    }

    const preferred =
      memberships.find((m) => m.workspace.ownerId === user.id) ?? memberships[0];

    const createdSession = await createSession(user.id);

    const res = NextResponse.json(
      {
        user: toPublicUser(user),
        workspace: {
          ...preferred.workspace,
          role: preferred.role,
        },
        role: preferred.role,
      },
      { status: 200 },
    );

    setSessionCookie(res, createdSession.signedCookie, preferred.workspace.id);
    return res;
  } catch (err) {
    return toErrorResponse(err);
  }
}
