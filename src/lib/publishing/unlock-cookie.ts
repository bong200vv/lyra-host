import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import type { ProjectRow } from "@/db/schema";
import { isSecureCookie, parseCookieHeader } from "@/lib/auth/session";
import { getSessionSecret } from "@/lib/env";

export type GatedVisibility = "password" | "email_gate";

export const UNLOCK_COOKIE_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

interface UnlockCookiePayload {
  v: 1;
  pid: string;
  kind: GatedVisibility;
  fp: string;
  exp: number;
}

export function getUnlockCookieName(projectId: string): string {
  const hash16 = crypto
    .createHash("sha256")
    .update(projectId)
    .digest("hex")
    .slice(0, 16);
  return `lyra_unlock_${hash16}`;
}

export function computeUnlockFingerprint(
  kind: GatedVisibility,
  accessPasswordHash: string | null,
): string | null {
  if (kind === "email_gate") {
    return "email_gate";
  }
  if (!accessPasswordHash || accessPasswordHash.trim().length === 0) {
    return null;
  }
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(`lyra-unlock-pw-fp:${accessPasswordHash}`)
    .digest("base64url")
    .slice(0, 16);
}

export function createProjectUnlockCookieValue(
  project: {
    id: string;
    visibility: GatedVisibility;
    accessPasswordHash: string | null;
  },
  ttlSeconds = UNLOCK_COOKIE_TTL_SECONDS,
): string {
  const fp = computeUnlockFingerprint(
    project.visibility,
    project.accessPasswordHash,
  );
  if (!fp) {
    throw new Error(
      "Cannot create password unlock cookie without an access password hash.",
    );
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: UnlockCookiePayload = {
    v: 1,
    pid: project.id,
    kind: project.visibility,
    fp,
    exp: nowSec + Math.max(1, Math.floor(ttlSeconds)),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  const sigB64 = crypto
    .createHmac("sha256", getSessionSecret())
    .update(`lyra-unlock-v1:${payloadB64}`)
    .digest("base64url");
  return `${payloadB64}.${sigB64}`;
}

export function verifyProjectUnlockCookie(
  cookieValue: string | null | undefined,
  project: Pick<ProjectRow, "id" | "visibility" | "accessPasswordHash">,
): boolean {
  if (!cookieValue || typeof cookieValue !== "string") {
    return false;
  }
  if (
    project.visibility !== "password" &&
    project.visibility !== "email_gate"
  ) {
    return false;
  }

  const expectedFp = computeUnlockFingerprint(
    project.visibility,
    project.accessPasswordHash,
  );
  if (!expectedFp) {
    return false;
  }

  const parts = cookieValue.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return false;
  }

  const [payloadB64, providedSig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(`lyra-unlock-v1:${payloadB64}`)
    .digest("base64url");

  const providedSigBuf = Buffer.from(providedSig, "utf8");
  const expectedSigBuf = Buffer.from(expectedSig, "utf8");
  if (
    providedSigBuf.length !== expectedSigBuf.length ||
    !crypto.timingSafeEqual(providedSigBuf, expectedSigBuf)
  ) {
    return false;
  }

  let parsed: Partial<UnlockCookiePayload>;
  try {
    const raw = Buffer.from(payloadB64, "base64url").toString("utf8");
    const decoded: unknown = JSON.parse(raw);
    if (!decoded || typeof decoded !== "object") {
      return false;
    }
    parsed = decoded as Partial<UnlockCookiePayload>;
  } catch {
    return false;
  }

  if (
    parsed.v !== 1 ||
    parsed.pid !== project.id ||
    parsed.kind !== project.visibility ||
    typeof parsed.fp !== "string" ||
    typeof parsed.exp !== "number" ||
    !Number.isFinite(parsed.exp)
  ) {
    return false;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (parsed.exp <= nowSec) {
    return false;
  }

  const providedFpBuf = Buffer.from(parsed.fp, "utf8");
  const expectedFpBuf = Buffer.from(expectedFp, "utf8");
  if (
    providedFpBuf.length !== expectedFpBuf.length ||
    !crypto.timingSafeEqual(providedFpBuf, expectedFpBuf)
  ) {
    return false;
  }

  return true;
}

export function setProjectUnlockCookie(
  res: NextResponse,
  project: {
    id: string;
    visibility: GatedVisibility;
    accessPasswordHash: string | null;
  },
  ttlSeconds = UNLOCK_COOKIE_TTL_SECONDS,
): void {
  const value = createProjectUnlockCookieValue(project, ttlSeconds);
  res.cookies.set(getUnlockCookieName(project.id), value, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isSecureCookie(),
    maxAge: ttlSeconds,
  });
}

export function clearProjectUnlockCookie(
  res: NextResponse,
  projectId: string,
): void {
  res.cookies.set(getUnlockCookieName(projectId), "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isSecureCookie(),
    maxAge: 0,
    expires: new Date(0),
  });
}

export async function readProjectUnlockCookie(
  projectId: string,
  req?: Request,
): Promise<string | null> {
  const cookieName = getUnlockCookieName(projectId);
  if (req) {
    const parsed = parseCookieHeader(req.headers.get("cookie"));
    return parsed[cookieName] ?? null;
  }

  try {
    const store = await cookies();
    return store.get(cookieName)?.value ?? null;
  } catch {
    return null;
  }
}

export async function hasValidProjectUnlockCookie(
  project: Pick<ProjectRow, "id" | "visibility" | "accessPasswordHash">,
  req?: Request,
): Promise<boolean> {
  const value = await readProjectUnlockCookie(project.id, req);
  return verifyProjectUnlockCookie(value, project);
}
