import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { POST as createProjectPOST } from "@/app/api/projects/route";
import { PATCH as patchProjectPATCH } from "@/app/api/projects/[projectId]/route";
import { POST as publishPOST } from "@/app/api/publish/route";
import { POST as unlockPOST } from "@/app/api/publish/unlock/route";
import { GET as leadsGET, POST as leadsPOST } from "@/app/api/publish/leads/route";
import {
  GET as reactionsGET,
  POST as reactionsPOST,
} from "@/app/api/publish/reactions/route";
import { getDb } from "@/db";
import { projects, reactions, workspaces } from "@/db/schema";
import { getSessionSecret } from "@/lib/env";
import {
  computeUnlockFingerprint,
  createProjectUnlockCookieValue,
  encodeQrMatrix,
  escapeCsvCell,
  generateQrSvg,
  registerWebhookEventDispatcher,
  resetPublishLocksForTests,
  resetWebhookEventDispatcherForTests,
  serializeCsv,
  verifyProjectUnlockCookie,
} from "@/lib/publishing";
import { resetStorageAdapterCacheForTests } from "@/lib/storage";
import {
  createIsolatedTestDb,
  extractCookieHeader,
  makeJsonRequest,
  type IsolatedTestDb,
} from "./helpers/test-db";

async function signupOnCreatorPlan(email: string, displayName: string) {
  const res = await signupPOST(
    makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
      email,
      password: "Password123!",
      displayName,
    }),
  );
  const data = (await res.json()) as {
    user: { id: string };
    workspace: { id: string };
  };
  const db = getDb();
  db.update(workspaces)
    .set({ plan: "creator" })
    .where(eq(workspaces.id, data.workspace.id))
    .run();
  return {
    cookie: extractCookieHeader(res),
    user: data.user,
    workspace: data.workspace,
  };
}

