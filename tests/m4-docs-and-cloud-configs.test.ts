import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  FOUNDER_CONTACT_EMAIL,
  SECURITY_CONTACT_EMAIL,
  formatDbaDisclosure,
} from "@/components/marketing/legal";
import { getCompanyLegalName } from "@/lib/env";

const REPO_ROOT = process.cwd();

function stripJsoncComments(raw: string): string {
  return raw
    .replace(/"(?:\\.|[^"\\])*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g, (match) =>
      match.startsWith('"') ? match : "",
    )
    .replace(/,\s*([}\]])/g, "$1");
}

function collectSourceFiles(dirOrFile: string): string[] {
  if (!fs.existsSync(dirOrFile)) {
    return [];
  }
  const stat = fs.statSync(dirOrFile);
  if (stat.isFile()) {
    return [dirOrFile];
  }
  const results: string[] = [];
  for (const entry of fs.readdirSync(dirOrFile, { withFileTypes: true })) {
    const full = path.join(dirOrFile, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe("M4 Read-Mode Docs, DBA Alignment & Cloud Deployment Configs (F21)", () => {
  const originalCompanyLegalName = process.env.COMPANY_LEGAL_NAME;

  afterEach(() => {
    if (originalCompanyLegalName === undefined) {
      delete process.env.COMPANY_LEGAL_NAME;
    } else {
      process.env.COMPANY_LEGAL_NAME = originalCompanyLegalName;
    }
  });

  it("parses wrangler.jsonc cleanly and complies with Cloudflare Tier 3 rules (zero Workers AI / AI Gateway)", () => {
    const wranglerPath = path.join(REPO_ROOT, "wrangler.jsonc");
    expect(fs.existsSync(wranglerPath)).toBe(true);
    expect(fs.existsSync(path.join(REPO_ROOT, "wrangler.toml"))).toBe(false);

    const raw = fs.readFileSync(wranglerPath, "utf8");
    expect(raw).not.toMatch(/workers\s*ai/i);
    expect(raw).not.toMatch(/ai\s*gateway/i);
    expect(raw).toContain("$2,500");

    const parsed = JSON.parse(stripJsoncComments(raw)) as {
      name: string;
      compatibility_flags: string[];
      d1_databases: Array<{ binding: string; migrations_dir: string }>;
      r2_buckets: Array<{ binding: string; bucket_name: string }>;
      kv_namespaces: Array<{ binding: string }>;
      vars: Record<string, string>;
    };

    expect(parsed.name).toBe("lyra-host");
    expect(parsed.compatibility_flags).toContain("nodejs_compat");
    expect(parsed.d1_databases[0]?.binding).toBe("DB");
    expect(parsed.d1_databases[0]?.migrations_dir).toBe("src/db/migrations");
    expect(parsed.r2_buckets[0]?.binding).toBe("MEDIA_BUCKET");
    expect(parsed.kv_namespaces[0]?.binding).toBe("SESSION_KV");
    expect(parsed.vars.APP_URL).toBe("https://lyra.host");
    expect(parsed.vars.HOST_BASE_DOMAIN).toBe("lyra.host");
    expect(parsed).not.toHaveProperty("ai");
    expect(parsed).not.toHaveProperty("ai_gateway");
  });

  it("matches Dockerfile strictly against non-standalone next.config.ts and native better-sqlite3 requirements", () => {
    const nextConfig = fs.readFileSync(
      path.join(REPO_ROOT, "next.config.ts"),
      "utf8",
    );
    expect(nextConfig).not.toContain('output: "standalone"');

    const dockerfile = fs.readFileSync(
      path.join(REPO_ROOT, "Dockerfile"),
      "utf8",
    );
    expect(dockerfile).toContain("FROM node:22-bookworm-slim AS deps");
    expect(dockerfile).toContain("FROM node:22-bookworm-slim AS builder");
    expect(dockerfile).toContain("FROM node:22-bookworm-slim AS runner");
    expect(dockerfile).toContain("python3");
    expect(dockerfile).toContain("make");
    expect(dockerfile).toContain("g++");
    expect(dockerfile).not.toContain(".next/standalone");
    expect(dockerfile).toContain("/app/node_modules/typescript");
    expect(dockerfile).toContain("next.config.ts");
    expect(dockerfile).toContain("tsconfig.json");
    expect(dockerfile).toContain("USER lyra");
    expect(dockerfile).toContain("EXPOSE 3000");
    expect(dockerfile).toContain("HEALTHCHECK");
    expect(dockerfile).toContain("/api/health");
    expect(dockerfile).toContain('"start"');
  });

  it("configures docker-compose.yml with persistent /app/data volume, healthcheck, and zero leaked secrets", () => {
    const compose = fs.readFileSync(
      path.join(REPO_ROOT, "docker-compose.yml"),
      "utf8",
    );
    expect(compose).toContain("dockerfile: Dockerfile");
    expect(compose).toContain(":3000");
    expect(compose).toContain(":/app/data");
    expect(compose).toContain("DATABASE_URL:");
    expect(compose).toContain("LOCAL_STORAGE_DIR:");
    expect(compose).toContain("COMPANY_LEGAL_NAME:");
    expect(compose).toContain("BEDROCK_MODEL_ID:");
    expect(compose).toContain("STORAGE_DRIVER:");
    expect(compose).toContain("healthcheck:");
    expect(compose).toContain("/api/health");
    expect(compose).not.toMatch(/AKIA[0-9A-Z]{16}/);
  });

  it("documents accurate startup credits policy and real repository scripts in docs and README", () => {
    const creditsDoc = fs.readFileSync(
      path.join(REPO_ROOT, "docs/startup-credits-architecture.md"),
      "utf8",
    );
    expect(creditsDoc).toContain("$10,000");
    expect(creditsDoc).toContain("$2,500");
    expect(creditsDoc).toContain("Cloudflare D1");
    expect(creditsDoc).toContain("Workers KV");
    expect(creditsDoc).toContain("Turnstile Free");
    expect(creditsDoc).toContain("Amazon Bedrock");
    expect(creditsDoc).toContain("Paid Tier Plan");
    expect(creditsDoc).toContain("AWS Budgets");
    expect(creditsDoc).toContain("COMPANY_LEGAL_NAME");
    expect(creditsDoc).toContain("pagespeed.web.dev");

    const readme = fs.readFileSync(path.join(REPO_ROOT, "README.md"), "utf8");
    const pkg = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"),
    ) as { scripts: Record<string, string> };

    for (const scriptName of [
      "typecheck",
      "lint",
      "test",
      "build",
      "db:seed",
      "impeccable:detect",
      "impeccable:doctor",
    ]) {
      expect(pkg.scripts[scriptName]).toBeDefined();
      const expectedCmd =
        scriptName === "test" ? "npm test" : `npm run ${scriptName}`;
      expect(readme).toContain(expectedCmd);
    }
    expect(readme).toContain("wrangler.jsonc");
    expect(readme).toContain("docker compose");
    expect(readme).toContain("COMPANY_LEGAL_NAME");
  });

  it("aligns COMPANY_LEGAL_NAME DBA trade-name disclosure verbatim across MarketingFooter and /about", () => {
    process.env.COMPANY_LEGAL_NAME = "Lyra Creative Labs LLC";
    expect(getCompanyLegalName()).toBe("Lyra Creative Labs LLC");
    expect(formatDbaDisclosure(getCompanyLegalName())).toBe(
      "Lyra (lyra.host) is a trade name of Lyra Creative Labs LLC.",
    );

    delete process.env.COMPANY_LEGAL_NAME;
    const fallback = formatDbaDisclosure(getCompanyLegalName());
    expect(fallback.length).toBeGreaterThan(20);
    expect(fallback).not.toMatch(/null|undefined/i);

    const footerSrc = fs.readFileSync(
      path.join(REPO_ROOT, "src/components/marketing/MarketingFooter.tsx"),
      "utf8",
    );
    const aboutSrc = fs.readFileSync(
      path.join(REPO_ROOT, "src/app/about/page.tsx"),
      "utf8",
    );
    const securitySrc = fs.readFileSync(
      path.join(REPO_ROOT, "src/app/security/page.tsx"),
      "utf8",
    );

    expect(footerSrc).toContain("formatDbaDisclosure");
    expect(aboutSrc).toContain("formatDbaDisclosure");
    expect(aboutSrc).toContain("FOUNDER_CONTACT_EMAIL");
    expect(securitySrc).toContain("SECURITY_CONTACT_EMAIL");
    expect(FOUNDER_CONTACT_EMAIL).toBe("founders@lyra.host");
    expect(SECURITY_CONTACT_EMAIL).toBe("security@lyra.host");
  });

  it("contains ZERO mentions of excluded Cloudflare AI services and ZERO placeholder markers across all public routes", () => {
    const publicTargets = [
      path.join(REPO_ROOT, "src/app/page.tsx"),
      path.join(REPO_ROOT, "src/app/pricing"),
      path.join(REPO_ROOT, "src/app/explore"),
      path.join(REPO_ROOT, "src/app/u"),
      path.join(REPO_ROOT, "src/app/docs"),
      path.join(REPO_ROOT, "src/app/about"),
      path.join(REPO_ROOT, "src/app/privacy"),
      path.join(REPO_ROOT, "src/app/terms"),
      path.join(REPO_ROOT, "src/app/security"),
      path.join(REPO_ROOT, "src/components/marketing"),
    ];

    const files = publicTargets.flatMap(collectSourceFiles);
    expect(files.length).toBeGreaterThanOrEqual(15);

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, "utf8");
      const rel = path.relative(REPO_ROOT, filePath);
      expect(content, `${rel} must not mention Workers AI`).not.toMatch(
        /workers\s*ai/i,
      );
      expect(content, `${rel} must not mention AI Gateway`).not.toMatch(
        /ai\s*gateway/i,
      );
      expect(content, `${rel} must not contain TODO`).not.toMatch(/\bTODO\b/);
      expect(content, `${rel} must not contain TBD`).not.toMatch(/\bTBD\b/);
      expect(content, `${rel} must not contain lorem ipsum`).not.toMatch(
        /lorem ipsum/i,
      );
      expect(content, `${rel} must not contain coming soon`).not.toMatch(
        /coming soon/i,
      );
    }
  });
});
