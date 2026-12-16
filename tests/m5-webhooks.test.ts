import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { desc, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import {
  DELETE as deleteProjectDELETE,
  PATCH as patchProjectPATCH,
} from "@/app/api/projects/[projectId]/route";
import { POST as createProjectPOST } from "@/app/api/projects/route";
import { POST as leadsPOST } from "@/app/api/publish/leads/route";
import { POST as rollbackPOST } from "@/app/api/publish/rollback/route";
import { POST as publishPOST } from "@/app/api/publish/route";
import { GET as v1DeliveriesGET } from "@/app/api/v1/webhooks/[webhookId]/deliveries/route";
import { PATCH as v1WebhookPATCH } from "@/app/api/v1/webhooks/[webhookId]/route";
import { POST as v1WebhookTestPOST } from "@/app/api/v1/webhooks/[webhookId]/test/route";
import { POST as v1WebhooksPOST } from "@/app/api/v1/webhooks/route";
import { getDb } from "@/db";
import { customDomains, webhookDeliveries, webhooks, workspaces } from "@/db/schema";
import { resetRateLimitsForTests } from "@/lib/api-keys";
import { verifyCustomDomain } from "@/lib/domains";
import { resetWebhookEventDispatcherForTests } from "@/lib/publishing/webhook-bridge";
import { resetStorageAdapterCacheForTests } from "@/lib/storage";
import {
  deliverWebhookEvent,
  generateWebhookSecret,
  MAX_RESPONSE_BODY_CHARS,
  resetDefaultWebhookDeliveryDepsForTests,
  resolveAndGuardWebhookHost,
  setDefaultWebhookDeliveryDepsForTests,
  signWebhookPayload,
  validateWebhookUrl,
  verifyWebhookSignature,
} from "@/lib/webhooks";
import {
  createIsolatedTestDb,
  extractCookieHeader,
  makeJsonRequest,
  type IsolatedTestDb,
} from "./helpers/test-db";

async function signupUser(email: string, displayName: string) {
  const res = await signupPOST(
    makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
      email,
      password: "Password123!",
      displayName,
    }),
  );
  expect(res.status).toBe(201);
  const data = (await res.json()) as {
    user: { id: string };
    workspace: { id: string };
  };
  return { ...data, cookie: extractCookieHeader(res) };
}

