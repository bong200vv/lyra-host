import type { NextRequest } from "next/server";
import { handleMiddleware } from "@/lib/domains/middleware-core";

export async function middleware(req: NextRequest) {
  return handleMiddleware(req);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|fonts/|media/|favicon\\.ico|icon\\.svg|api/publish/access-check).*)",
  ],
};
