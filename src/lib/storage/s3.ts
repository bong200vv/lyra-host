import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getS3Config } from "@/lib/env";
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

export interface S3ClientLike {
  send: S3Client["send"];
}

export interface S3AdapterOptions {
  endpoint?: string;
  bucket?: string;
  region?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  publicBaseUrl?: string;
  forcePathStyle?: boolean;
  /** Injectable S3Client-compatible sender for deterministic unit tests */
  client?: S3ClientLike;
}

function isS3NotFoundError(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }
  const candidate = err as {
    name?: string;
    Code?: string;
    code?: string;
    $metadata?: { httpStatusCode?: number };
  };
  const codes = [candidate.name, candidate.Code, candidate.code];
  return (
    codes.includes("NoSuchKey") ||
    codes.includes("NotFound") ||
    candidate.$metadata?.httpStatusCode === 404
  );
}

async function readS3BodyToBuffer(body: unknown): Promise<Buffer> {
  if (!body) {
    return Buffer.alloc(0);
  }
  if (Buffer.isBuffer(body)) {
    return body;
  }
  if (body instanceof Uint8Array) {
    return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  }
  if (typeof body === "string") {
    return Buffer.from(body, "utf8");
  }
  const withTransform = body as {
    transformToByteArray?: () => Promise<Uint8Array>;
  };
  if (typeof withTransform.transformToByteArray === "function") {
    const bytes = await withTransform.transformToByteArray();
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  if (Symbol.asyncIterator in (body as object)) {
    const chunks: Buffer[] = [];
    for await (const chunk of body as AsyncIterable<Uint8Array | string>) {
      chunks.push(
        typeof chunk === "string"
          ? Buffer.from(chunk, "utf8")
          : Buffer.from(chunk),
      );
    }
    return Buffer.concat(chunks);
  }
  throw new StorageError(
    "Unsupported S3 response body stream.",
    502,
    "STORAGE_IO_ERROR",
  );
}

/**
 * Dual-compatible S3 ObjectStorageAdapter supporting Cloudflare R2 (custom endpoint,
 * region "auto", forcePathStyle true) and AWS S3 (standard regional endpoint).
 */
export class S3CompatibleStorageAdapter implements ObjectStorageAdapter {
  readonly driver = "s3" as const;
  readonly bucket: string;
  readonly region: string;
  readonly endpoint?: string;
  readonly forcePathStyle: boolean;
  readonly publicBaseUrl?: string;
  private readonly client: S3ClientLike;

  constructor(options: S3AdapterOptions = {}) {
    const envCfg = getS3Config();
    const bucket = options.bucket ?? envCfg.bucket;
    const accessKeyId = options.accessKeyId ?? envCfg.accessKeyId;
    const secretAccessKey = options.secretAccessKey ?? envCfg.secretAccessKey;
    const endpoint = options.endpoint ?? envCfg.endpoint;
    const region = options.region ?? envCfg.region ?? "auto";
    const publicBaseUrl = options.publicBaseUrl ?? envCfg.publicBaseUrl;
    const forcePathStyle = options.forcePathStyle ?? Boolean(endpoint);

    if (!bucket) {
      throw new StorageError(
        "S3_BUCKET is required when STORAGE_DRIVER=s3.",
        500,
        "STORAGE_MISCONFIGURED",
      );
    }

    if (!options.client && (!accessKeyId || !secretAccessKey)) {
      throw new StorageError(
        "S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are required when STORAGE_DRIVER=s3.",
        500,
        "STORAGE_MISCONFIGURED",
      );
    }

    this.bucket = bucket;
    this.region = region;
    this.endpoint = endpoint;
    this.forcePathStyle = forcePathStyle;
    this.publicBaseUrl = publicBaseUrl
      ? publicBaseUrl.replace(/\/+$/, "")
      : undefined;

    this.client =
      options.client ??
      new S3Client({
        region: this.region,
        ...(this.endpoint ? { endpoint: this.endpoint } : {}),
        forcePathStyle: this.forcePathStyle,
        credentials: {
          accessKeyId: accessKeyId as string,
          secretAccessKey: secretAccessKey as string,
        },
      });
  }

  private buildPublicUrl(key: string): string | undefined {
    if (!this.publicBaseUrl) {
      return undefined;
    }
    return `${this.publicBaseUrl}/${key}`;
  }

  async putObject(
    rawKey: string,
    body: Buffer | Uint8Array | string,
    options: PutObjectOptions,
  ): Promise<PutObjectResult> {
    const key = validateStorageKey(rawKey);
    const { normalized: contentType } = normalizeAndValidateMimeType(
      options.contentType,
    );
    const buffer = toBuffer(body);
    validateObjectSizeAndQuota(buffer.byteLength, options);

    const sha256 = computeSha256Hex(buffer);
    const safeMetadata = {
      ...(sanitizeMetadata(options.metadata) ?? {}),
      sha256,
    };

    try {
      const response = await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: buffer,
          ContentType: contentType,
          ...(options.cacheControl
            ? { CacheControl: options.cacheControl }
            : {}),
          Metadata: safeMetadata,
        }),
      );

      const etag =
        typeof response.ETag === "string" && response.ETag.length > 0
          ? response.ETag
          : `"${sha256}"`;

      return {
        key,
        sizeBytes: buffer.byteLength,
        contentType,
        sha256,
        etag,
        driver: this.driver,
        publicUrl: this.buildPublicUrl(key),
      };
    } catch (err) {
      if (err instanceof StorageError) {
        throw err;
      }
      throw new StorageError(
        "Failed to upload object to S3-compatible storage.",
        502,
        "STORAGE_IO_ERROR",
      );
    }
  }

  async getObject(rawKey: string): Promise<GetObjectResult | null> {
    const key = validateStorageKey(rawKey);
    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
      const body = await readS3BodyToBuffer(response.Body);
      const etag =
        typeof response.ETag === "string" && response.ETag.length > 0
          ? response.ETag
          : `"${computeSha256Hex(body)}"`;

      return {
        key,
        body,
        sizeBytes: body.byteLength,
        contentType: response.ContentType ?? "application/json; charset=utf-8",
        etag,
        lastModified: response.LastModified?.toISOString(),
        ...(response.Metadata ? { metadata: response.Metadata } : {}),
      };
    } catch (err) {
      if (isS3NotFoundError(err)) {
        return null;
      }
      if (err instanceof StorageError) {
        throw err;
      }
      throw new StorageError(
        "Failed to retrieve object from S3-compatible storage.",
        502,
        "STORAGE_IO_ERROR",
      );
    }
  }

  async headObject(rawKey: string): Promise<HeadObjectResult> {
    const key = validateStorageKey(rawKey);
    try {
      const response = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
      return {
        exists: true,
        key,
        sizeBytes:
          typeof response.ContentLength === "number"
            ? response.ContentLength
            : undefined,
        contentType: response.ContentType,
        etag: response.ETag,
        lastModified: response.LastModified?.toISOString(),
        ...(response.Metadata ? { metadata: response.Metadata } : {}),
      };
    } catch (err) {
      if (isS3NotFoundError(err)) {
        return { exists: false, key };
      }
      if (err instanceof StorageError) {
        throw err;
      }
      throw new StorageError(
        "Failed to inspect object in S3-compatible storage.",
        502,
        "STORAGE_IO_ERROR",
      );
    }
  }

  async deleteObject(rawKey: string): Promise<boolean> {
    const key = validateStorageKey(rawKey);
    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
      return true;
    } catch (err) {
      if (isS3NotFoundError(err)) {
        return false;
      }
      if (err instanceof StorageError) {
        throw err;
      }
      throw new StorageError(
        "Failed to delete object from S3-compatible storage.",
        502,
        "STORAGE_IO_ERROR",
      );
    }
  }
}
