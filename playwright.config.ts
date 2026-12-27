import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { defineConfig, devices } from "@playwright/test"

/*
 * Real browser, real production build, no outside services: tests/browser/fakes.mjs stands in for GitHub,
 * Gemini and Vercel, and refuses every other host. Run `pnpm build` first.
 *
 * "phone" and "desktop" run the main journeys side by side. "faults" and "limits" have their own
 * servers, because they break the fakes or use up the limits on purpose, and run one test at a time.
 */
const root = (process.env.BROWSER_TEST_DIR ??= fs.mkdtempSync(path.join(os.tmpdir(), "personaai-browser-")))

const PORT = Number(process.env.BROWSER_TEST_PORT ?? 4311)

export interface ServerInfo {
  port: number
  dir: string
}
export const SERVERS = { main: { port: PORT, dir: path.join(root, "main") }, faults: { port: PORT + 1, dir: path.join(root, "faults") }, limits: { port: PORT + 2, dir: path.join(root, "limits") } } satisfies Record<string, ServerInfo>

function server({ port, dir }: ServerInfo, env: Record<string, string> = {}) {
  return {
    command: `node node_modules/next/dist/bin/next start -p ${port}`,
    url: `http://localhost:${port}/robots.txt`,
    reuseExistingServer: false,
    env: {
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      NODE_OPTIONS: `--import ${path.resolve("tests/browser/fakes.mjs")}`,
      FAKES_DIR: path.join(dir, "fakes"),
      VAULT_DATA_DIR: path.join(dir, "data"),
      LLM_PROVIDER: "mock",
      VERCEL_TOKEN: "fake-token-for-tests",
      ADMIN_TOKEN: "admin-token-for-tests",
      // Every test is its own visitor, so tests do not use up each other's limits.
      TRUSTED_IP_HEADER: "x-test-client",
      ...env,
    },
  }
}

export default defineConfig({
  testDir: "tests/browser",
  testMatch: "*.spec.ts",
  forbidOnly: true,
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  reporter: [["list"]],
  use: { trace: "off", screenshot: "only-on-failure" },
  projects: [
    { name: "phone", testIgnore: ["faults.spec.ts", "limits.spec.ts", "review.spec.ts"], use: { ...devices["Pixel 7"], baseURL: `http://localhost:${SERVERS.main.port}` } },
    { name: "desktop", testIgnore: ["faults.spec.ts", "limits.spec.ts", "review.spec.ts"], use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, baseURL: `http://localhost:${SERVERS.main.port}` } },
    { name: "faults", testMatch: ["faults.spec.ts", "review.spec.ts"], workers: 1, use: { ...devices["Pixel 7"], baseURL: `http://localhost:${SERVERS.faults.port}` } },
    { name: "limits", testMatch: "limits.spec.ts", workers: 1, use: { ...devices["Pixel 7"], baseURL: `http://localhost:${SERVERS.limits.port}` } },
  ],
  webServer: [
    server(SERVERS.main),
    server(SERVERS.faults),
    server(SERVERS.limits, { MAX_DAILY_NEW_VAULTS: "3", MAX_DAILY_PUBLISHES: "1", MAX_DAILY_GEMINI_CALLS: "3", BETA_ACCESS_CODE: "code-for-tests" }),
  ],
})
