# lyra.host — Interactive Anime & Visual Creative Hosting SaaS

**Lyra** (`https://lyra.host`) is a commercial SaaS platform where independent anime creators, visual novel directors, storyboard artists, and studios author interactive anime productions in the browser and publish immutable releases to instant `.host` URLs (`/s/<slug>`, `<slug>.lyra.host`, and verified custom domains).

---

## Core Capabilities

- **Interactive Anime Studio (`/studio/[projectId]`):** Multi-scene composer supporting four formats (`visual_novel`, `character_codex`, `storyboard`, `world_atlas`), branching dialogue choices, character staging, Character Codex lore sheets, and live Play Mode.
- **Built-in Lyra Cel Engine (`src/lib/anime-art/`):** Deterministic procedural Japanese cel-shaded artwork generator with 6 world packs (`kyoto_shrine`, `shibuya_rain`, `skyship_observatory`, `sakura_rail`, `astral_library`, `coastal_hilltown`), 4 lighting moods (`dawn`, `day`, `dusk`, `night`), 6 reduced-motion aware atmosphere layers, and customizable character portraits with 5 emotions — working 100% live out of the box with zero external API keys.
- **Pluggable AI Creative Assist (`src/lib/providers/`):** Optional Amazon Bedrock adapter (`@aws-sdk/client-bedrock-runtime`) and SSRF-guarded BYOK OpenAI-compatible adapter alongside the zero-key Built-in Lyra Cel Engine fallback.
- **Instant `.host` Publishing & Atomic Rollback (`src/lib/publishing/`):** Single-flight per-project deployment locking, immutable SHA-256 verified release snapshots (`v1..vN`), deploy audit logs, and one-click rollback.
- **Hosted & Sandboxed Embed Viewers (`/s/[slug]`, `/embed/[slug]`):** Darkroom Experience-mode interactive stage, inline ISO/IEC 18004 SVG QR codes, shareable iframe snippets, reactions, five access-gate modes (`public`, `unlisted`, `private`, `password`, `email_gate` with CSV export), and plan-aware platform attribution badge.
- **Subdomain Routing & Custom Domains (`src/middleware.ts`, `src/lib/domains/`):** Edge routing for `<slug>.lyra.host`, `/@<handle>` creator profiles, and CNAME/TXT/CAA DNS verification diagnostics.
- **Privacy-First Analytics (`src/lib/analytics/`):** Daily UTC-salted HMAC visitor hashing (zero raw IP persistence), `DNT: 1` anonymous bucketing, scene engagement funnel, referrers, and UTM attribution.
- **Multi-Tenant Workspaces, RBAC & Commercial Billing (`/dashboard`, `/settings`, `/pricing`, `/api/billing`):** Personal and studio workspaces with `owner`, `admin`, `editor`, and `viewer` permissions, metered quotas across Free ($0), Creator ($12), Studio ($39), and Team ($79), plus configurable monthly spending caps.
- **Community Explore & 1-Click Fork (`/explore`, `/u/[handle]` via `/@handle`):** Public-only showcase gallery with search, format, and sort filters, privacy-isolated creator profiles, and one-click remixing into authenticated workspaces.

---

## Architecture & Route Map

| Route | Purpose |
| --- | --- |
| `/` | Persuade marketing landing page with embedded live interactive anime stage |
| `/explore` | Darkroom public showcase gallery with search, format/sort filters, and 1-click Fork |
| `/@<handle>` (`/u/[handle]`) | Public creator profile (zero email or private project exposure) |
| `/pricing` | Commercial SaaS tiers, quota comparison table, FAQ, and live plan switching |
| `/dashboard` | Creator Dashboard with quota strip, workspace switcher, search/filters, quick edit, modals, and drawers |
| `/dashboard/projects/[projectId]` | Tabbed deep-link operations page (Releases & Rollback, Analytics & Leads, Custom Domains) |
| `/studio/[projectId]` | Interactive Anime Scene & Storyboard Studio with live Play Mode |
| `/settings` | Account profile, password update, workspace/team RBAC, and billing plans |
| `/s/[slug]` & `/embed/[slug]` | Hosted interactive viewer and sandboxed iframe embed |
| `/docs`, `/about`, `/privacy`, `/terms`, `/security` | Read-mode documentation, corporate entity/DBA disclosure, legal policies, and security overview |
| `/api/health`, `/api/billing`, `/sitemap.xml`, `/robots.txt`, `/llms.txt` | Health diagnostics, workspace billing API, SEO metadata, and AI discovery |

---

## Local Development Quickstart

### Prerequisites

- **Node.js `>= 22.0.0`** and `npm`

### Setup & Seed

