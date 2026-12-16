import path from "node:path";
import type { StorageDriver } from "./types";

export const DEV_FALLBACK_SESSION_SECRET =
  "lyra-dev-session-secret-do-not-use-in-production-0000";
export const DEFAULT_SESSION_COOKIE_NAME = "lyra_session";

const SAFE_COOKIE_NAME_REGEX = /^[A-Za-z0-9_-]{1,64}$/;

let warnedInsecureProdSecret = false;

export interface S3EnvConfig {
  endpoint: string | undefined;
  bucket: string | undefined;
  accessKeyId: string | undefined;
  secretAccessKey: string | undefined;
  region: string;
  publicBaseUrl: string | undefined;
}

export interface BedrockEnvConfig {
  region: string | undefined;
  accessKeyId: string | undefined;
  secretAccessKey: string | undefined;
  modelId: string | undefined;
}

export interface TurnstileEnvConfig {
  siteKey: string | undefined;
  secretKey: string | undefined;
  enabled: boolean;
}

export interface LyraEnvSnapshot {
  appUrl: string;
  publicAppUrl: string;
  hostBaseDomain: string;
  databaseUrl: string;
  sessionCookieName: string;
  storageDriver: StorageDriver;
  localStorageDir: string;
  s3: S3EnvConfig;
  bedrock: BedrockEnvConfig;
  turnstile: TurnstileEnvConfig;
  companyLegalName: string | null;
}

function readEnv(key: string): string | undefined {
  const value = process.env[key]?.trim();
  return value ? value : undefined;
}

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

function isLocalUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?(?:\/|$)/i.test(
    url,
  );
}

export function getAppUrl(): string {
  return stripTrailingSlash(
    readEnv("APP_URL") ?? readEnv("NEXT_PUBLIC_APP_URL") ?? "http://localhost:3000",
  );
}

export function getCanonicalBaseUrl(): string {
  return getAppUrl();
}

export function getPublicAppUrl(): string {
  return stripTrailingSlash(
    readEnv("NEXT_PUBLIC_APP_URL") ?? readEnv("APP_URL") ?? "http://localhost:3000",
  );
}

