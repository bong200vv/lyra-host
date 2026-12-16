import type { Metadata } from "next";
import Link from "next/link";
import { getWorkspaceBillingSummary } from "@/app/api/billing/service";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { PricingInteractiveGrid } from "@/components/marketing/PricingInteractiveGrid";
import { getCurrentSession, hasRequiredRole } from "@/lib/auth";
import { PLANS, formatBytes } from "@/lib/plans";
import { PLAN_IDS } from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "Commercial monthly plans for independent anime creators, visual novel studios, and multi-seat teams hosting on lyra.host.",
};

const FAQ_ITEMS = [
  {
    question: "What happens if a workspace reaches its monthly visit quota?",
    answer:
      "Public viewers see a clean quota-paused screen while all projects, scenes, releases, and analytics remain preserved. Upgrading your workspace plan in Pricing or Settings lifts the pause immediately with zero republishing required.",
  },
  {
    question: "How quickly do platform badge and custom domain changes apply?",
    answer:
      "Immediately. Switching from Free to Creator, Studio, or Team hides the Hosted on lyra.host attribution badge across live /s/slug pages on the next request and unlocks custom domain verification and private access gates.",
  },
  {
    question: "Does downgrading delete existing projects or domains?",
    answer:
      "No. Downgrading to Free never deletes existing showcases or connected domain records. You keep read and delete access to prior domains, and new project creation pauses until your count is below the tier limit or you upgrade again.",
  },
  {
    question: "How do workspace spending caps work?",
    answer:
      "Workspace admins and owners can configure a monthly spending cap in Settings under Billing & Plans. Setting the cap to $0 enforces strict quota ceilings without unexpected overage charges.",
  },
  {
    question: "Which AI and art engines are included on every plan?",
    answer:
      "Every tier includes the deterministic Built-in Lyra Cel Engine for procedural anime backdrops and character portraits with zero external API keys. Workspaces can also route optional script and art-direction assists through Amazon Bedrock on AWS or an OpenAI-compatible BYOK endpoint.",
  },
] as const;