describe("M5 Signed Webhooks, SSRF Guard, Delivery Persistence & Lifecycle Hooks", () => {
  let testDb: IsolatedTestDb;
  let storageDir: string;
  let prevStorageDir: string | undefined;

  beforeEach(() => {
    resetRateLimitsForTests();
    resetStorageAdapterCacheForTests();
    resetWebhookEventDispatcherForTests();
    resetDefaultWebhookDeliveryDepsForTests();
    prevStorageDir = process.env.LOCAL_STORAGE_DIR;
    storageDir = fs.mkdtempSync(path.join(os.tmpdir(), "lyra-m5-wh-storage-"));
    process.env.LOCAL_STORAGE_DIR = storageDir;
    testDb = createIsolatedTestDb();
  });

  afterEach(() => {
    resetRateLimitsForTests();
    resetStorageAdapterCacheForTests();
    resetWebhookEventDispatcherForTests();
    resetDefaultWebhookDeliveryDepsForTests();
    testDb.cleanup();
    fs.rmSync(storageDir, { recursive: true, force: true });
    if (prevStorageDir === undefined) {
      delete process.env.LOCAL_STORAGE_DIR;
    } else {
      process.env.LOCAL_STORAGE_DIR = prevStorageDir;
    }
  });

  it("blocks SSRF vectors including IPv4-mapped 6to4 and leading/trailing CRLF on POST and PATCH while allowing public and RFC 2606 URLs", async () => {
    const mapped6to4Urls = [
      "http://[::ffff:192.88.99.1]/",
      "http://[::ffff:c058:6301]/",
      "http://[0:0:0:0:0:ffff:192.88.99.1]/",
      "http://[::ffff:192.88.99.254]/",
    ];
    const controlCharUrls = [
      "\r\nhttps://hooks.example.com/hook\r\n",
      "\nhttps://hooks.example.com/hook",
      "https://hooks.example.com/hook\t",
      "https://hooks.example.com/hook\r\nX-Test: 1",
    ];
    const blockedUrls = [
      "http://localhost/hook",
      "https://localhost:3000/hook",
      "http://localhost./hook",
      "http://sub.localhost/hook",
      "http://127.0.0.1/hook",
      "http://127.0.0.1:8080/hook",
      "http://127.1/hook",
      "http://0.0.0.0/hook",
      "http://0/hook",
      "http://10.0.0.1/hook",
      "http://172.16.0.1/hook",
      "http://192.168.1.1/hook",
      "http://169.254.169.254/latest/meta-data/",
      "http://100.64.0.1/hook",
      "http://192.88.99.1/hook",
      "http://[::1]/hook",
      "http://[::]/hook",
      "http://[::ffff:127.0.0.1]/hook",
      "http://[::ffff:169.254.169.254]/hook",
      ...mapped6to4Urls,
      "http://[fc00::1]/hook",
      "http://[fe80::1]/hook",
      "http://2130706433/hook",
      "http://0x7f000001/hook",
      "http://0177.0.0.1/hook",
      "http://metadata.google.internal/computeMetadata/v1/",
      "http://host.docker.internal/hook",
      "http://redis:6379/",
      "file:///etc/passwd",
      "ftp://hooks.example.com/file",
      "gopher://127.0.0.1:6379/_INFO",
      "javascript:alert(1)",
      "https://user:pass@hooks.example.com/hook",
      "https://hooks.example.com\\evil",
      ...controlCharUrls,
    ];

    for (const badUrl of blockedUrls) {
      const check = validateWebhookUrl(badUrl);
      expect(check.valid, `Expected SSRF block for: ${JSON.stringify(badUrl)}`).toBe(false);
    }

    for (const mappedUrl of mapped6to4Urls) {
      const guardResult = await resolveAndGuardWebhookHost(new URL(mappedUrl));
      expect(guardResult.allowed, `Expected host guard block for: ${mappedUrl}`).toBe(false);
      if (!guardResult.allowed) {
        expect(guardResult.kind).toBe("ssrf_blocked");
      }
    }

    const allowedUrls = [
      "https://hooks.example.com/test",
      "http://webhook.example.net:8080/hook",
      "https://93.184.216.34/hook",
      "https://[2606:2800:220:1:248:1893:25c8:1946]/hook",
    ];
    for (const goodUrl of allowedUrls) {
      const check = validateWebhookUrl(goodUrl);
      expect(check.valid, `Expected valid public URL: ${goodUrl}`).toBe(true);
    }

    // Verify POST /api/v1/webhooks rejects metadata, IPv4-mapped 6to4, and raw CRLF URLs with HTTP 400
    const owner = await signupUser("ssrf-owner@example.com", "SSRF Owner");
    const ssrfRes = await v1WebhooksPOST(
      makeJsonRequest(
        "http://localhost:3000/api/v1/webhooks",
        "POST",
        { url: "http://169.254.169.254/latest/meta-data/" },
        owner.cookie,
      ),
    );
    expect(ssrfRes.status).toBe(400);
    expect(((await ssrfRes.json()) as { code: string }).code).toBe("SSRF_BLOCKED");

    for (const badApiUrl of [...mapped6to4Urls, ...controlCharUrls]) {
      const postBlocked = await v1WebhooksPOST(
        makeJsonRequest(
          "http://localhost:3000/api/v1/webhooks",
          "POST",
          { url: badApiUrl, events: ["release.published"] },
          owner.cookie,
        ),
      );
      expect(postBlocked.status, `POST should reject ${JSON.stringify(badApiUrl)}`).toBe(400);
    }

    // Create a valid webhook and verify PATCH also rejects IPv4-mapped 6to4 and raw CRLF URLs
    const validRes = await v1WebhooksPOST(
      makeJsonRequest(
        "http://localhost:3000/api/v1/webhooks",
        "POST",
        { url: "https://hooks.example.com/valid-hook", events: ["release.published"] },
        owner.cookie,
      ),
    );
    expect(validRes.status).toBe(201);
    const { webhook: validHook } = (await validRes.json()) as {
      webhook: { id: string };
    };

    for (const badPatchUrl of [...mapped6to4Urls, ...controlCharUrls]) {
      const patchBlocked = await v1WebhookPATCH(
        makeJsonRequest(
          `http://localhost:3000/api/v1/webhooks/${validHook.id}`,
          "PATCH",
          { url: badPatchUrl },
          owner.cookie,
        ),
        { params: Promise.resolve({ webhookId: validHook.id }) },
      );
      expect(patchBlocked.status, `PATCH should reject ${JSON.stringify(badPatchUrl)}`).toBe(400);
    }
  });

  it("signs and verifies HMAC-SHA256 headers and rejects tampered payloads, bad secrets, and expired timestamps", () => {
    const secret = generateWebhookSecret();
    expect(secret.startsWith("whsec_")).toBe(true);
    const payload = JSON.stringify({ event: "release.published", version: 1 });
    const now = 1_765_880_000;

    const signed = signWebhookPayload(secret, payload, now);
    expect(signed.signature).toMatch(/^t=1765880000,v1=[0-9a-f]{64}$/);

    expect(verifyWebhookSignature(secret, payload, signed.signature, 300, now + 10)).toBe(true);
    expect(verifyWebhookSignature(secret, `${payload} `, signed.signature, 300, now + 10)).toBe(false);
    expect(verifyWebhookSignature(`${secret}x`, payload, signed.signature, 300, now + 10)).toBe(false);
    expect(verifyWebhookSignature(secret, payload, signed.signature, 300, now + 301)).toBe(false);
    expect(verifyWebhookSignature(secret, payload, signed.signature, 0, now + 9999)).toBe(true);
  });

  it("guards DNS rebinding, blocks 3xx redirects, truncates large responses, and persists signed logs on RFC 2606 DNS failure", async () => {
    const owner = await signupUser("delivery-owner@example.com", "Delivery Owner");
    const createRes = await v1WebhooksPOST(
      makeJsonRequest(
        "http://localhost:3000/api/v1/webhooks",
        "POST",
        { url: "https://hooks.example.com/receiver", events: ["release.published"] },
        owner.cookie,
      ),
    );
    expect(createRes.status).toBe(201);
    const { webhook, secret } = (await createRes.json()) as {
      webhook: { id: string };
      secret: string;
    };

    const db = getDb();
    const hookRow = db
      .select()
      .from(webhooks)
      .where(eq(webhooks.id, webhook.id))
      .get()!;

    // 1) DNS rebinding to private or IPv4-mapped 6to4 IP aborts BEFORE fetch() and persists signed audit row
    for (const rebindRecord of [
      { address: "127.0.0.1", family: 4 },
      { address: "::ffff:192.88.99.1", family: 6 },
      { address: "::ffff:c058:6301", family: 6 },
    ]) {
      let fetchCalls = 0;
      const rebindDelivery = await deliverWebhookEvent(
        hookRow,
        "webhook.test",
        { probe: "rebind", target: rebindRecord.address },
        {
          lookup: async () => [rebindRecord],
          fetchFn: async () => {
            fetchCalls += 1;
            return new Response("should not happen", { status: 200 });
          },
        },
      );
      expect(fetchCalls, `fetch must not run for ${rebindRecord.address}`).toBe(0);
      expect(rebindDelivery.success).toBe(false);
      expect(rebindDelivery.statusCode).toBe(0);
      expect(rebindDelivery.responseBody).toContain("non-public IP");
      expect(
        verifyWebhookSignature(secret, rebindDelivery.payloadJson, rebindDelivery.signature, 0),
      ).toBe(true);
    }

    // 2) 3xx redirect is NOT followed and is logged as failed
    const redirectDelivery = await deliverWebhookEvent(
      hookRow,
      "webhook.test",
      { probe: "redirect" },
      {
        lookup: async () => [{ address: "93.184.216.34", family: 4 }],
        fetchFn: async (_url, init) => {
          expect(init?.redirect).toBe("manual");
          return new Response("", {
            status: 302,
            headers: { Location: "http://127.0.0.1/admin" },
          });
        },
      },
    );
    expect(redirectDelivery.success).toBe(false);
    expect(redirectDelivery.statusCode).toBe(302);
    expect(redirectDelivery.responseBody).toContain("Redirect responses (3xx) are blocked");

    // 3) RFC 2606 DNS ENOTFOUND still persists signed delivery log cleanly
    const dnsErrDelivery = await deliverWebhookEvent(
      hookRow,
      "webhook.test",
      { probe: "enotfound" },
      {
        lookup: async () => {
          const err = new Error("getaddrinfo ENOTFOUND hooks.example.com") as Error & {
            code: string;
          };
          err.code = "ENOTFOUND";
          throw err;
        },
      },
    );
    expect(dnsErrDelivery.success).toBe(false);
    expect(dnsErrDelivery.statusCode).toBe(0);
    expect(dnsErrDelivery.responseBody).toContain("ENOTFOUND");
    expect(
      verifyWebhookSignature(secret, dnsErrDelivery.payloadJson, dnsErrDelivery.signature, 0),
    ).toBe(true);

    // 4) Oversized 200 response with NUL bytes is truncated to MAX_RESPONSE_BODY_CHARS
    const hugeBody = `ok\u0000${"A".repeat(25_000)}`;
    const okDelivery = await deliverWebhookEvent(
      hookRow,
      "release.published",
      { version: 1 },
      {
        lookup: async () => [{ address: "93.184.216.34", family: 4 }],
        fetchFn: async (_url, init) => {
          const sigHeader = (init?.headers as Record<string, string>)["X-Lyra-Signature"];
          const rawBody = String(init?.body ?? "");
          expect(verifyWebhookSignature(secret, rawBody, sigHeader, 0)).toBe(true);
          return new Response(hugeBody, { status: 200 });
        },
      },
    );
    expect(okDelivery.success).toBe(true);
    expect(okDelivery.statusCode).toBe(200);
    expect(okDelivery.responseBody.length).toBeLessThanOrEqual(MAX_RESPONSE_BODY_CHARS);
    expect(okDelivery.responseBody.includes("\u0000")).toBe(false);
  });

  it("delivers signed webhooks across all lifecycle hooks (test, project CRUD, publish, rollback, lead, domain.verified)", async () => {
    const owner = await signupUser("hooks-owner@example.com", "Hooks Owner");
    const db = getDb();
    db.update(workspaces)
      .set({ plan: "creator" })
      .where(eq(workspaces.id, owner.workspace.id))
      .run();

    const receivedEvents: Array<{ event: string; signature: string; body: string }> = [];
    setDefaultWebhookDeliveryDepsForTests({
      lookup: async () => [{ address: "93.184.216.34", family: 4 }],
      fetchFn: async (_url, init) => {
        const headers = init?.headers as Record<string, string>;
        receivedEvents.push({
          event: headers["X-Lyra-Event"],
          signature: headers["X-Lyra-Signature"],
          body: String(init?.body ?? ""),
        });
        return new Response("received", { status: 200 });
      },
    });

    const createHookRes = await v1WebhooksPOST(
      makeJsonRequest(
        "http://localhost:3000/api/v1/webhooks",
        "POST",
        {
          url: "https://hooks.example.com/all-events",
          events: [
            "project.created",
            "project.updated",
            "project.deleted",
            "release.published",
            "release.rolled_back",
            "lead.captured",
            "domain.verified",
          ],
        },
        owner.cookie,
      ),
    );
    expect(createHookRes.status).toBe(201);
    const { webhook, secret } = (await createHookRes.json()) as {
      webhook: { id: string };
      secret: string;
    };

    // 1) Test ping
    const pingRes = await v1WebhookTestPOST(
      makeJsonRequest(
        `http://localhost:3000/api/v1/webhooks/${webhook.id}/test`,
        "POST",
        undefined,
        owner.cookie,
      ),
      { params: Promise.resolve({ webhookId: webhook.id }) },
    );
    expect(pingRes.status).toBe(200);

    // 2) project.created
    const pRes = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        { title: "Webhook Lifecycle Drama", visibility: "email_gate", seedStarter: true },
        owner.cookie,
      ),
    );
    expect(pRes.status).toBe(201);
    const { project } = (await pRes.json()) as { project: { id: string } };

    // 3) project.updated
    const patchRes = await patchProjectPATCH(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${project.id}`,
        "PATCH",
        { tagline: "Updated hook tagline" },
        owner.cookie,
      ),
      { params: Promise.resolve({ projectId: project.id }) },
    );
    expect(patchRes.status).toBe(200);

    // 4) release.published (v1 + v2) & release.rolled_back
    const pub1 = await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: project.id },
        owner.cookie,
      ),
    );
    expect(pub1.status).toBe(201);
    const { release: r1 } = (await pub1.json()) as { release: { id: string } };

    const pub2 = await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: project.id },
        owner.cookie,
      ),
    );
    expect(pub2.status).toBe(201);

    const rb = await rollbackPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish/rollback",
        "POST",
        { projectId: project.id, targetReleaseId: r1.id },
        owner.cookie,
      ),
    );
    expect(rb.status).toBe(200);

    // 5) lead.captured
    const leadRes = await leadsPOST(
      makeJsonRequest("http://localhost:3000/api/publish/leads", "POST", {
        projectId: project.id,
        email: "viewer@example.com",
      }),
    );
    expect(leadRes.status).toBe(201);

    // 6) domain.verified
    const domainId = "dom_wh_verified_test";
    db.insert(customDomains)
      .values({
        id: domainId,
        projectId: project.id,
        workspaceId: owner.workspace.id,
        hostname: "verified.example.com",
        verificationToken: "tok123",
        status: "pending",
        sslStatus: "pending",
        lastCheckedAt: null,
        diagnosticsJson: null,
        createdAt: new Date().toISOString(),
      })
      .run();

    await verifyCustomDomain(domainId, {
      resolver: {
        resolveCname: async () => ["cname.lyra.host"],
        resolveTxt: async () => [["lyra-verify=tok123"]],
        resolveCaa: async () => [],
      },
    });

    // 7) project.deleted
    const delRes = await deleteProjectDELETE(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${project.id}`,
        "DELETE",
        undefined,
        owner.cookie,
      ),
      { params: Promise.resolve({ projectId: project.id }) },
    );
    expect(delRes.status).toBe(200);

    const eventNames = receivedEvents.map((e) => e.event);
    expect(eventNames).toEqual(
      expect.arrayContaining([
        "webhook.test",
        "project.created",
        "project.updated",
        "release.published",
        "release.rolled_back",
        "lead.captured",
        "domain.verified",
        "project.deleted",
      ]),
    );

    // Every single persisted delivery verifies cleanly with HMAC-SHA256
    const persisted = db
      .select()
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.webhookId, webhook.id))
      .orderBy(desc(webhookDeliveries.createdAt))
      .all();
    expect(persisted.length).toBeGreaterThanOrEqual(8);
    for (const row of persisted) {
      expect(
        verifyWebhookSignature(secret, row.payloadJson, row.signature, 0),
      ).toBe(true);
    }

    // GET /api/v1/webhooks/[id]/deliveries returns persisted logs
    const delivApiRes = await v1DeliveriesGET(
      makeJsonRequest(
        `http://localhost:3000/api/v1/webhooks/${webhook.id}/deliveries?limit=20`,
        "GET",
        undefined,
        owner.cookie,
      ),
      { params: Promise.resolve({ webhookId: webhook.id }) },
    );
    expect(delivApiRes.status).toBe(200);
    const delivJson = (await delivApiRes.json()) as {
      deliveries: Array<{ id: string; signature: string }>;
    };
    expect(delivJson.deliveries.length).toBeGreaterThanOrEqual(8);
  });
});