export function getHostBaseDomain(): string {
  const raw =
    readEnv("HOST_BASE_DOMAIN") ??
    readEnv("NEXT_PUBLIC_HOST_BASE_DOMAIN") ??
    "lyra.host";
  return raw
    .replace(/^https?:\/\//i, "")
    .replace(/^\.+/, "")
    .replace(/\/+.*$/, "")
    .toLowerCase();
}

export function getDatabaseUrl(): string {
  return readEnv("DATABASE_URL") ?? "./data/lyra.db";
}

export function resolveSqlitePath(rawUrl?: string): string {
  const candidate = (rawUrl ?? getDatabaseUrl()).trim();
  const stripped = candidate.replace(/^file:\/\//i, "").replace(/^file:/i, "");
  if (stripped === ":memory:") {
    return ":memory:";
  }
  return path.resolve(process.cwd(), stripped);
}

export function getSessionSecret(): string {
  const secret = readEnv("SESSION_SECRET");
  const isProd = process.env.NODE_ENV === "production";
  const localApp = isLocalUrl(getAppUrl());

  if (secret) {
    if (isProd && !localApp && secret.length < 32) {
      throw new Error("SESSION_SECRET must be at least 32 characters in production.");
    }
    return secret;
  }

  if (isProd && !localApp && readEnv("ALLOW_INSECURE_DEV_SECRET") !== "true") {
    throw new Error("SESSION_SECRET environment variable is required in production.");
  }

  if (isProd && !warnedInsecureProdSecret) {
    warnedInsecureProdSecret = true;
    console.warn(
      "[lyra] SESSION_SECRET is not set; using local fallback secret for localhost runtime.",
    );
  }

  return DEV_FALLBACK_SESSION_SECRET;
}

export function getSessionCookieName(): string {
  const raw = readEnv("SESSION_COOKIE_NAME");
  if (!raw) {
    return DEFAULT_SESSION_COOKIE_NAME;
  }
  if (!SAFE_COOKIE_NAME_REGEX.test(raw)) {
    throw new Error(
      `Invalid SESSION_COOKIE_NAME "${raw}". Expected 1-64 alphanumeric, underscore, or hyphen characters.`,
    );
  }
  return raw;
}

export function getStorageDriver(): StorageDriver {
  const raw = readEnv("STORAGE_DRIVER")?.toLowerCase();
  if (!raw || raw === "local") {
    return "local";
  }
  if (raw === "s3") {
    return "s3";
  }
  throw new Error(
    `Unsupported STORAGE_DRIVER "${raw}". Expected "local" or "s3".`,
  );
}

export function getLocalStorageDir(): string {
  const raw = readEnv("LOCAL_STORAGE_DIR") ?? "./data/storage";
  return path.resolve(process.cwd(), raw);
}

export function getS3Config(): S3EnvConfig {
  return {
    endpoint: readEnv("S3_ENDPOINT"),
    bucket: readEnv("S3_BUCKET"),
    accessKeyId: readEnv("S3_ACCESS_KEY_ID"),
    secretAccessKey: readEnv("S3_SECRET_ACCESS_KEY"),
    region: readEnv("S3_REGION") ?? readEnv("AWS_REGION") ?? "auto",
    publicBaseUrl: readEnv("S3_PUBLIC_BASE_URL"),
  };
}

export function isS3Configured(): boolean {
  const s3 = getS3Config();
  return Boolean(s3.bucket && s3.accessKeyId && s3.secretAccessKey);
}

export function getBedrockConfig(): BedrockEnvConfig {
  return {
    region: readEnv("AWS_REGION"),
    accessKeyId: readEnv("AWS_ACCESS_KEY_ID"),
    secretAccessKey: readEnv("AWS_SECRET_ACCESS_KEY"),
    modelId: readEnv("BEDROCK_MODEL_ID"),
  };
}

export function isBedrockConfigured(): boolean {
  const cfg = getBedrockConfig();
  return Boolean(cfg.region && cfg.accessKeyId && cfg.secretAccessKey && cfg.modelId);
}

export function getTurnstileSiteKey(): string | undefined {
  return readEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY");
}

export function getTurnstileSecretKey(): string | undefined {
  return readEnv("TURNSTILE_SECRET_KEY");
}

export function getTurnstileConfig(): TurnstileEnvConfig {
  const siteKey = getTurnstileSiteKey();
  const secretKey = getTurnstileSecretKey();
  return {
    siteKey,
    secretKey,
    enabled: Boolean(siteKey && secretKey),
  };
}

export function isTurnstileEnabled(): boolean {
  return getTurnstileConfig().enabled;
}

export function getCompanyLegalName(): string | null {
  return readEnv("COMPANY_LEGAL_NAME") ?? null;
}

export function buildHostedProjectUrl(slug: string): string {
  return `${getAppUrl()}/s/${slug}`;
}

export function getHostedShowcaseUrl(slug: string): string {
  return buildHostedProjectUrl(slug);
}

export function buildEmbedProjectUrl(slug: string): string {
  return `${getAppUrl()}/embed/${slug}`;
}

export function buildSubdomainUrl(slug: string): string {
  return `https://${slug}.${getHostBaseDomain()}`;
}

export function getSubdomainUrl(slug: string): string {
  return buildSubdomainUrl(slug);
}

export function getEnv(): LyraEnvSnapshot {
  return {
    appUrl: getAppUrl(),
    publicAppUrl: getPublicAppUrl(),
    hostBaseDomain: getHostBaseDomain(),
    databaseUrl: getDatabaseUrl(),
    sessionCookieName: getSessionCookieName(),
    storageDriver: getStorageDriver(),
    localStorageDir: getLocalStorageDir(),
    s3: getS3Config(),
    bedrock: getBedrockConfig(),
    turnstile: getTurnstileConfig(),
    companyLegalName: getCompanyLegalName(),
  };
}
