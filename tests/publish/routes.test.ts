import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { confirmDetails } from "../helpers/e2e"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { GET as adminList, POST as adminChange } from "@/app/api/admin/pages/route"
import { GET as adminReports } from "@/app/api/admin/reports/route"
import { DELETE as removePage, GET as readPage } from "@/app/api/pages/[id]/route"
import { POST as preview } from "@/app/api/pages/preview/route"
import { GET as list, POST as publish } from "@/app/api/pages/route"
import { POST as report } from "@/app/api/report/route"
import { saveApplication } from "@/lib/applications/store"
import { getKV, keys } from "@/lib/kv"
import type { PageView } from "@/lib/schemas/page"
import { startSession } from "@/lib/session/session"
import { createVault, loadVault, saveVault } from "@/lib/vault/repo"
import { loadAlexVault } from "../outputs/helpers"
import { APP_A, checkedApplication, FakeVercel, PROVIDER_SECRET } from "./helpers"

const errors = vi.spyOn(console, "error").mockImplementation(() => undefined)
let dir: string
let vercel: FakeVercel
let cookie: string
let vaultId: string
let caller = 0

function ask(method: string, url: string, body?: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`http://localhost${url}`, {
    method,
    headers: { cookie, "x-forwarded-for": `10.0.0.${caller}`, ...headers },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  })
}
const context = (id: string) => ({ params: Promise.resolve({ id }) })
const good = { applicationId: APP_A, applicationVersion: 1, indexable: false, confirmPublic: true, buildId: "0".repeat(16) }
/** What the page sends after the user looked at the preview and agreed. */
async function publishSeen(): Promise<Response> {
  const { buildId } = (await (await preview(ask("POST", "/api/pages/preview", { applicationId: APP_A }))).json()) as { buildId: string }
  return publish(ask("POST", "/api/pages", { ...good, buildId }))
}
const admin = { authorization: "Bearer owner-token" }

beforeEach(async () => {
  caller += 1
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "pages-route-"))
  for (const name of ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_URL", "KV_REST_API_TOKEN", "VERCEL", "BETA_ACCESS_CODE", "PUBLISHING_ENABLED", "NEXT_PUBLIC_SITE_URL", "VERCEL_PROJECT_PRODUCTION_URL"]) vi.stubEnv(name, "")
  vi.stubEnv("VAULT_DATA_DIR", dir)
  vi.stubEnv("VERCEL_TOKEN", "vercel-token")
  vi.stubEnv("ADMIN_TOKEN", "owner-token")
  vercel = new FakeVercel()
  vi.stubGlobal("fetch", (input: string, init: RequestInit) => vercel.fetch(input, init))

  const { stored, linkHash } = await createVault("Alex Chen")
  vaultId = stored.vault.id
  const vault = { ...confirmDetails(loadAlexVault()), id: vaultId }
  await saveVault(vault, 1)
  const expiresAt = new Date(Date.now() + 86_400_000).toISOString()
  const record = checkedApplication(vault, { vaultId })
  await saveApplication({ ...record, check: { ...record.check, expiresAt } }, null)
  cookie = (await startSession(new Request("http://localhost/"), { vaultId, linkHash })).split(";")[0]
})
afterEach(async () => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  errors.mockClear()
  await fs.rm(dir, { recursive: true, force: true })
})

