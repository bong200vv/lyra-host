import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { FallbackArtworkImage } from "@/components/anime/FallbackArtworkImage";
import { HeroInteractiveStage } from "@/components/marketing/HeroInteractiveStage";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { ShowcaseCard } from "@/components/marketing/ShowcaseCard";
import {
  loadHeroShowcaseDemo,
  queryPublicShowcases,
} from "@/components/marketing/showcase-queries";
import { buttonClasses } from "@/components/ui/Button";
import {
  getWorldBackdropMediaUrls,
  WORLD_PACK_CATALOG,
  WORLD_PACK_HERO_TIME,
  renderWorldBackdropSvg,
  svgToDataUri,
} from "@/lib/anime-art";
import { getCurrentSession } from "@/lib/auth/session";
import { getHostBaseDomain } from "@/lib/env";
import { PLANS } from "@/lib/plans";
import { PLAN_IDS } from "@/lib/types";

export const dynamic = "force-dynamic";

const FORMAT_DETAILS = [
  {
    name: "Visual novels",
    summary:
      "Branching scene graphs with choice targets, five character emotions, stage positioning, and dialogue pacing.",
    detail: "Interactive choice decks and live Play Mode testing",
  },
  {
    name: "Character codices",
    summary:
      "Cast dossiers pairing cel-shaded character portraits with epithets, Japanese names, lore biographies, and attribute bars.",
    detail: "Deterministic SVG portraits with five outfits and hairstyles",
  },
  {
    name: "Kinetic storyboards",
    summary:
      "Shot-by-shot camera direction sheets with dawn, day, dusk, and night palettes plus reduced-motion safe atmosphere layers.",
    detail: "Sakura, rain, speedlines, embers, and starlight overlays",
  },
  {
    name: "World atlases",
    summary:
      "Illustrated setting compendiums combining architectural backdrops, linked locations, and public creator discovery.",
    detail: "Shareable /s/slug URLs, QR codes, and sandboxed embeds",
  },
] as const;

