import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { ShowcaseCard } from "@/components/marketing/ShowcaseCard";
import { queryCreatorProfileByHandle } from "@/components/marketing/showcase-queries";
import { getCurrentSession } from "@/lib/auth/session";
import { getAppUrl } from "@/lib/env";

export const dynamic = "force-dynamic";

interface CreatorProfilePageProps {
  params: Promise<{ handle: string }>;
}

const AVATAR_PALETTE_CLASSES: Readonly<Record<string, string>> = {
  vermilion: "border-vermilion bg-vermilion text-paper-elevated",
  aizome: "border-aizome bg-aizome text-paper-elevated",
  jade: "border-status-success bg-status-success text-paper-elevated",
  amber: "border-status-warning bg-status-warning text-paper-elevated",
  slate: "border-stage-border bg-stage-surface text-stage-ink",
};

function getInitials(displayName: string, handle: string): string {
  const words = displayName.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const first = Array.from(words[0] ?? "")[0] ?? "";
    const second = Array.from(words[1] ?? "")[0] ?? "";
    return `${first}${second}`.toUpperCase();
  }
  const source = words[0] || handle || "L";
  return Array.from(source).slice(0, 2).join("").toUpperCase();
}

function formatJoinMonth(isoDate: string): string {
  const timestamp = Date.parse(isoDate);
  if (!Number.isFinite(timestamp)) {
    return "";
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(timestamp));
}

export async function generateMetadata({
  params,
}: CreatorProfilePageProps): Promise<Metadata> {
  const { handle } = await params;
  const profile = queryCreatorProfileByHandle(handle);

  if (!profile) {
    return {
      title: "Creator Not Found",
      robots: { index: false, follow: false },
    };
  }

  const { creator } = profile;
  const description =
    creator.bio.trim() ||
    `Public interactive anime showcases by @${creator.handle} on lyra.host.`;

  return {
    title: `${creator.displayName} (@${creator.handle})`,
    description,
    alternates: {
      canonical: `${getAppUrl()}/@${creator.handle}`,
    },
    openGraph: {
      title: `${creator.displayName} (@${creator.handle})`,
      description,
      url: `${getAppUrl()}/@${creator.handle}`,
    },
  };
}

export default async function CreatorProfilePage({
  params,
}: CreatorProfilePageProps) {
  const { handle } = await params;
  const profile = queryCreatorProfileByHandle(handle);

  if (!profile) {
    notFound();
  }

  let session = null;
  try {
    session = await getCurrentSession();
  } catch {
    session = null;
  }

  const { creator, showcases, totalViews, totalReactions } = profile;
  const paletteClass =
    AVATAR_PALETTE_CLASSES[creator.avatarPalette] ??
    AVATAR_PALETTE_CLASSES.slate;
  const initials = getInitials(creator.displayName, creator.handle);
  const joinMonth = formatJoinMonth(creator.createdAt);

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-stage-ground text-stage-ink">
      <MarketingHeader theme="stage" />

      <main
        id="main-content"
        className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-10 sm:px-6 sm:pt-12 lg:px-8"
      >
        <section className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <div
            aria-hidden="true"
            className={[
              "flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border font-display text-2xl font-bold",
              paletteClass,
            ].join(" ")}
          >
            {initials}
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="min-w-0 break-words [overflow-wrap:anywhere] font-display text-4xl font-extrabold leading-[1.1] tracking-[-0.03em] text-stage-ink">
              {creator.displayName}
            </h1>

            <p className="mt-1.5 min-w-0 break-words [overflow-wrap:anywhere] font-mono text-sm text-stage-muted">
              @{creator.handle}
              {joinMonth ? ` · Joined ${joinMonth}` : ""}
            </p>

            {creator.bio ? (
              <p className="mt-3 max-w-[65ch] break-words [overflow-wrap:anywhere] text-base leading-relaxed text-stage-ink">
                {creator.bio}
              </p>
            ) : null}

            <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3 border-t border-stage-border pt-4 text-sm tabular-nums">
              <div>
                <dt className="text-xs text-stage-muted">Public showcases</dt>
                <dd className="mt-0.5 font-display text-lg font-bold text-stage-ink">
                  {showcases.length}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-stage-muted">Total views</dt>
                <dd className="mt-0.5 font-display text-lg font-bold text-stage-ink">
                  {totalViews.toLocaleString("en-US")}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-stage-muted">Reactions</dt>
                <dd className="mt-0.5 font-display text-lg font-bold text-stage-ink">
                  {totalReactions.toLocaleString("en-US")}
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="mt-12 border-t border-stage-border pt-10">
          <h2 className="font-display text-2xl font-bold tracking-[-0.02em] text-stage-ink">
            Published showcases
          </h2>

          {showcases.length === 0 ? (
            <div className="mt-6 rounded-lg border border-stage-border bg-stage-surface p-8">
              <p className="text-base text-stage-ink">
                @{creator.handle} has not published any public showcases yet.
              </p>
              <div className="mt-4">
                <Link
                  href="/explore"
                  className="inline-flex min-h-11 items-center rounded-md border border-stage-border bg-stage-ground px-4 py-2.5 text-sm font-semibold text-stage-ink transition-colors duration-150 ease-editorial hover:border-stage-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
                >
                  Browse community showcases
                </Link>
              </div>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {showcases.map((item, idx) => (
                <ShowcaseCard
                  key={item.id}
                  item={item}
                  theme="stage"
                  headingLevel="h3"
                  isAuthenticated={Boolean(session)}
                  returnPath={`/@${creator.handle}`}
                  showAuthor={false}
                  showFork={true}
                  cardIndex={idx}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      <MarketingFooter theme="stage" />
    </div>
  );
}
