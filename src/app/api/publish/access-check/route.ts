import { NextResponse } from "next/server";
import { resolveHostedAccessBySlug } from "@/lib/publishing";
import type { AccessCheckDecision } from "@/lib/domains/middleware-core";

export const dynamic = "force-dynamic";

function jsonDecision(decision: AccessCheckDecision): NextResponse {
  return NextResponse.json(decision, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

/**
 * Internal Node.js access policy endpoint consulted by Edge middleware ONLY for
 * /s/[slug] and /embed/[slug] routes. Never exposes private titles, descriptions, or content.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const routeParam = url.searchParams.get("route");
  const slug = url.searchParams.get("slug")?.trim().toLowerCase() ?? "";

  if ((routeParam !== "s" && routeParam !== "embed") || !slug) {
    return jsonDecision({
      exists: false,
      status: "not_found",
      httpStatus: 404,
      allowEmbed: false,
      noIndex: true,
    });
  }

  const mode = routeParam === "embed" ? "embed" : "viewer";
  const outcome = await resolveHostedAccessBySlug(slug, {
    mode,
    req,
    parseSnapshot: false,
  });

  switch (outcome.kind) {
    case "not_found":
      return jsonDecision({
        exists: false,
        status: "not_found",
        httpStatus: 404,
        allowEmbed: false,
        noIndex: true,
      });

    case "paused":
      return jsonDecision({
        exists: true,
        status: "paused",
        httpStatus: mode === "embed" ? 403 : 200,
        allowEmbed: false,
        noIndex: true,
      });

    case "forbidden_private":
      return jsonDecision({
        exists: true,
        status: "private_denied",
        httpStatus: 403,
        allowEmbed: false,
        noIndex: true,
      });

    case "embed_disabled":
      return jsonDecision({
        exists: true,
        status: "embed_denied",
        httpStatus: 403,
        allowEmbed: false,
        noIndex: true,
      });

    case "gate_password":
    case "gate_email":
      return jsonDecision({
        exists: true,
        status: "gate_locked",
        httpStatus: mode === "embed" ? 403 : 200,
        allowEmbed: false,
        noIndex: true,
      });

    case "allowed": {
      const isPublic = outcome.project.visibility === "public";
      return jsonDecision({
        exists: true,
        status: "ok",
        httpStatus: 200,
        allowEmbed: outcome.project.allowEmbed === 1,
        noIndex: !isPublic,
      });
    }
  }
}