export default async function HomePage() {
  const hostDomain = getHostBaseDomain();

  let session = null;
  try {
    session = await getCurrentSession();
  } catch {
    session = null;
  }

  const heroDemo = loadHeroShowcaseDemo();
  const featuredShowcases = queryPublicShowcases({ sort: "popular", limit: 6 });

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-paper-ground text-ink-primary">
      <MarketingHeader theme="paper" activePath="/" />

      <main id="main-content" className="flex-1">
        {/* Hero: Balanced 12-column opening with live playable anime stage */}
        <section className="mx-auto max-w-6xl px-4 pb-14 pt-8 sm:px-6 sm:pt-12 lg:px-8">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start lg:gap-10">
            <div className="min-w-0 lg:col-span-5">
              <h1 className="font-display text-4xl font-extrabold leading-[1.08] tracking-[-0.03em] text-ink-primary sm:text-5xl">
                Direct and host interactive anime worlds
              </h1>

              <p className="mt-4 max-w-[46ch] text-base leading-relaxed text-ink-secondary sm:text-lg">
                Author branching visual novels, character codices, kinetic
                storyboards, and world atlases in one browser studio, then
                publish immutable releases straight to live {hostDomain} URLs.
              </p>

              <div className="mt-6 flex min-w-0 flex-wrap items-center gap-3">
                {session ? (
                  <>
                    <Link
                      href="/dashboard"
                      className={buttonClasses({
                        variant: "primary",
                        size: "lg",
                      })}
                    >
                      Open Dashboard
                    </Link>
                    <Link
                      href="/studio"
                      className={buttonClasses({
                        variant: "secondary",
                        size: "lg",
                      })}
                    >
                      Open Studio
                    </Link>
                  </>
                ) : (
                  <>
                    <Link
                      href="/signup"
                      className={buttonClasses({
                        variant: "primary",
                        size: "lg",
                      })}
                    >
                      Start free studio
                    </Link>
                    <Link
                      href="/explore"
                      className={buttonClasses({
                        variant: "secondary",
                        size: "lg",
                      })}
                    >
                      Explore gallery
                    </Link>
                  </>
                )}
              </div>

              {session ? (
                <p className="mt-3 min-w-0 break-words [overflow-wrap:anywhere] text-xs font-medium text-ink-secondary">
                  Signed in as{" "}
                  <span className="font-mono text-ink-primary">
                    @{session.user.handle}
                  </span>{" "}
                  · {session.workspace.name} ({session.workspace.plan} plan)
                </p>
              ) : null}

              <dl className="mt-8 grid grid-cols-3 gap-4 border-t border-line-hairline pt-6">
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-ink-secondary">
                    Cel world packs
                  </dt>
                  <dd className="mt-1 font-display text-2xl font-bold tabular-nums text-ink-primary">
                    6
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-ink-secondary">
                    Studio formats
                  </dt>
                  <dd className="mt-1 font-display text-2xl font-bold tabular-nums text-ink-primary">
                    4
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-ink-secondary">
                    Atomic rollbacks
                  </dt>
                  <dd className="mt-1 font-mono text-2xl font-bold tabular-nums text-ink-primary">
                    v1..vN
                  </dd>
                </div>
              </dl>
            </div>

            <div className="min-w-0 lg:col-span-7">
              <HeroInteractiveStage demo={heroDemo} hostDomain={hostDomain} />
            </div>
          </div>
        </section>

        {/* Formats & Built-in Cel World Packs */}
        <section
          id="formats"
          className="mx-auto max-w-6xl border-t border-line-hairline px-4 py-14 sm:px-6 sm:py-16 lg:px-8"
        >
          <h2 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink-primary sm:text-3xl">
            Four interactive formats and six built-in cel worlds
          </h2>
          <p className="mt-3 max-w-[65ch] text-base leading-relaxed text-ink-secondary">
            Every workspace ships with the deterministic Lyra Cel Engine, giving
            authors production-ready Japanese animation backdrops and character
            portraits live in the browser without requiring external API keys.
          </p>

          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
            {FORMAT_DETAILS.map((fmt) => (
              <div
                key={fmt.name}
                className="flex min-w-0 flex-col justify-between rounded-lg border border-line-hairline bg-paper-elevated p-6"
              >
                <div>
                  <h3 className="font-display text-lg font-semibold tracking-[-0.015em] text-ink-primary">
                    {fmt.name}
                  </h3>
                  <p className="mt-2 max-w-[60ch] text-sm leading-relaxed text-ink-secondary">
                    {fmt.summary}
                  </p>
                </div>
                <p className="mt-4 border-t border-line-hairline pt-3 text-xs font-medium text-aizome">
                  {fmt.detail}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {WORLD_PACK_CATALOG.map((pack, idx) => {
              const heroTime = WORLD_PACK_HERO_TIME[pack.id] ?? "dusk";
              const fallbackThumbUri = svgToDataUri(
                renderWorldBackdropSvg(pack.id, heroTime, pack.defaultAccent, {
                  idPrefix: `wp${idx}`,
                }),
              );
              const { thumbUrl } = getWorldBackdropMediaUrls(pack.id, heroTime);
              return (
                <figure
                  key={pack.id}
                  className="overflow-hidden rounded-md border border-line-hairline bg-paper-elevated"
                >
                  <div className="aspect-[16/9] w-full bg-stage-ground">
                    <FallbackArtworkImage
                      primarySrc={thumbUrl}
                      fallbackSrc={fallbackThumbUri}
                      alt={`${pack.label} cel artwork pack`}
                      width={480}
                      height={270}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <figcaption className="px-3 py-2 text-xs font-semibold text-ink-primary">
                    {pack.label}
                  </figcaption>
                </figure>
              );
            })}
          </div>
        </section>

        {/* Hosting & Multi-Tenant Workspaces Architecture */}
        <section className="mx-auto max-w-6xl border-t border-line-hairline px-4 py-14 sm:px-6 sm:py-16 lg:px-8">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-2 lg:gap-12">
            <div id="hosting" className="min-w-0">
              <h2 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink-primary sm:text-3xl">
                Instant .host publishing and access gates
              </h2>
              <p className="mt-3 max-w-[60ch] text-base leading-relaxed text-ink-secondary">
                Publish immutable SHA-256 verified release snapshots to dedicated
                slugs, wildcard subdomains, and custom domains with single-click
                rollback and built-in privacy-first analytics.
              </p>

              <ul className="mt-6 space-y-3 border-t border-line-hairline pt-5 text-sm leading-relaxed text-ink-secondary text-pretty">
                <li>
                  <strong className="font-semibold text-ink-primary">
                    Hosted URLs and embeds:
                  </strong>{" "}
                  Serve every production at{" "}
                  <code className="font-mono text-xs text-aizome">
                    /s/&lt;slug&gt;
                  </code>
                  ,{" "}
                  <code className="font-mono text-xs text-aizome">
                    &lt;slug&gt;.{hostDomain}
                  </code>
                  , or sandboxed{" "}
                  <code className="font-mono text-xs text-aizome">
                    /embed/&lt;slug&gt;
                  </code>{" "}
                  iframes with inline SVG QR codes.
                </li>
                <li>
                  <strong className="font-semibold text-ink-primary">
                    Custom domain verification:
                  </strong>{" "}
                  Connect studio domains with guided CNAME, TXT ownership, and
                  CAA TLS records verified directly from your dashboard.
                </li>
                <li>
                  <strong className="font-semibold text-ink-primary">
                    Five visibility gates:
                  </strong>{" "}
                  Ship Public showcases to Explore, share Unlisted links, or lock
                  releases behind Private workspace auth, Password gates, or
                  Email lead capture with CSV export.
                </li>
              </ul>
            </div>

            <div
              id="workspaces"
              className="min-w-0 border-t border-line-hairline pt-10 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0"
            >
              <h2 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink-primary sm:text-3xl">
                Team workspaces and pluggable cloud architecture
              </h2>
              <p className="mt-3 max-w-[60ch] text-base leading-relaxed text-ink-secondary">
                Collaborate across personal and studio workspaces with role-based
                access control, metered commercial plans, and portable cloud
                runtime adapters.
              </p>

              <ul className="mt-6 space-y-3 border-t border-line-hairline pt-5 text-sm leading-relaxed text-ink-secondary text-pretty">
                <li>
                  <strong className="font-semibold text-ink-primary">
                    Multi-tenant RBAC:
                  </strong>{" "}
                  Assign Owner, Admin, Editor, and Viewer permissions per
                  workspace with last-owner protection and live seat quotas.
                </li>
                <li>
                  <strong className="font-semibold text-ink-primary">
                    Flexible creative assist:
                  </strong>{" "}
                  Run the zero-key Built-in Lyra Cel Engine out of the box, or
                  connect Amazon Bedrock on AWS or your own BYOK HTTPS model
                  endpoint for script and art-direction drafting.
                </li>
                <li>
                  <strong className="font-semibold text-ink-primary">
                    Cloudflare and AWS portable stack:
                  </strong>{" "}
                  Built on SSR Next.js 15, Cloudflare D1-compatible SQLite
                  migrations, dual R2 and Amazon S3 object storage, Workers KV
                  edge caching, REST API v1, and HTTP MCP tooling.
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* Published Community Showcases */}
        <section
          id="showcases"
          className="mx-auto max-w-6xl border-t border-line-hairline px-4 py-14 sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink-primary sm:text-3xl">
                Published anime showcases
              </h2>
              <p className="mt-2 max-w-[65ch] text-base text-ink-secondary">
                Play live community releases across visual novels, character
                codices, kinetic storyboards, and illustrated world atlases.
              </p>
            </div>
            <Link
              href="/explore"
              className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-aizome underline-offset-4 hover:text-aizome-hover hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
            >
              <span>Explore all showcases</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>

          {featuredShowcases.length === 0 ? (
            <div className="mt-8 rounded-lg border border-line-hairline bg-paper-elevated p-6">
              <p className="text-base text-ink-secondary">
                No public showcases are published yet. Create an account and
                publish your first interactive anime project from the studio.
              </p>
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {featuredShowcases.map((item, idx) => (
                <ShowcaseCard
                  key={item.id}
                  item={item}
                  theme="paper"
                  headingLevel="h3"
                  isAuthenticated={Boolean(session)}
                  returnPath="/"
                  showAuthor={true}
                  showFork={false}
                  cardIndex={idx}
                />
              ))}
            </div>
          )}
        </section>

        {/* Commercial Plans Summary Strip */}
        <section className="mx-auto max-w-6xl border-t border-line-hairline px-4 py-14 sm:px-6 sm:py-16 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink-primary sm:text-3xl">
                Start free, scale when your audience grows
              </h2>
              <p className="mt-2 max-w-[65ch] text-base text-ink-secondary">
                Transparent monthly workspace quotas with optional spending caps,
                instant tier switching, and zero lock-in.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/pricing"
                className={buttonClasses({ variant: "secondary", size: "md" })}
              >
                Compare all plans
              </Link>
              <Link
                href="/signup"
                className={buttonClasses({ variant: "primary", size: "md" })}
              >
                Create free studio
              </Link>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 divide-y divide-line-hairline rounded-lg border border-line-hairline bg-paper-elevated sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            {PLAN_IDS.map((planId) => {
              const plan = PLANS[planId];
              return (
                <div key={plan.id} className="min-w-0 p-5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-lg font-bold text-ink-primary">
                      {plan.name}
                    </h3>
                    <p className="font-display text-2xl font-extrabold tabular-nums text-ink-primary">
                      ${plan.priceMonthly}
                      <span className="text-xs font-medium text-ink-secondary">
                        /mo
                      </span>
                    </p>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
                    {plan.maxProjects} showcases ·{" "}
                    {plan.maxMonthlyVisits.toLocaleString("en-US")} visits/mo ·{" "}
                    {plan.maxTeamMembers}{" "}
                    {plan.maxTeamMembers === 1 ? "seat" : "seats"}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <MarketingFooter theme="paper" />
    </div>
  );
}
