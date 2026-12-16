import type { Metadata } from "next";
import { ExploreGalleryClient } from "@/components/marketing/ExploreGalleryClient";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import {
  normalizeExploreFormat,
  normalizeExploreQuery,
  normalizeExploreSort,
  queryPublicShowcases,
  type SearchParamValue,
} from "@/components/marketing/showcase-queries";
import { getCurrentSession } from "@/lib/auth/session";
import { getAppUrl } from "@/lib/env";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Explore",
  description:
    "Browse public interactive anime visual novels, character codices, kinetic storyboards, and illustrated world atlases hosted on lyra.host.",
  alternates: {
    canonical: `${getAppUrl()}/explore`,
  },
};

interface ExplorePageProps {
  searchParams: Promise<{
    q?: SearchParamValue;
    format?: SearchParamValue;
    sort?: SearchParamValue;
  }>;
}

export default async function ExplorePage({ searchParams }: ExplorePageProps) {
  const params = await searchParams;
  const initialQuery = normalizeExploreQuery(params.q);
  const initialFormat = normalizeExploreFormat(params.format);
  const initialSort = normalizeExploreSort(params.sort);

  let session = null;
  try {
    session = await getCurrentSession();
  } catch {
    session = null;
  }

  const allPublicShowcases = queryPublicShowcases({
    sort: "popular",
    limit: 200,
  });

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-stage-ground text-stage-ink">
      <MarketingHeader theme="stage" activePath="/explore" />

      <main
        id="main-content"
        className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-10 sm:px-6 sm:pt-12 lg:px-8"
      >
        <div className="mb-8">
          <h1 className="font-display text-4xl font-extrabold leading-[1.1] tracking-[-0.03em] text-stage-ink">
            Explore interactive anime showcases
          </h1>
          <p className="mt-3 max-w-[65ch] text-base leading-relaxed text-stage-muted">
            Play public community releases built in Lyra Studio or fork
            open-remix showcases directly into your own workspace.
          </p>
        </div>

        <ExploreGalleryClient
          allShowcases={allPublicShowcases}
          initialQuery={initialQuery}
          initialFormat={initialFormat}
          initialSort={initialSort}
          isAuthenticated={Boolean(session)}
        />
      </main>

      <MarketingFooter theme="stage" />
    </div>
  );
}
