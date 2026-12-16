import type { Metadata } from "next";
import Link from "next/link";
import { ReadPageShell } from "@/components/marketing/ReadPageShell";
import {
  FOUNDER_CONTACT_EMAIL,
  LEGAL_EFFECTIVE_DATE,
  formatDbaDisclosure,
} from "@/components/marketing/legal";
import { getCompanyLegalName, getHostBaseDomain } from "@/lib/env";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Terms of Service",
  description:
    "Commercial Terms of Service governing creator accounts, workspaces, hosted showcases, commercial plans, quotas, APIs, and custom domains on lyra.host.",
};

const TERMS_SECTIONS = [
  { id: "agreement", label: "Service Agreement" },
  { id: "accounts-workspaces", label: "Accounts & RBAC" },
  { id: "creator-content", label: "Creator Ownership" },
  { id: "acceptable-use", label: "Acceptable Use" },
  { id: "plans-quotas", label: "Plans & Quotas" },
  { id: "api-webhooks", label: "APIs & Domains" },
  { id: "availability-liability", label: "Availability & Contact" },
] as const;

export default function TermsPage() {
  const hostDomain = getHostBaseDomain();
  const dbaNotice = formatDbaDisclosure(getCompanyLegalName());

  return (
    <ReadPageShell
      activePath="/terms"
      title="Terms of Service"
      lead={`These Terms of Service govern access to and use of the Lyra (${hostDomain}) interactive anime studio, hosted showcase runtime, custom domain routing, and developer APIs.`}
      metaItems={[
        `Effective ${LEGAL_EFFECTIVE_DATE}`,
        `Governs ${hostDomain}`,
      ]}
      sections={TERMS_SECTIONS}
    >
      <section id="agreement" className="scroll-mt-24">
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Commercial Service Agreement
        </h2>
        <p className="mt-3">{dbaNotice}</p>
        <p className="mt-3">
          By creating an account, publishing a showcase, or calling our APIs,
          you agree to these Terms and our{" "}
          <Link
            href="/privacy"
            className="font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
          >
            Privacy Policy
          </Link>
          . If you open a workspace on behalf of a studio or company, you
          represent that you have authority to bind that organization to these
          Terms.
        </p>
      </section>

      <section
        id="accounts-workspaces"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Accounts, Workspaces, and Team Roles
        </h2>
        <p className="mt-3">
          You are responsible for safeguarding your account password, active
          sessions, and workspace API keys. Workspaces enforce four roles:
          Owner, Admin, Editor, and Viewer. Workspace owners retain ultimate
          administrative responsibility for invited members, role changes, and
          billing selections, and every workspace must maintain at least one
          active Owner at all times.
        </p>
      </section>

      <section
        id="creator-content"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Creator Ownership and Hosting License
        </h2>
        <p className="mt-3">
          You retain full ownership of all original scripts, dialogue branches,
          characters, lore biographies, and project metadata you create in Lyra
          Studio. You grant Lyra a limited, non-exclusive operational license
          solely to store, compile, render, cache, and deliver your published
          release snapshots in accordance with your chosen visibility mode
          (public, unlisted, private, password, or email gate) and embed
          settings.
        </p>
        <p className="mt-3">
          When you publish a public showcase with remixing enabled (
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            allowFork
          </code>
          ), other authenticated creators may clone your public release snapshot
          into their own workspace as a draft with attribution metadata linking
          back to the source project. You can disable forking per project at any
          time.
        </p>
      </section>

      <section
        id="acceptable-use"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Acceptable Use and Hosted Content
        </h2>
        <p className="mt-3">
          You may not use {hostDomain} to host or distribute unlawful,
          infringing, deceptive, or harmful material. Prohibited conduct
          includes:
        </p>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>
            Hosting malware, phishing lures, credential-harvesting forms
            impersonating third parties, or script-injection payloads.
          </li>
          <li>
            Publishing copyrighted works, trademarks, or character likenesses
            without legal rights or authorization.
          </li>
          <li>
            Circumventing workspace quotas, abusing rate limits, probing
            internal network addresses through webhooks or BYOK endpoints, or
            reselling raw storage capacity as an unauthorized file mirror.
          </li>
        </ul>
        <p className="mt-3">
          System routes and platform subdomains are reserved. Lyra may suspend
          showcases or reclaim deceptive slugs that violate these rules or
          threaten platform reliability.
        </p>
      </section>

      <section
        id="plans-quotas"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Commercial Plans, Quotas, and Billing
        </h2>
        <p className="mt-3">
          Lyra offers four commercial workspace tiers detailed on{" "}
          <Link
            href="/pricing"
            className="font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
          >
            Pricing
          </Link>
          : Free ($0/month), Creator ($12/month), Studio ($39/month), and Team
          ($79/month). Each plan defines explicit limits for showcase counts,
          release storage bytes, monthly hosted visits, monthly AI assist
          credits, and workspace seats.
        </p>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>
            <strong className="font-semibold text-ink-primary">
              Non-destructive quota pause:
            </strong>{" "}
            If a workspace reaches its monthly hosted visit ceiling, public
            viewer pages display a clean quota-paused screen while preserving
            all authored content. Upgrading the plan lifts the pause
            immediately.
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              Spending caps and downgrades:
            </strong>{" "}
            Workspace admins and owners can set a monthly spending cap (default
            $0) and switch plans at any time. Downgrading to Free restores the
            Hosted on lyra.host attribution badge on live viewers and restricts
            new custom domains or private gates without deleting existing
            projects.
          </li>
        </ul>
      </section>

      <section
        id="api-webhooks"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          API Keys, Webhooks, and Custom Domains
        </h2>
        <p className="mt-3">
          API integrations must honor HTTP 429 rate-limit responses and keep
          bearer tokens confidential. Registered webhook URLs must resolve to
          public HTTPS endpoints and verify the{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            X-Lyra-Signature
          </code>{" "}
          header. Custom domains attached to a project must be owned or
          controlled by your organization and verified through the required
          CNAME and TXT DNS records.
        </p>
      </section>

      <section
        id="availability-liability"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Availability, Liability, and Contact
        </h2>
        <p className="mt-3">
          Lyra works to keep hosted releases fast and reliable, including
          immutable release snapshots and instant rollback, while providing the
          platform on an as-is commercial basis to the fullest extent permitted
          by applicable law. To the maximum extent permitted by law, neither
          party is liable for indirect, incidental, or consequential damages,
          and Lyra total aggregate liability is limited to the fees paid by your
          workspace during the twelve months preceding a claim.
        </p>
        <p className="mt-3">
          Legal notices and billing questions may be directed to{" "}
          <a
            href={`mailto:${FOUNDER_CONTACT_EMAIL}`}
            className="font-mono text-sm font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
          >
            {FOUNDER_CONTACT_EMAIL}
          </a>
          .
        </p>
      </section>
    </ReadPageShell>
  );
}
