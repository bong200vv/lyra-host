# Lyra (`lyra.host`) — Startup Credits & Dual-Cloud Deployment Architecture (2026)

> **Verified Policy Baseline:** December 15, 2026 (`cloudflare.com/startups/` and `startups.aws.com/credits-lp`)
> **Canonical Product Domain:** `https://lyra.host`
> **Product Positioning:** Commercial, for-profit Interactive Anime & Visual Creative Hosting SaaS (authoring studio + versioned `.host` publishing runtime). Not a raw VPS/cloud infrastructure reseller, MSP, personal blog, or agency.

---

## 1. Dual-Cloud Architecture Split Rationale

Lyra intentionally separates **edge delivery, relational data, and release storage** from **optional generative AI inference** so each workload lands strictly on credit-covered services without accidental direct-card billing:

| Workload Layer | Primary Cloud Target | Code & Config Binding | Credit Eligibility (Dec 2026) |
| --- | --- | --- | --- |
| Edge App, Subdomain & Handle Routing | Cloudflare Workers + Pages | `wrangler.jsonc`, `src/middleware.ts` | Covered under Cloudflare Tier 3 ($10,000) |
| Relational Database | Cloudflare D1 (SQLite locally) | `src/db/schema.ts`, `src/db/migrations/0001_initial.sql`, `DB` binding | Covered under Cloudflare Tier 3 ($10,000) |
| Immutable Release Bundle Storage | Cloudflare R2 or Amazon S3 | `src/lib/storage/s3.ts`, `MEDIA_BUCKET` binding (`STORAGE_DRIVER=s3`) | Cloudflare R2 capped at **$2,500** on Tier 3; Amazon S3 covered by AWS Activate |
| Edge Session / Rate-Limit Cache | Cloudflare Workers KV | `SESSION_KV` binding in `wrangler.jsonc` | Covered under Cloudflare Tier 3 ($10,000) |
| Auth Form Bot Protection | Cloudflare Turnstile Free | `src/components/ui/TurnstileField.tsx` (`/login`, `/signup` only) | Included Free ($0, unlimited challenges) |
| Deterministic Anime Artwork | Built-in Lyra Cel Engine | `src/lib/anime-art/`, `src/lib/providers/builtin.ts` | Zero external API keys or model cost |
| Optional Cloud Generative AI Assist | **Amazon Bedrock (AWS)** | `src/lib/providers/bedrock.ts` (`@aws-sdk/client-bedrock-runtime`) | Covered under **AWS Activate** (including 3P models like Anthropic Claude, Meta, Mistral) |
| Container Compute (Optional / Hybrid) | AWS App Runner / Amazon ECS Fargate | `Dockerfile`, `docker-compose.yml`, `/api/health` | Covered under **AWS Activate** |

---

## 2. Cloudflare for Startups — Tier 3 ($10,000, 12 Months, Bootstrapped-Eligible)

### Covered, Free, and Excluded Services (Verified Dec 15, 2026)

1. **Deducted from the $10,000 Tier 3 Credit Pool:**
   - Compute: Workers, Workers for Platforms, Durable Objects, Workflows.
   - Data & Storage: D1 (`migrations_dir: "src/db/migrations"`), Workers KV, Queues, Vectorize, **R2 (capped at $2,500 on Tier 3)**, **PlanetScale (capped at $2,500 on Tier 3)**.
   - Delivery: Pages, Images, Stream, Cache Reserve, Argo Smart Routing.
2. **Included Free Outside the Credit Pool:**
   - 3 Enterprise zones plus unlimited Pro/Business zones, DDoS/WAF (1,000 custom rules), SSL certificates, Global CDN, DNS, 100% SLA.
   - **Turnstile Free:** mounted exclusively on `/login` and `/signup` forms via `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY` so public crawlers, PageSpeed Insights, and `/s/<slug>` viewers are never challenged.
3. **Excluded (Billed Directly to Payment Card — Intentionally Unused by `lyra.host`):**
   - **Workers AI** (removed from Cloudflare Startup Credits effective **December 1, 2026** for all incoming and existing startups post-Dec 1).
   - **AI Gateway** (excluded from Startup Credits).
   - Cloudflare Registrar domain purchases/renewals.
   - Premium Network Services (Magic Transit, Enterprise Spectrum, Dedicated IPs, China Network).
   - R2 spend exceeding the **$2,500** Tier 3 cap.

### Cloudflare Deployment & Application Checklist

- Attach a valid payment method to the target Cloudflare Account ID before enabling R2 or Workers Paid (required even when credits are active).
- Keep the Cloudflare account dedicated solely to `lyra.host` (avoid hosting unrelated personal projects on the same Account ID during review).
- Configure secrets via Wrangler rather than committing credentials to `wrangler.jsonc`:
  ```bash
  wrangler secret put SESSION_SECRET
  wrangler secret put S3_ENDPOINT
  wrangler secret put S3_BUCKET
  wrangler secret put S3_ACCESS_KEY_ID
  wrangler secret put S3_SECRET_ACCESS_KEY
  wrangler secret put AWS_ACCESS_KEY_ID
  wrangler secret put AWS_SECRET_ACCESS_KEY
  wrangler secret put TURNSTILE_SECRET_KEY
  ```
- Describe the exact Cloudflare services used (`Workers`, `D1`, `R2`, `Workers KV`, `Turnstile`) in the application form rather than generic marketing copy.
- Do not submit the application until the live MVP is deployed publicly on `https://lyra.host` (the 12-month credit window cannot be extended).
- If no reply arrives after 7 business days, follow up with `startups@cloudflare.com` including company name, `https://lyra.host`, founder domain email, and Cloudflare Account ID. If an automated first-pass rejection occurs, reply directly to the decision email with live product metrics and architecture details for manual review.

