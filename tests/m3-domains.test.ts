import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { POST as createProjectPOST } from "@/app/api/projects/route";
import { GET as domainsGET, POST as domainsPOST } from "@/app/api/domains/route";
import { POST as verifyDomainPOST } from "@/app/api/domains/[id]/verify/route";
import { DELETE as deleteDomainDELETE } from "@/app/api/domains/[id]/route";
import { getDb } from "@/db";
import { customDomains, workspaceMembers, workspaces } from "@/db/schema";
import {
  buildDnsInstructions,
  validateCustomHostname,
  verifyCustomDomain,
  type CustomDomainDnsResolver,
} from "@/lib/domains";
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
  const data = (await res.json()) as {
    user: { id: string; email: string };
    workspace: { id: string };
  };
  return {
    cookie: extractCookieHeader(res),
    user: data.user,
    workspace: data.workspace,
  };
}

describe("M3 Custom Domains, Validation & DNS Verification (F13)", () => {
  let isolated: IsolatedTestDb;

  beforeEach(() => {
    isolated = createIsolatedTestDb();
  });

  afterEach(() => {
    isolated.cleanup();
  });

  it("validates RFC 1123/1035 hostnames and rejects IPs, internal domains, and lyra.host subdomains", () => {
    // Valid FQDNs (including RFC 2606 example.* and punycode)
    expect(validateCustomHostname("anime.example.com")).toEqual({
      valid: true,
      normalized: "anime.example.com",
    });
    expect(validateCustomHostname("Story-1.Studio.Example.ORG")).toEqual({
      valid: true,
      normalized: "story-1.studio.example.org",
    });
    expect(validateCustomHostname("xn--bcher-kva.example.com").valid).toBe(true);

    // Invalid hostnames
    const invalidCases = [
      "",
      "127.0.0.1",
      "192.168.1.1",
      "::1",
      "[::1]",
      "localhost",
      "foo.localhost",
      "studio.local",
      "api.internal",
      "node.home.arpa",
      "lyra.host",
      "my-story.lyra.host",
      "https://anime.example.com",
      "anime.example.com/path",
      "anime.example.com:443",
      "*.example.com",
      "-bad.example.com",
      "bad-.example.com",
      "intranet",
      "a.example.com.",
      `${"a".repeat(64)}.example.com`,
      `${"a.".repeat(130)}com`,
    ];
    for (const host of invalidCases) {
      expect(validateCustomHostname(host, "lyra.host").valid).toBe(false);
    }

    expect(
      validateCustomHostname("story.lyra.host", "lyra.host").code,
    ).toBe("SELF_DOMAIN_NOT_ALLOWED");
  });

  it("generates accurate CNAME, TXT, and CAA DNS instructions", () => {
    const instr = buildDnsInstructions(
      "story.example.com",
      "abc123token",
      "lyra.host",
    );
    expect(instr.cnameTarget).toBe("cname.lyra.host");
    expect(instr.txtHost).toBe("_lyra-verify.story.example.com");
    expect(instr.txtValue).toBe("lyra-verify=abc123token");
    expect(instr.caaRecommended).toBe('0 issue "letsencrypt.org"');
    expect(instr.records).toHaveLength(3);
    expect(instr.records.map((r) => r.type)).toEqual(["CNAME", "TXT", "CAA"]);
  });

  it("verifies DNS states (verified, pending, error mismatch, timeout) and persists diagnosticsJson", async () => {
    const owner = await signupUser("dns@example.com", "DNS Tester");
    const db = getDb();
    db.update(workspaces)
      .set({ plan: "studio" })
      .where(eq(workspaces.id, owner.workspace.id))
      .run();

    const pRes = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        { title: "Domain Showcase" },
        owner.cookie,
      ),
    );
    const { project } = (await pRes.json()) as { project: { id: string } };

    const addRes = await domainsPOST(
      makeJsonRequest(
        "http://localhost:3000/api/domains",
        "POST",
        { projectId: project.id, hostname: "story.example.com" },
        owner.cookie,
      ),
    );
    expect(addRes.status).toBe(201);
    const added = (await addRes.json()) as {
      domain: { id: string; verificationToken: string };
    };

    // 1. All valid (CNAME with uppercase + trailing dot, chunked TXT, ENODATA CAA)
    const okResolver: CustomDomainDnsResolver = {
      resolveCname: async () => ["CNAME.LYRA.HOST."],
      resolveTxt: async () => [["lyra-verify=", added.domain.verificationToken]],
      resolveCaa: async () => {
        const err = new Error("ENODATA") as NodeJS.ErrnoException;
        err.code = "ENODATA";
        throw err;
      },
    };
    const verified = await verifyCustomDomain(added.domain.id, {
      resolver: okResolver,
      baseDomain: "lyra.host",
    });
    expect(verified.domain.status).toBe("verified");
    expect(verified.domain.sslStatus).toBe("active");
    expect(verified.diagnostics.cnameValid).toBe(true);
    expect(verified.diagnostics.txtValid).toBe(true);
    expect(verified.diagnostics.caaValid).toBe(true);

    // Persisted to DB
    const dbRow = db
      .select()
      .from(customDomains)
      .where(eq(customDomains.id, added.domain.id))
      .get();
    expect(dbRow?.status).toBe("verified");
    expect(dbRow?.sslStatus).toBe("active");
    expect(dbRow?.lastCheckedAt).toBeTruthy();
    expect(dbRow?.diagnosticsJson).toContain("cname.lyra.host");

    // 2. Missing records -> pending
    const missingResolver: CustomDomainDnsResolver = {
      resolveCname: async () => {
        const err = new Error("ENOTFOUND") as NodeJS.ErrnoException;
        err.code = "ENOTFOUND";
        throw err;
      },
      resolveTxt: async () => {
        const err = new Error("ENODATA") as NodeJS.ErrnoException;
        err.code = "ENODATA";
        throw err;
      },
      resolveCaa: async () => [],
    };
    const pending = await verifyCustomDomain(added.domain.id, {
      resolver: missingResolver,
      baseDomain: "lyra.host",
    });
    expect(pending.domain.status).toBe("pending");
    expect(pending.domain.sslStatus).toBe("pending");
    expect(pending.diagnostics.issues.length).toBeGreaterThanOrEqual(2);

    // 3. Mismatch + restrictive CAA -> error
    const mismatchResolver: CustomDomainDnsResolver = {
      resolveCname: async () => ["wrong.target.net"],
      resolveTxt: async () => [["lyra-verify=wrong"]],
      resolveCaa: async () => [{ critical: 0, issue: ";" }],
    };
    const errored = await verifyCustomDomain(added.domain.id, {
      resolver: mismatchResolver,
      baseDomain: "lyra.host",
    });
    expect(errored.domain.status).toBe("error");
    expect(errored.diagnostics.cnameValid).toBe(false);
    expect(errored.diagnostics.txtValid).toBe(false);
    expect(errored.diagnostics.caaValid).toBe(false);

    // 4. Timeout bounded cleanly -> error
    const slowResolver: CustomDomainDnsResolver = {
      resolveCname: () => new Promise(() => {}),
      resolveTxt: () => new Promise(() => {}),
      resolveCaa: () => new Promise(() => {}),
    };
    const timedOut = await verifyCustomDomain(added.domain.id, {
      resolver: slowResolver,
      timeoutMs: 30,
      baseDomain: "lyra.host",
    });
    expect(timedOut.domain.status).toBe("error");
    expect(timedOut.diagnostics.cname.errorCode).toBe("ETIMEOUT");

    // 5. Concurrent deletion mid-DNS lookup throws 404 DOMAIN_NOT_FOUND (never TypeError)
    const deletingResolver: CustomDomainDnsResolver = {
      resolveCname: async () => {
        db.delete(customDomains)
          .where(eq(customDomains.id, added.domain.id))
          .run();
        return ["cname.lyra.host"];
      },
      resolveTxt: async () => [["lyra-verify=", added.domain.verificationToken]],
      resolveCaa: async () => [],
    };
    await expect(
      verifyCustomDomain(added.domain.id, {
        resolver: deletingResolver,
        baseDomain: "lyra.host",
      }),
    ).rejects.toMatchObject({
      status: 404,
      code: "DOMAIN_NOT_FOUND",
    });
  });

  it("enforces Free-plan 403 PLAN_UPGRADE_REQUIRED, duplicate 409 HOSTNAME_TAKEN, RBAC, and downgrade delete cleanup", async () => {
    const freeOwner = await signupUser("free@example.com", "Free User");
    const editorUser = await signupUser("editor@example.com", "Editor User");
    const viewerUser = await signupUser("viewer@example.com", "Viewer User");
    const outsider = await signupUser("out@example.com", "Outsider");

    const pRes = await createProjectPOST(
      makeJsonRequest(
        "http://localhost:3000/api/projects",
        "POST",
        { title: "Plan Gate Project" },
        freeOwner.cookie,
      ),
    );
    const { project } = (await pRes.json()) as { project: { id: string } };

    // Unauthenticated -> 401
    expect(
      (
        await domainsPOST(
          makeJsonRequest("http://localhost:3000/api/domains", "POST", {
            projectId: project.id,
            hostname: "free-test.example.com",
          }),
        )
      ).status,
    ).toBe(401);

    // Free plan -> 403 PLAN_UPGRADE_REQUIRED
    const freeBlocked = await domainsPOST(
      makeJsonRequest(
        "http://localhost:3000/api/domains",
        "POST",
        { projectId: project.id, hostname: "free-test.example.com" },
        freeOwner.cookie,
      ),
    );
    expect(freeBlocked.status).toBe(403);
    expect((await freeBlocked.json()).code).toBe("PLAN_UPGRADE_REQUIRED");

    // Upgrade to Creator + add editor & viewer members
    const db = getDb();
    db.update(workspaces)
      .set({ plan: "creator" })
      .where(eq(workspaces.id, freeOwner.workspace.id))
      .run();
    db.insert(workspaceMembers)
      .values([
        {
          id: "wm_dom_editor",
          workspaceId: freeOwner.workspace.id,
          userId: editorUser.user.id,
          role: "editor",
          invitedEmail: editorUser.user.email,
          createdAt: new Date().toISOString(),
        },
        {
          id: "wm_dom_viewer",
          workspaceId: freeOwner.workspace.id,
          userId: viewerUser.user.id,
          role: "viewer",
          invitedEmail: viewerUser.user.email,
          createdAt: new Date().toISOString(),
        },
      ])
      .run();

    // Viewer blocked on POST, allowed on GET
    expect(
      (
        await domainsPOST(
          makeJsonRequest(
            "http://localhost:3000/api/domains",
            "POST",
            { projectId: project.id, hostname: "viewer-denied.example.com" },
            viewerUser.cookie,
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await domainsGET(
          makeJsonRequest(
            `http://localhost:3000/api/domains?projectId=${project.id}`,
            "GET",
            undefined,
            viewerUser.cookie,
          ),
        )
      ).status,
    ).toBe(200);

    // Outsider blocked on GET
    expect(
      (
        await domainsGET(
          makeJsonRequest(
            `http://localhost:3000/api/domains?projectId=${project.id}`,
            "GET",
            undefined,
            outsider.cookie,
          ),
        )
      ).status,
    ).toBe(403);

    // Editor creates domain -> 201
    const createdRes = await domainsPOST(
      makeJsonRequest(
        "http://localhost:3000/api/domains",
        "POST",
        { projectId: project.id, hostname: "connected.example.com" },
        editorUser.cookie,
      ),
    );
    expect(createdRes.status).toBe(201);
    const { domain } = (await createdRes.json()) as {
      domain: { id: string; hostname: string };
    };

    // Duplicate hostname -> 409 HOSTNAME_TAKEN
    const dupRes = await domainsPOST(
      makeJsonRequest(
        "http://localhost:3000/api/domains",
        "POST",
        { projectId: project.id, hostname: "CONNECTED.example.com" },
        freeOwner.cookie,
      ),
    );
    expect(dupRes.status).toBe(409);
    expect((await dupRes.json()).code).toBe("HOSTNAME_TAKEN");

    // Editor blocked from DELETE (requires admin+) -> 403 INSUFFICIENT_ROLE
    const editorDel = await deleteDomainDELETE(
      makeJsonRequest(
        `http://localhost:3000/api/domains/${domain.id}`,
        "DELETE",
        undefined,
        editorUser.cookie,
      ),
      { params: Promise.resolve({ id: domain.id }) },
    );
    expect(editorDel.status).toBe(403);
    expect((await editorDel.json()).code).toBe("INSUFFICIENT_ROLE");

    // Downgrade to Free: verify blocked with 403 PLAN_UPGRADE_REQUIRED, DELETE still succeeds for owner
    db.update(workspaces)
      .set({ plan: "free" })
      .where(eq(workspaces.id, freeOwner.workspace.id))
      .run();

    const verifyDowngraded = await verifyDomainPOST(
      makeJsonRequest(
        `http://localhost:3000/api/domains/${domain.id}/verify`,
        "POST",
        undefined,
        freeOwner.cookie,
      ),
      { params: Promise.resolve({ id: domain.id }) },
    );
    expect(verifyDowngraded.status).toBe(403);
    expect((await verifyDowngraded.json()).code).toBe("PLAN_UPGRADE_REQUIRED");

    const ownerDel = await deleteDomainDELETE(
      makeJsonRequest(
        `http://localhost:3000/api/domains/${domain.id}`,
        "DELETE",
        undefined,
        freeOwner.cookie,
      ),
      { params: Promise.resolve({ id: domain.id }) },
    );
    expect(ownerDel.status).toBe(200);
    expect((await ownerDel.json()).deletedDomainId).toBe(domain.id);
  });
});