```bash
cp .env.example .env
npm install
npm run db:seed
npm run dev
```

Open `http://localhost:3000`. The database auto-bootstraps from `src/db/migrations/0001_initial.sql` on first access (`DATABASE_URL=./data/lyra.db`).

### Seeded Demo Accounts (`npm run db:seed`)

| Account | Email | Handle | Plan | Password |
| --- | --- | --- | --- | --- |
| Studio Takahashi | `akira@lyra.host` | `@akira` | Studio ($39/mo) | `LyraStudio2026!` |
| Hana Works | `hana@lyra.host` | `@hana` | Free ($0/mo) | `LyraStudio2026!` |

---

## Environment Variables

All environment variables are documented in [`.env.example`](./.env.example):

| Variable | Default / Example | Description |
| --- | --- | --- |
| `APP_URL`, `NEXT_PUBLIC_APP_URL` | `https://lyra.host` | Canonical public application URL (use `http://localhost:3000` locally) |
| `HOST_BASE_DOMAIN`, `NEXT_PUBLIC_HOST_BASE_DOMAIN` | `lyra.host` | Base hosting domain for `<slug>.lyra.host` routing and DNS targets |
| `DATABASE_URL` | `./data/lyra.db` | SQLite file path (schema matches Cloudflare D1 SQLite dialect) |
| `SESSION_SECRET` | *(32+ char secret)* | HMAC-SHA256 signing key for session and access-gate unlock cookies |
| `SESSION_COOKIE_NAME` | `lyra_session` | Session cookie name |
| `STORAGE_DRIVER` | `local` \| `s3` | Object storage backend (`local` filesystem or `s3` for Cloudflare R2 / AWS S3) |
| `LOCAL_STORAGE_DIR` | `./data/storage` | Directory for local release bundle storage |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BASE_URL` | `S3_REGION=auto` | Dual-compatible Cloudflare R2 / Amazon S3 storage settings |
| `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `BEDROCK_MODEL_ID` | `us-east-1` | Optional Amazon Bedrock creative assist credentials |
| `BYOK_API_URL`, `BYOK_API_KEY`, `BYOK_MODEL` | *(empty)* | Optional SSRF-guarded BYOK OpenAI-compatible creative provider |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | *(empty)* | Optional Cloudflare Turnstile keys mounted exclusively on `/login` and `/signup` |
| `COMPANY_LEGAL_NAME` | *(empty)* | Legal entity name rendered verbatim in footer and `/about` DBA trade-name notice |

---

## NPM Scripts & Verification Gates

```bash
npm run typecheck         # TypeScript strict check (tsc --noEmit)
npm run lint              # ESLint strict check
npm test                  # Vitest unit + API integration suite
npm run build             # Next.js 15 production build
npm run db:generate       # Drizzle migration generator
npm run db:seed           # Seed demo creators and 6 anime showcases
npm run impeccable:doctor # Impeccable design-system health check
npm run impeccable:detect # Impeccable 63-rule static audit (0 violations)
```

GitHub Actions CI (`.github/workflows/ci.yml`) validates `typecheck`, `lint`, `test`, `build`, and `impeccable detect` SARIF checks.

---

## Production Deployment

### 1. Docker / AWS App Runner / Amazon ECS Fargate

```bash
docker compose up --build -d
```

- Uses multi-stage `node:22-bookworm-slim` container (`Dockerfile`) compiling native `better-sqlite3`, running as non-root user `lyra`, persisting `/app/data` in a named volume, and running a built-in `HEALTHCHECK` against `http://127.0.0.1:3000/api/health`.

### 2. Cloudflare Workers / D1 / R2 / KV

`wrangler.jsonc` configures Cloudflare Workers (`nodejs_compat`), D1 (`DB`, `migrations_dir: "src/db/migrations"`), R2 (`MEDIA_BUCKET`, respecting the Tier 3 `$2,500` R2 credit cap), and Workers KV (`SESSION_KV`). Store sensitive values via `wrangler secret put`.

See [`docs/startup-credits-architecture.md`](./docs/startup-credits-architecture.md) for the complete dual-cloud Cloudflare for Startups Tier 3 ($10,000) and AWS Activate ($1,000–$25,000) architecture and compliance checklist.

---

## Design System

Lyra follows the **Shōnen-Genga Editorial Press × Tokyo Animation Cel Studio** design system documented in [`DESIGN.md`](./DESIGN.md) and [`PRODUCT.md`](./PRODUCT.md), pairing self-hosted `Bricolage Grotesque`, `Manrope`, and `JetBrains Mono` fonts with OKLCH drafting-paper, Torii Vermilion, Indigo Aizome, and darkroom stage tokens verified to zero Impeccable 63-rule violations.
