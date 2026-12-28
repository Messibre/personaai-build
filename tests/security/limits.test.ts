import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { clientHash } from "@/lib/security/client-address"
import { isProduction, legacyEnabled, publishingAllowed } from "@/lib/security/deployment"
import { resetLocalLimits, takeDaily, takeLimit } from "@/lib/security/limits"
import { createFakeUpstash, FAKE_TOKEN, FAKE_URL } from "../vault/fake-upstash"

const request = (headers: Record<string, string> = {}) => new Request("http://localhost/x", { headers })
const limit = (extra: object = {}) => takeLimit({ name: "t", subject: "someone", max: 2, windowSeconds: 60, ...extra })

function useUpstash() {
  const fake = createFakeUpstash()
  vi.stubEnv("UPSTASH_REDIS_REST_URL", FAKE_URL)
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", FAKE_TOKEN)
  vi.stubGlobal("fetch", fake.fetchImpl)
  return fake
}
function useProduction() {
  vi.stubEnv("VERCEL", "1")
  vi.stubEnv("VERCEL_ENV", "production")
}
function breakStorage() {
  useUpstash()
  vi.stubGlobal("fetch", async () => { throw new Error("down") })
}

beforeEach(() => {
  resetLocalLimits()
  vi.spyOn(console, "error").mockImplementation(() => undefined)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe("takeLimit", () => {
  it("counts in shared storage, so a second server sees the same count", async () => {
    useUpstash()
    expect(await limit()).toEqual({ ok: true })
    resetLocalLimits() // nothing is kept in this server
    expect(await limit()).toEqual({ ok: true })
    expect(await limit()).toEqual({ ok: false, code: "too_many_requests", retryAfterSeconds: 60 })
    expect(await limit({ subject: "someone else" })).toEqual({ ok: true })
  })

  it("lets exactly max through when requests come together", async () => {
    useUpstash()
    const results = await Promise.all(Array.from({ length: 20 }, () => limit()))
    expect(results.filter((result) => result.ok)).toHaveLength(2)
  })

  it("stores neither the address nor the subject", async () => {
    const fake = useUpstash()
    await limit({ subject: clientHash(request({ "x-forwarded-for": "203.0.113.9" })) })
    await limit({ subject: "vault-id-123" })
    expect([...fake.strings.keys()].join()).not.toMatch(/203\.0\.113|vault-id-123/)
  })

  it("starts again after the window", async () => {
    vi.useFakeTimers()
    await limit({ max: 1 })
    expect((await limit({ max: 1 })).ok).toBe(false)
    vi.advanceTimersByTime(60_001)
    expect((await limit({ max: 1 })).ok).toBe(true)
  })

  it("strict limits stop when nobody can count; others count in this server", async () => {
    breakStorage()
    expect(await limit({ strict: true })).toMatchObject({ ok: false, code: "limits_down" })
    expect([await limit(), await limit(), await limit()].map((result) => result.ok)).toEqual([true, true, false])
  })

  it("production without shared storage is the same as storage that is down", async () => {
    useProduction()
    expect(await limit({ strict: true })).toMatchObject({ ok: false, code: "limits_down" })
    expect((await limit()).ok).toBe(true)
  })
})

describe("takeDaily", () => {
  it("has a cap for the whole site, from the environment, until midnight UTC", async () => {
    vi.useFakeTimers({ now: new Date("2026-01-01T23:00:00Z") })
    vi.stubEnv("MAX_DAILY_PUBLISHES", "2")
    expect([(await takeDaily("publish")).ok, (await takeDaily("publish")).ok]).toEqual([true, true])
    expect(await takeDaily("publish")).toEqual({ ok: false, code: "daily_limit", retryAfterSeconds: 3600 })
    vi.setSystemTime(new Date("2026-01-02T00:00:01Z"))
    expect((await takeDaily("publish")).ok).toBe(true)
  })

  it("one client reaches their own cap without using up the site's", async () => {
    vi.stubEnv("MAX_DAILY_PUBLISHES", "3")
    const by = (address: string) => takeDaily("publish", { request: request({ "x-forwarded-for": address }), max: 2 })
    const first = []
    for (let index = 0; index < 5; index++) first.push((await by("203.0.113.1")).ok)
    expect(first).toEqual([true, true, false, false, false])
    expect((await by("203.0.113.2")).ok).toBe(true)
    expect((await by("203.0.113.3")).ok).toBe(false)
  })

  it("0 stops the feature, and nonsense keeps the safe default", async () => {
    vi.stubEnv("MAX_DAILY_PUBLISHES", "0")
    expect((await takeDaily("publish")).ok).toBe(false)
    vi.stubEnv("MAX_DAILY_NEW_VAULTS", "unlimited")
    for (let index = 0; index < 200; index++) await takeDaily("new_vault")
    expect((await takeDaily("new_vault")).ok).toBe(false)
  })

  it("does nothing when storage is down", async () => {
    breakStorage()
    expect(await takeDaily("gemini")).toMatchObject({ ok: false, code: "limits_down" })
  })
})

describe("clientHash", () => {
  const same = (a: Record<string, string>, b: Record<string, string>) => clientHash(request(a)) === clientHash(request(b))

  it("on Vercel, ignores the header a caller can set", () => {
    vi.stubEnv("VERCEL", "1")
    expect(same({ "x-real-ip": "203.0.113.1", "x-forwarded-for": "1.1.1.1" }, { "x-real-ip": "203.0.113.1", "x-forwarded-for": "2.2.2.2" })).toBe(true)
    expect(same({ "x-real-ip": "203.0.113.1" }, { "x-real-ip": "203.0.113.2" })).toBe(false)
    expect(same({ "x-vercel-forwarded-for": "203.0.113.1" }, { "x-vercel-forwarded-for": "203.0.113.2" })).toBe(false)
  })

  it("elsewhere, uses one bucket for everybody unless a trusted header is named", () => {
    vi.stubEnv("TRUSTED_IP_HEADER", "")
    expect(same({ "x-forwarded-for": "203.0.113.1", "x-real-ip": "203.0.113.1" }, { "x-forwarded-for": "203.0.113.2" })).toBe(true)
    vi.stubEnv("TRUSTED_IP_HEADER", "x-forwarded-for")
    expect(same({ "x-forwarded-for": "203.0.113.1" }, { "x-forwarded-for": "203.0.113.2" })).toBe(false)
    // The proxy adds the last address. The first one came from the caller.
    expect(same({ "x-forwarded-for": "1.1.1.1, 203.0.113.1" }, { "x-forwarded-for": "2.2.2.2, 203.0.113.1" })).toBe(true)
    expect(same({ "x-forwarded-for": "made up" }, {})).toBe(true)
  })

  it("treats one IPv6 network as one client", () => {
    expect(same({ "x-forwarded-for": "2606:4700:1:2::1" }, { "x-forwarded-for": "2606:4700:1:2:ffff::9" })).toBe(true)
    expect(same({ "x-forwarded-for": "2606:4700:1:2::1" }, { "x-forwarded-for": "2606:4700:1:3::1" })).toBe(false)
  })

  it("changes every day", () => {
    vi.useFakeTimers({ now: new Date("2026-01-01T12:00:00Z") })
    const first = clientHash(request({ "x-forwarded-for": "203.0.113.1" }))
    vi.setSystemTime(new Date("2026-01-02T12:00:00Z"))
    expect(clientHash(request({ "x-forwarded-for": "203.0.113.1" }))).not.toBe(first)
  })
})

describe("what counts as production", () => {
  it("is Vercel, not a local production build", () => {
    expect(isProduction({ VERCEL_ENV: "production" })).toBe(true)
    expect(isProduction({ VERCEL: "1", NODE_ENV: "production" })).toBe(true)
    expect(isProduction({ NODE_ENV: "production" })).toBe(false)
    expect(isProduction({ VERCEL: "1", NODE_ENV: "development" })).toBe(false)
  })

  it("keeps the old generator and publishing off until they are switched on", () => {
    const production = { VERCEL_ENV: "production" }
    expect(legacyEnabled({})).toBe(true)
    expect(legacyEnabled(production)).toBe(false)
    expect(legacyEnabled({ ...production, ENABLE_LEGACY: "true" })).toBe(true)
    expect(publishingAllowed({})).toBe(true)
    expect(publishingAllowed(production)).toBe(false)
    expect(publishingAllowed({ ...production, PUBLISHING_ENABLED: "true" })).toBe(false)
    expect(publishingAllowed({ ...production, PUBLISHING_ENABLED: "true", OPEN_ACCESS: "true" })).toBe(false)
    expect(publishingAllowed({ ...production, BETA_ACCESS_CODE: "x" })).toBe(false)
    expect(publishingAllowed({ ...production, PUBLISHING_ENABLED: "true", BETA_ACCESS_CODE: "x" })).toBe(true)
  })
})