---

## 3. AWS Activate — Founders ($1,000–$5,000) & Portfolio ($10,000–$25,000 via NVIDIA Inception)

### Covered AWS Services Used by `lyra.host`

- **Amazon Bedrock** (`src/lib/providers/bedrock.ts`): serverless foundation model invocation via `@aws-sdk/client-bedrock-runtime` (`AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `BEDROCK_MODEL_ID`). Third-party Bedrock models (Anthropic Claude, Meta, Mistral AI, Cohere, AI21 Labs, Stability AI) are covered by AWS Activate Credits — avoiding the `0 vCPU` GPU EC2 quota hurdle common on newly created AWS accounts.
- **Amazon S3** (`src/lib/storage/s3.ts`): immutable release snapshots when running `STORAGE_DRIVER=s3` against AWS S3 (or as secondary storage beyond Cloudflare R2's `$2,500` Tier 3 cap).
- **AWS App Runner / Amazon ECS Fargate** (`Dockerfile`): production Node 22 multi-stage container serving `next start` on port `3000` with `HEALTHCHECK` polling `/api/health`.

### Excluded AWS Charges (Billed to Card)

- Route 53 domain registration and transfers.
- AWS Marketplace subscriptions (outside covered Amazon Bedrock third-party foundation models).
- Upfront Savings Plans / Reserved Instance fees and historical prior-month bills.

### 2026 Eligibility & Auto-Reject Prevention Rules

| Auto-Reject Risk | Prevention Implemented in `lyra.host` |
| --- | --- |
| **AWS Free Plan Ineligibility (2026)** | Upgrade the target AWS Account to a **Paid Tier Plan** before submitting the Activate form (new AWS Free Plan accounts are ineligible in 2026). |
| **Email / Website Domain Mismatch** | Submit AWS Activate and NVIDIA Inception applications using a **named founder email on `@lyra.host`** (for example `<founder>@lyra.host`), never personal Gmail/Outlook and never generic aliases (`info@`, `admin@`, `contact@`) on credit application forms. |
| **Legal Entity / Trade-Name `"inconsistencies"`** | Set `COMPANY_LEGAL_NAME` in production environment variables (for example `"Lyra Creative Labs LLC"`). Both `MarketingFooter` and `/about` dynamically render verbatim `"Lyra (lyra.host) is a trade name of <COMPANY_LEGAL_NAME>."`, matching `<Legal Entity> dba Lyra` on the application form. |
| **`"website not functional"` / Bot Blocking** | Keep Cloudflare Under Attack Mode and global CAPTCHAs **OFF** on all public routes (`/`, `/explore`, `/pricing`, `/docs`, `/about`, `/privacy`, `/terms`, `/security`, `/s/*`). Verify HTTP `200` full SSR rendering on `https://pagespeed.web.dev/`. |
| **Runaway Spend or Non-Covered Charges** | Configure **AWS Budgets Alerts on Day 1** (`$50`, `$200`, `$500` email thresholds) and prefer serverless Amazon Bedrock over unmanaged GPU EC2 instances. |

### NVIDIA Inception Portfolio Upgrade Path ($10k → $25k)

1. Incorporate a legal entity (< 10 years old), prepare a product pitch deck (PDF) and live demo on `https://lyra.host`, and apply to NVIDIA Inception (free, zero equity) using the named `@lyra.host` founder email.
2. Retrieve the NVIDIA AWS Activate Provider Org ID from the Member Benefits portal and submit Activate Portfolio ($10,000 initial tier; note AWS grants the upgrade delta if a $1,000 Founders grant was claimed earlier).
3. To request the $25,000 tier, schedule an architecture walkthrough with an AWS Account Manager / Solutions Architect showcasing live Bedrock + S3 + App Runner usage.

---

## 4. Pre-Submission Operator Verification Checklist

- [ ] `https://lyra.host` serves HTTPS `200 OK` across `/`, `/explore`, `/pricing`, `/docs`, `/about`, `/privacy`, `/terms`, `/security`.
- [ ] `https://pagespeed.web.dev/` renders `https://lyra.host` cleanly with zero bot-challenge interstitials.
- [ ] `COMPANY_LEGAL_NAME` is configured in production env and matches verbatim across footer, `/about`, and credit applications.
- [ ] Public GitHub repository (`https://github.com/bong200vv/lyra-host`), LinkedIn/X brand profiles, and named `@lyra.host` founder email match consistently.
- [ ] `GET /api/health` returns `200 OK`; `/sitemap.xml`, `/robots.txt`, and `/llms.txt` resolve cleanly with zero references to excluded Cloudflare AI services.
- [ ] Cloudflare account has a valid payment card attached and R2 usage alerts set below `$2,500`.
- [ ] AWS account is on a Paid Tier Plan with AWS Budgets alerts configured at `$50`, `$200`, and `$500`.
- [ ] `SESSION_SECRET` is a 32+ byte cryptographically random secret stored only in secret managers (`wrangler secret put` / AWS Secrets Manager).
- [ ] Cloudflare Turnstile keys are scoped exclusively to `/login` and `/signup`.
- [ ] Zero secrets or credentials exist in `wrangler.jsonc`, `docker-compose.yml`, or git history.
- [ ] Local production container (`docker compose up --build`) passes `/api/health` cleanly.
- [ ] Full quality suite (`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run impeccable:detect`) passes with zero errors.