describe("the pages routes", () => {
  it("previews, publishes, shows, lists and removes a page", async () => {
    const seen = await (await preview(ask("POST", "/api/pages/preview", { applicationId: APP_A }))).json()
    expect(seen.html).toContain("http://localhost/report?page=")
    expect(seen.publicInfo).toMatchObject({ name: "Alex Chen", address: null, indexable: false })

    const answer = await publishSeen()
    expect(answer.status).toBe(202)
    expect(answer.headers.get("cache-control")).toBe("no-store")
    const { page } = (await answer.json()) as { page: PageView }
    expect(vercel.deployed()[0].html).toBe(seen.html)

    expect(await (await readPage(ask("GET", `/api/pages/${page.id}`), context(page.id))).json()).toMatchObject({ page: { status: "live" } })
    const all = await (await list(ask("GET", "/api/pages"))).json()
    expect(all).toMatchObject({ pages: [{ id: page.id, url: `https://${vercel.deployed()[0].project}.vercel.app` }] })
    for (const secret of [vaultId, "projectName", "dpl_"]) expect(JSON.stringify([page, all])).not.toContain(secret)

    expect(await (await removePage(ask("DELETE", `/api/pages/${page.id}`), context(page.id))).json()).toMatchObject({ page: { status: "removed" } })
    expect(vercel.sites.size).toBe(0)
  })

  it("answers 502 when a page could not be removed", async () => {
    const { page } = (await (await publishSeen()).json()) as { page: PageView }
    vercel.mode = "refuse_delete"
    const answer = await removePage(ask("DELETE", `/api/pages/${page.id}`), context(page.id))
    expect(answer.status).toBe(502)
    const text = await answer.text()
    expect(JSON.parse(text)).toMatchObject({ code: "remove_failed", page: { status: "remove_failed" } })
    expect(text + JSON.stringify(errors.mock.calls)).not.toContain(PROVIDER_SECRET)
  })

  it.each([
    ["a draft", { ...good, draft: {} }],
    ["html", { ...good, html: "<b>x</b>" }],
    ["text", { ...good, text: "x" }],
    ["a vault id", { ...good, vaultId: "vault-internal-id-0001" }],
    ["no confirmation", { ...good, confirmPublic: false }],
    ["no search engine choice", { ...good, indexable: undefined }],
    ["no sign of the preview", { ...good, buildId: undefined }],
    ["broken json", "{"],
    ["a huge body", { ...good, pad: "a".repeat(20_000) }],
  ])("refuses a publish body with %s", async (_name, body) => {
    const answer = await publish(ask("POST", "/api/pages", body))
    expect([400, 413]).toContain(answer.status)
    expect(vercel.calls).toEqual([])
  })

  it("needs a session, the access code when one is set, and the same site", async () => {
    const requests = (headers: Record<string, string>) => [
      list(ask("GET", "/api/pages", undefined, headers)), publish(ask("POST", "/api/pages", good, headers)), preview(ask("POST", "/api/pages/preview", { applicationId: APP_A }, headers)),
      readPage(ask("GET", "/api/pages/x", undefined, headers), context("x")), removePage(ask("DELETE", "/api/pages/x", undefined, headers), context("x")),
    ]
    const statuses = async (headers: Record<string, string>) => (await Promise.all(requests(headers))).map((answer) => answer.status)
    expect(await statuses({ cookie: "" })).toEqual([401, 401, 401, 401, 401])
    expect(await statuses({ origin: "https://evil.example" })).toEqual([403, 403, 403, 403, 403])
    vi.stubEnv("BETA_ACCESS_CODE", "code")
    expect(await statuses({})).toEqual([401, 401, 401, 401, 401])
    expect(vercel.calls).toEqual([])
  })

  it("does nothing when storage is down", async () => {
    await fs.rm(dir, { recursive: true, force: true })
    await fs.writeFile(dir, "not a folder")
    expect((await publish(ask("POST", "/api/pages", good))).status).toBe(503)
    expect((await report(ask("POST", "/api/report", { page: "x.vercel.app", reason: "other" }))).status).toBe(503)
    expect((await adminList(ask("GET", "/api/admin/pages", undefined, admin))).status).toBe(503)
    expect(vercel.calls).toEqual([])
  })
})

it("puts online only what the user looked at", async () => {
  const { buildId } = (await (await preview(ask("POST", "/api/pages/preview", { applicationId: APP_A }))).json()) as { buildId: string }
  const stored = await loadVault(vaultId)
  if (!stored) throw new Error("no vault")
  await saveVault({ ...stored.vault, person: { ...stored.vault.person, name: "Alexandra Chen" } }, stored.version)
  const answer = await publish(ask("POST", "/api/pages", { ...good, buildId }))
  expect([answer.status, vercel.deployed()]).toEqual([409, []])
})

