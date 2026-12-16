import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getLocalStorageDir } from "@/lib/env";
import {
  StorageError,
  type GetObjectResult,
  type HeadObjectResult,
  type ObjectStorageAdapter,
  type PutObjectOptions,
  type PutObjectResult,
} from "./types";
import {
  computeSha256Hex,
  normalizeAndValidateMimeType,
  sanitizeMetadata,
  toBuffer,
  validateObjectSizeAndQuota,
  validateStorageKey,
} from "./validation";

interface LocalObjectSidecar {
  key: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  etag: string;
  cacheControl?: string;
  metadata?: Record<string, string>;
  updatedAt: string;
}

function isErrnoException(err: unknown): err is NodeJS.ErrnoException {
  return typeof err === "object" && err !== null && "code" in err;
}

function inferMimeFromKey(key: string): string {
  const ext = path.extname(key).toLowerCase();
  switch (ext) {
    case ".json":
      return "application/json; charset=utf-8";
    case ".svg":
      return "image/svg+xml; charset=utf-8";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".csv":
      return "text/csv; charset=utf-8";
    default:
      return "text/plain; charset=utf-8";
  }
}

export class LocalFsStorageAdapter implements ObjectStorageAdapter {
  readonly driver = "local" as const;
  readonly rootDir: string;
  private readonly objectsRoot: string;
  private readonly metaRoot: string;

  constructor(rootDir?: string) {
    this.rootDir = path.resolve(rootDir ?? getLocalStorageDir());
    this.objectsRoot = path.resolve(this.rootDir, "objects");
    this.metaRoot = path.resolve(this.rootDir, "meta");
  }

  private resolveSafePaths(rawKey: string): {
    key: string;
    objectPath: string;
    metaPath: string;
  } {
    const key = validateStorageKey(rawKey);
    const objectPath = path.resolve(this.objectsRoot, key);
    const metaPath = path.resolve(this.metaRoot, `${key}.meta.json`);

    if (
      objectPath === this.objectsRoot ||
      !objectPath.startsWith(this.objectsRoot + path.sep)
    ) {
      throw new StorageError(
        "Resolved storage path escapes objects root directory.",
        400,
        "PATH_TRAVERSAL_BLOCKED",
      );
    }

    if (
      metaPath === this.metaRoot ||
      !metaPath.startsWith(this.metaRoot + path.sep)
    ) {
      throw new StorageError(
        "Resolved metadata path escapes meta root directory.",
        400,
        "PATH_TRAVERSAL_BLOCKED",
      );
    }

    return { key, objectPath, metaPath };
  }

  /**
   * Verifies no symlink anywhere along an existing ancestor or target path escapes the storage root.
   */
  private async assertNoSymlinkEscape(
    root: string,
    targetPath: string,
  ): Promise<void> {
    let realRoot: string;
    try {
      realRoot = await fs.promises.realpath(root);
    } catch (err) {
      if (isErrnoException(err) && err.code === "ENOENT") {
        realRoot = root;
      } else {
        throw err;
      }
    }

    const relative = path.relative(root, targetPath);
    if (
      relative === "" ||
      relative.startsWith("..") ||
      path.isAbsolute(relative)
    ) {
      throw new StorageError(
        "Storage target path is outside root boundary.",
        400,
        "PATH_TRAVERSAL_BLOCKED",
      );
    }

    const segments = relative.split(path.sep);
    let current = root;
    for (const seg of segments) {
      current = path.join(current, seg);
      try {
        const stat = await fs.promises.lstat(current);
        if (stat.isSymbolicLink()) {
          throw new StorageError(
            "Symlinks are not permitted inside local object storage.",
            400,
            "PATH_TRAVERSAL_BLOCKED",
          );
        }
        const realCurrent = await fs.promises.realpath(current);
        if (
          realCurrent !== realRoot &&
          !realCurrent.startsWith(realRoot + path.sep)
        ) {
          throw new StorageError(
            "Storage path resolved outside root boundary.",
            400,
            "PATH_TRAVERSAL_BLOCKED",
          );
        }
      } catch (err) {
        if (err instanceof StorageError) {
          throw err;
        }
        if (isErrnoException(err) && err.code === "ENOENT") {
          break;
        }
        throw err;
      }
    }
  }

  private async writeFileAtomic(
    root: string,
    targetPath: string,
    data: Buffer | string,
  ): Promise<void> {
    await fs.promises.mkdir(root, { recursive: true });
    await this.assertNoSymlinkEscape(root, targetPath);

    const parentDir = path.dirname(targetPath);
    await fs.promises.mkdir(parentDir, { recursive: true });
    await this.assertNoSymlinkEscape(root, targetPath);

    const tmpPath = `${targetPath}.tmp-${process.pid}-${crypto.randomUUID()}`;
    try {
      await fs.promises.writeFile(tmpPath, data, { mode: 0o600 });
      await fs.promises.rename(tmpPath, targetPath);
    } catch (err) {
      await fs.promises.rm(tmpPath, { force: true }).catch(() => undefined);
      if (err instanceof StorageError) {
        throw err;
      }
      throw new StorageError(
        "Failed to persist object to local filesystem storage.",
        500,
        "STORAGE_IO_ERROR",
      );
    }
  }

