import crypto from "node:crypto";
import { canUseStorage } from "@/lib/plans";
import {
  ALLOWED_STORAGE_MIME_TYPES,
  MAX_STORAGE_OBJECT_BYTES,
  StorageError,
  type PutObjectOptions,
} from "./types";

const ALLOWED_MIME_SET = new Set<string>(ALLOWED_STORAGE_MIME_TYPES);
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const CONTROL_CHAR_GLOBAL_RE = /[\u0000-\u001f\u007f]/g;
const ALLOWED_KEY_CHARS_RE = /^[A-Za-z0-9._/-]+$/;
const SAFE_PROJECT_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const SAFE_EXTENSION_RE = /^[a-z0-9]{1,12}$/;
const SAFE_CHARSET_RE = /^charset=(?:utf-8|us-ascii)$/i;

const MAX_KEY_LENGTH = 512;
const MAX_KEY_SEGMENTS = 12;
const MAX_SEGMENT_LENGTH = 128;

/**
 * Strictly validates an object storage key before any filesystem or S3 I/O.
 * Blocks path traversal, encoded dots, backslashes, drive prefixes, dotfiles, and control chars.
 */
export function validateStorageKey(rawKey: string): string {
  if (typeof rawKey !== "string" || rawKey.length === 0) {
    throw new StorageError(
      "Storage key must be a non-empty string.",
      400,
      "INVALID_STORAGE_KEY",
    );
  }

  if (rawKey.length > MAX_KEY_LENGTH) {
    throw new StorageError(
      `Storage key exceeds maximum length of ${MAX_KEY_LENGTH} characters.`,
      400,
      "INVALID_STORAGE_KEY",
      { maxLength: MAX_KEY_LENGTH },
    );
  }

  if (CONTROL_CHAR_RE.test(rawKey)) {
    throw new StorageError(
      "Storage key must not contain null bytes or control characters.",
      400,
      "INVALID_STORAGE_KEY",
    );
  }

  if (
    rawKey.includes("\\") ||
    rawKey.includes(":") ||
    rawKey.startsWith("/") ||
    rawKey.endsWith("/") ||
    rawKey.includes("//") ||
    rawKey.includes("..")
  ) {
    throw new StorageError(
      "Path traversal or absolute path characters are not allowed in storage keys.",
      400,
      "PATH_TRAVERSAL_BLOCKED",
    );
  }

  if (!ALLOWED_KEY_CHARS_RE.test(rawKey)) {
    throw new StorageError(
      "Storage key contains unsupported characters. Use only letters, numbers, '.', '_', '-', and '/'.",
      400,
      "INVALID_STORAGE_KEY",
    );
  }

  const segments = rawKey.split("/");
  if (segments.length < 1 || segments.length > MAX_KEY_SEGMENTS) {
    throw new StorageError(
      `Storage key must contain between 1 and ${MAX_KEY_SEGMENTS} path segments.`,
      400,
      "INVALID_STORAGE_KEY",
    );
  }

  for (const segment of segments) {
    if (segment.length === 0 || segment.length > MAX_SEGMENT_LENGTH) {
      throw new StorageError(
        `Each storage key segment must be between 1 and ${MAX_SEGMENT_LENGTH} characters.`,
        400,
        "INVALID_STORAGE_KEY",
      );
    }
    if (segment === "." || segment === ".." || segment.startsWith(".")) {
      throw new StorageError(
        "Hidden dotfile or relative path segments are not allowed in storage keys.",
        400,
        "PATH_TRAVERSAL_BLOCKED",
      );
    }
  }

  return rawKey;
}

/**
 * Validates and normalizes an object MIME type against the strict allowlist.
 * Explicitly blocks HTML, JS, executables, and arbitrary binary blobs.
 */
export function normalizeAndValidateMimeType(contentType: string): {
  normalized: string;
  baseMime: string;
} {
  if (
    typeof contentType !== "string" ||
    contentType.trim().length === 0 ||
    contentType.length > 128 ||
    CONTROL_CHAR_RE.test(contentType)
  ) {
    throw new StorageError(
      "A valid Content-Type header is required.",
      415,
      "UNSUPPORTED_MIME_TYPE",
    );
  }

  const parts = contentType.split(";").map((part) => part.trim());
  const baseMime = (parts[0] ?? "").toLowerCase();

  if (!ALLOWED_MIME_SET.has(baseMime)) {
    throw new StorageError(
      `MIME type "${baseMime || "unknown"}" is not allowed for hosted object storage.`,
      415,
      "UNSUPPORTED_MIME_TYPE",
      { contentType: baseMime },
    );
  }

  const safeParams = parts.slice(1).filter((param) => SAFE_CHARSET_RE.test(param));
  if (safeParams.length > 0) {
    return {
      normalized: `${baseMime}; ${safeParams[0].toLowerCase()}`,
      baseMime,
    };
  }

  if (
    baseMime === "application/json" ||
    baseMime === "text/plain" ||
    baseMime === "text/csv" ||
    baseMime === "image/svg+xml"
  ) {
    return {
      normalized: `${baseMime}; charset=utf-8`,
      baseMime,
    };
  }

  return {
    normalized: baseMime,
    baseMime,
  };
}

