import { and, desc, eq, isNotNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { projects } from "@/db/schema";
import {
  getAppUrl,
  getCompanyLegalName,
  getHostBaseDomain,
} from "@/lib/env";

export const dynamic = "force-dynamic";

function sanitizeMarkdownLine(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

export async function GET() {
  const baseUrl = getAppUrl();
  const hostBaseDomain = getHostBaseDomain();
  const legalName = sanitizeMarkdownLine(getCompanyLegalName() ?? "");

  const db = getDb();
  const publicShowcases = db
    .select({
      slug: projects.slug,
      title: projects.title,
      tagline: projects.tagline,
      format: projects.format,
    })
    .from(projects)
    .where(
      and(
        eq(projects.status, "published"),
        eq(projects.visibility, "public"),
        isNotNull(projects.activeReleaseId),
      ),
    )
    .orderBy(desc(projects.updatedAt))
    .limit(20)
    .all();

  const lines: string[] = [
    `# Lyra (${hostBaseDomain})`,
    "",
    "> Interactive Anime & Visual Creative Hosting SaaS where creators author, direct, and publish playable visual novels, character codices, kinetic storyboards, and world atlases to instant .host URLs.",
    ...(legalName
      ? ["", `Operated by ${legalName} (DBA Lyra).`]
      : []),
    "",
    "## Public Routes",
    `- Home: ${baseUrl}/`,
    `- Community Explore Gallery: ${baseUrl}/explore`,
    `- Pricing & Plans: ${baseUrl}/pricing`,
    `- Documentation: ${baseUrl}/docs`,
    `- About: ${baseUrl}/about`,
    `- Privacy Policy: ${baseUrl}/privacy`,
    `- Terms of Service: ${baseUrl}/terms`,
    `- Security: ${baseUrl}/security`,
    `- XML Sitemap: ${baseUrl}/sitemap.xml`,
    `- Robots Policy: ${baseUrl}/robots.txt`,
    "",
    "## Hosted Showcases & Routing",
    `- Hosted Experience Viewer: ${baseUrl}/s/<slug>`,
    `- Sandboxed Iframe Embed: ${baseUrl}/embed/<slug>`,
    `- Wildcard Subdomain: https://<slug>.${hostBaseDomain}`,
    `- Creator Profile: ${baseUrl}/@<handle>`,
    "",
    "## Developer API, MCP & Agent Skill",
    `- OpenAPI 3.1 Specification: ${baseUrl}/api/v1/openapi.json`,
    `- REST API v1 Projects: ${baseUrl}/api/v1/projects`,
    `- HTTP JSON-RPC MCP Endpoint: ${baseUrl}/mcp (${baseUrl}/api/mcp)`,
    `- Agent Skill Guide: ${baseUrl}/skill/SKILL.md`,
    `- Health Check: ${baseUrl}/api/health`,
    "",
    "## Cloud & AI Architecture",
    "- Runtime: Next.js 15 App Router (SSR-first), deployable on Cloudflare Workers / Pages or Docker / AWS App Runner.",
    "- Database: Relational SQLite / Cloudflare D1 compatible Drizzle schema.",
    "- Object Storage: Pluggable S3-compatible storage adapter supporting Cloudflare R2 and AWS S3, plus local filesystem storage for self-hosting.",
    "- Visual & AI Pipeline: Deterministic zero-key Built-in Lyra Anime Cel Engine, pluggable Amazon Bedrock (@aws-sdk/client-bedrock-runtime) on AWS, and OpenAI-compatible BYOK creative assist adapters.",
    "",
    "## Featured Public Showcases",
    ...(publicShowcases.length > 0
      ? publicShowcases.map((item) => {
          const safeTitle = sanitizeMarkdownLine(item.title) || item.slug;
          const safeTagline = sanitizeMarkdownLine(item.tagline);
          const summary = safeTagline ? ` — ${safeTagline}` : "";
          return `- [${safeTitle}](${baseUrl}/s/${item.slug}) (${item.format})${summary}`;
        })
      : ["- No public showcases published yet."]),
    "",
  ];

  return new NextResponse(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
