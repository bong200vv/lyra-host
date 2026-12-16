/**
 * Pure-TypeScript Impeccable-compliant static HTML builders for HTTP 403 responses
 * emitted by Edge middleware (zero Node imports, zero project metadata leakage).
 */

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildErrorDocument(params: {
  title: string;
  heading: string;
  body: string;
  primaryHref: string;
  primaryLabel: string;
  primaryNewTab?: boolean;
  secondaryHref?: string;
  secondaryLabel?: string;
}): string {
  const title = escapeHtml(params.title);
  const heading = escapeHtml(params.heading);
  const body = escapeHtml(params.body);
  const primaryHref = escapeHtml(params.primaryHref);
  const primaryLabel = escapeHtml(params.primaryLabel);
  const primaryAttrs = params.primaryNewTab
    ? ' target="_blank" rel="noopener noreferrer"'
    : "";

  const secondaryLink =
    params.secondaryHref && params.secondaryLabel
      ? `<a class="btn btn-secondary" href="${escapeHtml(params.secondaryHref)}">${escapeHtml(params.secondaryLabel)}</a>`
      : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${title}</title>
<style>
@font-face {
  font-family: "Bricolage Grotesque";
  font-style: normal;
  font-weight: 600 800;
  font-display: swap;
  src: url("/fonts/bricolage-grotesque-latin.woff2") format("woff2");
}
@font-face {
  font-family: "Manrope";
  font-style: normal;
  font-weight: 400 700;
  font-display: swap;
  src: url("/fonts/manrope-latin.woff2") format("woff2");
}
* { box-sizing: border-box; }
html, body {
  margin: 0;
  min-height: 100%;
  background: oklch(0.15 0.014 260);
  color: oklch(0.18 0.015 260);
  font-family: "Manrope", ui-sans-serif, system-ui, sans-serif;
  font-size: 16px;
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}
main {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 16px;
}
.sheet {
  width: 100%;
  max-width: 480px;
  background: oklch(0.998 0.002 250);
  border: 1px solid oklch(0.89 0.008 255);
  border-radius: 12px;
  padding: 32px;
  box-shadow: 0 18px 42px -12px oklch(0.15 0.014 260 / 0.48);
}
h1 {
  margin: 0;
  font-family: "Bricolage Grotesque", ui-sans-serif, system-ui, sans-serif;
  font-size: 1.5rem;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: oklch(0.18 0.015 260);
  text-wrap: balance;
}
p {
  margin: 12px 0 0;
  max-width: 65ch;
  color: oklch(0.42 0.018 258);
  text-wrap: pretty;
  overflow-wrap: anywhere;
}
.actions {
  margin-top: 24px;
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 10px 18px;
  border-radius: 8px;
  font-size: 0.875rem;
  font-weight: 600;
  text-decoration: none;
  transition: background-color 150ms cubic-bezier(0.16, 1, 0.3, 1);
}
.btn:focus-visible {
  outline: 2px solid oklch(0.42 0.12 255);
  outline-offset: 2px;
}
.btn-primary {
  background: oklch(0.52 0.21 27);
  color: oklch(0.998 0.002 250);
  border: 1px solid transparent;
}
.btn-primary:hover {
  background: oklch(0.46 0.20 27);
}
.btn-secondary {
  background: oklch(0.998 0.002 250);
  color: oklch(0.18 0.015 260);
  border: 1px solid oklch(0.74 0.012 255);
}
.btn-secondary:hover {
  background: oklch(0.955 0.006 252);
}
</style>
</head>
<body>
<main>
  <section class="sheet" aria-labelledby="error-heading">
    <h1 id="error-heading">${heading}</h1>
    <p>${body}</p>
    <div class="actions">
      <a class="btn btn-primary" href="${primaryHref}"${primaryAttrs}>${primaryLabel}</a>
      ${secondaryLink}
    </div>
  </section>
</main>
</body>
</html>`;
}

export function renderPrivateForbiddenHtml(slug: string): string {
  const safeNext = `/s/${encodeURIComponent(slug.trim())}`;
  return buildErrorDocument({
    title: "Private Showcase · Lyra",
    heading: "Private showcase",
    body: "This showcase is restricted to authorized workspace members. Sign in with an invited account to continue.",
    primaryHref: `/login?next=${encodeURIComponent(safeNext)}`,
    primaryLabel: "Sign in",
    secondaryHref: "/",
    secondaryLabel: "Return to lyra.host",
  });
}

export function renderEmbedBlockedHtml(
  reason: "embed_disabled" | "restricted",
): string {
  if (reason === "embed_disabled") {
    return buildErrorDocument({
      title: "Embedding Unavailable · Lyra",
      heading: "Embedding unavailable",
      body: "The creator has disabled iframe embedding for this showcase.",
      primaryHref: "/",
      primaryLabel: "Open lyra.host",
      primaryNewTab: true,
    });
  }

  return buildErrorDocument({
    title: "Access Restricted · Lyra",
    heading: "Access restricted",
    body: "This showcase cannot be embedded while access restrictions or a visit pause are active.",
    primaryHref: "/",
    primaryLabel: "Open lyra.host",
    primaryNewTab: true,
  });
}
