import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { GET as list } from "@/app/api/applications/route"
import { DELETE as remove, GET as read, PATCH as patch } from "@/app/api/applications/[id]/route"
import { POST as edit } from "@/app/api/applications/[id]/edit/route"
import { POST as recheck } from "@/app/api/applications/[id]/recheck/route"
import type { ApplicationPatch, ApplicationView, EditResult } from "@/lib/applications/requests"
import { getApplication, saveApplication, toMetricApplication } from "@/lib/applications/store"
import { getKV, keys } from "@/lib/kv"
import type { ApplicationRecord, ApplicationSummary } from "@/lib/schemas/application"
import { pageRecordSchema, type PageRecord } from "@/lib/schemas/page"
import { applicationSchema, type Application } from "@/lib/schemas/vault"
import { isolatedEnv, json, openBrowser, postRequest, type Browser, type RouteHandler } from "../helpers/e2e"
import { BUILT, sampleRecord, sampleVault } from "./helpers"

type Answer = { application: ApplicationView; result?: EditResult; code?: string }

let browser: Browser
let record: ApplicationRecord

beforeEach(async () => {
  isolatedEnv()
  browser = await openBrowser(sampleVault())
  const saved = await saveApplication({ ...sampleRecord(), vaultId: browser.vaultId }, null)
  if (!saved.ok) throw new Error("not saved")
  record = saved.record
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

const path = (suffix = "") => `/api/applications/${record.id}${suffix}`
const patchWith = (body: ApplicationPatch) => browser.call(patch, "PATCH", path(), body)
const stored = async () => (await getApplication(browser.vaultId, record.id)) as ApplicationRecord

describe("access", () => {
  const routes: Array<[string, RouteHandler, string, unknown?]> = [
    ["GET", read, ""],
    ["PATCH", patch, "", { version: 1, company: "Stolen" }],
    ["DELETE", remove, ""],
    ["POST", edit, "/edit", { version: 1, path: "note.0", text: "", factIds: [] }],
    ["POST", recheck, "/recheck", { version: 1 }],
  ]

  it.each(routes)("%s needs a session, and another person's job looks like no job", async (method, handler, suffix, body) => {
    expect((await handler(new Request(`http://localhost${path(suffix)}`, { method }))).status).toBe(401)
    const stranger = await openBrowser("Stranger")
    const response = await stranger.call(handler, method, path(suffix), body)
    expect(response.status).toBe(404)
    expect(await response.text()).not.toContain("Northwind")
    expect(await stored()).toEqual(record)
  })

  it("answers 404 for an id that is not an id", async () => {
    expect((await browser.call(read, "GET", "/api/applications/..%2F..%2Fvault")).status).toBe(404)
  })
})

describe("GET /api/applications", () => {
  it("lists saved jobs, and older entries that have no results", async () => {
    const entry = (jobTitle: string, jobTextHash: string): Application => ({ id: jobTitle, createdAt: "2026-01-01T00:00:00.000Z", jobTitle, jobTextHash })
    await browser.save((vault) => ({ ...vault, applications: [entry("Only a title", "b".repeat(64)), entry("Has results now", record.postingHash)] }))
    const response = await browser.call(list, "GET", "/api/applications")
    expect(response.headers.get("cache-control")).toBe("no-store")
    const body = await json<{ applications: ApplicationSummary[]; older: Application[] }>(response)
    expect(body.applications).toEqual([
      { id: record.id, jobTitle: record.job.title, company: record.company, createdAt: record.createdAt, updatedAt: record.updatedAt },
    ])
    expect(body.older.map((item) => item.jobTitle)).toEqual(["Only a title"])
    expect((await list(postRequest("/api/applications", {}))).status).toBe(401)
  })
})

describe("GET /api/applications/[id]", () => {
  it("returns the job with its outputs, and never the vault id", async () => {
    const response = await browser.call(read, "GET", path())
    const text = await response.text()
    expect(text).not.toContain(browser.vaultId)
    const { application } = JSON.parse(text) as Answer
    expect(application.outputs.resumeText).toContain(BUILT)
    expect(application.leftOut).toEqual([])
  })
})

describe("PATCH /api/applications/[id]", () => {
  it("saves choices and feedback, and the text stays as it was", async () => {
    const response = await patchWith({ version: 1, template: "terminal", colorScheme: "forest", company: "Acme", feedback: { accurate: true } })
    expect(response.status).toBe(200)
    expect((await json<Answer>(response)).application).toMatchObject({ version: 2, template: "terminal", company: "Acme", draft: record.draft })
    expect((await json<Answer>(await patchWith({ version: 2, company: "" }))).application.company).toBeUndefined()
    expect(await stored()).toMatchObject({ version: 3, colorScheme: "forest", feedback: { accurate: true } })
  })

  it("answers 409 with the newest version when someone else saved first", async () => {
    await patchWith({ version: 1, company: "First tab" })
    const response = await patchWith({ version: 1, company: "Second tab" })
    expect(response.status).toBe(409)
    expect(await json<Answer>(response)).toMatchObject({ code: "version_conflict", application: { version: 2, company: "First tab" } })
    expect((await stored()).company).toBe("First tab")
  })

  it("takes only choices, never a draft or a check", async () => {
    for (const extra of [{ draft: record.draft }, { check: record.check }, { picks: [] }, { vaultId: "x" }]) {
      expect((await browser.call(patch, "PATCH", path(), { version: 1, ...extra })).status).toBe(400)
    }
  })

  it("a job the user leaves out takes its sentence out of every output and blocks publishing until a new check", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(record.createdAt) })
    try {
      const without = { ...record.selection, experience: ["exp_designos", "exp_unknown"] }
      const { application } = await json<Answer>(await patchWith({ version: 1, selection: without }))
      expect(application.selection.experience).toEqual(["exp_designos"])
      expect(application.outputs.noteText).toBe("")
      expect(JSON.stringify(application.outputs)).not.toContain("LoomFlow")
      expect(application).toMatchObject({ blocked: "facts_changed", leftOut: ["tagline", "note.0"] })

      const back = await json<Answer>(await patchWith({ version: 2, selection: record.selection }))
      expect(back.application.outputs.noteText).toContain("LoomFlow")
      expect(back.application.blocked).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe("DELETE /api/applications/[id]", () => {
  async function addPage(changes: Partial<PageRecord>) {
    const page = pageRecordSchema.parse({
      version: 1, id: "page-0001", vaultId: browser.vaultId, applicationId: record.id, projectName: "page-0001", host: "page-0001.vercel.app",
      jobTitle: "UX Engineer", status: "live", indexable: false, createdAt: record.createdAt, updatedAt: record.updatedAt, ...changes,
    })
    await getKV().set(keys.page(page.id), JSON.stringify(page))
    await getKV().addToSet(keys.pages(browser.vaultId), page.id)
  }
  const erase = () => browser.call(remove, "DELETE", path())

  it.each(["live", "building", "unverified", "remove_failed", "failed"] as const)("refuses while its page is %s", async (status) => {
    await addPage({ status })
    const response = await erase()
    expect(response.status).toBe(409)
    expect(await json(response)).toMatchObject({ code: "has_page" })
    expect(await stored()).toEqual(record)
  })

  it.each([{ status: "removed" }, { status: "taken_down" }, { status: "failed", host: undefined }, { applicationId: undefined }] as const)(
    "deletes when the page is gone or belongs to something else: %o",
    async (changes) => {
      await addPage(changes)
      expect(await json(await erase())).toEqual({ deleted: true })
      expect(await stored()).toBeNull()
      expect((await browser.call(read, "GET", path())).status).toBe(404)
    },
  )

  it("does not delete when a page record cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    await addPage({})
    await getKV().set(keys.page("page-0001"), JSON.stringify({ id: "page-0001" }))
    expect((await erase()).status).toBe(503)
    expect(await stored()).toEqual(record)
  })
})

describe("POST /api/applications/[id]/edit", () => {
  const send = (body: unknown) => browser.call(edit, "POST", path("/edit"), body)

  it("keeps the saved text and gives the reason when a number is not in the facts", async () => {
    const response = await send({ version: 1, path: "note.0", text: "At LoomFlow I cut Time to Interactive to 0.2s.", factIds: ["fact_lf-outcome"] })
    expect(response.status).toBe(200)
    expect(await json<Answer>(response)).toMatchObject({ application: { version: 1, draft: record.draft }, result: { status: "unsupported", reason: "number_mismatch" } })
    expect(await stored()).toEqual(record)
  })

  it("accepts the user's own fact word for word", async () => {
    const answer = await json<Answer>(await send({ version: 1, path: "about.0", text: BUILT, factIds: ["fact_cf-built"] }))
    expect(answer).toMatchObject({ result: { status: "supported" }, application: { version: 2, check: { states: { "about.0": "exact" } } } })
  })

  it("refuses unconfirmed facts, and facts of a job the user left out", async () => {
    const outcome = await json<Answer>(await send({ version: 1, path: "about.0", text: "60fps pan/zoom on 4K displays, even on mid-range laptops", factIds: ["fact_cf-outcome"] }))
    expect(outcome.result?.status).toBe("unsupported")
    await patchWith({ version: 1, selection: { ...record.selection, experience: [] } })
    const left = await json<Answer>(await send({ version: 2, path: "about.0", text: "Mentored 8 senior engineers", factIds: ["fact_dos-mentor"] }))
    expect(left.result?.status).toBe("unsupported")
  })

  it("answers 409 on an old version and changes nothing", async () => {
    await patchWith({ version: 1, company: "Acme" })
    expect((await send({ version: 1, path: "note.0", text: "", factIds: [] })).status).toBe(409)
    expect((await stored()).draft).toEqual(record.draft)
  })
})

describe("POST /api/applications/[id]/recheck", () => {
  it("needs the current version", async () => {
    expect((await browser.call(recheck, "POST", path("/recheck"), { version: 9 })).status).toBe(409)
  })
})

it("toMetricApplication fits the shape the metrics count, and holds no text from the job", () => {
  const entry = toMetricApplication({ ...record, feedback: { accurate: false, note: "Too long" } })
  expect(applicationSchema.parse(entry)).toEqual({
    id: record.id, createdAt: record.createdAt, jobTitle: record.job.title, company: record.company, jobTextHash: record.postingHash,
    feedback: { accurate: false, note: "Too long" },
  })
})
