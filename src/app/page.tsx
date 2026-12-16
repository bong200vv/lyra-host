import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { projects, users } from "@/db/schema";
import { getCurrentSession } from "@/lib/auth/session";
import { getHostBaseDomain } from "@/lib/env";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { buttonClasses } from "@/components/ui/Button";
import { SiteFooter } from "@/components/ui/SiteFooter";
import { SiteHeader } from "@/components/ui/SiteHeader";
import type { ProjectFormat, WorldPack } from "@/lib/types";

export const dynamic = "force-dynamic";

const FORMAT_META: Record<ProjectFormat, { label: string; tone: BadgeTone }> = {
  visual_novel: { label: "Visual novel", tone: "vermilion" },
  storyboard: { label: "Storyboard", tone: "aizome" },
  character_codex: { label: "Character codex", tone: "success" },
  world_atlas: { label: "World atlas", tone: "warning" },
};

const WORLD_PACK_META: Record<WorldPack, { label: string; dotClass: string }> = {
  kyoto_shrine: { label: "Kyoto Shrine", dotClass: "bg-vermilion" },
  shibuya_rain: { label: "Shibuya Rain", dotClass: "bg-aizome" },
  skyship_observatory: {
    label: "Skyship Observatory",
    dotClass: "bg-status-warning",
  },
  sakura_rail: { label: "Sakura Rail", dotClass: "bg-status-danger" },
  astral_library: { label: "Astral Library", dotClass: "bg-aizome-hover" },
  coastal_hilltown: {
    label: "Coastal Hilltown",
    dotClass: "bg-status-success",
  },
};

export default async function HomePage() {
  const db = getDb();
  const hostDomain = getHostBaseDomain();

  let session = null;
  try {
    session = await getCurrentSession();
  } catch {
    session = null;
  }

  const publishedRows = db
    .select({
      id: projects.id,
      title: projects.title,
      slug: projects.slug,
      tagline: projects.tagline,
      format: projects.format,
      coverWorldPack: projects.coverWorldPack,
      viewCount: projects.viewCount,
      authorDisplayName: users.displayName,
      authorHandle: users.handle,
    })
    .from(projects)
    .innerJoin(users, eq(projects.authorId, users.id))
    .where(
      and(eq(projects.visibility, "public"), eq(projects.status, "published")),
    )
    .orderBy(asc(projects.createdAt))
    .all();

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      <main id="main-content" className="flex-1">
        <section className="mx-auto max-w-6xl px-4 pb-14 pt-12 sm:px-6 sm:pb-16 sm:pt-16 lg:px-8">
          <h1 className="max-w-3xl font-display text-4xl font-extrabold leading-[1.08] tracking-[-0.03em] text-ink-primary sm:text-5xl">
            Direct and publish interactive anime worlds on .host
          </h1>

          <p className="mt-5 max-w-[62ch] text-lg leading-relaxed text-ink-secondary">
            Author branching visual novels, character codices, kinetic
            storyboards, and illustrated lore atlases in one browser studio,
            then ship immutable releases to live {hostDomain} URLs.
          </p>

          <div className="mt-8 flex min-w-0 flex-wrap items-center gap-3">
            {session ? (
              <>
                <Link
                  href="#showcases"
                  className={buttonClasses({ variant: "primary", size: "lg" })}
                >
                  Browse published showcases
                </Link>
                <p className="min-w-0 max-w-full break-words [overflow-wrap:anywhere] text-sm font-medium text-ink-secondary">
                  Signed in as{" "}
                  <span className="font-mono text-ink-primary">
                    @{session.user.handle}
                  </span>{" "}
                  · {session.workspace.name} ({session.workspace.plan} plan)
                </p>
              </>
            ) : (
              <>
                <Link
                  href="/signup"
                  className={buttonClasses({ variant: "primary", size: "lg" })}
                >
                  Create free studio
                </Link>
                <Link
                  href="/login"
                  className={buttonClasses({ variant: "secondary", size: "lg" })}
                >
                  Sign in with demo account
                </Link>
              </>
            )}
          </div>

          <dl className="mt-12 grid grid-cols-1 gap-6 border-t border-line-hairline pt-8 sm:grid-cols-3">
            <div id="formats">
              <dt className="font-display text-base font-bold text-ink-primary">
                Four interactive formats
              </dt>
              <dd className="mt-2 text-sm leading-relaxed text-ink-secondary">
                Visual novels, character codices, scene storyboards, and world
                atlases authored from structured scenes and branching dialogue.
              </dd>
            </div>
            <div id="hosting">
              <dt className="font-display text-base font-bold text-ink-primary">
                Immutable .host releases
              </dt>
              <dd className="mt-2 text-sm leading-relaxed text-ink-secondary">
                Every publish freezes a versioned snapshot at a dedicated slug
                URL with atomic rollback and isolated iframe embeds.
              </dd>
            </div>
            <div id="workspaces">
              <dt className="font-display text-base font-bold text-ink-primary">
                Multi-tenant workspaces
              </dt>
              <dd className="mt-2 text-sm leading-relaxed text-ink-secondary">
                Personal and team studios with owner, admin, editor, and viewer
                roles plus explicit plan quotas.
              </dd>
            </div>
          </dl>
        </section>

        <section
          id="showcases"
          className="mx-auto max-w-6xl border-t border-line-hairline px-4 py-14 sm:px-6 lg:px-8"
        >
          <h2 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink-primary sm:text-3xl">
            Published anime showcases
          </h2>
          <p className="mt-2 max-w-[65ch] text-base text-ink-secondary">
            Live works loaded from the Lyra database across all four studio
            formats and six illustrated world packs.
          </p>

          {publishedRows.length === 0 ? (
            <div className="mt-8 rounded-lg border border-line-hairline bg-paper-elevated p-6">
              <p className="text-base text-ink-secondary">
                No public showcases are seeded yet. Run{" "}
                <code className="font-mono text-sm text-aizome">
                  npm run db:seed
                </code>{" "}
                to populate the six starter anime worlds.
              </p>
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {publishedRows.map((project) => {
                const fmt = FORMAT_META[project.format];
                const world = WORLD_PACK_META[project.coverWorldPack];
                return (
                  <article
                    key={project.id}
                    className="flex flex-col justify-between rounded-lg border border-line-hairline bg-paper-elevated p-6"
                  >
                    <div>
                      <h3 className="font-display text-xl font-semibold tracking-[-0.015em] text-ink-primary">
                        {project.title}
                      </h3>

                      <div className="mt-3 flex flex-wrap items-center gap-2.5">
                        <Badge tone={fmt.tone}>{fmt.label}</Badge>
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary">
                          <span
                            aria-hidden="true"
                            className={`h-2.5 w-2.5 shrink-0 rounded-full ${world.dotClass}`}
                          />
                          {world.label}
                        </span>
                      </div>

                      <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                        {project.tagline}
                      </p>
                    </div>

                    <div className="mt-5 flex min-w-0 items-center justify-between gap-3 border-t border-line-hairline pt-4 text-xs text-ink-secondary">
                      <span className="min-w-0 max-w-[45%] truncate font-medium">
                        @{project.authorHandle}
                      </span>
                      <code className="min-w-0 truncate font-mono text-xs text-aizome">
                        {hostDomain}/s/{project.slug}
                      </code>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