describe("M3 QR Code, Access Gates, Leads CSV & Reactions (F12 & F14)", () => {
  let isolated: IsolatedTestDb;
  let storageDir: string;
  let prevStorageDriver: string | undefined;
  let prevStorageDir: string | undefined;

  beforeEach(() => {
    isolated = createIsolatedTestDb();
    storageDir = fs.mkdtempSync(path.join(os.tmpdir(), "lyra-m3-gates-"));
    prevStorageDriver = process.env.STORAGE_DRIVER;
    prevStorageDir = process.env.LOCAL_STORAGE_DIR;
    process.env.STORAGE_DRIVER = "local";
    process.env.LOCAL_STORAGE_DIR = storageDir;
    resetStorageAdapterCacheForTests();
    resetPublishLocksForTests();
    resetWebhookEventDispatcherForTests();
  });

  afterEach(() => {
    resetPublishLocksForTests();
    resetWebhookEventDispatcherForTests();
    resetStorageAdapterCacheForTests();
    if (prevStorageDriver === undefined) delete process.env.STORAGE_DRIVER;
    else process.env.STORAGE_DRIVER = prevStorageDriver;
    if (prevStorageDir === undefined) delete process.env.LOCAL_STORAGE_DIR;
    else process.env.LOCAL_STORAGE_DIR = prevStorageDir;
    fs.rmSync(storageDir, { recursive: true, force: true });
    isolated.cleanup();
  });

  it("encodes valid ISO/IEC 18004 QR matrices with finder patterns, timing patterns, dark module, and crisp SVG output", () => {
    const shortM = encodeQrMatrix("https://lyra.host/s/a");
    const medM = encodeQrMatrix("https://lyra.host/s/vermilion-torii-oath");
    const longM = encodeQrMatrix(
      "https://lyra.host/s/vermilion-torii-oath?utm_source=tokyo-anime-expo-2026&chapter=shrine-oath-漢字テスト",
    );

    expect(shortM.size).toBe(17 + 4 * shortM.version);
    expect(medM.size).toBe(17 + 4 * medM.version);
    expect(longM.size).toBe(17 + 4 * longM.version);
    expect(longM.version).toBeGreaterThan(medM.version);

    // Check 3 finder patterns (outer 7x7 dark border, inner 3x3 dark core), separators, timing & dark module
    for (const m of [shortM, medM, longM]) {
      const s = m.size;
      // Top-left finder corners & center
      expect(m.modules[0][0]).toBe(true);
      expect(m.modules[0][6]).toBe(true);
      expect(m.modules[6][0]).toBe(true);
      expect(m.modules[6][6]).toBe(true);
      expect(m.modules[3][3]).toBe(true);
      expect(m.modules[1][1]).toBe(false);
      // White separator around TL finder
      expect(m.modules[7][0]).toBe(false);
      expect(m.modules[0][7]).toBe(false);
      // Top-right & bottom-left finder centers
      expect(m.modules[3][s - 4]).toBe(true);
      expect(m.modules[s - 4][3]).toBe(true);
      // Alternating timing pattern on row 6 / col 6 between finders
      for (let i = 8; i < s - 8; i += 1) {
        expect(m.modules[6][i]).toBe(i % 2 === 0);
        expect(m.modules[i][6]).toBe(i % 2 === 0);
      }
      // Dark module at (4*version + 9, 8)
      expect(m.modules[4 * m.version + 9][8]).toBe(true);
    }

    // SVG determinism, square viewBox, zero external images, XML XSS safety
    const svg1 = generateQrSvg("https://lyra.host/s/vermilion-torii-oath");
    const svg2 = generateQrSvg("https://lyra.host/s/vermilion-torii-oath");
    const svgOther = generateQrSvg("https://lyra.host/s/shibuya-rain-requiem");
    expect(svg1).toBe(svg2);
    expect(svg1).not.toBe(svgOther);
    expect(svg1).toMatch(/viewBox="0 0 (\d+) \1"/);
    expect(svg1).not.toContain("<image");
    expect(svg1).not.toContain("linearGradient");
    expect(svg1).not.toContain("radialGradient");

    const xssSvg = generateQrSvg('https://lyra.host/s/a?q=<script>"\'&');
    expect(xssSvg).not.toContain("<script>");
    expect(xssSvg).toContain("&lt;script&gt;");
  });

  it("enforces signed unlock cookie integrity, expiration, cross-project isolation, and password rotation invalidation", async () => {
    const owner = await signupOnCreatorPlan("pw@example.com", "Gate Owner");
    const createRes = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        {
          title: "Secret Shrine Gate",
          visibility: "password",
          accessPassword: "torii-secret-1",
          seedStarter: true,
        },
        owner.cookie,
      ),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      project: { id: string; slug: string };
    };

    const pubRes = await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: created.project.id },
        owner.cookie,
      ),
    );
    expect(pubRes.status).toBe(201);

    // Wrong password -> 401 INVALID_PASSWORD, no unlock cookie
    const badRes = await unlockPOST(
      makeJsonRequest("http://localhost:3000/api/publish/unlock", "POST", {
        slug: created.project.slug,
        password: "wrong-password",
      }),
    );
    expect(badRes.status).toBe(401);
    expect((await badRes.json()).code).toBe("INVALID_PASSWORD");
    expect(extractCookieHeader(badRes)).toBe("");

    // Correct password -> 200 + signed HttpOnly SameSite=Lax cookie
    const okRes = await unlockPOST(
      makeJsonRequest("http://localhost:3000/api/publish/unlock", "POST", {
        slug: created.project.slug,
        password: "torii-secret-1",
      }),
    );
    expect(okRes.status).toBe(200);
    const rawSetCookie = okRes.headers.getSetCookie().join("; ");
    expect(rawSetCookie).toContain("HttpOnly");
    expect(rawSetCookie.toLowerCase()).toContain("samesite=lax");
    const unlockCookiePair = extractCookieHeader(okRes);
    const unlockCookieVal = unlockCookiePair.split("=").slice(1).join("=");

    const db = getDb();
    const projectRow = db
      .select()
      .from(projects)
      .where(eq(projects.id, created.project.id))
      .get()!;

    expect(verifyProjectUnlockCookie(unlockCookieVal, projectRow)).toBe(true);

    // Tampered signature fails closed
    expect(verifyProjectUnlockCookie(`${unlockCookieVal}x`, projectRow)).toBe(
      false,
    );

    // Cross-project cookie replay fails closed
    expect(
      verifyProjectUnlockCookie(unlockCookieVal, {
        ...projectRow,
        id: "prj_different",
      }),
    ).toBe(false);

    // Expired, NaN, and null exp values MUST fail closed even with a valid HMAC signature
    const signCustomPayload = (payload: Record<string, unknown>): string => {
      const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString(
        "base64url",
      );
      const sigB64 = crypto
        .createHmac("sha256", getSessionSecret())
        .update(`lyra-unlock-v1:${payloadB64}`)
        .digest("base64url");
      return `${payloadB64}.${sigB64}`;
    };

    const validFp = computeUnlockFingerprint(
      "password",
      projectRow.accessPasswordHash,
    );
    expect(validFp).toBeTruthy();

    const pastExpiredToken = signCustomPayload({
      v: 1,
      pid: projectRow.id,
      kind: "password",
      fp: validFp,
      exp: Math.floor(Date.now() / 1000) - 60,
    });
    expect(verifyProjectUnlockCookie(pastExpiredToken, projectRow)).toBe(false);

    const nanExpToken = signCustomPayload({
      v: 1,
      pid: projectRow.id,
      kind: "password",
      fp: validFp,
      exp: Number.NaN,
    });
    expect(verifyProjectUnlockCookie(nanExpToken, projectRow)).toBe(false);

    const nullExpToken = signCustomPayload({
      v: 1,
      pid: projectRow.id,
      kind: "password",
      fp: validFp,
      exp: null,
    });
    expect(verifyProjectUnlockCookie(nullExpToken, projectRow)).toBe(false);

    // Real 1-second TTL token validates immediately and fails closed once expired
    const baseNowMs = Date.now();
    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(baseNowMs);
    try {
      const shortLivedToken = createProjectUnlockCookieValue(
        {
          id: projectRow.id,
          visibility: "password",
          accessPasswordHash: projectRow.accessPasswordHash,
        },
        1,
      );
      expect(verifyProjectUnlockCookie(shortLivedToken, projectRow)).toBe(true);
      nowSpy.mockReturnValue(baseNowMs + 2_000);
      expect(verifyProjectUnlockCookie(shortLivedToken, projectRow)).toBe(false);
    } finally {
      nowSpy.mockRestore();
    }

    expect(verifyProjectUnlockCookie("invalid.sig", projectRow)).toBe(false);

    // Password rotation IMMEDIATELY invalidates prior unlock cookie!
    const rotateRes = await patchProjectPATCH(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${created.project.id}`,
        "PATCH",
        { accessPassword: "torii-secret-2" },
        owner.cookie,
      ),
      { params: Promise.resolve({ projectId: created.project.id }) },
    );
    expect(rotateRes.status).toBe(200);

    const rotatedRow = db
      .select()
      .from(projects)
      .where(eq(projects.id, created.project.id))
      .get()!;
    expect(verifyProjectUnlockCookie(unlockCookieVal, rotatedRow)).toBe(false);
  });

  it("captures email_gate leads, fires webhook bridge, and neutralizes CSV formula injection on export", async () => {
    const owner = await signupOnCreatorPlan("leads@example.com", "Lead Owner");
    const outsider = await signupOnCreatorPlan("other@example.com", "Other");
    const webhookEvents: string[] = [];
    registerWebhookEventDispatcher(async (_wsId, eventType) => {
      webhookEvents.push(eventType);
    });

    const createRes = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        { title: "Email Gate Showcase", visibility: "email_gate", seedStarter: true },
        owner.cookie,
      ),
    );
    const created = (await createRes.json()) as {
      project: { id: string; slug: string };
    };
    await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: created.project.id },
        owner.cookie,
      ),
    );

    // Unlock via email_gate with dangerous spreadsheet formula notes
    const unlock1 = await unlockPOST(
      makeJsonRequest("http://localhost:3000/api/publish/unlock", "POST", {
        slug: created.project.slug,
        email: "fan1@example.com",
        note: '=CMD|" /C calc"!A0',
      }),
    );
    expect(unlock1.status).toBe(200);
    expect(extractCookieHeader(unlock1)).toContain("lyra_unlock_");

    const lead2 = await leadsPOST(
      makeJsonRequest("http://localhost:3000/api/publish/leads", "POST", {
        projectId: created.project.id,
        email: "fan2@example.com",
        note: " =HYPERLINK(\"http://evil.test\",\"click\")",
      }),
    );
    expect(lead2.status).toBe(201);
    expect(webhookEvents).toContain("lead.captured");

    // Auth & RBAC on leads export
    expect(
      (
        await leadsGET(
          makeJsonRequest(
            `http://localhost:3000/api/publish/leads?projectId=${created.project.id}&format=csv`,
            "GET",
          ),
        )
      ).status,
    ).toBe(401);

    expect(
      (
        await leadsGET(
          makeJsonRequest(
            `http://localhost:3000/api/publish/leads?projectId=${created.project.id}&format=csv`,
            "GET",
            undefined,
            outsider.cookie,
          ),
        )
      ).status,
    ).toBe(403);

    const csvRes = await leadsGET(
      makeJsonRequest(
        `http://localhost:3000/api/publish/leads?projectId=${created.project.id}&format=csv`,
        "GET",
        undefined,
        owner.cookie,
      ),
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("content-type")).toContain("text/csv");
    const csvText = await csvRes.text();
    expect(csvText).toContain('"\'=CMD|"" /C calc""!A0"');
    expect(csvText).toContain('"\'=HYPERLINK(""http://evil.test"",""click"")"');

    // Direct CSV sanitizer matrix (including whitespace & tab prefixed formulas)
    expect(escapeCsvCell(' =HYPERLINK("http://evil.test","click")')).toBe(
      '"\' =HYPERLINK(""http://evil.test"",""click"")"',
    );
    expect(escapeCsvCell("+1+1")).toBe("'+1+1");
    expect(escapeCsvCell("-2+3")).toBe("'-2+3");
    expect(escapeCsvCell("@SUM(1,1)")).toBe("\"'@SUM(1,1)\"");
    expect(escapeCsvCell("\t=1+1")).toBe("'\t=1+1");
    expect(serializeCsv(["a", "b"], [["hello, world", 'say "hi"']])).toBe(
      'a,b\r\n"hello, world","say ""hi"""\r\n',
    );
  });

  it("enforces access gates on reactions, hashes visitor IPs privately, and omits visitorHash from responses", async () => {
    const owner = await signupOnCreatorPlan("rxn@example.com", "Reaction Owner");

    // 1. Public showcase reaction
    const pubProj = (await (
      await createProjectPOST(
        makeJsonRequest(
          "http://localhost:3000/api/projects",
          "POST",
          { title: "Open Sky Showcase", visibility: "public", seedStarter: true },
          owner.cookie,
        ),
      )
    ).json()) as { project: { id: string; slug: string } };
    await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: pubProj.project.id },
        owner.cookie,
      ),
    );

    const rxnReq = new Request("http://localhost:3000/api/publish/reactions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "203.0.113.42",
        "user-agent": "VitestBrowser/1.0",
      },
      body: JSON.stringify({
        slug: pubProj.project.slug,
        kind: "spark",
        comment: "Gorgeous cel shading!",
      }),
    });
    const rxnRes = await reactionsPOST(rxnReq);
    expect(rxnRes.status).toBe(201);
    const rxnData = (await rxnRes.json()) as {
      totalCount: number;
      counts: { spark: number; total: number };
      countsByKind: { spark: number };
    };
    expect(rxnData.totalCount).toBe(1);
    expect(rxnData.counts.spark).toBe(1);
    expect(rxnData.countsByKind.spark).toBe(1);

    const db = getDb();
    const storedRxn = db
      .select()
      .from(reactions)
      .where(eq(reactions.projectId, pubProj.project.id))
      .get();
    expect(storedRxn?.visitorHash).toBeTruthy();
    expect(storedRxn?.visitorHash).not.toContain("203.0.113.42");

    // GET reactions never leaks visitorHash
    const getRxn = await reactionsGET(
      new Request(
        `http://localhost:3000/api/publish/reactions?slug=${pubProj.project.slug}`,
      ),
    );
    expect(getRxn.status).toBe(200);
    const getText = await getRxn.text();
    expect(getText).not.toContain("visitorHash");
    expect(getText).not.toContain(storedRxn!.visitorHash);

    // 2. Password-locked showcase rejects anonymous reaction until unlocked
    const lockedProj = (await (
      await createProjectPOST(
        makeJsonRequest(
          "http://localhost:3000/api/projects",
          "POST",
          {
            title: "Locked Reaction Test",
            visibility: "password",
            accessPassword: "open-sesame",
            seedStarter: true,
          },
          owner.cookie,
        ),
      )
    ).json()) as { project: { id: string; slug: string } };
    await publishPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish",
        "POST",
        { projectId: lockedProj.project.id },
        owner.cookie,
      ),
    );

    const blockedRxn = await reactionsPOST(
      makeJsonRequest("http://localhost:3000/api/publish/reactions", "POST", {
        slug: lockedProj.project.slug,
        kind: "applause",
      }),
    );
    expect(blockedRxn.status).toBe(403);
    expect((await blockedRxn.json()).code).toBe("ACCESS_LOCKED");

    const unlockRes = await unlockPOST(
      makeJsonRequest("http://localhost:3000/api/publish/unlock", "POST", {
        slug: lockedProj.project.slug,
        password: "open-sesame",
      }),
    );
    const unlockCookie = extractCookieHeader(unlockRes);

    const unlockedRxn = await reactionsPOST(
      makeJsonRequest(
        "http://localhost:3000/api/publish/reactions",
        "POST",
        { slug: lockedProj.project.slug, kind: "bookmark" },
        unlockCookie,
      ),
    );
    expect(unlockedRxn.status).toBe(201);
  });
});
