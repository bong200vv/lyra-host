import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { projects, releases, workspaces } from "@/db/schema";
import {
  escapeXml,
  renderWorldBackdropSvg,
  sanitizeColor,
} from "@/lib/anime-art";
import { getHostBaseDomain } from "@/lib/env";
import { hasMonthlyVisitsQuota } from "@/lib/plans";
import { parseReleaseSnapshot } from "@/lib/publishing/snapshot";

export const dynamic = "force-dynamic";

/**
 * Strictly public-only 1200x630 Open Graph SVG card for hosted showcases.
 * Returns HTTP 404 for drafts, paused, quota-exceeded, unlisted, private, or gated projects.
 */
export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug: rawSlug } = await context.params;
  const slug = rawSlug.trim().toLowerCase();

  if (!slug) {
    return new NextResponse("Not Found", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const db = getDb();
  const row = db
    .select({
      project: projects,
      workspace: workspaces,
    })
    .from(projects)
    .innerJoin(workspaces, eq(projects.workspaceId, workspaces.id))
    .where(eq(projects.slug, slug))
    .get();

  if (
    !row ||
    row.project.status !== "published" ||
    row.project.visibility !== "public" ||
    !row.project.activeReleaseId ||
    !hasMonthlyVisitsQuota(row.workspace.plan, row.workspace.monthlyVisitsUsed)
      .allowed
  ) {
    return new NextResponse("Not Found", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const release = db
    .select()
    .from(releases)
    .where(
      and(
        eq(releases.id, row.project.activeReleaseId),
        eq(releases.projectId, row.project.id),
      ),
    )
    .get();

  if (!release) {
    return new NextResponse("Not Found", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const snapshot = parseReleaseSnapshot(release.snapshotJson);
  if (!snapshot) {
    return new NextResponse("Not Found", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const accent = sanitizeColor(snapshot.project.coverAccent, "#c50516");
  const rawBackdrop = renderWorldBackdropSvg(
    snapshot.project.coverWorldPack,
    "dusk",
    accent,
    { idPrefix: "ogbg", width: 1200, height: 630 },
  );

  // Embed generated backdrop SVG cleanly as a nested viewport inside 1200x630 card
  const nestedBackdrop = rawBackdrop.replace(
    "<svg ",
    '<svg x="0" y="0" preserveAspectRatio="xMidYMid slice" ',
  );

  const safeTitle = escapeXml(snapshot.project.title, 72);
  const safeTagline = escapeXml(
    snapshot.project.tagline ||
      snapshot.project.description ||
      "Interactive anime showcase",
    110,
  );
  const safeAuthor = escapeXml(
    `${snapshot.project.author.displayName} (@${snapshot.project.author.handle})`,
    64,
  );
  const safeDomain = escapeXml(`${row.project.slug}.${getHostBaseDomain()}`, 80);

  const ogSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${safeTitle}">
  <title>${safeTitle}</title>
  <defs>
    <linearGradient id="og-scrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#141824" stop-opacity="0.16" />
      <stop offset="50%" stop-color="#141824" stop-opacity="0.52" />
      <stop offset="100%" stop-color="#141824" stop-opacity="0.94" />
    </linearGradient>
  </defs>
  ${nestedBackdrop}
  <rect x="0" y="0" width="1200" height="630" fill="url(#og-scrim)" />
  <rect x="64" y="48" width="12" height="44" rx="2" fill="${accent}" />
  <text x="92" y="79" fill="#f4f6fb" font-family="system-ui, -apple-system, sans-serif" font-size="24" font-weight="700" letter-spacing="0.02em">lyra.host</text>
  <text x="1136" y="79" text-anchor="end" fill="#c7cfde" font-family="ui-monospace, monospace" font-size="20" font-weight="500">${safeDomain}</text>
  <text x="64" y="458" fill="#f7f9fc" font-family="system-ui, -apple-system, sans-serif" font-size="56" font-weight="800">${safeTitle}</text>
  <text x="64" y="512" fill="#d7deeb" font-family="system-ui, -apple-system, sans-serif" font-size="26" font-weight="500">${safeTagline}</text>
  <text x="64" y="572" fill="#b7c2d6" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="600">by ${safeAuthor}</text>
</svg>`;

  return new NextResponse(ogSvg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
