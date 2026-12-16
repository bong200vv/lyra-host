import type { PlanId, StorageDriver } from "@/lib/types";

export const MAX_STORAGE_OBJECT_BYTES = 10 * 1024 * 1024; // 10 MiB hard per-object cap

export const ALLOWED_STORAGE_MIME_TYPES = [
  "application/json",
  "image/svg+xml",
  "image/png",
  "image/jpeg",
  "image/webp",
  "text/plain",
  "text/csv",
] as const;

export type AllowedStorageMimeType = (typeof ALLOWED_STORAGE_MIME_TYPES)[number];

export type StorageErrorCode =
  | "INVALID_STORAGE_KEY"
  | "PATH_TRAVERSAL_BLOCKED"
  | "UNSUPPORTED_MIME_TYPE"
  | "OBJECT_TOO_LARGE"
  | "STORAGE_QUOTA_EXCEEDED"
  | "STORAGE_MISCONFIGURED"
  | "STORAGE_IO_ERROR";

export class StorageError extends Error {
  readonly status: number;
  readonly code: StorageErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    status: number,
    code: StorageErrorCode,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "StorageError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface StorageQuotaContext {
  plan: PlanId;
  currentStorageBytes: number;
}

export interface PutObjectOptions {
  contentType: string;
  cacheControl?: string;
  metadata?: Record<string, string>;
  quota?: StorageQuotaContext;
  maxObjectBytes?: number;
}

export interface PutObjectResult {
  key: string;
  sizeBytes: number;
  contentType: string;
  sha256: string;
  etag: string;
  driver: StorageDriver;
  publicUrl?: string;
}

export interface GetObjectResult {
  key: string;
  body: Buffer;
  sizeBytes: number;
  contentType: string;
  etag: string;
  lastModified?: string;
  metadata?: Record<string, string>;
}

export interface HeadObjectResult {
  exists: boolean;
  key: string;
  sizeBytes?: number;
  contentType?: string;
  etag?: string;
  lastModified?: string;
  metadata?: Record<string, string>;
}

export interface ObjectStorageAdapter {
  readonly driver: StorageDriver;
  putObject(
    key: string,
    body: Buffer | Uint8Array | string,
    options: PutObjectOptions,
  ): Promise<PutObjectResult>;
  getObject(key: string): Promise<GetObjectResult | null>;
  deleteObject(key: string): Promise<boolean>;
  headObject(key: string): Promise<HeadObjectResult>;
}
