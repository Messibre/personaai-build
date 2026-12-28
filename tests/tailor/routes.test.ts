import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { POST as analyze } from "@/app/api/tailor/analyze/route"
import { POST as cancel } from "@/app/api/tailor/cancel/route"
import { POST as generate } from "@/app/api/tailor/generate/route"
import { MAX_BODY_BYTES } from "@/lib/tailor/requests"
import { VAULT_REF_HEADER } from "@/lib/session/session"
import { confirmDetails, generateBody, isolatedEnv, json, openBrowser, postRequest, readEvents, type Analysis, type Browser } from "../helpers/e2e"
import { loadAlexVault, POSTING, unconfirmed, uxJob, uxPicks } from "./helpers"

let browser: Browser

beforeEach(async () => {
  isolatedEnv()
  browser = await openBrowser(confirmDetails(loadAlexVault()))
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const postAnalyze = (body: unknown, who = browser) => who.call(analyze, "POST", "/api/tailor/analyze", body)
const postGenerate = (body: unknown, who = browser) => who.call(generate, "POST", "/api/tailor/generate", body)
const goodBody = async () => generateBody(await browser.vault(), { job: uxJob, picks: uxPicks }, POSTING)

describe("who may call the job routes", () => {
  it("needs a session, whatever is in the body", async () => {
    for (const [route, handler] of [["analyze", analyze], ["generate", generate], ["cancel", cancel]] as const) {
      const response = await handler(postRequest(`/api/tailor/${route}`, { vault: loadAlexVault(), postingText: POSTING }))
      expect(response.status).toBe(401)
      expect(response.headers.get("cache-control")).toBe("no-store")
      expect(await json(response)).toMatchObject({ code: "locked" })
    }
  })

  it("refuses other sites and a tab that shows another vault", async () => {
    const crossSite = await browser.call(analyze, "POST", "/api/tailor/analyze", { postingText: POSTING }, { origin: "https://evil.example", host: "localhost" })
    expect(crossSite.status).toBe(403)
    const otherVault = await browser.call(analyze, "POST", "/api/tailor/analyze", { postingText: POSTING }, { [VAULT_REF_HEADER]: "another-vault" })
    expect(otherVault.status).toBe(409)
  })

  it("does not take a vault from the browser", async () => {
    expect((await postAnalyze({ vault: loadAlexVault(), postingText: POSTING })).status).toBe(400)
    expect((await postGenerate({ ...(await goodBody()), vault: loadAlexVault() })).status).toBe(400)
  })
})

describe("POST /api/tailor/analyze", () => {
  it("rejects invalid JSON with 400, an oversize body with 413 and a short posting before any work", async () => {
    expect((await postAnalyze("{nope")).status).toBe(400)
    expect((await postAnalyze({ pad: "x".repeat(MAX_BODY_BYTES + 10) })).status).toBe(413)
    const short = await postAnalyze({ postingText: "too short" })
    expect(short.status).toBe(400)
    expect(await json(short)).toMatchObject({ code: "too_short" })
  })

  it("answers with a job, gaps and picks, and nothing left to confirm but the open facts and skills", async () => {
    const response = await postAnalyze({ postingText: POSTING })
    expect(response.status).toBe(200)
    const body = await json<Analysis>(response)
    expect(body.job.requirements.length).toBeGreaterThanOrEqual(2)
    expect(Array.isArray(body.gaps)).toBe(true)
    expect(body.picks.length).toBeGreaterThan(0)
    expect(body.unconfirmed).toEqual({ name: 0, facts: 5, experience: 0, education: 0, skills: 2, projectDetails: 0 })
  })

  it("counts the job titles, schools and tool lists nobody has looked at", async () => {
    const vault = loadAlexVault()
    const older = await openBrowser({ ...vault, person: { ...vault.person, nameConfirmed: false } })
    const body = await json<Analysis>(await postAnalyze({ postingText: POSTING }, older))
    expect(body.unconfirmed).toMatchObject({ name: 1, experience: 3, education: 1, projectDetails: 3 })
  })

  it("says what to confirm when nothing can be used yet", async () => {
    const open = await openBrowser(unconfirmed(loadAlexVault()))
    const response = await postAnalyze({ postingText: POSTING }, open)
    expect(response.status).toBe(400)
    expect(await json(response)).toMatchObject({ code: "vault_empty", unconfirmed: { experience: 3 } })
  })
})

describe("POST /api/tailor/generate", () => {
  it("rejects bad choices with 400 before the task starts", async () => {
    const body = await goodBody()
    expect((await postGenerate({ ...body, template: "nope" })).status).toBe(400)
    expect((await postGenerate({ ...body, requestId: "1" })).status).toBe(400)
    expect((await postGenerate({ ...body, picks: [], selection: { ...body.selection, experience: [] } })).status).toBe(400)
    const ghost = await postGenerate({ ...body, picks: [{ projectId: "ghost", matchedRequirementIds: [], score: 1 }] })
    expect(ghost.status).toBe(400)
    expect(await json(ghost)).toMatchObject({ code: "invalid_picks" })
  })

  it("streams real stages, one JSON object per line, and ends with the id", async () => {
    const body = await goodBody()
    const response = await postGenerate(body)
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toContain("application/x-ndjson")
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(await readEvents(response)).toEqual([
      { type: "stage", stage: "writing" },
      { type: "stage", stage: "checking" },
      { type: "stage", stage: "saving" },
      { type: "done", applicationId: body.requestId },
    ])
  })

  it("a cancel that arrives first stops the task before anything is written", async () => {
    const body = await goodBody()
    const cancelled = await browser.call(cancel, "POST", "/api/tailor/cancel", { requestId: body.requestId })
    expect(await json(cancelled)).toEqual({ cancelled: true })
    expect((await readEvents(await postGenerate(body))).at(-1)).toMatchObject({ type: "error", code: "cancelled", retry: false })
  })
})
