import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildContentAddressedKey,
  buildReleaseStorageKey,
  getStorageAdapter,
  LocalFsStorageAdapter,
  MAX_STORAGE_OBJECT_BYTES,
  resetStorageAdapterCacheForTests,
  S3CompatibleStorageAdapter,
  sanitizeMetadata,
  StorageError,
  validateStorageKey,
} from "@/lib/storage";
import { PLANS } from "@/lib/plans";

describe("M3 Storage Layer (F10)", () => {
  let tempDir: string;
  const envSnapshot: Record<string, string | undefined> = {};
  const ENV_KEYS = [
    "STORAGE_DRIVER",
    "LOCAL_STORAGE_DIR",
    "S3_ENDPOINT",
    "S3_BUCKET",
    "S3_ACCESS_KEY_ID",
    "S3_SECRET_ACCESS_KEY",
    "S3_REGION",
    "S3_PUBLIC_BASE_URL",
  ] as const;

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      envSnapshot[key] = process.env[key];
      delete process.env[key];
    }
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "lyra-m3-storage-"));
    process.env.STORAGE_DRIVER = "local";
    process.env.LOCAL_STORAGE_DIR = tempDir;
    resetStorageAdapterCacheForTests();
  });

  afterEach(() => {
    resetStorageAdapterCacheForTests();
    for (const key of ENV_KEYS) {
      if (envSnapshot[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = envSnapshot[key];
      }
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("performs atomic LocalFS putObject/headObject/getObject/deleteObject with zero .tmp debris", async () => {
    const adapter = new LocalFsStorageAdapter(tempDir);
    const payload = JSON.stringify({ hello: "lyra", version: 1 });

    const put = await adapter.putObject("releases/prj_1/v1.json", payload, {
      contentType: "application/json",
      cacheControl: "public, max-age=31536000, immutable",
      metadata: { projectId: "prj_1", releaseId: "rel_1" },
    });

    expect(put.driver).toBe("local");
    expect(put.sizeBytes).toBe(Buffer.byteLength(payload, "utf8"));
    expect(put.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(put.etag).toBe(`"${put.sha256}"`);
    expect(put.contentType).toBe("application/json; charset=utf-8");

    const head = await adapter.headObject("releases/prj_1/v1.json");
    expect(head.exists).toBe(true);
    expect(head.sizeBytes).toBe(put.sizeBytes);
    expect(head.etag).toBe(put.etag);
    expect(head.metadata?.projectid).toBe("prj_1");

    const got = await adapter.getObject("releases/prj_1/v1.json");
    expect(got).not.toBeNull();
    expect(got?.body.toString("utf8")).toBe(payload);
    expect(got?.etag).toBe(put.etag);

    // Ensure zero leftover .tmp-* files anywhere under tempDir
    const walkFiles = (dir: string): string[] => {
      if (!fs.existsSync(dir)) return [];
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const out: string[] = [];
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walkFiles(full));
        else out.push(entry.name);
      }
      return out;
    };
    const allFiles = walkFiles(tempDir);
    expect(allFiles.some((name) => name.includes(".tmp-"))).toBe(false);

    expect(await adapter.deleteObject("releases/prj_1/v1.json")).toBe(true);
    expect(await adapter.deleteObject("releases/prj_1/v1.json")).toBe(false);
    expect((await adapter.headObject("releases/prj_1/v1.json")).exists).toBe(false);
    expect(await adapter.getObject("releases/prj_1/v1.json")).toBeNull();
  });

  it("builds deterministic content-addressed and release storage keys", () => {
    const a = buildContentAddressedKey("assets/backdrops", "<svg/>", "svg");
    const b = buildContentAddressedKey("assets/backdrops", "<svg/>", "svg");
    const c = buildContentAddressedKey("assets/backdrops", "<svg id='2'/>", "svg");

    expect(a.key).toBe(b.key);
    expect(a.sha256).toBe(b.sha256);
    expect(a.key).not.toBe(c.key);

    const relKey = buildReleaseStorageKey("prj_abc123", 3, a.sha256);
    expect(relKey).toBe(`releases/prj_abc123/v3-${a.sha256.slice(0, 16)}.json`);
  });

  it("blocks path traversal, encoded dots, dotfiles, control chars, and symlink escape", async () => {
    const badKeys = [
      "",
      "../secret.json",
      "a/../../b.json",
      "/etc/passwd",
      "a\\b\\c.json",
      "C:\\foo\\bar.json",
      "a\0b.json",
      "foo%2e%2e/bar.json",
      ".env",
      "releases/.hidden.json",
      "a//b.json",
      "a/b/",
      "x".repeat(513),
    ];

    for (const bad of badKeys) {
      expect(() => validateStorageKey(bad)).toThrow(StorageError);
    }

    // Symlink containment defense inside objects root
    const adapter = new LocalFsStorageAdapter(tempDir);
    const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), "lyra-m3-outside-"));
    try {
      const objectsDir = path.join(tempDir, "objects");
      fs.mkdirSync(objectsDir, { recursive: true });
      fs.symlinkSync(outsideDir, path.join(objectsDir, "escape"));

      await expect(
        adapter.putObject("escape/pwn.json", "{}", {
          contentType: "application/json",
        }),
      ).rejects.toMatchObject({
        status: 400,
        code: "PATH_TRAVERSAL_BLOCKED",
      });

      await expect(adapter.getObject("escape/pwn.json")).rejects.toMatchObject({
        status: 400,
        code: "PATH_TRAVERSAL_BLOCKED",
      });

      // Symlink containment defense inside meta root on deleteObject (B2)
      const victimMetaFile = path.join(outsideDir, "victim.meta.json");
      fs.writeFileSync(victimMetaFile, "DO_NOT_DELETE_EXTERNAL_FILE", "utf8");
      const metaDir = path.join(tempDir, "meta");
      fs.mkdirSync(metaDir, { recursive: true });
      fs.symlinkSync(outsideDir, path.join(metaDir, "evil-meta-dir"));

      await expect(
        adapter.deleteObject("evil-meta-dir/victim"),
      ).rejects.toMatchObject({
        status: 400,
        code: "PATH_TRAVERSAL_BLOCKED",
      });
      expect(fs.existsSync(victimMetaFile)).toBe(true);
      expect(fs.readFileSync(victimMetaFile, "utf8")).toBe(
        "DO_NOT_DELETE_EXTERNAL_FILE",
      );
    } finally {
      fs.rmSync(outsideDir, { recursive: true, force: true });
    }
  });

  it("enforces tight MIME allowlist, per-object size cap, and workspace storage quota", async () => {
    const adapter = new LocalFsStorageAdapter(tempDir);

    // Allowed MIME types succeed
    await expect(
      adapter.putObject("ok/a.svg", "<svg/>", { contentType: "image/svg+xml" }),
    ).resolves.toMatchObject({ key: "ok/a.svg" });
    await expect(
      adapter.putObject("ok/b.csv", "a,b\n1,2\n", { contentType: "text/csv" }),
    ).resolves.toMatchObject({ key: "ok/b.csv" });

    // Dangerous / disallowed MIME types rejected with 415
    const blockedMimes = [
      "text/html",
      "text/html; charset=utf-8",
      "application/javascript",
      "text/javascript",
      "application/x-msdownload",
      "application/octet-stream",
    ];
    for (const mime of blockedMimes) {
      await expect(
        adapter.putObject("bad/file.bin", "payload", { contentType: mime }),
      ).rejects.toMatchObject({
        status: 415,
        code: "UNSUPPORTED_MIME_TYPE",
      });
    }

    // Per-object size limit (413)
    await expect(
      adapter.putObject("bad/big.txt", "0123456789", {
        contentType: "text/plain",
        maxObjectBytes: 5,
      }),
    ).rejects.toMatchObject({
      status: 413,
      code: "OBJECT_TOO_LARGE",
    });
    expect(MAX_STORAGE_OBJECT_BYTES).toBe(10 * 1024 * 1024);

    // Workspace storage quota (402)
    await expect(
      adapter.putObject("bad/quota.json", "{}", {
        contentType: "application/json",
        quota: {
          plan: "free",
          currentStorageBytes: PLANS.free.maxStorageBytes - 1,
        },
      }),
    ).rejects.toMatchObject({
      status: 402,
      code: "STORAGE_QUOTA_EXCEEDED",
    });
  });

  it("supports S3CompatibleStorageAdapter for Cloudflare R2 & AWS S3 and dynamic getStorageAdapter()", async () => {
    // Dynamic local factory
    const local = getStorageAdapter();
    expect(local.driver).toBe("local");

    // Missing S3 config fails clearly
    process.env.STORAGE_DRIVER = "s3";
    expect(() => getStorageAdapter()).toThrowError(StorageError);

    // R2 mode: custom endpoint auto-enables forcePathStyle
    const sentCommands: unknown[] = [];
    const mockSend = vi.fn(async (cmd: unknown) => {
      sentCommands.push(cmd);
      if (cmd instanceof PutObjectCommand) {
        return { ETag: '"etag-r2"' };
      }
      if (cmd instanceof HeadObjectCommand) {
        if (cmd.input.Key === "missing/key.json") {
          const err = new Error("NotFound") as Error & { name: string };
          err.name = "NotFound";
          throw err;
        }
        return {
          ContentLength: 14,
          ContentType: "application/json; charset=utf-8",
          ETag: '"etag-r2"',
          LastModified: new Date("2026-01-01T00:00:00Z"),
        };
      }
      if (cmd instanceof GetObjectCommand) {
        if (cmd.input.Key === "missing/key.json") {
          const err = new Error("NoSuchKey") as Error & { name: string };
          err.name = "NoSuchKey";
          throw err;
        }
        return {
          Body: {
            transformToByteArray: async () =>
              new TextEncoder().encode('{"ok":true}'),
          },
          ContentType: "application/json; charset=utf-8",
          ETag: '"etag-r2"',
        };
      }
      if (cmd instanceof DeleteObjectCommand) {
        return {};
      }
      return {};
    });

    const r2Adapter = new S3CompatibleStorageAdapter({
      bucket: "lyra-r2-bucket",
      endpoint: "https://acct123.r2.cloudflarestorage.com",
      region: "auto",
      publicBaseUrl: "https://cdn.lyra.host/",
      client: { send: mockSend as unknown as S3CompatibleStorageAdapter["putObject"] & never },
    });
    expect(r2Adapter.forcePathStyle).toBe(true);

    // Pre-flight blocks invalid MIME BEFORE sending any S3 command
    await expect(
      r2Adapter.putObject("evil/index.html", "<script/>", {
        contentType: "text/html",
      }),
    ).rejects.toMatchObject({ status: 415, code: "UNSUPPORTED_MIME_TYPE" });
    expect(sentCommands.length).toBe(0);

    const putRes = await r2Adapter.putObject("releases/p1/v1.json", '{"ok":true}', {
      contentType: "application/json",
    });
    expect(putRes.driver).toBe("s3");
    expect(putRes.publicUrl).toBe("https://cdn.lyra.host/releases/p1/v1.json");
    expect(sentCommands[0]).toBeInstanceOf(PutObjectCommand);

    const headOk = await r2Adapter.headObject("releases/p1/v1.json");
    expect(headOk.exists).toBe(true);
    expect(headOk.sizeBytes).toBe(14);

    const headMiss = await r2Adapter.headObject("missing/key.json");
    expect(headMiss.exists).toBe(false);

    const gotOk = await r2Adapter.getObject("releases/p1/v1.json");
    expect(gotOk?.body.toString("utf8")).toBe('{"ok":true}');

    const gotMiss = await r2Adapter.getObject("missing/key.json");
    expect(gotMiss).toBeNull();

    expect(await r2Adapter.deleteObject("releases/p1/v1.json")).toBe(true);

    // AWS S3 mode: no custom endpoint => virtual-hosted-style (forcePathStyle = false)
    const awsAdapter = new S3CompatibleStorageAdapter({
      bucket: "lyra-aws-bucket",
      region: "us-east-1",
      client: { send: mockSend as unknown as never },
    });
    expect(awsAdapter.forcePathStyle).toBe(false);
  });

  it("strips all control characters globally in sanitizeMetadata (CRLF defense)", () => {
    const sanitized = sanitizeMetadata({
      note: "ok\r\nX-Injected: evil\r\nSecond: header\u0000\u001f\u007f",
    });
    expect(sanitized).toBeDefined();
    expect(sanitized?.note).not.toMatch(/[\u0000-\u001f\u007f]/);
    expect(sanitized?.note).toBe("ok  X-Injected: evil  Second: header");
  });

  it("classifies standard Error instances with S3 Code='NotFound' or code='NoSuchKey' across getObject/headObject/deleteObject", async () => {
    const codeNotFoundErr = Object.assign(new Error("missing"), {
      Code: "NotFound",
    });
    expect(codeNotFoundErr.name).toBe("Error");

    const notFoundAdapter = new S3CompatibleStorageAdapter({
      bucket: "lyra-test-bucket",
      region: "us-east-1",
      client: {
        send: vi.fn(async () => {
          throw codeNotFoundErr;
        }) as unknown as never,
      },
    });

    await expect(
      notFoundAdapter.getObject("releases/p1/missing.json"),
    ).resolves.toBeNull();
    await expect(
      notFoundAdapter.headObject("releases/p1/missing.json"),
    ).resolves.toEqual({
      exists: false,
      key: "releases/p1/missing.json",
    });
    await expect(
      notFoundAdapter.deleteObject("releases/p1/missing.json"),
    ).resolves.toBe(false);

    const lowercaseNoSuchKeyErr = Object.assign(new Error("missing"), {
      code: "NoSuchKey",
    });
    const noSuchKeyAdapter = new S3CompatibleStorageAdapter({
      bucket: "lyra-test-bucket",
      region: "us-east-1",
      client: {
        send: vi.fn(async () => {
          throw lowercaseNoSuchKeyErr;
        }) as unknown as never,
      },
    });

    await expect(
      noSuchKeyAdapter.getObject("releases/p1/missing.json"),
    ).resolves.toBeNull();
    await expect(
      noSuchKeyAdapter.headObject("releases/p1/missing.json"),
    ).resolves.toEqual({
      exists: false,
      key: "releases/p1/missing.json",
    });
    await expect(
      noSuchKeyAdapter.deleteObject("releases/p1/missing.json"),
    ).resolves.toBe(false);
  });

  it("invalidates cached S3 adapter instance when S3_SECRET_ACCESS_KEY rotates", () => {
    process.env.STORAGE_DRIVER = "s3";
    process.env.S3_BUCKET = "lyra-rotate-bucket";
    process.env.S3_REGION = "us-east-1";
    process.env.S3_ACCESS_KEY_ID = "AKIA_TEST_KEY";
    process.env.S3_SECRET_ACCESS_KEY = "secret-v1";

    const first = getStorageAdapter();
    const second = getStorageAdapter();
    expect(first).toBe(second);

    process.env.S3_SECRET_ACCESS_KEY = "secret-v2";
    const rotated = getStorageAdapter();
    expect(rotated).not.toBe(first);
  });
});
