import type { ReactNode } from "react";
import { MarketingFooter } from "./MarketingFooter";
import { MarketingHeader } from "./MarketingHeader";

export interface ReadPageSectionLink {
  id: string;
  label: string;
}

export interface ReadPageShellProps {
  activePath: string;
  title: string;
  lead: string;
  metaItems?: readonly string[];
  sections: readonly ReadPageSectionLink[];
  children: ReactNode;
}

/**
 * Shared Impeccable Read-mode shell for /docs, /about, /privacy, /terms, and /security.
 * Uses a single max-w-[56ch] reading column (~70-74 rendered chars/line in Manrope) with
 * horizontal section anchor navigation to prevent first-viewport column imbalance,
 * nested cards, or mobile horizontal overflow.
 */
export function ReadPageShell({
  activePath,
  title,
  lead,
  metaItems = [],
  sections,
  children,
}: ReadPageShellProps) {
  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-paper-ground text-ink-primary">
      <MarketingHeader theme="paper" activePath={activePath} />

      <main id="main-content" className="flex-1">
        <article className="mx-auto max-w-4xl px-4 pb-20 pt-10 sm:px-6 sm:pt-14 lg:px-8">
          <header className="min-w-0">
            <h1 className="font-display text-3xl font-extrabold leading-[1.12] tracking-[-0.025em] text-ink-primary sm:text-4xl">
              {title}
            </h1>
            <p className="mt-4 max-w-[56ch] text-pretty text-base leading-[1.6] text-ink-secondary sm:text-lg">
              {lead}
            </p>
            {metaItems.length > 0 ? (
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-medium text-ink-secondary">
                {metaItems.map((item) => (
                  <span key={item} className="min-w-0 break-words">
                    {item}
                  </span>
                ))}
              </div>
            ) : null}
          </header>

          {sections.length > 0 ? (
            <nav
              aria-label="On this page"
              className="mt-8 border-y border-line-hairline py-3.5"
            >
              <ul className="flex flex-wrap gap-x-5 gap-y-1.5">
                {sections.map((section) => (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      className="inline-flex min-h-10 items-center text-sm font-medium text-aizome underline-offset-4 transition-colors duration-150 ease-editorial hover:text-aizome-hover hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
                    >
                      {section.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}

          <div className="mt-10 max-w-[56ch] space-y-12 text-pretty text-base leading-[1.6] text-ink-secondary">
            {children}
          </div>
        </article>
      </main>

      <MarketingFooter theme="paper" />
    </div>
  );
}