  private async readSidecar(metaPath: string): Promise<LocalObjectSidecar | null> {
    try {
      await this.assertNoSymlinkEscape(this.metaRoot, metaPath);
      const raw = await fs.promises.readFile(metaPath, "utf8");
      const parsed = JSON.parse(raw) as Partial<LocalObjectSidecar>;
      if (
        typeof parsed.key === "string" &&
        typeof parsed.contentType === "string" &&
        typeof parsed.sizeBytes === "number" &&
        typeof parsed.etag === "string"
      ) {
        return {
          key: parsed.key,
          contentType: parsed.contentType,
          sizeBytes: parsed.sizeBytes,
          sha256: typeof parsed.sha256 === "string" ? parsed.sha256 : "",
          etag: parsed.etag,
          cacheControl:
            typeof parsed.cacheControl === "string"
              ? parsed.cacheControl
              : undefined,
          metadata:
            parsed.metadata && typeof parsed.metadata === "object"
              ? parsed.metadata
              : undefined,
          updatedAt:
            typeof parsed.updatedAt === "string"
              ? parsed.updatedAt
              : new Date().toISOString(),
        };
      }
      return null;
    } catch (err) {
      if (err instanceof StorageError) {
        throw err;
      }
      return null;
    }
  }

  async putObject(
    rawKey: string,
    body: Buffer | Uint8Array | string,
    options: PutObjectOptions,
  ): Promise<PutObjectResult> {
    const { key, objectPath, metaPath } = this.resolveSafePaths(rawKey);
    const { normalized: contentType } = normalizeAndValidateMimeType(
      options.contentType,
    );
    const buffer = toBuffer(body);
    validateObjectSizeAndQuota(buffer.byteLength, options);

    const sha256 = computeSha256Hex(buffer);
    const etag = `"${sha256}"`;
    const metadata = sanitizeMetadata(options.metadata);

    const sidecar: LocalObjectSidecar = {
      key,
      contentType,
      sizeBytes: buffer.byteLength,
      sha256,
      etag,
      ...(options.cacheControl ? { cacheControl: options.cacheControl } : {}),
      ...(metadata ? { metadata } : {}),
      updatedAt: new Date().toISOString(),
    };

    await this.writeFileAtomic(this.objectsRoot, objectPath, buffer);
    await this.writeFileAtomic(
      this.metaRoot,
      metaPath,
      JSON.stringify(sidecar),
    );

    return {
      key,
      sizeBytes: buffer.byteLength,
      contentType,
      sha256,
      etag,
      driver: this.driver,
    };
  }

  async getObject(rawKey: string): Promise<GetObjectResult | null> {
    const { key, objectPath, metaPath } = this.resolveSafePaths(rawKey);
    await this.assertNoSymlinkEscape(this.objectsRoot, objectPath);

    let body: Buffer;
    let stat: fs.Stats;
    try {
      [body, stat] = await Promise.all([
        fs.promises.readFile(objectPath),
        fs.promises.stat(objectPath),
      ]);
    } catch (err) {
      if (isErrnoException(err) && err.code === "ENOENT") {
        return null;
      }
      if (err instanceof StorageError) {
        throw err;
      }
      throw new StorageError(
        "Failed to read object from local filesystem storage.",
        500,
        "STORAGE_IO_ERROR",
      );
    }

    const sidecar = await this.readSidecar(metaPath);
    const etag = sidecar?.etag ?? `"${computeSha256Hex(body)}"`;

    return {
      key,
      body,
      sizeBytes: body.byteLength,
      contentType: sidecar?.contentType ?? inferMimeFromKey(key),
      etag,
      lastModified: sidecar?.updatedAt ?? stat.mtime.toISOString(),
      ...(sidecar?.metadata ? { metadata: sidecar.metadata } : {}),
    };
  }

  async headObject(rawKey: string): Promise<HeadObjectResult> {
    const { key, objectPath, metaPath } = this.resolveSafePaths(rawKey);
    await this.assertNoSymlinkEscape(this.objectsRoot, objectPath);

    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(objectPath);
    } catch (err) {
      if (isErrnoException(err) && err.code === "ENOENT") {
        return { exists: false, key };
      }
      if (err instanceof StorageError) {
        throw err;
      }
      throw new StorageError(
        "Failed to inspect object in local filesystem storage.",
        500,
        "STORAGE_IO_ERROR",
      );
    }

    const sidecar = await this.readSidecar(metaPath);

    return {
      exists: true,
      key,
      sizeBytes: sidecar?.sizeBytes ?? stat.size,
      contentType: sidecar?.contentType ?? inferMimeFromKey(key),
      etag: sidecar?.etag,
      lastModified: sidecar?.updatedAt ?? stat.mtime.toISOString(),
      ...(sidecar?.metadata ? { metadata: sidecar.metadata } : {}),
    };
  }

  async deleteObject(rawKey: string): Promise<boolean> {
    const { objectPath, metaPath } = this.resolveSafePaths(rawKey);
    await this.assertNoSymlinkEscape(this.objectsRoot, objectPath);
    await this.assertNoSymlinkEscape(this.metaRoot, metaPath);

    let existed = false;
    try {
      await fs.promises.unlink(objectPath);
      existed = true;
    } catch (err) {
      if (!isErrnoException(err) || err.code !== "ENOENT") {
        if (err instanceof StorageError) {
          throw err;
        }
        throw new StorageError(
          "Failed to delete object from local filesystem storage.",
          500,
          "STORAGE_IO_ERROR",
        );
      }
    }

    await fs.promises.rm(metaPath, { force: true }).catch(() => undefined);
    return existed;
  }
}