export function toBuffer(body: Buffer | Uint8Array | string): Buffer {
  if (Buffer.isBuffer(body)) {
    return body;
  }
  if (typeof body === "string") {
    return Buffer.from(body, "utf8");
  }
  return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
}

export function computeSha256Hex(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

export function sanitizeMetadata(
  metadata?: Record<string, string>,
): Record<string, string> | undefined {
  if (!metadata) {
    return undefined;
  }
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (typeof key !== "string" || typeof value !== "string") {
      continue;
    }
    const cleanKey = key
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "")
      .slice(0, 48);
    if (!cleanKey) {
      continue;
    }
    const cleanVal = value
      .replace(CONTROL_CHAR_GLOBAL_RE, " ")
      .trim()
      .slice(0, 256);
    clean[cleanKey] = cleanVal;
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}

export function validateObjectSizeAndQuota(
  sizeBytes: number,
  options: PutObjectOptions,
): void {
  const requestedMax =
    typeof options.maxObjectBytes === "number" &&
    Number.isFinite(options.maxObjectBytes) &&
    options.maxObjectBytes > 0
      ? Math.floor(options.maxObjectBytes)
      : MAX_STORAGE_OBJECT_BYTES;

  const effectiveMax = Math.min(requestedMax, MAX_STORAGE_OBJECT_BYTES);

  if (!Number.isFinite(sizeBytes) || sizeBytes < 0 || sizeBytes > effectiveMax) {
    throw new StorageError(
      `Object size (${sizeBytes} bytes) exceeds maximum allowed limit of ${effectiveMax} bytes.`,
      413,
      "OBJECT_TOO_LARGE",
      { sizeBytes, maxObjectBytes: effectiveMax },
    );
  }

  if (options.quota) {
    const check = canUseStorage(
      options.quota.plan,
      options.quota.currentStorageBytes,
      sizeBytes,
    );
    if (!check.allowed) {
      throw new StorageError(
        check.reason ?? "Workspace storage quota exceeded.",
        402,
        "STORAGE_QUOTA_EXCEEDED",
        {
          plan: options.quota.plan,
          limit: check.limit,
          used: check.used,
          remaining: check.remaining,
          additionalBytes: sizeBytes,
        },
      );
    }
  }
}

export function buildReleaseStorageKey(
  projectId: string,
  versionNumber: number,
  assetHash: string,
): string {
  if (!SAFE_PROJECT_ID_RE.test(projectId)) {
    throw new StorageError(
      "Invalid project identifier for release storage key.",
      400,
      "INVALID_STORAGE_KEY",
    );
  }
  if (!Number.isInteger(versionNumber) || versionNumber < 1) {
    throw new StorageError(
      "Release version number must be a positive integer.",
      400,
      "INVALID_STORAGE_KEY",
    );
  }
  const normalizedHash = assetHash.trim().toLowerCase();
  if (!SHA256_HEX_RE.test(normalizedHash)) {
    throw new StorageError(
      "Release asset hash must be a 64-character lowercase hex SHA-256 digest.",
      400,
      "INVALID_STORAGE_KEY",
    );
  }

  return validateStorageKey(
    `releases/${projectId}/v${versionNumber}-${normalizedHash.slice(0, 16)}.json`,
  );
}

export function buildContentAddressedKey(
  prefix: string,
  body: Buffer | Uint8Array | string,
  extension: string,
): { key: string; sha256: string; sizeBytes: number } {
  const cleanPrefix = validateStorageKey(prefix);
  const cleanExt = extension.trim().toLowerCase().replace(/^\.+/, "");
  if (!SAFE_EXTENSION_RE.test(cleanExt)) {
    throw new StorageError(
      "File extension must be 1-12 alphanumeric characters.",
      400,
      "INVALID_STORAGE_KEY",
    );
  }
  const buf = toBuffer(body);
  const sha256 = computeSha256Hex(buf);
  const key = validateStorageKey(
    `${cleanPrefix}/${sha256.slice(0, 2)}/${sha256}.${cleanExt}`,
  );
  return {
    key,
    sha256,
    sizeBytes: buf.byteLength,
  };
}
