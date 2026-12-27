import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { ApplicationView, EditResult } from "@/lib/applications/requests"
import { addFacts, confirmFact } from "@/lib/vault/ops"
import { loadAlexVault } from "../vault/helpers"
import { type Analysis, type Browser, JOBS, confirmDetails, finishedId, generateBody, isolatedEnv, json, openBrowser, scriptedLLM } from "../helpers/e2e"

const holder = vi.hoisted(() => ({ client: undefined as unknown, checkThrows: false }))
vi.mock("@/lib/llm", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/llm")>()), getLLMClient: () => holder.client }))
vi.mock("@/lib/check/check-draft", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/check/check-draft")>()
  return {
    ...actual,
    checkDraft: (...args: Parameters<typeof actual.checkDraft>) => {
      if (holder.checkThrows) throw new Error("checker down")
      return actual.checkDraft(...args)
    },
  }
})

import { GET as readApplication } from "@/app/api/applications/[id]/route"
import { POST as edit } from "@/app/api/applications/[id]/edit/route"
import { POST as analyze } from "@/app/api/tailor/analyze/route"
import { POST as generate } from "@/app/api/tailor/generate/route"

const PROJECT = "proj_canvas-flow"
const PATH = `projects.${PROJECT}.0`
const BUILT = "GPU-accelerated infinite canvas and diagramming engine built with WebGL and React"
const REWORDED = "Built a GPU-accelerated infinite canvas and diagramming engine with WebGL and React"

let browser: Browser
let id: string

const read = async () => (await json<{ application: ApplicationView }>(await browser.call(readApplication, "GET", `/api/applications/${id}`))).application
const lead = (application: ApplicationView) => application.draft.projects.find((project) => project.projectId === PROJECT)?.sentences[0]

async function send(text: string, factIds: string[]) {
  const { version } = await read()
  return browser.call(edit, "POST", `/api/applications/${id}/edit`, { version, path: PATH, text, factIds })
}
const edited = async (text: string, factIds: string[]) => json<{ application: ApplicationView; result: EditResult }>(await send(text, factIds))

describe("J5: editing a generated sentence is re-checked against the vault", () => {
  beforeEach(async () => {
    isolatedEnv()
    holder.client = scriptedLLM().client
    holder.checkThrows = false
    browser = await openBrowser(confirmDetails(loadAlexVault()))
    const analysis = await json<Analysis>(await browser.call(analyze, "POST", "/api/tailor/analyze", { postingText: JOBS.ux }))
    id = await finishedId(await browser.call(generate, "POST", "/api/tailor/generate", generateBody(await browser.vault(), analysis, JOBS.ux)))
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("accepts a reword, rejects a new number, then accepts it once a fact with it is confirmed", async () => {
    const first = await edited(REWORDED, ["fact_cf-built"])
    expect(first.result.status).not.toBe("unsupported")
    expect(lead(first.application)).toEqual({ text: REWORDED, factIds: ["fact_cf-built"] })
    // Text that no check could confirm is kept for the user, but it can never be published.
    expect(first.application.blocked).toBe(first.result.status === "supported" ? null : "not_checked")

    // Two facts may stand next to each other. "An engine for 50,000 users" would be a new claim that neither makes.
    const withNumber = `${REWORDED}. The canvas served 50,000 users`
    const second = await edited(withNumber, ["fact_cf-built"])
    expect(second.result).toMatchObject({ status: "unsupported", reason: "number_mismatch" })
    expect(second.result.detail).toBeTruthy()
    expect(second.application).toEqual(first.application)

    const vault = await browser.save((current) =>
      addFacts(current, { type: "project", id: PROJECT }, [{ text: "The canvas served 50,000 users", kind: "metric", source: "user", confirmed: false }]),
    )
    const added = vault.projects.find((project) => project.id === PROJECT)?.facts.find((fact) => fact.text.includes("50,000"))?.id ?? ""
    // Citing an unconfirmed fact is refused.
    expect((await edited(withNumber, ["fact_cf-built", added])).result.status).toBe("unsupported")
    expect(lead(await read())?.text).toBe(REWORDED)

    await browser.save((current) => confirmFact(current, added))
    const third = await edited(withNumber, ["fact_cf-built", added])
    expect(third.result.status).not.toBe("unsupported")
    expect(lead(third.application)).toEqual({ text: withNumber, factIds: ["fact_cf-built", added] })
    expect((await read()).outputs.resumeText).toContain("50,000 users")
  })

  it("takes the user's own fact word for word, and lets them take a sentence out", async () => {
    await edited(REWORDED, ["fact_cf-built"])
    const exact = await edited(BUILT, ["fact_cf-built"])
    expect(exact).toMatchObject({ result: { status: "supported" }, application: { check: { states: { [PATH]: "exact" } }, blocked: null } })
    const count = exact.application.draft.projects.find((project) => project.projectId === PROJECT)?.sentences.length ?? 0
    const removed = await edited("", [])
    expect(removed.application.draft.projects.find((project) => project.projectId === PROJECT)?.sentences.length ?? 0).toBe(count - 1)
    expect(removed.application.blocked).toBeNull()
  })

  it("refuses the edit and leaves the job untouched when the checker throws", async () => {
    const before = await read()
    holder.checkThrows = true
    const response = await send("Anything at all", ["fact_cf-built"])
    expect(response.status).toBe(503)
    expect(await json(response)).toMatchObject({ code: "ai_down" })
    expect(await read()).toEqual(before)
  })
})
