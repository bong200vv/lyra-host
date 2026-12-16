import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as signupRoute } from "@/app/api/auth/signup/route";
import { GET as providersRoute } from "@/app/api/generate/providers/route";
import { POST as generateRoute } from "@/app/api/generate/route";
import { getDb } from "@/db";
import { workspaceMembers, workspaces } from "@/db/schema";
import {
  createIsolatedTestDb,
  extractCookieHeader,
  makeJsonRequest,
  type IsolatedTestDb,
} from "./helpers/test-db";

const ENV_KEYS = [
  "AWS_REGION",
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
  "BEDROCK_MODEL_ID",
  "BYOK_API_URL",
  "BYOK_ENDPOINT",
  "BYOK_API_KEY",
  "BYOK_MODEL",
] as const;

describe("F08 Generate API Routes (/api/generate & /api/generate/providers)", () => {
  let testDb: IsolatedTestDb;
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    testDb = createIsolatedTestDb();
  });

  afterEach(() => {
    testDb.cleanup();
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
  });

  async function signupCreator(email: string, displayName: string) {
    const res = await signupRoute(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        email,
        password: "Password123!",
        displayName,
      }),
    );
    expect(res.status).toBe(201);
    const cookie = extractCookieHeader(res);
    const body = (await res.json()) as {
      user: { id: string };
      workspace: { id: string };
    };
    return { cookie, userId: body.user.id, workspaceId: body.workspace.id };
  }

  it("enforces authentication and returns safe provider readiness & credits on GET /api/generate/providers", async () => {
    const unauth = await providersRoute(
      new Request("http://localhost:3000/api/generate/providers"),
    );
    expect(unauth.status).toBe(401);

    process.env.BYOK_API_URL = "https://api.example.com/v1";
    process.env.BYOK_API_KEY = "super-secret-byok-key-do-not-leak";

    const creator = await signupCreator("gen1@lyra.host", "Gen Creator");
    const res = await providersRoute(
      makeJsonRequest(
        "http://localhost:3000/api/generate/providers",
        "GET",
        undefined,
        creator.cookie,
      ),
    );
    expect(res.status).toBe(200);
    const rawText = await res.text();
    expect(rawText).not.toContain("super-secret-byok-key-do-not-leak");

    const data = JSON.parse(rawText) as {
      defaultProvider: string;
      providers: Array<{ id: string; configured: boolean }>;
      credits: { used: number; limit: number; remaining: number };
    };
    expect(data.defaultProvider).toBe("byok");
    expect(data.credits).toMatchObject({ used: 0, limit: 30, remaining: 30 });
  });

  it("generates drafts, enforces RBAC, deducts credits atomically, blocks 402 exhaustion, and rejects SSRF without burning quota", async () => {
    const owner = await signupCreator("owner-gen@lyra.host", "Owner Gen");
    const viewer = await signupCreator("viewer-gen@lyra.host", "Viewer Gen");
    const outsider = await signupCreator("outsider-gen@lyra.host", "Outsider Gen");

    const db = getDb();
    db.insert(workspaceMembers)
      .values({
        id: "mem_viewer_gen",
        workspaceId: owner.workspaceId,
        userId: viewer.userId,
        role: "viewer",
        invitedEmail: "viewer-gen@lyra.host",
        createdAt: new Date().toISOString(),
      })
      .run();

    // Unauthenticated -> 401
    const unauth = await generateRoute(
      makeJsonRequest("http://localhost:3000/api/generate", "POST", {
        mode: "scene_script",
        prompt: "Kyoto dusk scene",
      }),
    );
    expect(unauth.status).toBe(401);

    // Viewer -> 403
    const viewerRes = await generateRoute(
      makeJsonRequest(
        "http://localhost:3000/api/generate",
        "POST",
        {
          mode: "scene_script",
          prompt: "Kyoto dusk scene",
          workspaceId: owner.workspaceId,
        },
        viewer.cookie,
      ),
    );
    expect(viewerRes.status).toBe(403);

    // Outsider -> 403
    const outsiderRes = await generateRoute(
      makeJsonRequest(
        "http://localhost:3000/api/generate",
        "POST",
        {
          mode: "scene_script",
          prompt: "Kyoto dusk scene",
          workspaceId: owner.workspaceId,
        },
        outsider.cookie,
      ),
    );
    expect(outsiderRes.status).toBe(403);

    // SSRF payloads (metadata, IPv4-translated IPv6, Teredo, Benchmarking) -> 400 SSRF_BLOCKED and MUST NOT increment credits
    const ssrfEndpoints = [
      "http://169.254.169.254/latest/meta-data/",
      "http://[::ffff:0:127.0.0.1]:1/v1",
      "http://[::ffff:0:169.254.169.254]/v1",
      "http://[2001:0:4136:e378:8000:63bf:3fff:fdd2]/v1",
      "http://[2001:2::1]/v1",
    ];
    for (const endpoint of ssrfEndpoints) {
      const ssrfRes = await generateRoute(
        makeJsonRequest(
          "http://localhost:3000/api/generate",
          "POST",
          {
            mode: "scene_script",
            prompt: "Test SSRF protection",
            provider: "byok",
            byok: {
              endpoint,
              apiKey: "sk-test",
            },
          },
          owner.cookie,
        ),
      );
      expect(ssrfRes.status).toBe(400);
      const ssrfBody = (await ssrfRes.json()) as { code: string };
      expect(ssrfBody.code).toBe("SSRF_BLOCKED");
    }

    // Explicit unconfigured Bedrock -> 400 PROVIDER_NOT_CONFIGURED and MUST NOT increment credits
    const uncfgRes = await generateRoute(
      makeJsonRequest(
        "http://localhost:3000/api/generate",
        "POST",
        {
          mode: "scene_script",
          prompt: "Test unconfigured bedrock",
          provider: "bedrock",
        },
        owner.cookie,
      ),
    );
    expect(uncfgRes.status).toBe(400);
    const uncfgBody = (await uncfgRes.json()) as { code: string };
    expect(uncfgBody.code).toBe("PROVIDER_NOT_CONFIGURED");

    const wsAfterBlocked = db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, owner.workspaceId))
      .get();
    expect(wsAfterBlocked?.aiCreditsUsed).toBe(0);

    // Valid auto generation -> 200 via lyra_cel + increments aiCreditsUsed to 1
    const okRes = await generateRoute(
      makeJsonRequest(
        "http://localhost:3000/api/generate",
        "POST",
        {
          mode: "scene_script",
          prompt: "Lantern confrontation beneath Kyoto shrine torii",
        },
        owner.cookie,
      ),
    );
    expect(okRes.status).toBe(200);
    const okData = (await okRes.json()) as {
      providerUsed: string;
      draft: { mode: string; worldPack: string };
      credits: { used: number; limit: number; remaining: number };
    };
    expect(okData.providerUsed).toBe("lyra_cel");
    expect(okData.draft.worldPack).toBe("kyoto_shrine");
    expect(okData.credits).toEqual({
      plan: "free",
      used: 1,
      limit: 30,
      remaining: 29,
    });

    // Exhaust quota on free plan (30/30) -> 402 AI_CREDITS_EXHAUSTED
    db.update(workspaces)
      .set({ aiCreditsUsed: 30 })
      .where(eq(workspaces.id, owner.workspaceId))
      .run();

    const exhaustedRes = await generateRoute(
      makeJsonRequest(
        "http://localhost:3000/api/generate",
        "POST",
        {
          mode: "art_direction",
          prompt: "Harbor sunset direction",
        },
        owner.cookie,
      ),
    );
    expect(exhaustedRes.status).toBe(402);
    const exhaustedBody = (await exhaustedRes.json()) as { code: string };
    expect(exhaustedBody.code).toBe("AI_CREDITS_EXHAUSTED");

    const wsFinal = db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, owner.workspaceId))
      .get();
    expect(wsFinal?.aiCreditsUsed).toBe(30);
  });

  it("refunds reserved AI credit when an explicit external provider fails upstream", async () => {
    const owner = await signupCreator("refund-gen@lyra.host", "Refund Tester");

    // Configure Bedrock with dummy credentials pointing to an unreachable local endpoint override?
    // Even simpler: configure BYOK with a valid public IP literal that will fail cleanly via mock fetch
    // or test Bedrock failure with invalid credentials (Bedrock SDK fails without network or with invalid region).
    process.env.AWS_REGION = "invalid-region-00";
    process.env.AWS_ACCESS_KEY_ID = "AKIAINVALID000000000";
    process.env.AWS_SECRET_ACCESS_KEY = "invalid-secret-key";
    process.env.BEDROCK_MODEL_ID = "anthropic.claude-3-5-sonnet-20241022-v2:0";

    const res = await generateRoute(
      makeJsonRequest(
        "http://localhost:3000/api/generate",
        "POST",
        {
          mode: "scene_script",
          prompt: "Trigger bedrock upstream error",
          provider: "bedrock",
        },
        owner.cookie,
      ),
    );

    expect([502, 504]).toContain(res.status);
    const db = getDb();
    const ws = db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, owner.workspaceId))
      .get();
    expect(ws?.aiCreditsUsed).toBe(0);
  });
});
