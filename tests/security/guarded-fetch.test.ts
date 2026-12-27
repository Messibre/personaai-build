import { afterEach, describe, expect, it, vi } from "vitest"
import { onAccessRequired } from "@/lib/security/beta-code"
import { guardedFetch, rateLimitMessage } from "@/lib/security/guarded-fetch"

afterEach(() => vi.unstubAllGlobals())

describe("guardedFetch", () => {
  it("asks for the access code only when that is what is missing", async () => {
    const asked = vi.fn()
    const stop = onAccessRequired(asked)
    vi.stubGlobal("fetch", async () => Response.json({ code: "locked" }, { status: 401 }))
    await guardedFetch("/api/vault")
    expect(asked).not.toHaveBeenCalled()
    vi.stubGlobal("fetch", async () => Response.json({ code: "access_code" }, { status: 401 }))
    const response = await guardedFetch("/api/vault")
    expect(asked).toHaveBeenCalledTimes(1)
    // The caller can still read the answer.
    expect(await response.json()).toEqual({ code: "access_code" })
    stop()
  })

  it.each([["1", "1 second"], ["60", "60 seconds"], ["900", "15 minutes"], ["40000", "12 hours"]])("Retry-After %s reads as %s", (value, text) => {
    expect(rateLimitMessage(new Response(null, { status: 429, headers: { "Retry-After": value } }))).toContain(text)
  })
})
