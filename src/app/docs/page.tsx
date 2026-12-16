import type { Metadata } from "next";
import Link from "next/link";
import { ReadPageShell } from "@/components/marketing/ReadPageShell";
import { LEGAL_EFFECTIVE_DATE } from "@/components/marketing/legal";
import { getAppUrl, getHostBaseDomain } from "@/lib/env";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Documentation",
  description:
    "Developer and creator documentation for Lyra Studio, the Built-in Lyra Cel Engine, instant .host publishing, custom domains, REST API v1, and HTTP MCP.",
};

const DOC_SECTIONS = [
  { id: "quickstart", label: "Quickstart" },
  { id: "studio-cel-engine", label: "Studio & Cel Engine" },
  { id: "hosting-domains-gates", label: "Hosting, Domains & Gates" },
  { id: "api-webhooks", label: "REST API v1 & Webhooks" },
  { id: "mcp-agents", label: "HTTP MCP & Agent Skill" },
  { id: "cloud-architecture", label: "Cloud & Storage" },
] as const;

export default function DocsPage() {
  const appUrl = getAppUrl();
  const hostDomain = getHostBaseDomain();

  const curlExample = `curl -X GET "${appUrl}/api/v1/projects" \\
  -H "Authorization: Bearer lyra_live_your_api_key"`;

  const webhookVerifyExample = `import crypto from "node:crypto";

export function verifyLyraSignature(
  rawBody: string,
  header: string,
  secret: string,
): boolean {
  const parts = Object.fromEntries(
    header.split(",").map((kv) => kv.split("=")),
  );
  const expected = crypto
    .createHmac("sha256", secret)
    .update(\`\${parts.t}.\${rawBody}\`)
    .digest("hex");
  return crypto.timingSafeEqual(
    Buffer.from(expected, "utf8"),
    Buffer.from(parts.v1 ?? "", "utf8"),
  );
}`;

  const mcpExample = `curl -X POST "${appUrl}/mcp" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer lyra_live_your_api_key" \\
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "list_projects",
      "arguments": {}
    }
  }'`;

  return (
    <ReadPageShell
      activePath="/docs"
      title="Documentation"
      lead={`Complete studio and developer reference for authoring interactive anime showcases, publishing immutable releases on ${hostDomain}, verifying custom domains, and integrating via REST API v1 or HTTP MCP.`}
      metaItems={[
        `Canonical host: ${hostDomain}`,
        `Updated ${LEGAL_EFFECTIVE_DATE}`,
      ]}
      sections={DOC_SECTIONS}
    >
      <section id="quickstart" className="scroll-mt-24">
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Quickstart
        </h2>
        <p className="mt-3">
          You can author and publish your first interactive anime production in
          under five minutes without external API keys or local build tooling.
        </p>
        <ol className="mt-4 list-decimal space-y-2.5 pl-5">
          <li>
            Create a free workspace on{" "}
            <Link
              href="/signup"
              className="font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
            >
              Sign up
            </Link>{" "}
            or explore published releases in the{" "}
            <Link
              href="/explore"
              className="font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
            >
              community gallery
            </Link>
            .
          </li>
          <li>
            Open{" "}
            <Link
              href="/dashboard"
              className="font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
            >
              Creator Dashboard
            </Link>{" "}
            and create a project in Visual Novel, Character Codex, Storyboard,
            or World Atlas format.
          </li>
          <li>
            Direct scenes, dialogue choices, character portraits, lighting, and
            atmosphere layers inside{" "}
            <code className="break-words rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome [overflow-wrap:anywhere]">
              /studio/[projectId]
            </code>{" "}
            and test playback live in Play Mode.
          </li>
          <li>
            Click Publish to freeze an immutable release snapshot and serve it
            immediately at{" "}
            <code className="break-words rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome [overflow-wrap:anywhere]">
              /s/&lt;slug&gt;
            </code>{" "}
            and{" "}
            <code className="break-words rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome [overflow-wrap:anywhere]">
              &lt;slug&gt;.{hostDomain}
            </code>
            .
          </li>
        </ol>
      </section>

      <section
        id="studio-cel-engine"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Interactive Anime Studio and Built-in Cel Engine
        </h2>
        <p className="mt-3">
          Lyra Studio pairs a structured scene composer with the deterministic
          Built-in Lyra Cel Engine, rendering layered Japanese anime backdrops
          and cel-shaded character portraits directly as self-contained SVG and
          canvas layers.
        </p>

        <h3 className="mt-8 font-display text-lg font-semibold leading-[1.3] text-ink-primary">
          Formats, worlds, and stage controls
        </h3>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>
            <strong className="font-semibold text-ink-primary">
              Four project formats:
            </strong>{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              visual_novel
            </code>
            ,{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              character_codex
            </code>
            ,{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              storyboard
            </code>
            , and{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              world_atlas
            </code>
            .
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              Six built-in cel world packs:
            </strong>{" "}
            Kyoto Shrine, Shibuya Rain, Skyship Observatory, Sakura Rail, Astral
            Library, and Coastal Hilltown, each supporting{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              dawn
            </code>
            ,{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              day
            </code>
            ,{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              dusk
            </code>
            , and{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              night
            </code>{" "}
            lighting moods.
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              Atmosphere and character expressiveness:
            </strong>{" "}
            Six reduced-motion aware atmosphere layers (none, sakura, rain,
            speedlines, embers, starlight), five hairstyles, five outfits, and
            five facial emotions (calm, determined, surprised, smiling,
            pensive).
          </li>
        </ul>

        <h3 className="mt-8 font-display text-lg font-semibold leading-[1.3] text-ink-primary">
          Pluggable creative assist providers
        </h3>
        <p className="mt-3">
          Studio AI Assist drafts scene scripts, branching choices, character
          concepts, and art direction notes through{" "}
          <code className="break-words rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome [overflow-wrap:anywhere]">
            POST /api/generate
          </code>
          . Every workspace uses the Built-in Lyra Cel Engine by default with
          zero third-party credentials, and optionally routes requests to Amazon
          Bedrock on AWS or an SSRF-guarded BYOK HTTPS model endpoint when
          configured.
        </p>
      </section>

      <section
        id="hosting-domains-gates"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Instant .host Publishing, Custom Domains, and Access Gates
        </h2>
        <p className="mt-3">
          Each publish compiles project metadata, scenes, choices, and
          characters into an immutable versioned snapshot (v1, v2, v3) verified
          with a SHA-256 content hash, protected by single-flight per-project
          deployment locking, and reversible in one click via atomic rollback.
        </p>

        <h3 className="mt-8 font-display text-lg font-semibold leading-[1.3] text-ink-primary">
          Hosted viewers, embeds, and QR sharing
        </h3>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>
            Hosted showcase viewer:{" "}
            <code className="break-words rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome [overflow-wrap:anywhere]">
              /s/&lt;slug&gt;
            </code>{" "}
            and wildcard subdomain{" "}
            <code className="break-words rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome [overflow-wrap:anywhere]">
              &lt;slug&gt;.{hostDomain}
            </code>
            .
          </li>
          <li>
            Sandboxed iframe viewer:{" "}
            <code className="break-words rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome [overflow-wrap:anywhere]">
              /embed/&lt;slug&gt;
            </code>{" "}
            with explicit frame-ancestors enforcement respecting each project
            embed setting.
          </li>
          <li>
            Built-in share modal generates copyable links, responsive iframe
            code, and an inline ISO/IEC 18004 SVG QR code rendered locally
            without third-party image hosts.
          </li>
        </ul>

        <h3 className="mt-8 font-display text-lg font-semibold leading-[1.3] text-ink-primary">
          Custom domain DNS records
        </h3>
        <p className="mt-3">
          Workspaces on Creator, Studio, or Team plans (see{" "}
          <Link
            href="/pricing"
            className="font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
          >
            Pricing
          </Link>
          ) can attach custom domains and run live DNS diagnostics directly from
          the Dashboard.
        </p>

        <div className="mt-4 max-w-full overflow-x-auto rounded-lg border border-line-hairline bg-paper-elevated">
          <table className="w-full min-w-[480px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line-hairline bg-paper-subtle">
                <th
                  scope="col"
                  className="px-4 py-3 font-semibold text-ink-primary"
                >
                  Record
                </th>
                <th
                  scope="col"
                  className="px-4 py-3 font-semibold text-ink-primary"
                >
                  Host
                </th>
                <th
                  scope="col"
                  className="px-4 py-3 font-semibold text-ink-primary"
                >
                  Value
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-hairline">
              <tr>
                <td className="px-4 py-3 font-mono text-xs font-semibold text-ink-primary">
                  CNAME
                </td>
                <td className="px-4 py-3 font-mono text-xs text-ink-secondary">
                  showcase.yourdomain.com
                </td>
                <td className="px-4 py-3 font-mono text-xs text-aizome">
                  cname.{hostDomain}
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-xs font-semibold text-ink-primary">
                  TXT
                </td>
                <td className="px-4 py-3 font-mono text-xs text-ink-secondary">
                  _lyra-verify.showcase.yourdomain.com
                </td>
                <td className="px-4 py-3 font-mono text-xs text-aizome">
                  lyra-verify=&lt;token&gt;
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-xs font-semibold text-ink-primary">
                  CAA
                </td>
                <td className="px-4 py-3 font-mono text-xs text-ink-secondary">
                  showcase.yourdomain.com
                </td>
                <td className="px-4 py-3 font-mono text-xs text-ink-secondary">
                  0 issue &quot;letsencrypt.org&quot; (optional)
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <h3 className="mt-8 font-display text-lg font-semibold leading-[1.3] text-ink-primary">
          Five project visibility modes
        </h3>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>
            <strong className="font-semibold text-ink-primary">Public:</strong>{" "}
            Indexed in sitemap and Explore, playable at your hosted slug and
            creator profile.
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              Unlisted:
            </strong>{" "}
            Accessible via direct link with{" "}
            <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
              noindex, nofollow
            </code>{" "}
            headers and omitted from Explore and profiles.
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              Private (Creator+):
            </strong>{" "}
            Restricted strictly to authenticated workspace members with zero
            public HTML leakage.
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              Password protected (Creator+):
            </strong>{" "}
            Protected by scrypt-hashed passwords and HMAC-signed unlock cookies
            bound to the password fingerprint.
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              Email gate (Creator+):
            </strong>{" "}
            Collects viewer email addresses and optional notes with JSON and CSV
            lead export from the Dashboard.
          </li>
        </ul>
      </section>

      <section
        id="api-webhooks"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          REST API v1 and Signed Webhooks
        </h2>
        <p className="mt-3">
          Automate project creation, scene publishing, rollbacks, custom
          domains, and analytics using scoped workspace API keys prefixed with{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            lyra_live_
          </code>
          . OpenAPI 3.1 schema documentation is served at{" "}
          <code className="break-words rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome [overflow-wrap:anywhere]">
            /api/v1/openapi.json
          </code>
          .
        </p>

        <pre className="mt-4 max-w-full overflow-x-auto rounded-lg border border-stage-border bg-stage-ground p-4 font-mono text-sm leading-relaxed text-stage-ink">
          <code>{curlExample}</code>
        </pre>

        <h3 className="mt-8 font-display text-lg font-semibold leading-[1.3] text-ink-primary">
          Scoped keys and rate limits
        </h3>
        <p className="mt-3">
          Supported key scopes are{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            projects:read
          </code>
          ,{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            projects:write
          </code>
          ,{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            publish:write
          </code>
          ,{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            domains:write
          </code>
          ,{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            analytics:read
          </code>
          , and{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            webhooks:write
          </code>
          . Rate-limited requests return HTTP 429 with a standard{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            Retry-After
          </code>{" "}
          header.
        </p>

        <h3 className="mt-8 font-display text-lg font-semibold leading-[1.3] text-ink-primary">
          Verifying HMAC-SHA256 webhook signatures
        </h3>
        <p className="mt-3">
          Outbound deliveries for{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            release.published
          </code>
          ,{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            release.rolled_back
          </code>
          , and{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            lead.captured
          </code>{" "}
          include{" "}
          <code className="break-words rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome [overflow-wrap:anywhere]">
            X-Lyra-Signature: t=&lt;timestamp&gt;,v1=&lt;hex&gt;
          </code>
          . Verify the raw request body using constant-time comparison:
        </p>

        <pre className="mt-4 max-w-full overflow-x-auto rounded-lg border border-stage-border bg-stage-ground p-4 font-mono text-sm leading-relaxed text-stage-ink">
          <code>{webhookVerifyExample}</code>
        </pre>
      </section>

      <section
        id="mcp-agents"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Agent-Native HTTP MCP Server and Skill
        </h2>
        <p className="mt-3">
          AI coding and creative agents can inspect workspaces, scaffold anime
          projects, publish snapshots, and query analytics over JSON-RPC 2.0 at{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            POST /mcp
          </code>{" "}
          (rewritten internally to{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            /api/mcp
          </code>
          ). Supported MCP tools are{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            list_projects
          </code>
          ,{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            create_project
          </code>
          ,{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            publish_project
          </code>
          , and{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            get_project_analytics
          </code>
          .
        </p>

        <pre className="mt-4 max-w-full overflow-x-auto rounded-lg border border-stage-border bg-stage-ground p-4 font-mono text-sm leading-relaxed text-stage-ink">
          <code>{mcpExample}</code>
        </pre>

        <p className="mt-4">
          Machine-readable product discovery is published at{" "}
          <a
            href="/llms.txt"
            className="font-mono text-sm font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
          >
            /llms.txt
          </a>
          , and the installable agent skill guide is distributed at{" "}
          <code className="rounded-sm bg-paper-subtle px-1.5 py-0.5 font-mono text-sm text-aizome">
            /skill/SKILL.md
          </code>
          .
        </p>
      </section>

      <section
        id="cloud-architecture"
        className="scroll-mt-24 border-t border-line-hairline pt-10"
      >
        <h2 className="font-display text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-ink-primary">
          Hybrid Cloud and Portable Storage Architecture
        </h2>
        <p className="mt-3">
          Lyra separates edge routing and static asset delivery from optional
          cloud foundation model inference so operators can deploy cleanly on
          Cloudflare, AWS, or self-hosted Docker containers.
        </p>
        <ul className="mt-4 list-disc space-y-2 pl-5">
          <li>
            <strong className="font-semibold text-ink-primary">
              Edge and database layer:
            </strong>{" "}
            Server-rendered Next.js 15 App Router with Drizzle SQLite migrations
            compatible with Cloudflare D1, Cloudflare Workers, Workers KV, and
            optional Cloudflare Turnstile Free on authentication forms.
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              Immutable bundle storage:
            </strong>{" "}
            Pluggable object storage adapter supporting LocalFS for development
            and S3-compatible buckets across Cloudflare R2 and Amazon S3.
          </li>
          <li>
            <strong className="font-semibold text-ink-primary">
              AI inference and containers:
            </strong>{" "}
            Built-in deterministic Lyra Cel Engine runs locally with zero keys;
            optional cloud AI drafting runs on Amazon Bedrock (AWS) or BYOK
            endpoints; production Docker containers target AWS App Runner, AWS
            ECS Fargate, or self-hosted Docker Compose with health checks on{" "}
            <a
              href="/api/health"
              className="font-mono text-sm font-medium text-aizome underline underline-offset-4 hover:text-aizome-hover"
            >
              /api/health
            </a>
            .
          </li>
        </ul>
      </section>
    </ReadPageShell>
  );
}
