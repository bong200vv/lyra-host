import type { Metadata } from "next";
import Link from "next/link";
import { ReadPageShell } from "@/components/marketing/ReadPageShell";
import {
  FOUNDER_CONTACT_EMAIL,
  LEGAL_EFFECTIVE_DATE,
  SECURITY_CONTACT_EMAIL,
  formatDbaDisclosure,
} from "@/components/marketing/legal";
import { getAppUrl, getCompanyLegalName, getHostBaseDomain } from "@/lib/env";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "About Lyra",
  description:
    "About lyra.host, the commercial interactive anime and visual creative hosting SaaS, product architecture, and corporate trade-name disclosure.",
};

const ABOUT_SECTIONS = [
  { id: "mission", label: "What Lyra Builds" },
  { id: "product-architecture", label: "Product & Engineering" },
  { id: "corporate-identity", label: "Legal Entity & Trade Name" },
  { id: "contact", label: "Contact" },
] as const;

export default function AboutPage() {
  const legalName = getCompanyLegalName();
  const dbaNotice = formatDbaDisclosure(legalName);
  const appUrl = getAppUrl();
  const hostDomain = getHostBaseDomain();

  return (
    <ReadPageShell
      activePath="/about"
      title="About Lyra"
      lead={`Lyra (${hostDomain}) is a proprietary, commercial software platform for authoring, directing, and hosting interactive anime visual novels, character codices, kinetic storyboards, and illustrated world atlases.`}
      metaItems={[
        `Canonical domain: ${hostDomain}`,
        `Reviewed ${LEGAL_EFFECTIVE_DATE}`,
      ]}
      sections={ABOUT_SECTIONS}
    >
      <section id="mission" className="scroll-mt-24">
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          What Lyra Builds
        </h2>
        <p className="mt-3">
          Independent anime directors, visual novel writers, tabletop lore
          builders, and small creative studios often have to glue together art
          editors, static web hosts, access gates, analytics tools, and custom
          subdomain scripts just to ship an interactive story. Lyra combines the
          browser authoring studio and the hosted publication runtime into one
          for-profit SaaS product.
        </p>
        <p className="mt-3">
          Lyra is built specifically for original interactive anime and visual
          productions authored inside Lyra Studio and served on dedicated{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            .{hostDomain.split(".").pop() ?? "host"}
          </code>{" "}
          URLs or verified creator domains. Lyra operates as a dedicated
          application software company rather than a raw virtual server
          reseller, managed hosting consultancy, client-services agency, or
          personal blog.
        </p>
      </section>

      <section
        id="product-architecture"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Product Capabilities and Engineering
        </h2>
        <p className="mt-3">
          Every component of the Lyra runtime is engineered for fast public
          loading, deterministic artwork output, and strict workspace isolation:
        </p>
        <ul className="mt-4 list-disc space-y-2 pl-5">
          <li>
            <strong className="font-semibold text-ink-primary">
              Interactive Studio and Built-in Cel Engine:
            </strong>{" "}
            Six Japanese anime world art packs, customizable cel-shaded
            character portraits, five emotions, branching choice graphs, and
            live Play Mode working directly in the browser.
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              Versioned publishing pipeline:
            </strong>{" "}
            Immutable SHA-256 verified release snapshots, atomic one-click
            rollback, wildcard subdomain routing, sandboxed iframe embeds,
            inline SVG QR codes, and five access-gate modes.
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              Commercial workspaces and developer tooling:
            </strong>{" "}
            Multi-tenant Owner, Admin, Editor, and Viewer RBAC, metered plans on{" "}
            <Link
              href="/pricing"
              className="font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
            >
              Pricing
            </Link>
            , scoped REST API v1 keys, HMAC-signed webhooks, and an HTTP MCP
            server for automated creative pipelines.
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              Portable hybrid cloud infrastructure:
            </strong>{" "}
            Cloudflare Workers, D1, R2, KV, and Turnstile Free for global edge
            delivery alongside Amazon Bedrock, Amazon S3, and container compute
            on AWS.
          </li>
        </ul>
      </section>

      <section
        id="corporate-identity"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Legal Entity and Trade Name
        </h2>

        <div className="mt-4 rounded-lg border border-line-hairline bg-paper-elevated p-5 text-ink-primary">
          <p className="text-base font-semibold leading-relaxed text-ink-primary">
            {dbaNotice}
          </p>
          <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-line-hairline pt-4 text-sm sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="text-xs font-medium text-ink-secondary">
                Product URL
              </dt>
              <dd className="mt-1 break-all font-mono text-xs text-ink-primary">
                {appUrl}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs font-medium text-ink-secondary">
                Public Repository
              </dt>
              <dd className="mt-1 break-all font-mono text-xs text-aizome">
                <a
                  href="https://github.com/bong200vv/lyra-host"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-4 hover:text-aizome-hover"
                >
                  github.com/bong200vv/lyra-host
                </a>
              </dd>
            </div>
          </dl>
        </div>

        <p className="mt-4">
          Review our{" "}
          <Link
            href="/docs"
            className="font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
          >
            technical documentation
          </Link>
          ,{" "}
          <Link
            href="/security"
            className="font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
          >
            security architecture
          </Link>
          ,{" "}
          <Link
            href="/privacy"
            className="font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
          >
            Privacy Policy
          </Link>
          , and{" "}
          <Link
            href="/terms"
            className="font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
          >
            Terms of Service
          </Link>
          .
        </p>
      </section>

      <section
        id="contact"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Founder and Team Contact
        </h2>
        <p className="mt-3">
          For commercial inquiries, studio partnerships, billing questions, or
          press requests, contact{" "}
          <a
            href={`mailto:${FOUNDER_CONTACT_EMAIL}`}
            className="font-mono text-sm font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
          >
            {FOUNDER_CONTACT_EMAIL}
          </a>
          .
        </p>
        <p className="mt-3">
          For security vulnerability reports or coordinated disclosure, contact{" "}
          <a
            href={`mailto:${SECURITY_CONTACT_EMAIL}`}
            className="font-mono text-sm font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
          >
            {SECURITY_CONTACT_EMAIL}
          </a>
          .
        </p>
      </section>
    </ReadPageShell>
  );
}
