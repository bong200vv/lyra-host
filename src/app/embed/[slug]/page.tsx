import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EmbedViewer, type EmbedViewerData } from "@/components/viewer";
import { buildHostedProjectUrl } from "@/lib/env";
import { resolveHostedAccessBySlug } from "@/lib/publishing";

export const dynamic = "force-dynamic";

interface EmbedPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: EmbedPageProps): Promise<Metadata> {
  const { slug } = await params;
  const outcome = await resolveHostedAccessBySlug(slug, { mode: "embed" });

  return {
    title:
      outcome.kind === "allowed" && outcome.snapshot
        ? `${outcome.snapshot.project.title} · Embed`
        : "Embed Unavailable",
    robots: { index: false, follow: false },
  };
}

export default async function EmbedShowcasePage({ params }: EmbedPageProps) {
  const { slug } = await params;
  const outcome = await resolveHostedAccessBySlug(slug, { mode: "embed" });

  if (outcome.kind === "not_found") {
    notFound();
  }

  if (outcome.kind !== "allowed" || !outcome.snapshot) {
    // Defense-in-depth zero-leak screen (middleware returns HTTP 403 + DENY + frame-ancestors 'none')
    return (
      <main
        id="main-content"
        className="flex min-h-screen w-full items-center justify-center bg-stage-ground p-4 text-stage-ink"
      >
        <section
          aria-labelledby="embed-restricted-heading"
          className="w-full max-w-md rounded-lg border border-stage-border bg-stage-surface p-6 text-center"
        >
          <h1
            id="embed-restricted-heading"
            className="font-display text-xl font-bold text-stage-ink"
          >
            {outcome.kind === "embed_disabled"
              ? "Embedding unavailable"
              : "Access restricted"}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-stage-muted">
            {outcome.kind === "embed_disabled"
              ? "The creator has disabled iframe embedding for this showcase."
              : "This showcase cannot be embedded while access restrictions or a visit pause are active."}
          </p>
        </section>
      </main>
    );
  }

  const embedData: EmbedViewerData = {
    projectId: outcome.project.id,
    slug: outcome.project.slug,
    releaseId: outcome.release.id,
    snapshot: outcome.snapshot,
    liveUrl: buildHostedProjectUrl(outcome.project.slug),
    showPlatformBadge: outcome.showPlatformBadge,
  };

  return <EmbedViewer data={embedData} />;
}