describe("reports", () => {
  it("stores the page, the reason and the details, and nothing about the reporter", async () => {
    const { page } = (await (await publishSeen()).json()) as { page: PageView }
    const answer = await report(ask("POST", "/api/report", { page: page.id, reason: "impersonation", details: "This is me." }, { "user-agent": "Reporter/1.0" }))
    expect(await answer.json()).toEqual({ ok: true })
    const [id] = await getKV().members(keys.reports)
    const stored = JSON.parse((await getKV().get(keys.report(id))) ?? "")
    expect(stored).toEqual({ id, page: page.id, pageId: page.id, reason: "impersonation", details: "This is me.", createdAt: expect.any(String) })
    const shown = await (await adminReports(ask("GET", "/api/admin/reports", undefined, admin))).json()
    expect(shown).toEqual({ reports: [stored] })
  })

  it.each([
    { page: "https://example.com", reason: "other" },
    { page: "x.vercel.app", reason: "because" },
    { page: "x.vercel.app", reason: "other", details: "a".repeat(1001) },
    { page: "x.vercel.app", reason: "other", email: "me@example.com" },
    { page: "x.vercel.app", reason: "other", details: "a".repeat(20_000) },
  ])("refuses a report that is not in the right form", async (body) => {
    expect([400, 413]).toContain((await report(ask("POST", "/api/report", body))).status)
    expect(await getKV().members(keys.reports)).toEqual([])
  })

  it("limits how many one person can send", async () => {
    const statuses: number[] = []
    for (let count = 0; count < 7; count += 1) statuses.push((await report(ask("POST", "/api/report", { page: "x.vercel.app", reason: "other" }))).status)
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429, 429])
  })
})

describe("the owner's routes", () => {
  it("are closed without the right token, and stop answering after too many wrong ones", async () => {
    for (const headers of [{ authorization: "" }, { authorization: "Bearer wrong" }]) {
      expect((await adminList(ask("GET", "/api/admin/pages", undefined, headers))).status).toBe(401)
      expect((await adminChange(ask("POST", "/api/admin/pages", { action: "pause" }, headers))).status).toBe(401)
      expect((await adminReports(ask("GET", "/api/admin/reports", undefined, headers))).status).toBe(401)
    }
    for (let count = 0; count < 7; count += 1) await adminList(ask("GET", "/api/admin/pages", undefined, { authorization: `Bearer guess-${count}` }))
    expect((await adminList(ask("GET", "/api/admin/pages", undefined, admin))).status).toBe(429)
    vi.stubEnv("ADMIN_TOKEN", "")
    expect((await adminList(ask("GET", "/api/admin/pages", undefined, admin))).status).toBe(503)
  })

  it("pause and resume publishing, and take a page down", async () => {
    const act = (body: unknown) => adminChange(ask("POST", "/api/admin/pages", body, admin))
    expect(await (await act({ action: "pause" })).json()).toEqual({ publishing: { allowed: true, paused: true } })
    expect(await (await publish(ask("POST", "/api/pages", good))).json()).toMatchObject({ code: "publishing_off" })
    await act({ action: "resume" })
    const { page } = (await (await publishSeen()).json()) as { page: PageView }

    const all = await (await adminList(ask("GET", "/api/admin/pages", undefined, admin))).text()
    expect(JSON.parse(all)).toMatchObject({ pages: [{ id: page.id, stillOnline: false }] })
    expect(all).not.toContain(vaultId)

    expect(await (await act({ action: "take_down", page: page.id })).json()).toMatchObject({ page: { status: "taken_down" } })
    expect((await publish(ask("POST", "/api/pages", good))).status).toBe(403)
    expect((await act({ action: "delete_all" })).status).toBe(400)
  })

  it.each(["false", "off", "0", "tru"])("PUBLISHING_ENABLED=%s stops publishing", async (value) => {
    vi.stubEnv("PUBLISHING_ENABLED", value)
    const answer = await publish(ask("POST", "/api/pages", good))
    expect(answer.status).toBe(503)
    expect(await answer.json()).toMatchObject({ code: "publishing_off" })
    expect(vercel.calls).toEqual([])
  })
})
