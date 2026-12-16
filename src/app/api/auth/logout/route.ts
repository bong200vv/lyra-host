import { NextResponse } from "next/server";
import {
  clearSessionCookie,
  readAuthCookies,
  revokeSessionByCookie,
  toErrorResponse,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { sessionCookie } = await readAuthCookies(req);
    await revokeSessionByCookie(sessionCookie);

    const res = NextResponse.json({ ok: true }, { status: 200 });
    clearSessionCookie(res);
    return res;
  } catch (err) {
    return toErrorResponse(err);
  }
}
