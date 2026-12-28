import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DELETE as closeSession, POST as openSession } from "@/app/api/session/route"
import { GET as exportVault } from "@/app/api/vault/export/route"
import { PATCH as confirmLink, POST as newLink } from "@/app/api/vault/link/route"
import { POST as createVault, PUT as saveVault } from "@/app/api/vault/route"
import { getKV, keys, sha256 } from "@/lib/kv"
import { resetLocalLimits } from "@/lib/security/limits"
import { apiRequest, cookieOf, deleteVault, getVault, newVault, putVault, vaultWithContent } from "../helpers/vault-routes"
import { createFakeUpstash, FAKE_TOKEN, FAKE_URL, type FakeUpstash } from "./fake-upstash"
import { applicationRow, pageRow } from "./rows"
import { loadAlexVault } from "./helpers"

let fake: FakeUpstash | null
let logged: string[]
const open = (secret: unknown, headers?: Record<string, string>) => openSession(apiRequest("/api/session", "POST", { body: { secret }, headers }))
const link = (cookie: string, method: "POST" | "PATCH", body?: unknown) =>
  (method === "POST" ? newLink : confirmLink)(apiRequest("/api/vault/link", method, { cookie, body }))

beforeEach(() => {
  resetLocalLimits()
  logged = []
  for (const level of ["error", "warn", "log"] as const) vi.spyOn(console, level).mockImplementation((...args: unknown[]) => void logged.push(args.map(String).join(" ")))
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function useFiles() {
  fake = null
  vi.stubEnv("VAULT_DATA_DIR", fs.mkdtempSync(path.join(os.tmpdir(), "vault-routes-")))
}
function useUpstash() {
  fake = createFakeUpstash()
  vi.stubEnv("UPSTASH_REDIS_REST_URL", FAKE_URL)
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", FAKE_TOKEN)
  vi.stubGlobal("fetch", fake.fetchImpl)
}

async function putLegacy(vault = loadAlexVault()) {
  if (fake) {
    fake.strings.set(`vault:${vault.id}`, JSON.stringify(vault))
    fake.sets.set("vaults:index", new Set([vault.id]))
  } else {
    fs.writeFileSync(path.join(process.env.VAULT_DATA_DIR ?? "", `${vault.id}.json`), JSON.stringify(vault))
  }
  return vault
}

describe.each([["files", useFiles], ["Upstash", useUpstash]])("vault routes on %s", (_name, setUp) => {
  beforeEach(setUp)

  it("creates, reads and saves a vault", async () => {
    const created = await newVault("Alex Chen")
    expect(created.vault.person.name).toBe("Alex Chen")
    const read = await getVault(created.cookie)
    expect(read.headers.get("cache-control")).toBe("no-store")
    const body = await read.json()
    expect(body).toEqual({ vault: created.vault, version: 1, link: { createdAt: expect.any(String), legacy: false } })
    expect(JSON.stringify(body)).not.toContain(created.secret)

    const saved = await vaultWithContent(loadAlexVault())
    expect(saved.version).toBe(2)
    expect((await (await getVault(saved.cookie)).json()).vault.projects).toEqual(loadAlexVault().projects)
  })

  it("opens with the private link in another browser, and not with the vault id", async () => {
    const { secret, vault } = await newVault()
    const opened = await open(secret)
    expect(opened.status).toBe(200)
    expect(await opened.json()).toEqual({ vaultRef: vault.id, legacy: false })
    const cookie = opened.headers.get("set-cookie") ?? ""
    expect(cookie).toContain("HttpOnly")
    expect(cookie).toContain("SameSite=Strict")
    expect((await (await getVault(cookieOf(opened))).json()).vault.id).toBe(vault.id)
    expect((await open(vault.id)).status).toBe(404)
  })

  it("does not swap work that is open for other work without asking", async () => {
    const [mine, theirs] = [await newVault("Alex Chen"), await newVault("Someone Else")]
    const send = (secret: string, replace?: boolean) => openSession(apiRequest("/api/session", "POST", { cookie: mine.cookie, body: { secret, replace } }))
    const refused = await send(theirs.secret)
    expect([refused.status, refused.headers.get("set-cookie"), (await refused.json()).code]).toEqual([409, null, "other_work_open"])
    expect((await (await getVault(mine.cookie)).json()).vault.person.name).toBe("Alex Chen")

    expect((await send(mine.secret)).status).toBe(200)
    const agreed = await openSession(apiRequest("/api/session", "POST", { cookie: mine.cookie, body: { secret: theirs.secret, replace: true } }))
    expect(agreed.status).toBe(200)
    expect((await (await getVault(cookieOf(agreed))).json()).vault.person.name).toBe("Someone Else")
  })

  it("opens an old link once more, moves the vault, and says that the link is old", async () => {
    const old = await putLegacy()
    const opened = await open(old.id)
    expect(await opened.json()).toMatchObject({ legacy: true })
    const body = await (await getVault(cookieOf(opened))).json()
    expect(body.link.legacy).toBe(true)
    expect(body.vault).toEqual({ ...old, id: body.vault.id })
    expect(body.vault.id).not.toBe(old.id)
    if (fake) expect(fake.strings.has(`vault:${old.id}`)).toBe(false)
    else expect(fs.existsSync(path.join(process.env.VAULT_DATA_DIR ?? "", `${old.id}.json`))).toBe(false)
    expect((await open(old.id)).status).toBe(200)
  })

  it("answers 409 with the newer copy when another tab saved first", async () => {
    const { cookie, vault } = await newVault()
    const named = (name: string) => ({ ...vault, person: { ...vault.person, name } })
    expect((await putVault(cookie, named("First"), 1)).status).toBe(200)
    const late = await putVault(cookie, named("Second"), 1)
    expect(late.status).toBe(409)
    expect(await late.json()).toMatchObject({ code: "version_conflict", version: 2, vault: { person: { name: "First" } } })
  })

  it("replaces the link: the old one and other devices stop, this device goes on", async () => {
    const { secret, cookie } = await newVault()
    const other = cookieOf(await open(secret))
    const replaced = await link(cookie, "POST")
    const body = await replaced.json()
    expect(body.secret).not.toBe(secret)
    expect((await open(secret)).status).toBe(404)
    expect((await getVault(other)).status).toBe(401)
    expect((await getVault(cookie)).status).toBe(401)
    const current = cookieOf(replaced)
    expect((await getVault(current)).status).toBe(200)

    expect(await (await link(current, "PATCH", { secret })).json()).toMatchObject({ code: "wrong_link" })
    expect(await (await link(current, "PATCH", { secret: body.secret })).json()).toMatchObject({ link: { savedAt: expect.any(String) } })
  })

  it("deletes everything that belongs to the vault, and nothing of another vault", async () => {
    const { cookie, vault, secret } = await newVault()
    const other = await newVault("Priya Patel")
    const kv = getKV()
    const job = applicationRow(vault.id)
    await kv.set(keys.application(vault.id, job.id), JSON.stringify(job))
    await kv.addToSet(keys.applications(vault.id), job.id)
    await kv.set(keys.task(vault.id, job.id), "{}")

    const response = await deleteVault(cookie, false)
    expect(await response.json()).toEqual({ deleted: true, pages: [] })
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0")
    expect((await getVault(cookie)).status).toBe(401)
    expect((await open(secret)).status).toBe(404)
    for (const key of [keys.vault(vault.id), keys.application(vault.id, job.id), keys.task(vault.id, job.id), keys.link(sha256(secret)), keys.session(sha256(cookie.split("=")[1]))]) {
      expect(await kv.get(key)).toBeNull()
    }
    expect(await kv.members(keys.applications(vault.id))).toEqual([])
    expect(await kv.members(keys.sessions(vault.id))).toEqual([])
    expect(await kv.members(keys.vaultIndex)).toEqual([other.vault.id])
    expect((await getVault(other.cookie)).status).toBe(200)
  })

  it("lists the pages that stay public when a vault is deleted, and keeps their records", async () => {
    for (const removePages of [true, false]) {
      const { cookie, vault } = await newVault()
      const kv = getKV()
      const [live, gone] = [pageRow(vault.id, "live"), pageRow(vault.id, "removed")]
      for (const page of [live, gone]) {
        await kv.set(keys.page(page.id), JSON.stringify(page))
        await kv.addToSet(keys.pages(vault.id), page.id)
      }
      // The stand-in for the publishing code removes nothing, so both answers must say that the page is still there.
      expect(await (await deleteVault(cookie, removePages)).json()).toEqual({
        deleted: true,
        pages: [{ url: `https://${live.host}`, jobTitle: live.jobTitle, removed: false }],
      })
      expect(await kv.get(keys.page(live.id))).not.toBeNull()
    }
  })

  it("exports the vault, jobs and pages without a secret", async () => {
    const { cookie, vault, secret } = await vaultWithContent(loadAlexVault())
    const kv = getKV()
    const job = applicationRow(vault.id)
    const page = pageRow(vault.id, "live")
    await kv.set(keys.application(vault.id, job.id), JSON.stringify(job))
    await kv.addToSet(keys.applications(vault.id), job.id)
    await kv.set(keys.page(page.id), JSON.stringify(page))
    await kv.addToSet(keys.pages(vault.id), page.id)

    const response = await exportVault(apiRequest("/api/vault/export", "GET", { cookie }))
    expect(response.headers.get("content-disposition")).toContain("attachment")
    const text = await response.text()
    const body = JSON.parse(text)
    expect(body.vault).toEqual(vault)
    expect(body.applications).toMatchObject([{ id: job.id, postingText: job.postingText }])
    expect(body.pages).toMatchObject([{ url: `https://${page.host}`, status: "live" }])
    for (const hidden of [secret, sha256(secret), cookie.split("=")[1], page.projectName]) expect(text).not.toContain(hidden)
  })
})

describe("what the vault routes refuse", () => {
  beforeEach(useUpstash)

  it("gives every wrong secret the same answer", async () => {
    const answers = []
    for (const secret of ["short", "x".repeat(43), "../../etc/passwd", "", 5, null, "x".repeat(5_000)]) {
      const response = await open(secret)
      answers.push(`${response.status} ${await response.text()}`)
    }
    const broken = await openSession(apiRequest("/api/session", "POST", { body: "{not json" }))
    answers.push(`${broken.status} ${await broken.text()}`)
    expect(new Set(answers).size).toBe(1)
    expect(answers[0]).toMatch(/^404 .*bad_link/)
  })

  it("stops guessing after ten tries, even with the right link", async () => {
    const { secret } = await newVault()
    const from = { "x-forwarded-for": "203.0.113.50" }
    for (let index = 0; index < 10; index++) expect((await open(`wrong-secret-${index}`, from)).status).toBe(404)
    expect((await open(secret, from)).status).toBe(429)
    expect((await open(secret)).status).toBe(200)
  })

  it("needs the access code to create, but not to open or read", async () => {
    const { secret } = await newVault()
    vi.stubEnv("BETA_ACCESS_CODE", "letmein")
    expect((await createVault(apiRequest("/api/vault", "POST", { body: {} }))).status).toBe(401)
    expect((await createVault(apiRequest("/api/vault", "POST", { body: {}, headers: { "x-access-code": "letmein" } }))).status).toBe(201)
    const opened = await open(secret)
    expect((await getVault(cookieOf(opened))).status).toBe(200)
  })

  it("limits new vaults for one client and for the whole site", async () => {
    vi.stubEnv("MAX_DAILY_NEW_VAULTS", "2")
    const statuses = []
    for (let index = 0; index < 3; index++) statuses.push((await createVault(apiRequest("/api/vault", "POST", { body: {} }))).status)
    expect(statuses).toEqual([201, 201, 429])
  })

  it("marks a placeholder name as not confirmed", async () => {
    const response = await createVault(apiRequest("/api/vault", "POST", { body: {} }))
    expect((await response.json()).vault.person).toMatchObject({ nameConfirmed: false })
  })

  it("refuses a request from another site before it does anything", async () => {
    const { cookie, vault, secret } = await newVault()
    const evil = { origin: "https://evil.example", "sec-fetch-site": "cross-site" }
    expect((await putVault(cookie, vault, 1, evil)).status).toBe(403)
    expect((await open(secret, evil)).status).toBe(403)
    expect((await createVault(apiRequest("/api/vault", "POST", { body: {}, headers: evil }))).status).toBe(403)
    expect((await closeSession(apiRequest("/api/session", "DELETE", { cookie, headers: evil }))).status).toBe(403)
    expect((await (await getVault(cookie)).json()).version).toBe(1)
  })

  it("never saves into a vault that the session did not open", async () => {
    const mine = await newVault()
    const theirs = await newVault("Priya Patel")
    const response = await putVault(mine.cookie, { ...theirs.vault, person: { name: "Changed", links: [] } }, 1)
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: "other_vault" })
    expect((await (await getVault(theirs.cookie)).json()).vault.person.name).toBe("Priya Patel")
    expect((await getVault()).status).toBe(401)
  })

  it("refuses unknown fields, broken JSON and too many items, and changes nothing", async () => {
    const { cookie, vault } = await newVault()
    expect((await putVault(cookie, { ...vault, admin: true }, 1)).status).toBe(400)
    expect((await saveVault(apiRequest("/api/vault", "PUT", { cookie, body: "{not json" }))).status).toBe(400)
    const skills = Array.from({ length: 201 }, (_, index) => ({ name: `Skill ${index}`, source: "user", confirmed: true }))
    expect(await (await putVault(cookie, { ...vault, skills }, 1)).json()).toMatchObject({ code: "too_much", error: expect.stringContaining("200 skills") })
    expect((await (await getVault(cookie)).json()).version).toBe(1)
  })

  it("stops reading a body that is too large, whatever its length header says", async () => {
    const { cookie } = await newVault()
    let sent = 0
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 100_000
        controller.enqueue(new Uint8Array(100_000).fill(120))
      },
    })
    const init: RequestInit & { duplex: "half" } = { method: "PUT", headers: { cookie, "content-length": "10" }, body: endless, duplex: "half" }
    const response = await saveVault(new Request("http://localhost/api/vault", init))
    expect(response.status).toBe(413)
    expect(sent).toBeLessThan(2_000_000)
  })

  it("clears the cookie on this device only", async () => {
    const { cookie, secret } = await newVault()
    const other = cookieOf(await open(secret))
    const closed = await closeSession(apiRequest("/api/session", "DELETE", { cookie }))
    expect(closed.headers.get("set-cookie")).toContain("Max-Age=0")
    expect((await getVault(cookie)).status).toBe(401)
    expect((await getVault(other)).status).toBe(200)
  })

  it("says that storage is down, still clears the cookie, and never logs an id or a secret", async () => {
    const { cookie, vault, secret } = await newVault()
    const token = cookie.split("=")[1]
    vi.stubGlobal("fetch", async () => { throw new Error(`down ${vault.id} ${secret}`) })
    const answers = [await getVault(cookie), await putVault(cookie, vault, 1), await deleteVault(cookie, true), await open(secret)]
    expect(answers.map((response) => response.status)).toEqual([503, 503, 503, 503])
    const closed = await closeSession(apiRequest("/api/session", "DELETE", { cookie }))
    expect(closed.headers.get("set-cookie")).toContain("Max-Age=0")
    const everything = [...logged, ...(await Promise.all(answers.map((response) => response.text())))].join("\n")
    for (const hidden of [vault.id, secret, token, FAKE_TOKEN]) expect(everything).not.toContain(hidden)
  })

  it("does not work on Vercel without lasting storage", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "")
    vi.stubEnv("VERCEL", "1")
    expect((await createVault(apiRequest("/api/vault", "POST", { body: {} }))).status).toBe(503)
  })

  it("can delete a vault that cannot be read", async () => {
    const { cookie, vault } = await newVault()
    fake?.strings.set(keys.vault(vault.id), "{broken")
    const read = await getVault(cookie)
    expect(read.status).toBe(500)
    expect(await read.json()).toMatchObject({ code: "unreadable" })
    expect((await deleteVault(cookie, false)).status).toBe(200)
    expect(fake?.strings.has(keys.vault(vault.id))).toBe(false)
  })
})
