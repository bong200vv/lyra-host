import type { Metadata } from "next";
import Link from "next/link";
import { ReadPageShell } from "@/components/marketing/ReadPageShell";
import {
  LEGAL_EFFECTIVE_DATE,
  SECURITY_CONTACT_EMAIL,
} from "@/components/marketing/legal";
import { getHostBaseDomain } from "@/lib/env";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Security & Trust",
  description:
    "Technical security architecture of lyra.host covering scrypt password hashing, HMAC sessions, multi-tenant RBAC, embed sandboxing, SSRF guards, and vulnerability disclosure.",
};

const SECURITY_SECTIONS = [
  { id: "authentication", label: "Credentials & Sessions" },
  { id: "access-isolation", label: "RBAC & Access Gates" },
  { id: "headers-embeds", label: "Headers, Embeds & Storage" },
  { id: "api-webhooks-ssrf", label: "APIs, Webhooks & SSRF" },
  { id: "disclosure", label: "Vulnerability Disclosure" },
] as const;

export default function SecurityPage() {
  const hostDomain = getHostBaseDomain();

  return (
    <ReadPageShell
      activePath="/security"
      title="Security and Trust"
      lead={`Technical overview of the authentication, tenant isolation, HTTP security headers, cryptographic signing, and storage safeguards enforced across ${hostDomain}.`}
      metaItems={[
        `Security contact: ${SECURITY_CONTACT_EMAIL}`,
        `Reviewed ${LEGAL_EFFECTIVE_DATE}`,
      ]}
      sections={SECURITY_SECTIONS}
    >
      <section id="authentication" className="scroll-mt-24">
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Credential and Session Security
        </h2>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>
            <strong className="font-semibold text-ink-primary">
              Password hashing:
            </strong>{" "}
            Account passwords and project access-gate passwords are hashed with
            Node{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              crypto.scrypt
            </code>{" "}
            (N=16384, r=8, p=1, 64-byte derived key, unique 16-byte random salt)
            and verified with constant-time{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              crypto.timingSafeEqual
            </code>
            .
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              Database-backed revocable sessions:
            </strong>{" "}
            Sign-in issues a 32-byte random token stored in the database solely
            as a SHA-256 hash. Cookies are signed with HMAC-SHA256 using{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              SESSION_SECRET
            </code>{" "}
            and marked{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              HttpOnly; SameSite=Lax
            </code>{" "}
            (and{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              Secure
            </code>{" "}
            on HTTPS). Changing a password in{" "}
            <Link
              href="/settings"
              className="font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
            >
              Settings
            </Link>{" "}
            atomically revokes all other sessions for that account.
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              Scoped abuse protection:
            </strong>{" "}
            Optional Cloudflare Turnstile verification runs exclusively on
            authentication forms (
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              /login
            </code>{" "}
            and{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              /signup
            </code>
            ), keeping public showcases, documentation, and sitemaps accessible
            without interstitial blocks.
          </li>
        </ul>
      </section>

      <section
        id="access-isolation"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Multi-Tenant RBAC and Access Gates
        </h2>
        <p className="mt-3">
          Every workspace mutation and read endpoint verifies authenticated
          membership server-side against a strict role hierarchy (Viewer,
          Editor, Admin, Owner). Destructive operations enforce tighter floors:
          deleting a custom domain or modifying billing requires Admin or Owner
          role, promoting or removing an Admin requires Owner role, and the last
          workspace Owner cannot be removed or demoted.
        </p>
        <p className="mt-3">
          Non-public projects (draft, paused, private, password-protected, or
          email-gated) are isolated at the server rendering layer so protected
          dialogue, scene content, and creator email addresses never appear in
          unauthenticated HTML or React Server Component payloads. Project
          unlock cookies are cryptographically bound to the project ID, gate
          type, expiration timestamp, and a fingerprint of the project password
          hash so rotating an access password immediately invalidates prior
          unlock cookies.
        </p>
      </section>

      <section
        id="headers-embeds"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          HTTP Security Headers, Embed Sandboxing, and Storage Safety
        </h2>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>
            <strong className="font-semibold text-ink-primary">
              Baseline edge headers:
            </strong>{" "}
            Middleware sets{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              X-Content-Type-Options: nosniff
            </code>
            ,{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              Referrer-Policy: strict-origin-when-cross-origin
            </code>
            ,{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              Permissions-Policy: camera=(), microphone=(), geolocation=()
            </code>
            , and{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              X-Frame-Options: SAMEORIGIN
            </code>{" "}
            globally.
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              Explicit iframe embed framing:
            </strong>{" "}
            When a project enables embeds,{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              /embed/&lt;slug&gt;
            </code>{" "}
            serves{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              Content-Security-Policy: frame-ancestors *
            </code>
            . When embeds are disabled or unauthorized, the edge fails closed
            with HTTP 403,{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              X-Frame-Options: DENY
            </code>
            , and{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              frame-ancestors &apos;none&apos;
            </code>
            .
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              Object storage validation:
            </strong>{" "}
            Release bundles and assets enforce a 10 MiB per-object ceiling, a
            strict MIME allowlist that rejects executable scripts and raw HTML,
            canonical key validation, atomic writes, and symlink traversal
            containment on local filesystem adapters.
          </li>
        </ul>
      </section>

      <section
        id="api-webhooks-ssrf"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          API Keys, Signed Webhooks, and SSRF Defenses
        </h2>
        <p className="mt-3">
          Scoped developer API keys (
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            lyra_live_...
          </code>
          ) are displayed once at creation and persisted exclusively as SHA-256
          hashes. Outbound webhooks sign every delivery using{" "}
          <code className="break-words rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome [overflow-wrap:anywhere]">
            HMAC-SHA256(secret, &quot;&lt;timestamp&gt;.&lt;rawBody&gt;&quot;)
          </code>{" "}
          in{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            X-Lyra-Signature
          </code>
          .
        </p>
        <p className="mt-3">
          All outbound user-configured endpoints (both BYOK AI providers and
          webhook destinations) enforce strict SSRF controls blocking loopback
          hosts, RFC 1918 private networks, link-local cloud metadata endpoints
          (
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            169.254.169.254
          </code>
          ), IPv6 local/unique-local addresses, and non-HTTP schemes.
        </p>
      </section>

      <section
        id="disclosure"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Vulnerability Disclosure
        </h2>
        <div className="mt-4 rounded-lg border border-line-hairline bg-paper-elevated p-5">
          <p className="text-base font-semibold text-ink-primary">
            Report a security issue
          </p>
          <p className="mt-2 max-w-[52ch] text-sm leading-relaxed text-ink-secondary">
            Email reproducible findings, affected routes, and impact notes to{" "}
            <a
              href={`mailto:${SECURITY_CONTACT_EMAIL}`}
              className="font-mono font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
            >
              {SECURITY_CONTACT_EMAIL}
            </a>
            . We acknowledge reports within 48 hours and coordinate remediation
            and credit with good-faith researchers who avoid accessing other
            users private data or degrading platform availability.
          </p>
        </div>
      </section>
    </ReadPageShell>
  );
}
