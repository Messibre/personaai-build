import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { GET } from "@/app/api/admin/metrics/route"
import { getKV, keys } from "@/lib/kv"
import { resetLocalLimits } from "@/lib/security/limits"
import { createFakeUpstash, FAKE_TOKEN, FAKE_URL } from "../vault/fake-upstash"
import { applicationRow } from "../vault/rows"
import { HOUR, T0, app, vaultWith } from "./helpers"

const TOKEN = "correct-horse-battery-staple-token"
const SECRET_VAULT_ID = "secret-vault-id-0001"
const SECRET_EMAIL = "alex.private@example.com"
const POSTING_HASH = "a".repeat(64)

function request(headers: Record<string, string> = {}, query = ""): Request {
  return new Request(`http://localhost/api/admin/metrics${query}`, { headers })
}

async function saveVault(vault: ReturnType<typeof vaultWith>) {
  await getKV().set(keys.vault(vault.id), JSON.stringify({ version: 1, meta: { createdAt: vault.createdAt }, vault }))
  await getKV().addToSet(keys.vaultIndex, vault.id)
}

const authed = { authorization: `Bearer ${TOKEN}` }

beforeEach(async () => {
  resetLocalLimits()
  const fake = createFakeUpstash()
  vi.stubEnv("UPSTASH_REDIS_REST_URL", FAKE_URL)
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", FAKE_TOKEN)
  vi.stubGlobal("fetch", fake.fetchImpl)
  const vault = vaultWith(SECRET_VAULT_ID, [app("a", T0), app("b", T0 + 3 * HOUR, { feedback: { accurate: false, note: "too long" } })], "Alex Chen")
  await saveVault({ ...vault, person: { ...vault.person, email: SECRET_EMAIL } })
  vi.stubEnv("ADMIN_TOKEN", TOKEN)
  vi.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe("GET /api/admin/metrics", () => {
  it("returns 503 when ADMIN_TOKEN is not configured, even with a header", async () => {
    vi.stubEnv("ADMIN_TOKEN", "")
    expect((await GET(request(authed))).status).toBe(503)
  })

  it("returns 401 without an Authorization header", async () => {
    expect((await GET(request())).status).toBe(401)
  })

  it("returns 401 for a wrong token, a wrong scheme and a prefix of the token", async () => {
    expect((await GET(request({ authorization: "Bearer nope" }))).status).toBe(401)
    expect((await GET(request({ authorization: `Basic ${TOKEN}` }))).status).toBe(401)
    expect((await GET(request({ authorization: `Bearer ${TOKEN.slice(0, 10)}` }))).status).toBe(401)
    expect((await GET(request({ authorization: `Bearer ${TOKEN}x` }))).status).toBe(401)
  })

  it("does not accept the token as a query parameter", async () => {
    expect((await GET(request({}, `?token=${TOKEN}`))).status).toBe(401)
  })

  it("returns metrics for a valid token, uncached", async () => {
    const response = await GET(request(authed))
    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    const body = await response.json()
    expect(body).toMatchObject({ headline: "1 of 1", testedUsers: 1, returners: 1, feedbackCount: 1, accurateCount: 0, unreadableVaults: 0 })
    expect(body.perUser[0]).toMatchObject({ label: "Person 1", status: "returned", feedback: [{ accurate: false, note: "too long" }] })
  })

  it("never leaks names, vault ids, emails, facts or posting hashes", async () => {
    const factText = vaultWith(SECRET_VAULT_ID, []).projects[0]?.facts[0]?.text
    expect(factText).toBeTruthy()

    for (const query of ["", "?format=csv"]) {
      const text = await (await GET(request(authed, query))).text()
      expect(text).not.toContain(SECRET_VAULT_ID)
      expect(text).not.toContain("Alex")
      expect(text).not.toContain(SECRET_EMAIL)
      expect(text).not.toContain(POSTING_HASH)
      expect(text).not.toContain(factText as string)
      expect(text).not.toContain("vaultId")
    }
  })

  it("serves CSV with a download header", async () => {
    const response = await GET(request(authed, "?format=csv"))
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toContain("text/csv")
    expect(response.headers.get("content-disposition")).toContain("return-loop.csv")
    expect((await response.text()).split("\n")[0]).toContain("person,applications")
  })

  it("counts new applications together with the older ones", async () => {
    const vaultId = "vault-with-new-job"
    await saveVault(vaultWith(vaultId, [app("a", T0)], "Priya Patel"))
    const job = applicationRow(vaultId, { createdAt: new Date(T0 + 3 * HOUR).toISOString() })
    await getKV().set(keys.application(vaultId, job.id), JSON.stringify(job))
    await getKV().addToSet(keys.applications(vaultId), job.id)
    expect(await (await GET(request(authed))).json()).toMatchObject({ testedUsers: 2, returners: 2 })
  })

  it("counts vaults that were not moved yet, once", async () => {
    const old = vaultWith("old-vault-0001", [app("a", T0)], "Sam Rivera")
    await getKV().set(keys.legacyVault(old.id), JSON.stringify(old))
    await getKV().addToSet(keys.legacyIndex, old.id)
    await getKV().addToSet(keys.legacyIndex, "vault-without-a-row")
    expect(await (await GET(request(authed))).json()).toMatchObject({ testedUsers: 2, unreadableVaults: 0 })
  })

  it("counts a damaged vault as unreadable", async () => {
    await getKV().set(keys.vault("vault-damaged-1"), "{broken")
    await getKV().addToSet(keys.vaultIndex, "vault-damaged-1")
    expect(await (await GET(request(authed))).json()).toMatchObject({ testedUsers: 1, unreadableVaults: 1 })
  })

  it("stops guessing before it compares, so even the right token has to wait", async () => {
    const statuses = []
    for (let index = 0; index < 12; index++) statuses.push((await GET(request({ authorization: `Bearer wrong-${index}` }))).status)
    expect(statuses.slice(0, 10).every((status) => status === 401)).toBe(true)
    expect(statuses.at(-1)).toBe(429)
    expect((await GET(request(authed))).status).toBe(429)
  })

  it("returns a plain 503 when storage fails", async () => {
    vi.stubGlobal("fetch", async () => { throw new Error("boom") })
    const response = await GET(request(authed))
    expect(response.status).toBe(503)
    expect(await response.text()).not.toContain("boom")
  })
})
