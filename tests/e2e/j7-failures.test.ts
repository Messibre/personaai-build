import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { listApplications } from "@/lib/applications/store"
import { loadAlexVault } from "../vault/helpers"
import { type Analysis, type Browser, JOBS, confirmDetails, generateBody, isolatedEnv, json, openBrowser, readEvents, scriptedLLM } from "../helpers/e2e"

const holder = vi.hoisted(() => ({
  client: undefined as unknown,
  checkThrows: false,
}))
vi.mock("@/lib/llm", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/llm")>()), getLLMClient: () => holder.client }))
vi.mock("@/lib/check/check-draft", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/check/check-draft")>()
  return {
    ...actual,
    checkDraft: (...args: Parameters<typeof actual.checkDraft>) => {
      if (holder.checkThrows) throw new Error("checker exploded")
      return actual.checkDraft(...args)
    },
  }
})

import { GET as listRoute } from "@/app/api/applications/route"
import { POST as analyze } from "@/app/api/tailor/analyze/route"
import { POST as generate } from "@/app/api/tailor/generate/route"

let browser: Browser

const analyzeWith = (body: unknown = { postingText: JOBS.ux }, headers: Record<string, string> = {}) => browser.call(analyze, "POST", "/api/tailor/analyze", body, headers)

async function readyBody() {
  return generateBody(await browser.vault(), await json<Analysis>(await analyzeWith()), JOBS.ux)
}

/** The task failed with a plain message, and there is nothing to open, copy or publish. */
async function expectNothingShipped(response: Response, code: string): Promise<void> {
  const events = await readEvents(response)
  const last = events.at(-1)
  expect(last).toMatchObject({ type: "error", code, retry: true })
  expect(last?.type === "error" && last.error.length).toBeGreaterThan(10)
  expect(events.some((event) => event.type === "done")).toBe(false)
  expect(await listApplications(browser.vaultId)).toEqual([])
}

describe("J7: failure paths answer with clear errors and never ship unchecked text", () => {
  beforeEach(async () => {
    isolatedEnv()
    holder.client = scriptedLLM().client
    holder.checkThrows = false
    browser = await openBrowser(confirmDetails(loadAlexVault()))
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("an LLM timeout during rewrite ends in a clear error, saves nothing, and the same request works later", async () => {
    const body = await readyBody()
    holder.client = scriptedLLM({ rewrite: () => ({ ok: false, error: { kind: "timeout" } }) }).client
    await expectNothingShipped(await browser.call(generate, "POST", "/api/tailor/generate", body), "ai_down")

    holder.client = scriptedLLM().client
    const again = await readEvents(await browser.call(generate, "POST", "/api/tailor/generate", body))
    expect(again.at(-1)).toEqual({ type: "done", applicationId: body.requestId })
  })

  it("a throwing checker means nothing is shipped or saved", async () => {
    const body = await readyBody()
    holder.checkThrows = true
    await expectNothingShipped(await browser.call(generate, "POST", "/api/tailor/generate", body), "check_failed")
  })

  it("rate limiting answers 429 with Retry-After", async () => {
    let limited: Response | undefined
    for (let attempt = 0; attempt < 60 && !limited; attempt += 1) {
      const response = await analyzeWith(undefined, { "x-forwarded-for": "203.0.113.7" })
      if (response.status === 429) limited = response
      else expect(response.status).toBe(200)
    }
    expect(limited).toBeDefined()
    expect(Number(limited?.headers.get("Retry-After"))).toBeGreaterThan(0)
  })

  it("the beta gate answers 401 when a code is configured and missing, even with an open session", async () => {
    vi.stubEnv("BETA_ACCESS_CODE", "letmein-e2e")
    expect((await analyzeWith()).status).toBe(401)
  })

  it("job routes answer 503 on Vercel without Upstash, and work with a file store locally", async () => {
    vi.stubEnv("VERCEL", "1")
    for (const response of [await analyzeWith(), await browser.call(listRoute, "GET", "/api/applications")]) {
      expect(response.status).toBe(503)
      expect(await json(response)).toMatchObject({ code: "storage_down" })
    }
    vi.stubEnv("VERCEL", "")
    expect((await analyzeWith()).status).toBe(200)
  })

  it("oversized bodies answer 413", async () => {
    expect((await analyzeWith({ postingText: "x".repeat(1_100_000) })).status).toBe(413)
  })
})
