import fs from "node:fs"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { POST as aiContent } from "@/app/api/ai-content/route"
import { POST as aiTemplate } from "@/app/api/ai-template/route"
import { POST as deploy } from "@/app/api/deploy/route"
import { POST as generate } from "@/app/api/generate/route"
import { POST as notion } from "@/app/api/notion/route"
import { resetLocalLimits } from "@/lib/security/limits"

const { calls } = vi.hoisted(() => ({ calls: { notFound: 0 } }))
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), connection: async () => undefined }))
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  notFound: () => {
    calls.notFound += 1
    throw new Error("NEXT_NOT_FOUND")
  },
}))
import LegacyLayout from "@/app/legacy/layout"

const routes = { generate, "ai-content": aiContent, "ai-template": aiTemplate, notion, deploy }
const send = (handler: (request: Request) => Promise<Response>, body: unknown = {}) =>
  handler(new Request("http://localhost/api/x", { method: "POST", body: JSON.stringify(body) }))

beforeEach(() => {
  resetLocalLimits()
  calls.notFound = 0
  vi.stubEnv("BETA_ACCESS_CODE", "")
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("the old generator in production", () => {
  beforeEach(() => vi.stubEnv("VERCEL_ENV", "production"))

  it("is not there: neither the page nor its routes", async () => {
    vi.stubEnv("ENABLE_LEGACY_DEPLOY", "true")
    for (const [name, handler] of Object.entries(routes)) expect((await send(handler)).status, name).toBe(404)
    await expect(LegacyLayout({ children: null })).rejects.toThrow("NEXT_NOT_FOUND")
  })

  it("comes back with ENABLE_LEGACY, but deploying needs its own switches", async () => {
    vi.stubEnv("ENABLE_LEGACY", "true")
    vi.stubEnv("OPEN_ACCESS", "true")
    await LegacyLayout({ children: null })
    expect(calls.notFound).toBe(0)
    expect((await send(generate)).status).toBe(400)
    expect((await send(deploy)).status).toBe(404)
    vi.stubEnv("ENABLE_LEGACY_DEPLOY", "true")
    expect((await send(deploy)).status).toBe(404)
  })
})

describe("the old generator on a local machine", () => {
  it("works without a switch, except deploying", async () => {
    expect((await send(generate)).status).toBe(400)
    expect((await send(deploy)).status).toBe(404)
  })

  it("keeps the words of Vercel out of the answer and the log", async () => {
    vi.stubEnv("ENABLE_LEGACY_DEPLOY", "true")
    vi.stubEnv("VERCEL_TOKEN", "token-for-test")
    vi.stubGlobal("fetch", async () => Response.json({ error: { message: "team acme-secret is over its limit" } }, { status: 402 }))
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const response = await send(deploy, { html: "x".repeat(200) })
    expect(response.status).toBe(502)
    expect(await response.text()).not.toContain("acme-secret")
    expect(JSON.stringify(log.mock.calls)).not.toContain("acme-secret")
  })
})

it("never gives generated HTML the rights of our own site", () => {
  const folder = path.join(process.cwd(), "components")
  const files = fs.readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".tsx"))
  expect(files.length).toBeGreaterThan(0)
  for (const file of files) expect(fs.readFileSync(path.join(folder, file), "utf8"), file).not.toMatch(/sandbox=[^>]*allow-same-origin/)
})
