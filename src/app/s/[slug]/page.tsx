import { desc, eq, sql } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { reactions } from "@/db/schema";
import {
  AccessGateView,
  HostedViewer,
  PrivateAccessView,
  QuotaPausedView,
  type HostedViewerData,
  type ViewerReactionCounts,
  type ViewerReactionItem,
} from "@/components/viewer";
import {
  buildEmbedProjectUrl,
  buildHostedProjectUrl,
  buildSubdomainUrl,
  getAppUrl,
  getHostBaseDomain,
} from "@/lib/env";
import { resolveHostedAccessBySlug } from "@/lib/publishing";

export const dynamic = "force-dynamic";

interface ShowcasePageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: ShowcasePageProps): Promise<Metadata> {
  const { slug } = await params;
  const outcome = await resolveHostedAccessBySlug(slug, { mode: "viewer" });

  switch (outcome.kind) {
    case "not_found":
      return {
        title: "Showcase Not Found",
        robots: { index: false, follow: false },
      };

    case "paused":
      return {
        title: "Showcase Paused",
        description: "This hosted showcase is currently paused.",
        robots: { index: false, follow: false },
      };

    case "forbidden_private":
      return {
        title: "Private Showcase",
        description: "Workspace access is required to view this showcase.",
        robots: { index: false, follow: false },
      };

    case "gate_password":
      return {
        title: "Protected Showcase",
        description: "Enter the access password to unlock this hosted showcase.",
        robots: { index: false, follow: false },
      };

    case "gate_email":
      return {
        title: "Viewer Access Required",
        description: "Enter your email address to unlock this hosted showcase.",
        robots: { index: false, follow: false },
      };

    case "embed_disabled":
      return {
        title: "Showcase Unavailable",
        robots: { index: false, follow: false },
      };

    case "allowed": {
      const { project, snapshot } = outcome;
      if (!snapshot) {
        return {
          title: "Showcase Not Found",
          robots: { index: false, follow: false },
        };
      }

      const title = snapshot.project.title;
      const description = (
        snapshot.project.tagline ||
        snapshot.project.description ||
        "Interactive anime showcase hosted on lyra.host."
      ).slice(0, 160);
      const liveUrl = buildHostedProjectUrl(project.slug);

      if (project.visibility === "public") {
        const ogImageUrl = `${getAppUrl()}/s/${project.slug}/og`;
        return {
          title,
          description,
          alternates: {
            canonical: liveUrl,
          },
          openGraph: {
            type: "article",
            siteName: "Lyra",
            title,
            description,
            url: liveUrl,
            images: [
              {
                url: ogImageUrl,
                width: 1200,
                height: 630,
                alt: title,
              },
            ],
          },
          twitter: {
            card: "summary_large_image",
            title,
            description,
            images: [ogImageUrl],
          },
        };
      }

      return {
        title,
        description,
        robots: { index: false, follow: false },
        openGraph: {
          type: "article",
          siteName: "Lyra",
          title,
          description,
          url: liveUrl,
        },
      };
    }
  }
}

function loadInitialViewerReactions(
  projectId: string,
  projectReactionCount: number,
): {
  counts: ViewerReactionCounts;
  recent: ViewerReactionItem[];
} {
  const db = getDb();
  const grouped = db
    .select({
      kind: reactions.kind,
      count: sql<number>`COUNT(*)`,
    })
    .from(reactions)
    .where(eq(reactions.projectId, projectId))
    .groupBy(reactions.kind)
    .all();

  let applause = 0;
  let spark = 0;
  let bookmark = 0;
  for (const row of grouped) {
    const val = Number(row.count) || 0;
    if (row.kind === "applause") {
      applause = val;
    } else if (row.kind === "spark") {
      spark = val;
    } else if (row.kind === "bookmark") {
      bookmark = val;
    }
  }

  const latestRows = db
    .select({
      id: reactions.id,
      kind: reactions.kind,
      comment: reactions.comment,
      createdAt: reactions.createdAt,
    })
    .from(reactions)
    .where(eq(reactions.projectId, projectId))
    .orderBy(desc(reactions.createdAt))
    .limit(24)
    .all();

  const recent = latestRows
    .filter((entry) => entry.comment.trim().length > 0)
    .slice(0, 6);

  const total = Math.max(projectReactionCount, applause + spark + bookmark);

  return {
    counts: { applause, spark, bookmark, total },
    recent,
  };
}

export default async function HostedShowcasePage({ params }: ShowcasePageProps) {
  const { slug } = await params;
  const outcome = await resolveHostedAccessBySlug(slug, { mode: "viewer" });

  switch (outcome.kind) {
    case "not_found":
    case "embed_disabled":
      notFound();

    case "paused":
      return <QuotaPausedView reason={outcome.reason} />;

    case "forbidden_private":
      return <PrivateAccessView slug={outcome.slug} />;

    case "gate_password":
      return (
        <AccessGateView
          mode="password"
          projectId={outcome.projectId}
          slug={outcome.slug}
        />
      );

    case "gate_email":
      return (
        <AccessGateView
          mode="email_gate"
          projectId={outcome.projectId}
          slug={outcome.slug}
        />
      );

    case "allowed": {
      const { project, release, snapshot } = outcome;
      if (!snapshot) {
        notFound();
      }

      const initialReactions = loadInitialViewerReactions(
        project.id,
        project.reactionCount,
      );

      const viewerData: HostedViewerData = {
        projectId: project.id,
        slug: project.slug,
        visibility: project.visibility,
        allowEmbed: project.allowEmbed === 1,
        allowFork: project.allowFork === 1,
        releaseId: release.id,
        versionNumber: release.versionNumber,
        publishedAt: snapshot.publishedAt || release.createdAt,
        snapshot,
        showPlatformBadge: outcome.showPlatformBadge,
        isWorkspaceMember: outcome.isWorkspaceMember,
        isAuthenticated: outcome.isAuthenticated,
        liveUrl: buildHostedProjectUrl(project.slug),
        embedUrl: buildEmbedProjectUrl(project.slug),
        subdomainUrl: buildSubdomainUrl(project.slug),
        hostBaseDomain: getHostBaseDomain(),
        initialReactions,
      };

      return <HostedViewer data={viewerData} />;
    }
  }
}
