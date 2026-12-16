import { defineConfig } from "@playwright/test";
import {
  getChromiumLaunchArgs,
  resolveChromiumExecutable,
} from "./e2e/helpers/chromium";
import { getE2eRuntimePaths } from "./e2e/helpers/runtime-paths";

const runtime = getE2eRuntimePaths();
const chromiumExecutable = resolveChromiumExecutable();

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  outputDir: "test-results",
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "playwright-report" }],
  ],
  use: {
    baseURL: runtime.baseUrl,
    viewport: { width: 1280, height: 800 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    actionTimeout: 15_000,
    navigationTimeout: 20_000,
    launchOptions: {
      ...(chromiumExecutable ? { executablePath: chromiumExecutable } : {}),
      args: getChromiumLaunchArgs(),
    },
  },
  projects: [
    {
      name: "tier1",
      testMatch: /tier1\/.*\.spec\.ts/,
    },
    {
      name: "tier2",
      testMatch: /tier2\/.*\.spec\.ts/,
    },
    {
      name: "tier3",
      testMatch: /tier3\/.*\.spec\.ts/,
    },
    {
      name: "tier4",
      testMatch: /tier4\/.*\.spec\.ts/,
    },
  ],
  webServer: runtime.externalBaseUrl
    ? undefined
    : {
        command: "npx tsx e2e/helpers/start-e2e-server.ts",
        url: `${runtime.baseUrl}/api/health`,
        timeout: 90_000,
        reuseExistingServer: false,
        stdout: "pipe",
        stderr: "pipe",
        gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
      },
});
