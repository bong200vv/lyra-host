# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
delegated: Next.js 15 App Router (React 19, TypeScript strict), Tailwind CSS v3.4, Drizzle ORM + SQLite (Cloudflare D1 SQL-compatible), pluggable LocalFS/S3/R2 object storage, AWS Bedrock + BYOK + Built-in Lyra Cel Engine, Vitest & Playwright. Chosen for SSR crawler accessibility, instant `.host` subdomain routing, and Cloudflare/AWS startup-credit alignment.

## Users
Primary users: independent anime creators, visual novel writers, doujin/indie studio directors, worldbuilders, and character designers who need to author interactive scenes, character codices, and storyboards and publish them to a live `.host` URL in under a minute.
Secondary audiences: creative teams collaborating with workspace RBAC, and AI coding/creative agents publishing via REST API v1 and HTTP MCP (`/mcp`).

## Product Purpose
Lyra (`lyra.host`) is a commercial interactive anime and visual creative hosting SaaS. Creators direct multi-scene visual novels, character codices, kinetic storyboards, and illustrated lore atlases inside an integrated browser studio, then publish immutable versioned releases to shareable `/s/<slug>` and `<slug>.lyra.host` URLs with embeds, QR codes, access gates, custom domains, and built-in analytics.

## Positioning
Unlike generic static file hosts or text-only character chats, Lyra combines an anime production-sheet scene studio and zero-key procedural Japanese cel-shading engine with instant `.host` versioned hosting, atomic rollback, access gating, and agent-native MCP publishing.

## Operating Context
Used on desktop browsers during multi-scene authoring and dashboard administration, and on both desktop and mobile browsers by readers experiencing published showcases or embedded frames. Evaluated by end-users, indie studio clients, and startup-credit reviewers inspecting public pages, pricing, legal disclosures, and API docs.

## Capabilities and Constraints
- Confirmed capabilities: multi-scene branching studio, deterministic cel-shaded backdrop and character portrait renderer, pluggable AWS Bedrock / BYOK / built-in AI assist, 1-click immutable publishing and rollback, `/s/[slug]` and `/embed/[slug]` viewers, wildcard subdomain routing, custom domain DNS verification, visibility gates (public, unlisted, private, password, email capture), privacy-first analytics, community explore/fork, multi-tenant workspaces with RBAC, commercial plans/quotas, REST API v1 + OpenAPI 3.1, HMAC-signed webhooks, HTTP MCP server (`/mcp`).
- Hard technical constraints: SQLite/Cloudflare D1 SQL dialect parity; zero reliance on Cloudflare Workers AI or AI Gateway; every interactive feature must run live out-of-the-box without external paid keys; untrusted hosted embeds must remain isolated; canonical domain driven by `APP_URL` and `HOST_BASE_DOMAIN`.

## Brand Commitments
- Name: Lyra (`lyra.host`)
- Voice: direct, studio-craft editorial English; concrete production terminology (scene, cut, cel, codex, release, slug, stage); zero marketing buzzwords or hollow slogans.

## Evidence on Hand
- Built-in deterministic anime cel engine (6 world packs, 5 character emotions, 6 atmosphere overlays) and seeded gallery of 6 interactive showcases in `src/db/seed.ts`.
- Absences not to fabricate: no invented third-party customer logos, press quotes, or fake enterprise testimonials.

## Product Principles
1. Instant live publishing: every project reaches a working shareable URL in one click with immutable history and rollback.
2. Works live without paid keys: the built-in cel engine powers real scenes and portraits out-of-the-box while AWS Bedrock and BYOK remain first-class upgrades.
3. Audience-first viewing: published showcases let the artwork own the viewport with unobtrusive controls.
4. Honest SaaS clarity: real quotas, visible plan boundaries, explicit DNS diagnostics, and verifiable API/MCP contracts.

## Accessibility & Inclusion
WCAG 2.1 AA contrast across light drafting surfaces and darkroom viewing stages, full keyboard navigation for branching choices and studio controls, `prefers-reduced-motion` support across all atmospheric overlays and transitions, and responsive layouts from `390px` mobile to desktop.
