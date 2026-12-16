# syntax=docker/dockerfile:1.7
# Lyra (lyra.host) — Production Multi-Stage Container Image
# Compatible with AWS App Runner, AWS ECS Fargate, and self-hosted Docker Compose.
# Matches existing next.config.ts (standard `next start`, no standalone output rewrite required).

FROM node:22-bookworm-slim AS deps
WORKDIR /app

# Native build toolchain required to compile better-sqlite3 against Node 22 ABI
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-bookworm-slim AS prod-deps
WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:22-bookworm-slim AS builder
WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1
ENV APP_URL=https://lyra.host
ENV NEXT_PUBLIC_APP_URL=https://lyra.host
ENV HOST_BASE_DOMAIN=lyra.host
ENV NEXT_PUBLIC_HOST_BASE_DOMAIN=lyra.host

COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json next.config.ts tsconfig.json tailwind.config.ts postcss.config.mjs ./
COPY public ./public
COPY src ./src

RUN npm run build

FROM node:22-bookworm-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV DATABASE_URL=/app/data/lyra.db
ENV LOCAL_STORAGE_DIR=/app/data/storage

# Create non-root runtime user and persistent data directories
RUN groupadd --system --gid 1001 lyra \
  && useradd --system --uid 1001 --gid lyra --home-dir /app --shell /usr/sbin/nologin lyra \
  && mkdir -p /app/data/storage \
  && chown -R lyra:lyra /app/data

# Copy production node_modules (with compiled better-sqlite3) plus typescript for Next.js next.config.ts loader
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=deps /app/node_modules/typescript ./node_modules/typescript
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/next.config.ts ./next.config.ts
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/public ./public
COPY --from=builder --chown=lyra:lyra /app/.next ./.next
COPY --from=builder /app/src/db/migrations ./src/db/migrations

USER lyra

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["./node_modules/.bin/next", "start", "-H", "0.0.0.0", "-p", "3000"]