export default async function PricingPage() {
  let session = null;
  try {
    session = await getCurrentSession();
  } catch {
    session = null;
  }

  const billing = session
    ? getWorkspaceBillingSummary(session.workspace, session.role)
    : null;
  const plans = PLAN_IDS.map((id) => PLANS[id]);
  const canManageBilling = session
    ? hasRequiredRole(session.role, "admin")
    : false;

  const comparisonRows = [
    {
      label: "Monthly price",
      values: plans.map((p) => `$${p.priceMonthly}/mo`),
    },
    {
      label: "Interactive showcases",
      values: plans.map((p) => String(p.maxProjects)),
    },
    {
      label: "Release bundle storage",
      values: plans.map((p) => formatBytes(p.maxStorageBytes)),
    },
    {
      label: "Monthly hosted visits",
      values: plans.map((p) => p.maxMonthlyVisits.toLocaleString("en-US")),
    },
    {
      label: "Monthly AI assist credits",
      values: plans.map((p) => p.maxAiCredits.toLocaleString("en-US")),
    },
    {
      label: "Workspace team seats",
      values: plans.map((p) => String(p.maxTeamMembers)),
    },
    {
      label: "Custom domains (CNAME/TXT/CAA)",
      values: plans.map((p) => (p.customDomains ? "Included" : "Free uses .host")),
    },
    {
      label: "Hosted platform attribution badge",
      values: plans.map((p) => (p.showBadge ? "Shown on viewer" : "Removed")),
    },
    {
      label: "Private, password, and email gates",
      values: plans.map((p) =>
        p.privateVisibility ? "Included" : "Public & unlisted only",
      ),
    },
  ];

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-paper-ground text-ink-primary">
      <MarketingHeader theme="paper" activePath="/pricing" />

      <main id="main-content" className="flex-1">
        <section className="mx-auto max-w-6xl px-4 pb-12 pt-10 sm:px-6 sm:pt-14 lg:px-8">
          <h1 className="max-w-3xl font-display text-4xl font-extrabold leading-[1.08] tracking-[-0.03em] text-ink-primary sm:text-5xl">
            Transparent pricing for anime creators and studios
          </h1>
          <p className="mt-4 max-w-[65ch] text-base leading-relaxed text-ink-secondary sm:text-lg">
            Start publishing interactive visual novels, character codices, and
            storyboards for free. Upgrade any workspace when you need custom
            domains, badge-free embeds, private access gates, or team seats.
          </p>

          {session ? (
            <p className="mt-4 text-sm text-ink-secondary">
              Active workspace:{" "}
              <span className="font-semibold text-ink-primary">
                {session.workspace.name}
              </span>{" "}
              · Manage spending caps and seats in{" "}
              <Link
                href="/settings?tab=billing"
                className="font-semibold text-aizome underline-offset-4 hover:text-aizome-hover hover:underline"
              >
                Workspace Billing Settings
              </Link>
              .
            </p>
          ) : null}
        </section>

        <section className="mx-auto max-w-6xl border-t border-line-hairline px-4 py-12 sm:px-6 sm:py-14 lg:px-8">
          <h2 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink-primary sm:text-3xl">
            Plans and monthly quotas
          </h2>
          <p className="mt-2 max-w-[65ch] text-base text-ink-secondary">
            Every tier includes immutable release snapshots, atomic rollback,
            privacy-first analytics, and the Built-in Lyra Cel Engine.
          </p>

          <div className="mt-8">
            <PricingInteractiveGrid
              plans={plans}
              workspace={
                session
                  ? {
                      id: session.workspace.id,
                      name: session.workspace.name,
                      plan: session.workspace.plan,
                      updatedAt: session.workspace.updatedAt,
                    }
                  : null
              }
              canManageBilling={canManageBilling}
              initialUsage={billing?.usage ?? null}
            />
          </div>
        </section>

        <section className="mx-auto max-w-6xl border-t border-line-hairline px-4 py-12 sm:px-6 sm:py-14 lg:px-8">
          <h2 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink-primary sm:text-3xl">
            Compare workspace limits
          </h2>
          <p className="mt-2 max-w-[65ch] text-base text-ink-secondary">
            Exact metered quotas enforced per workspace across hosting, storage,
            team collaboration, and API usage.
          </p>

          <div className="mt-8 max-w-full overflow-x-auto rounded-lg border border-line-hairline bg-paper-elevated">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line-hairline bg-paper-subtle">
                  <th
                    scope="col"
                    className="px-4 py-3.5 font-semibold text-ink-primary"
                  >
                    Capability
                  </th>
                  {plans.map((plan) => (
                    <th
                      key={plan.id}
                      scope="col"
                      className="px-4 py-3.5 font-display font-bold text-ink-primary"
                    >
                      {plan.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line-hairline">
                {comparisonRows.map((row) => (
                  <tr key={row.label}>
                    <th
                      scope="row"
                      className="px-4 py-3.5 font-medium text-ink-primary"
                    >
                      {row.label}
                    </th>
                    {row.values.map((val, colIdx) => (
                      <td
                        key={`${row.label}-${colIdx}`}
                        className="px-4 py-3.5 tabular-nums text-ink-secondary"
                      >
                        {val}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mx-auto max-w-6xl border-t border-line-hairline px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <h2 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink-primary sm:text-3xl">
            Billing and quota questions
          </h2>

          <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-2">
            {FAQ_ITEMS.map((faq) => (
              <div key={faq.question} className="min-w-0">
                <h3 className="font-display text-lg font-semibold leading-snug text-ink-primary">
                  {faq.question}
                </h3>
                <p className="mt-2 max-w-[60ch] text-sm leading-relaxed text-ink-secondary">
                  {faq.answer}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <MarketingFooter theme="paper" />
    </div>
  );
}
