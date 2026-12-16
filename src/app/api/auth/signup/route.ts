import crypto from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { sessions, users, workspaceMembers, workspaces } from "@/db/schema";
import {
  AuthError,
  SESSION_TTL_MS,
  extractClientIp,
  generateRawSessionToken,
  hashPassword,
  hashSessionToken,
  parseJsonBody,
  setSessionCookie,
  signSessionCookieValue,
  toErrorResponse,
  toPublicUser,
  verifyTurnstileToken,
} from "@/lib/auth";
import {
  HANDLE_MAX_LENGTH,
  deriveHandleFromName,
  generateUniqueSlug,
  validateHandle,
} from "@/lib/slugs";
import { AVATAR_PALETTES } from "@/lib/types";

export const dynamic = "force-dynamic";

const signupSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Enter a valid email address")
    .max(254),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters")
    .refine(
      (val) => val.trim().length > 0,
      "Password cannot be whitespace only",
    ),
  displayName: z
    .string()
    .trim()
    .min(2, "Display name must be at least 2 characters")
    .max(60),
  handle: z.string().trim().toLowerCase().optional(),
  turnstileToken: z.string().optional(),
});

function pickAvatarPalette(seed: string): string {
  let sum = 0;
  for (let i = 0; i < seed.length; i += 1) {
    sum = (sum + seed.charCodeAt(i)) % AVATAR_PALETTES.length;
  }
  return AVATAR_PALETTES[sum];
}

export async function POST(req: Request) {
  try {
    const rawBody = await parseJsonBody(req);
    const parsed = signupSchema.parse(rawBody);

    const turnstile = await verifyTurnstileToken(
      parsed.turnstileToken,
      extractClientIp(req),
    );
    if (!turnstile.ok) {
      throw new AuthError(turnstile.error, 400, "TURNSTILE_FAILED");
    }

    const db = getDb();

    const existingEmail = db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, parsed.email))
      .get();
    if (existingEmail) {
      throw new AuthError(
        "An account with this email already exists. Try signing in instead.",
        409,
        "EMAIL_TAKEN",
      );
    }

    let resolvedHandle: string;
    const rawHandle = parsed.handle?.replace(/^@+/, "").trim() ?? "";

    if (rawHandle.length > 0) {
      const check = validateHandle(rawHandle);
      if (!check.valid) {
        throw new AuthError(
          check.error ?? "Invalid creator handle",
          400,
          check.code === "RESERVED_SLUG" ? "RESERVED_HANDLE" : "INVALID_HANDLE",
        );
      }
      const existingHandle = db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.handle, check.normalized))
        .get();
      if (existingHandle) {
        throw new AuthError(
          `Handle "@${check.normalized}" is already taken. Choose another handle.`,
          409,
          "HANDLE_TAKEN",
        );
      }
      resolvedHandle = check.normalized;
    } else {
      const baseHandle = deriveHandleFromName(parsed.displayName, parsed.email);
      resolvedHandle = await generateUniqueSlug(
        baseHandle,
        (candidate) => {
          const hit = db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.handle, candidate))
            .get();
          return Boolean(hit);
        },
        "creator",
        HANDLE_MAX_LENGTH,
      );
    }

    const workspaceSlug = await generateUniqueSlug(
      resolvedHandle,
      (candidate) => {
        const hit = db
          .select({ id: workspaces.id })
          .from(workspaces)
          .where(eq(workspaces.slug, candidate))
          .get();
        return Boolean(hit);
      },
      "studio",
    );

    // Hash password asynchronously BEFORE entering synchronous better-sqlite3 transaction
    const passwordHash = await hashPassword(parsed.password);

    const now = new Date();
    const nowIso = now.toISOString();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

    const userId = `usr_${crypto.randomUUID().replace(/-/g, "")}`;
    const workspaceId = `ws_${crypto.randomUUID().replace(/-/g, "")}`;
    const memberId = `wsm_${crypto.randomUUID().replace(/-/g, "")}`;
    const sessionId = `ses_${crypto.randomUUID().replace(/-/g, "")}`;

    const rawToken = generateRawSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const signedCookie = signSessionCookieValue(rawToken);
    const avatarPalette = pickAvatarPalette(resolvedHandle);

    const created = db.transaction((tx) => {
      const userRow = {
        id: userId,
        email: parsed.email,
        passwordHash,
        displayName: parsed.displayName,
        handle: resolvedHandle,
        bio: "",
        avatarPalette,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      tx.insert(users).values(userRow).run();

      const workspaceRow = {
        id: workspaceId,
        name: `${parsed.displayName}'s Studio`,
        slug: workspaceSlug,
        ownerId: userId,
        plan: "free" as const,
        monthlyVisitsUsed: 0,
        storageBytesUsed: 0,
        aiCreditsUsed: 0,
        spendingCapCents: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      tx.insert(workspaces).values(workspaceRow).run();

      tx.insert(workspaceMembers)
        .values({
          id: memberId,
          workspaceId,
          userId,
          role: "owner",
          invitedEmail: parsed.email,
          createdAt: nowIso,
        })
        .run();

      // Auto-link any pending email invitations matching this newly registered email
      tx.update(workspaceMembers)
        .set({ userId })
        .where(
          and(
            eq(workspaceMembers.invitedEmail, parsed.email),
            isNull(workspaceMembers.userId),
          ),
        )
        .run();

      tx.insert(sessions)
        .values({
          id: sessionId,
          userId,
          tokenHash,
          expiresAt,
          createdAt: nowIso,
        })
        .run();

      return { userRow, workspaceRow };
    });

    const res = NextResponse.json(
      {
        user: toPublicUser(created.userRow),
        workspace: {
          ...created.workspaceRow,
          role: "owner" as const,
        },
        role: "owner" as const,
      },
      { status: 201 },
    );

    setSessionCookie(res, signedCookie, created.workspaceRow.id);
    return res;
  } catch (err) {
    return toErrorResponse(err);
  }
}
