import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_SESSION_COOKIE_NAME,
  DEV_FALLBACK_SESSION_SECRET,
  buildEmbedProjectUrl,
  buildHostedProjectUrl,
  buildSubdomainUrl,
  getAppUrl,
  getCompanyLegalName,
  getDatabaseUrl,
  getHostBaseDomain,
  getSessionCookieName,
  getSessionSecret,
  getStorageDriver,
  resolveSqlitePath,
} from "@/lib/env";

describe("env accessors", () => {
  const snapshot = { ...process.env };

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in snapshot)) {
        delete process.env[key];
      }
    }
    for (const [k, v] of Object.entries(snapshot)) {
      if (v !== undefined) {
        process.env[k] = v;
      }
    }
  });

  it("reads dynamic env vars without freezing at import time", () => {
    process.env.APP_URL = "https://studio.lyra.host/";
    process.env.HOST_BASE_DOMAIN = "https://Lyra.Host/";
    process.env.DATABASE_URL = "./data/custom.db";
    process.env.STORAGE_DRIVER = "s3";
    process.env.COMPANY_LEGAL_NAME = "Lyra Studio LLC";

    expect(getAppUrl()).toBe("https://studio.lyra.host");
    expect(getHostBaseDomain()).toBe("lyra.host");
    expect(getDatabaseUrl()).toBe("./data/custom.db");
    expect(getStorageDriver()).toBe("s3");
    expect(getCompanyLegalName()).toBe("Lyra Studio LLC");
    expect(buildHostedProjectUrl("sakura-rail")).toBe(
      "https://studio.lyra.host/s/sakura-rail",
    );
    expect(buildEmbedProjectUrl("sakura-rail")).toBe(
      "https://studio.lyra.host/embed/sakura-rail",
    );
    expect(buildSubdomainUrl("sakura-rail")).toBe(
      "https://sakura-rail.lyra.host",
    );
    expect(resolveSqlitePath(":memory:")).toBe(":memory:");
  });

  it("rejects unsupported STORAGE_DRIVER values", () => {
    process.env.STORAGE_DRIVER = "ftp";
    expect(() => getStorageDriver()).toThrow(/Unsupported STORAGE_DRIVER/);
  });

  it("allows dev/localhost fallback secret but fails closed for non-localhost production", () => {
    delete process.env.SESSION_SECRET;
    process.env.APP_URL = "http://localhost:3000";
    expect(getSessionSecret()).toBe(DEV_FALLBACK_SESSION_SECRET);

    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "production";
    env.APP_URL = "https://lyra.host";
    expect(() => getSessionSecret()).toThrow(/SESSION_SECRET/);

    env.SESSION_SECRET = "short-secret";
    expect(() => getSessionSecret()).toThrow(/at least 32 characters/);

    env.SESSION_SECRET = "0123456789abcdef0123456789abcdef";
    expect(getSessionSecret()).toBe("0123456789abcdef0123456789abcdef");
  });

  it("reads SESSION_COOKIE_NAME dynamically with safe cookie-token validation", () => {
    delete process.env.SESSION_COOKIE_NAME;
    expect(getSessionCookieName()).toBe(DEFAULT_SESSION_COOKIE_NAME);

    process.env.SESSION_COOKIE_NAME = "  lyra_prod_session  ";
    expect(getSessionCookieName()).toBe("lyra_prod_session");

    process.env.SESSION_COOKIE_NAME = "bad;cookie=name";
    expect(() => getSessionCookieName()).toThrow(/Invalid SESSION_COOKIE_NAME/);
  });
});
