import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const timingSafeEqualSpy = vi.hoisted(() => vi.fn())

vi.mock("node:crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:crypto")>()
  timingSafeEqualSpy.mockImplementation(actual.timingSafeEqual)
  return { ...actual, timingSafeEqual: timingSafeEqualSpy }
})

import { requireAdmin } from "@/lib/security/admin"
import { checkBetaGate } from "@/lib/security/beta-gate"
import { withGuards, withRateLimit } from "@/lib/security/guard"
import { resetLocalLimits } from "@/lib/security/limits"

function req(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/x", { method: "POST", headers })
}
const withCode = (code: string, address = "198.51.100.1") => req({ "x-access-code": code, "x-forwarded-for": address })

const ok = async () => Response.json({ ok: true })

beforeEach(() => {
  resetLocalLimits()
  vi.stubEnv("BETA_ACCESS_CODE", "")
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

describe("checkBetaGate", () => {
  it("is open on a local machine when no code is set", async () => {
    expect(await checkBetaGate(req())).toBeNull()
    expect(await checkBetaGate(withCode("anything"))).toBeNull()
  })

  it("is closed in production when no code is set, unless it was opened on purpose", async () => {
    vi.stubEnv("VERCEL_ENV", "production")
    const closed = await checkBetaGate(req())
    expect(closed?.status).toBe(503)
    expect(await closed?.json()).toMatchObject({ code: "access_not_set" })
    vi.stubEnv("OPEN_ACCESS", "true")
    expect(await checkBetaGate(req())).toBeNull()
  })

  it("OPEN_ACCESS does not switch off a code that is set", async () => {
    vi.stubEnv("OPEN_ACCESS", "true")
    vi.stubEnv("BETA_ACCESS_CODE", "s3cret")
    expect((await checkBetaGate(req()))?.status).toBe(401)
  })

  it("accepts the right code", async () => {
    vi.stubEnv("BETA_ACCESS_CODE", "s3cret")
    expect(await checkBetaGate(withCode("s3cret"))).toBeNull()
  })

  it("answers missing and wrong codes identically with 401", async () => {
    vi.stubEnv("BETA_ACCESS_CODE", "s3cret")
    const missing = await checkBetaGate(req())
    const wrong = await checkBetaGate(withCode("nope"))
    expect(missing?.status).toBe(401)
    expect(wrong?.status).toBe(401)
    const missingBody = await missing?.text()
    expect(missingBody).toBe(await wrong?.text())
    expect(missingBody).toContain('"code":"access_code"')
    expect(missingBody).not.toContain("s3cret")
  })

  it("compares with timingSafeEqual, including when lengths differ", async () => {
    vi.stubEnv("BETA_ACCESS_CODE", "s3cret")
    timingSafeEqualSpy.mockClear()
    expect((await checkBetaGate(withCode("x")))?.status).toBe(401)
    expect(timingSafeEqualSpy).toHaveBeenCalledTimes(1)
  })

  it("stops guessing after ten wrong codes, for that client only", async () => {
    vi.useFakeTimers()
    vi.stubEnv("BETA_ACCESS_CODE", "s3cret")
    for (let index = 0; index < 10; index++) expect((await checkBetaGate(withCode(`guess-${index}`)))?.status).toBe(401)
    expect((await checkBetaGate(withCode("s3cret")))?.status).toBe(429)
    expect(await checkBetaGate(withCode("s3cret", "198.51.100.2"))).toBeNull()
    vi.advanceTimersByTime(15 * 60_000 + 1)
    expect(await checkBetaGate(withCode("s3cret"))).toBeNull()
  })
})

describe("requireAdmin", () => {
  const bearer = (token: string, headers: Record<string, string> = {}) => req({ authorization: `Bearer ${token}`, ...headers })

  it("is closed without a token, and limits wrong tries", async () => {
    vi.stubEnv("ADMIN_TOKEN", "")
    expect((await requireAdmin(bearer("")))?.status).toBe(503)
    vi.stubEnv("ADMIN_TOKEN", "right")
    expect(await requireAdmin(bearer("right"))).toBeNull()
    for (let index = 0; index < 10; index++) expect((await requireAdmin(bearer("wrong")))?.status).toBe(401)
    // This client was right before, so somebody else's guesses from the same address do not lock it out.
    expect(await requireAdmin(bearer("right"))).toBeNull()

    const other = { "x-forwarded-for": "8.8.4.4" }
    for (let index = 0; index < 10; index++) expect((await requireAdmin(bearer("wrong", other)))?.status).toBe(401)
    expect((await requireAdmin(bearer("wrong", other)))?.status).toBe(429)
    expect((await requireAdmin(bearer("right", other)))?.status).toBe(429)
  })
})

describe("withGuards", () => {
  it("passes requests through under the limit and returns 429 with Retry-After over it", async () => {
    const guarded = withGuards(ok, { route: "t", max: 2, windowMs: 60_000 })
    expect((await guarded(req())).status).toBe(200)
    expect((await guarded(req())).status).toBe(200)

    const blocked = await guarded(req())
    expect(blocked.status).toBe(429)
    expect(Number(blocked.headers.get("Retry-After"))).toBeGreaterThan(0)
    expect(blocked.headers.get("cache-control")).toBe("no-store")
    expect(await blocked.json()).toMatchObject({ code: "too_many_requests" })
  })

  it("limits each client separately", async () => {
    const guarded = withGuards(ok, { route: "t", max: 1, windowMs: 60_000 })
    expect((await guarded(req({ "x-forwarded-for": "1.1.1.1" }))).status).toBe(200)
    expect((await guarded(req({ "x-forwarded-for": "2.2.2.2" }))).status).toBe(200)
    expect((await guarded(req({ "x-forwarded-for": "1.1.1.1" }))).status).toBe(429)
  })

  it("cannot be tricked with a new x-forwarded-for value on Vercel", async () => {
    vi.stubEnv("VERCEL", "1")
    const guarded = withRateLimit(ok, { route: "t", max: 1, windowMs: 60_000 })
    expect((await guarded(req({ "x-real-ip": "203.0.113.5", "x-forwarded-for": "1.1.1.1" }))).status).toBe(200)
    expect((await guarded(req({ "x-real-ip": "203.0.113.5", "x-forwarded-for": "2.2.2.2" }))).status).toBe(429)
  })

  it("recovers after the window", async () => {
    vi.useFakeTimers()
    const guarded = withGuards(ok, { route: "t", max: 1, windowMs: 1_000 })
    expect((await guarded(req())).status).toBe(200)
    expect((await guarded(req())).status).toBe(429)
    vi.advanceTimersByTime(1_001)
    expect((await guarded(req())).status).toBe(200)
  })

  it("checks the access code before the handler runs", async () => {
    vi.stubEnv("BETA_ACCESS_CODE", "s3cret")
    let runs = 0
    const guarded = withGuards(async () => (runs++, ok()), { route: "t", max: 5, windowMs: 60_000 })

    expect((await guarded(req())).status).toBe(401)
    expect(runs).toBe(0)
    expect((await guarded(withCode("s3cret"))).status).toBe(200)
    expect(runs).toBe(1)
  })

  it("does not spend rate-limit budget on refused (401) requests", async () => {
    vi.stubEnv("BETA_ACCESS_CODE", "s3cret")
    const guarded = withGuards(ok, { route: "t", max: 1, windowMs: 60_000 })
    await guarded(req())
    await guarded(req())
    expect((await guarded(withCode("s3cret"))).status).toBe(200)
  })

  it("does not run a paid route when the limits cannot be counted, but runs a free one", async () => {
    vi.stubEnv("VERCEL_ENV", "production")
    vi.stubEnv("BETA_ACCESS_CODE", "s3cret")
    let runs = 0
    const handler = async () => (runs++, ok())
    const paid = await withGuards(handler, { route: "p", max: 5, windowMs: 60_000, paid: true })(withCode("s3cret"))
    expect(paid.status).toBe(503)
    expect(await paid.json()).toMatchObject({ code: "limits_down" })
    expect(runs).toBe(0)
    expect((await withGuards(handler, { route: "f", max: 5, windowMs: 60_000 })(withCode("s3cret"))).status).toBe(200)
  })

  it("has a limit per client and day", async () => {
    vi.useFakeTimers({ now: new Date("2026-01-01T10:00:00Z") })
    const guarded = withGuards(ok, { route: "t", max: 1, windowMs: 1_000, daily: [{ name: "thing", max: 2 }] })
    const statuses = []
    for (let index = 0; index < 3; index++) {
      statuses.push((await guarded(req())).status)
      vi.advanceTimersByTime(1_001)
    }
    expect(statuses).toEqual([200, 200, 429])
  })

  it("passes route params on", async () => {
    const guarded = withGuards(async (_request: Request, context: { id: string }) => Response.json(context), { route: "t", max: 5, windowMs: 60_000 })
    expect(await (await guarded(req(), { id: "a" })).json()).toEqual({ id: "a" })
  })
})
