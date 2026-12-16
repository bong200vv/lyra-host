import crypto from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { getDb } from "@/db";
import { sessions, users, workspaceMembers, workspaces } from "@/db/schema";
import {
  DEFAULT_SESSION_COOKIE_NAME,
  getAppUrl,
  getSessionCookieName,
  getSessionSecret,
} from "@/lib/env";
import type { SessionContext, WorkspaceSummary } from "@/lib/types";
import { toPublicUser } from "./errors";

export const SESSION_COOKIE_NAME = DEFAULT_SESSION_COOKIE_NAME;
export const WORKSPACE_COOKIE_NAME = "lyra_workspace";
export const SESSION_TTL_SECONDS = 14 * 24 * 60 * 60;
export const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;

export function generateRawSessionToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function signSessionCookieValue(rawToken: string): string {
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(rawToken)
    .digest("base64url");
  return `${rawToken}.${sig}`;
}

export function verifySignedSessionCookie(
  cookieValue: string | null | undefined,
): string | null {
  if (!cookieValue || typeof cookieValue !== "string") {
    return null;
  }

  const parts = cookieValue.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return null;
  }

  const [rawToken, providedSig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(rawToken)
    .digest("base64url");

  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    return null;
  }

  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  return rawToken;
}

export function parseCookieHeader(
  cookieHeader: string | null,
): Record<string, string> {
  const out: Record<string, string> = Object.create(null);
  if (!cookieHeader) {
    return out;
  }

  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) {
      continue;
    }
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) {
      continue;
    }
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }

  return out;
}

export async function readAuthCookies(
  req?: Request,
): Promise<{ sessionCookie: string | null; workspaceId: string | null }> {
  const sessionCookieName = getSessionCookieName();
  if (req) {
    const parsed = parseCookieHeader(req.headers.get("cookie"));
    return {
      sessionCookie: parsed[sessionCookieName] ?? null,
      workspaceId: parsed[WORKSPACE_COOKIE_NAME] ?? null,
    };
  }

  try {
    const store = await cookies();
    return {
      sessionCookie: store.get(sessionCookieName)?.value ?? null,
      workspaceId: store.get(WORKSPACE_COOKIE_NAME)?.value ?? null,
    };
  } catch {
    return {
      sessionCookie: null,
      workspaceId: null,
    };
  }
}

export function isSecureCookie(): boolean {
  return (
    process.env.NODE_ENV === "production" &&
    getAppUrl().startsWith("https://")
  );
}

export function setSessionCookie(
  res: NextResponse,
  signedValue: string,
  workspaceId?: string,
): void {
  const baseOptions = {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: isSecureCookie(),
    maxAge: SESSION_TTL_SECONDS,
  };

  res.cookies.set(getSessionCookieName(), signedValue, baseOptions);
  if (workspaceId) {
    res.cookies.set(WORKSPACE_COOKIE_NAME, workspaceId, baseOptions);
  }
}

export function clearSessionCookie(res: NextResponse): void {
  const clearOptions = {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: isSecureCookie(),
    maxAge: 0,
    expires: new Date(0),
  };

  res.cookies.set(getSessionCookieName(), "", clearOptions);
  res.cookies.set(WORKSPACE_COOKIE_NAME, "", clearOptions);
}

export async function createSession(userId: string): Promise<{
  sessionId: string;
  rawToken: string;
  tokenHash: string;
  signedCookie: string;
  expiresAt: string;
}> {
  const db = getDb();
  const sessionId = `ses_${crypto.randomUUID().replace(/-/g, "")}`;
  const rawToken = generateRawSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const signedCookie = signSessionCookieValue(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  db.insert(sessions)
    .values({
      id: sessionId,
      userId,
      tokenHash,
      expiresAt,
      createdAt: now.toISOString(),
    })
    .run();

  return { sessionId, rawToken, tokenHash, signedCookie, expiresAt };
}

export async function revokeSessionByCookie(
  cookieValue: string | null,
): Promise<void> {
  const rawToken = verifySignedSessionCookie(cookieValue);
  if (!rawToken) {
    return;
  }

  const tokenHash = hashSessionToken(rawToken);
  const db = getDb();
  db.delete(sessions).where(eq(sessions.tokenHash, tokenHash)).run();
}

export async function getCurrentSession(
  req?: Request,
): Promise<SessionContext | null> {
  const { sessionCookie, workspaceId: preferredWorkspaceId } =
    await readAuthCookies(req);

  const rawToken = verifySignedSessionCookie(sessionCookie);
  if (!rawToken) {
    return null;
  }

  const tokenHash = hashSessionToken(rawToken);
  const db = getDb();

  const row = db
    .select({
      session: sessions,
      user: users,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.tokenHash, tokenHash))
    .get();

  if (!row) {
    return null;
  }

  const expiresAtMs = Date.parse(row.session.expiresAt);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now()) {
    db.delete(sessions).where(eq(sessions.id, row.session.id)).run();
    return null;
  }

  const membershipRows = db
    .select({
      workspace: workspaces,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(eq(workspaceMembers.userId, row.user.id))
    .orderBy(asc(workspaces.createdAt))
    .all();

  if (membershipRows.length === 0) {
    return null;
  }

  const allWorkspaces: WorkspaceSummary[] = membershipRows.map((entry) => ({
    ...entry.workspace,
    role: entry.role,
  }));

  const activeWorkspace =
    (preferredWorkspaceId
      ? allWorkspaces.find((ws) => ws.id === preferredWorkspaceId)
      : undefined) ??
    allWorkspaces.find((ws) => ws.ownerId === row.user.id) ??
    allWorkspaces[0];

  return {
    sessionId: row.session.id,
    user: toPublicUser(row.user),
    workspace: activeWorkspace,
    role: activeWorkspace.role,
    workspaces: allWorkspaces,
  };
}
