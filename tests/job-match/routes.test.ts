import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { safeFetchMock } = vi.hoisted(() => ({ safeFetchMock: vi.fn() }))
vi.mock("@/lib/security/safe-fetch", async (original) => ({ ...(await original<typeof import("@/lib/security/safe-fetch")>()), safeFetch: safeFetchMock }))

import { POST as coverLetter } from "@/app/api/job-match/cover-letter/route"
import { POST as match } from "@/app/api/job-match/route"
import { resetLocalLimits } from "@/lib/security/limits"
import { createFakeUpstash, FAKE_TOKEN, FAKE_URL, type FakeUpstash } from "../vault/fake-upstash"
import { apiRequest } from "../helpers/vault-routes"

const POSTING = "Senior Frontend Engineer\nRequirements:\n- Strong React and TypeScript experience.\n- Kubernetes in production.\nPrivate line: ask for Morgan."
const RESUME = "Built a React app for a secret client called Bluebird."
let fake: FakeUpstash
let logged: string[]

beforeEach(() => {
  resetLocalLimits()
  fake = createFakeUpstash()
  vi.stubEnv("UPSTASH_REDIS_REST_URL", FAKE_URL)
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", FAKE_TOKEN)
  vi.stubEnv("GITHUB_TOKEN", "")
  vi.stubGlobal("fetch", fake.fetchImpl)
  safeFetchMock.mockReset()
  safeFetchMock.mockImplementation(async () =>
    Response.json([{ name: "uniShare", description: "React app", html_url: "https://github.com/u/uniShare", pushed_at: new Date().toISOString(), stargazers_count: 1, archived: false, fork: false, language: "TypeScript", topics: ["react"] }]),
  )
  logged = []
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => void logged.push(args.map(String).join(" ")))
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

let user = 0
const run = (change: Record<string, unknown> = {}) =>
  match(apiRequest("/api/job-match", "POST", { body: { jobText: POSTING, githubUsername: `fit-user-${user++}`, resumeText: RESUME, ...change } }))
const letter = (analysisId: string) => coverLetter(apiRequest("/api/job-match/cover-letter", "POST", { body: { analysisId, options: { addressGaps: true } } }))

describe("quick fit check", () => {
  it("makes the letter from a report another server can read, which holds no posting or resume text", async () => {
    const { analysisId } = await (await run()).json()
    const stored = [...fake.strings].filter(([key]) => key.startsWith("v2:fit:"))
    expect(stored).toHaveLength(1)
    expect(stored[0][1]).not.toMatch(/Morgan|Bluebird|Private line|Requirements:/)

    const body = await (await letter(analysisId)).json()
    expect(body.ok).toBe(true)
    expect(body.text).toContain("Senior Frontend Engineer")
    expect(body.text).toContain("Kubernetes")
    expect(await (await letter(crypto.randomUUID())).json()).toMatchObject({ ok: false, error: { code: "ANALYSIS_EXPIRED" } })
  })

  it("still answers when storage is down", async () => {
    vi.stubGlobal("fetch", async () => { throw new Error("down") })
    const response = await run()
    expect(response.status).toBe(200)
    const { analysisId } = await response.json()
    expect((await letter(analysisId)).status).toBe(503)
  })

  it("gives typed errors and keeps raw messages out of the answer and the log", async () => {
    safeFetchMock.mockRejectedValue(new Error("private detail Bluebird"))
    const response = await run()
    expect(response.status).toBe(500)
    expect(await response.text()).not.toContain("Bluebird")
    expect(logged.join("\n")).not.toContain("Bluebird")
    expect(await (await run({ githubUsername: "../admin" })).json()).toMatchObject({ ok: false, error: { code: "INVALID_INPUT" } })
  })

  it("refuses a body that is too large", async () => {
    const response = await run({ jobText: "x".repeat(300_000) })
    expect(response.status).toBe(413)
    expect(await response.json()).toMatchObject({ ok: false, error: { code: "TOO_LARGE" } })
  })
})
