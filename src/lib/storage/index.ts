import crypto from "node:crypto";
import { getLocalStorageDir, getS3Config, getStorageDriver } from "@/lib/env";
import { LocalFsStorageAdapter } from "./local-fs";
import { S3CompatibleStorageAdapter } from "./s3";
import type { ObjectStorageAdapter } from "./types";

const globalForStorage = globalThis as typeof globalThis & {
  __lyraS3Adapters?: Map<string, S3CompatibleStorageAdapter>;
};

function getS3Cache(): Map<string, S3CompatibleStorageAdapter> {
  if (!globalForStorage.__lyraS3Adapters) {
    globalForStorage.__lyraS3Adapters = new Map();
  }
  return globalForStorage.__lyraS3Adapters;
}

/**
 * Dynamically resolves the configured ObjectStorageAdapter from process.env.
 * LocalFS returns a stateless instance per call; S3 adapters are cached by config fingerprint.
 */
export function getStorageAdapter(): ObjectStorageAdapter {
  const driver = getStorageDriver();
  if (driver === "local") {
    return new LocalFsStorageAdapter(getLocalStorageDir());
  }

  const cfg = getS3Config();
  const secretDigest = crypto
    .createHash("sha256")
    .update(cfg.secretAccessKey ?? "", "utf8")
    .digest("hex");
  const fingerprint = [
    cfg.endpoint ?? "",
    cfg.bucket ?? "",
    cfg.region,
    cfg.accessKeyId ?? "",
    secretDigest,
    cfg.publicBaseUrl ?? "",
  ].join("|");

  const cache = getS3Cache();
  const existing = cache.get(fingerprint);
  if (existing) {
    return existing;
  }

  const adapter = new S3CompatibleStorageAdapter(cfg);
  cache.set(fingerprint, adapter);
  return adapter;
}

export function resetStorageAdapterCacheForTests(): void {
  getS3Cache().clear();
}

export * from "./types";
export * from "./validation";
export * from "./local-fs";
export * from "./s3";
