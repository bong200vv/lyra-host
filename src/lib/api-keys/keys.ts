import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { apiKeys, type ApiKeyRow } from "@/db/schema";
import {
  parseApiKeyScopesJson,
  type ExtendedApiKeyScope,
} from "./scopes";

export const API_KEY_LIVE_PREFIX = "lyra_live_";
export const API_KEY_RANDOM_BYTES = 24;
export const API_KEY_DISPLAY_PREFIX_LENGTH = 18;
export const MAX_ACTIVE_KEYS_PER_WORKSPACE = 50;

const DUMMY_KEY_HASH = "0".repeat(64);
const PLAUSIBLE_API_KEY_REGEX = /^lyra_live_[a-zA-Z0-9_-]{16,118}$/;

export interface GeneratedApiKey {
  rawKey: string;
  keyPrefix: string;
  keyHash: string;
}

export interface ApiKeyDto {
  id: string;
  workspaceId: string;
  createdById: string;
  name: string;
  keyPrefix: string;
  scopes: ExtendedApiKeyScope[];
  lastUsedAt: string | null;
  revokedAt: string | null;
  active: boolean;
  createdAt: string;
}

export type VerifyApiKeyResult =
  | {
      ok: true;
      row: ApiKeyRow;
      scopes: ExtendedApiKeyScope[];
    }
  | {
      ok: false;
      code: "INVALID_API_KEY" | "API_KEY_REVOKED";
      message: string;
    };

export function generateApiKeyId(): string {
  return `key_${crypto.randomUUID().replace(/-/g, "")}`;
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey, "utf8").digest("hex");
}

export function generateRawApiKey(): GeneratedApiKey {
  const secretHex = crypto.randomBytes(API_KEY_RANDOM_BYTES).toString("hex");
  const rawKey = `${API_KEY_LIVE_PREFIX}${secretHex}`;
  const keyPrefix = rawKey.slice(0, API_KEY_DISPLAY_PREFIX_LENGTH);
  const keyHash = hashApiKey(rawKey);
  return { rawKey, keyPrefix, keyHash };
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isPlausibleApiKeyFormat(rawKey: string): boolean {
  return PLAUSIBLE_API_KEY_REGEX.test(rawKey);
}

export function verifyApiKeyToken(rawKey: string): VerifyApiKeyResult {
  const trimmed = rawKey.trim();
  const candidateHash = hashApiKey(trimmed);

  if (!isPlausibleApiKeyFormat(trimmed)) {
    timingSafeEqualHex(candidateHash, DUMMY_KEY_HASH);
    return {
      ok: false,
      code: "INVALID_API_KEY",
      message: "Invalid API key.",
    };
  }

  const db = getDb();
  const row = db
    .select()
    .from(apiKeys)
    .where(eq(apiKeys.keyHash, candidateHash))
    .get();

  if (!row) {
    timingSafeEqualHex(candidateHash, DUMMY_KEY_HASH);
    return {
      ok: false,
      code: "INVALID_API_KEY",
      message: "Invalid API key.",
    };
  }

  if (!timingSafeEqualHex(candidateHash, row.keyHash)) {
    return {
      ok: false,
      code: "INVALID_API_KEY",
      message: "Invalid API key.",
    };
  }

  if (row.revokedAt !== null) {
    return {
      ok: false,
      code: "API_KEY_REVOKED",
      message: "This API key has been revoked.",
    };
  }

  return {
    ok: true,
    row,
    scopes: parseApiKeyScopesJson(row.scopesJson),
  };
}

export function touchApiKeyLastUsed(
  keyId: string,
  nowIso: string = new Date().toISOString(),
): void {
  const db = getDb();
  db.update(apiKeys)
    .set({ lastUsedAt: nowIso })
    .where(eq(apiKeys.id, keyId))
    .run();
}

/**
 * Strict allowlist serializer — NEVER exposes `keyHash` or plaintext key material.
 */
export function serializeApiKey(row: ApiKeyRow): ApiKeyDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    createdById: row.createdById,
    name: row.name,
    keyPrefix: row.keyPrefix,
    scopes: parseApiKeyScopesJson(row.scopesJson),
    lastUsedAt: row.lastUsedAt,
    revokedAt: row.revokedAt,
    active: row.revokedAt === null,
    createdAt: row.createdAt,
  };
}
