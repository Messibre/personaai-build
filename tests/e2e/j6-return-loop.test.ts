import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { listApplications, toMetricApplication } from "@/lib/applications/store"
import { computeLoopMetrics } from "@/lib/metrics/return-loop"
import { getServerVaultStore } from "@/lib/vault/index"
import { loadAlexVault } from "../vault/helpers"
import { type Analysis, type Browser, JOBS, confirmDetails, finishedId, generateBody, isolatedEnv, json, openBrowser, scriptedLLM } from "../helpers/e2e"

const holder = vi.hoisted(() => ({ client: undefined as unknown }))
vi.mock("@/lib/llm", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/llm")>()), getLLMClient: () => holder.client }))

import { GET as adminMetrics } from "@/app/api/admin/metrics/route"
import { POST as analyze } from "@/app/api/tailor/analyze/route"
import { POST as generate } from "@/app/api/tailor/generate/route"

const T0 = Date.parse("2026-05-01T09:00:00.000Z")
const MINUTE = 60_000

const open = (name: string) => {
  const vault = confirmDetails(loadAlexVault())
  return openBrowser({ ...vault, applications: [], person: { ...vault.person, name } })
}

async function tailor(browser: Browser, at: number, postingText: string): Promise<void> {
  vi.setSystemTime(at)
  const analysis = await json<Analysis>(await browser.call(analyze, "POST", "/api/tailor/analyze", { postingText }))
  await finishedId(await browser.call(generate, "POST", "/api/tailor/generate", generateBody(await browser.vault(), analysis, postingText)))
}

/** The vault with its saved jobs, in the shape the metrics count. */
async function withJobs(browser: Browser) {
  return { ...(await browser.vault()), applications: (await listApplications(browser.vaultId)).map(toMetricApplication) }
}

describe("J6: the return loop is counted from distinct postings over time", () => {
  beforeEach(() => {
    isolatedEnv({ ADMIN_TOKEN: "admin-e2e-token" })
    holder.client = scriptedLLM().client
    vi.useFakeTimers({ toFake: ["Date"] })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  it("classifies returned, same-sitting and repeat-posting users, and the admin route agrees", async () => {
    vi.setSystemTime(T0)
    const returner = await open("Returning User")
    const sitter = await open("Same Sitting User")
    const repeater = await open("Repeat Posting User")

    await tailor(returner, T0, JOBS.ux)
    await tailor(returner, T0 + 2 * 60 * MINUTE, JOBS.ai)
    await tailor(sitter, T0, JOBS.ux)
    await tailor(sitter, T0 + 10 * MINUTE, JOBS.frontend)
    await tailor(repeater, T0, JOBS.ux)
    await tailor(repeater, T0 + 3 * 60 * MINUTE, JOBS.ux)

    const now = T0 + 24 * 60 * MINUTE
    vi.setSystemTime(now)
    const vaults = await Promise.all([returner, sitter, repeater].map(withJobs))
    const metrics = computeLoopMetrics(vaults, now)
    const statusByName = Object.fromEntries(metrics.perUser.map((user) => [user.name, user.status]))
    expect(statusByName).toEqual({ "Returning User": "returned", "Same Sitting User": "same_sitting", "Repeat Posting User": "one" })
    expect(metrics.returners).toBe(1)
    expect(metrics.sameSittingSecond).toBe(1)

    // lead: delete this line and its import after merging hardening/access. The metrics route then reads saved jobs itself.
    for (const vault of vaults) await getServerVaultStore().save(vault)

    expect((await adminMetrics(new Request("http://localhost/api/admin/metrics"))).status).toBe(401)
    const response = await adminMetrics(new Request("http://localhost/api/admin/metrics", { headers: { authorization: "Bearer admin-e2e-token" } }))
    expect(response.status).toBe(200)
    const raw = await response.text()
    for (const vault of vaults) expect(raw).not.toContain(vault.id)
    const served = JSON.parse(raw) as { returners: number; sameSittingSecond: number }
    expect(served.returners).toBe(1)
    expect(served.sameSittingSecond).toBe(1)
  })
})
