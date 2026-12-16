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
  title: "Privacy Policy",
  description:
    "How lyra.host collects, stores, and protects creator account data, privacy-first showcase analytics, essential session cookies, and viewer lead captures.",
};

const PRIVACY_SECTIONS = [
  { id: "overview", label: "Scope" },
  { id: "data-collected", label: "Data We Collect" },
  { id: "cookies-auth", label: "Cookies & Sessions" },
  { id: "analytics-dnt", label: "Analytics & DNT" },
  { id: "lead-capture", label: "Lead Capture" },
  { id: "storage-processors", label: "Infrastructure" },
  { id: "retention-rights", label: "Retention & Deletion" },
] as const;

export default function PrivacyPage() {
  const hostDomain = getHostBaseDomain();
  const dbaNotice = formatDbaDisclosure(getCompanyLegalName());

  return (
    <ReadPageShell
      activePath="/privacy"
      title="Privacy Policy"
      lead={`This Privacy Policy explains how Lyra (${hostDomain}) handles personal information for creators, workspace members, API users, and audience visitors interacting with hosted showcases.`}
      metaItems={[
        `Effective ${LEGAL_EFFECTIVE_DATE}`,
        `Applies to ${hostDomain}`,
      ]}
      sections={PRIVACY_SECTIONS}
    >
      <section id="overview" className="scroll-mt-24">
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Scope and Data Controller
        </h2>
        <p className="mt-3">{dbaNotice}</p>
        <p className="mt-3">
          This policy covers our web application, browser Studio, hosted viewer
          routes (
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            /s/*
          </code>
          ,{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            /embed/*
          </code>
          , and wildcard subdomains), developer APIs, and support emails.
        </p>
      </section>

      <section
        id="data-collected"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Data We Collect and Store
        </h2>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>
            <strong className="font-semibold text-ink-primary">
              Creator account records:
            </strong>{" "}
            Email address, salted scrypt password hash, display name, public
            creator handle, bio, and avatar palette preference. Public creator
            profiles and Explore cards never expose creator email addresses or
            password hashes.
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              Workspace and billing metadata:
            </strong>{" "}
            Workspace names, slugs, team member roles, pending invite emails,
            active commercial plan tier, spending cap settings, and metered
            usage counters.
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              Authored creative content:
            </strong>{" "}
            Projects, scenes, dialogue choices, character codex entries,
            immutable release snapshots, deployment logs, and custom domain DNS
            verification diagnostics.
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              Developer integrations:
            </strong>{" "}
            Scoped API key labels and SHA-256 key digests (raw keys are never
            stored after creation), webhook target URLs, signing secrets, and
            delivery status logs.
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              Audience interactions:
            </strong>{" "}
            Optional showcase reactions, comments, and viewer emails submitted
            through creator-enabled email capture gates.
          </li>
        </ul>
      </section>

      <section
        id="cookies-auth"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Authentication and Essential Cookies
        </h2>
        <p className="mt-3">
          Lyra uses strictly necessary first-party cookies and does not place
          third-party advertising trackers:
        </p>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              lyra_session
            </code>
            : HMAC-SHA256 signed, HttpOnly, SameSite=Lax session cookie (Secure
            over HTTPS, 14-day lifetime) backed by revocable server-side session
            token hashes.
          </li>
          <li>
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              lyra_workspace
            </code>
            : HttpOnly preference cookie recording the authenticated user active
            workspace across Dashboard, Studio, and Settings.
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              Access-gate unlock cookies:
            </strong>{" "}
            HttpOnly, SameSite=Lax, HMAC-signed per-project cookies issued after
            a visitor unlocks a password-protected or email-gated showcase.
          </li>
        </ul>
      </section>

      <section
        id="analytics-dnt"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Privacy-First Analytics and Do Not Track
        </h2>
        <p className="mt-3">
          Hosted showcase analytics measure pageviews, embed views, scene funnel
          progression, choice clicks, and high-level referrer origins without
          building cross-site behavioral profiles.
        </p>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>
            Raw visitor IP addresses are never written to{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              analytics_events
            </code>
            . Unique daily visitor counts use a daily UTC-rotated salted
            HMAC-SHA256 hash.
          </li>
          <li>
            When a browser sends{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              DNT: 1
            </code>
            , Lyra skips IP/user-agent hashing and aggregates the event into a
            non-identifying daily anonymous bucket.
          </li>
          <li>
            Referrer headers have credentials, query parameters, and fragments
            stripped prior to storage, and UTM tags are length-bounded and
            sanitized.
          </li>
        </ul>
      </section>

      <section
        id="lead-capture"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Creator Lead Capture Responsibilities
        </h2>
        <p className="mt-3">
          When a workspace on a paid plan configures a showcase with{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            email_gate
          </code>{" "}
          visibility, viewer emails and optional notes are stored in that
          project lead list so workspace members can review or export them as
          JSON or CSV. Creators act as independent controllers for their
          audience lists and are responsible for providing clear collection
          notices and honoring opt-out or deletion requests from their viewers.
        </p>
      </section>

      <section
        id="storage-processors"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Infrastructure and Subprocessors
        </h2>
        <p className="mt-3">
          Depending on deployment configuration, Lyra stores relational records
          in SQLite or Cloudflare D1 and published release bundles in local
          storage, Cloudflare R2, or Amazon S3. Optional bot protection on{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            /login
          </code>{" "}
          and{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            /signup
          </code>{" "}
          uses Cloudflare Turnstile. When a creator explicitly triggers AI
          Assist with cloud credentials configured, prompts are sent to Amazon
          Bedrock (AWS) or the workspace configured BYOK endpoint; the Built-in
          Lyra Cel Engine runs locally with zero external model transmission.
        </p>
      </section>

      <section
        id="retention-rights"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Retention, Export, and Deletion
        </h2>
        <p className="mt-3">
          Creators can edit profile fields in{" "}
          <Link
            href="/settings"
            className="font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
          >
            Settings
          </Link>
          , export captured leads as CSV, revoke API keys, remove custom
          domains, or permanently delete projects from the{" "}
          <Link
            href="/dashboard"
            className="font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
          >
            Creator Dashboard
          </Link>{" "}
          (which cascades deletion across scenes, characters, releases, deploy
          logs, analytics events, reactions, and lead captures).
        </p>
        <p className="mt-3">
          To request full account export or deletion, email{" "}
          <a
            href={`mailto:${FOUNDER_CONTACT_EMAIL}`}
            className="font-mono text-sm font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
          >
            {FOUNDER_CONTACT_EMAIL}
          </a>{" "}
          from your registered account address.
        </p>
      </section>
    </ReadPageShell>
  );
}
