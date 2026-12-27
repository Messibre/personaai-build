import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { getLLMClient, resetLLMClient, MockClient } from "@/lib/llm"
import { MeteredClient } from "@/lib/llm/metered"
import { resetLocalLimits } from "@/lib/security/limits"

const ask = { prompt: "x", maxOutputTokens: 10 }
let calls: string[]
let reply: () => Response

beforeEach(() => {
  calls = []
  reply = () => Response.json({ candidates: [{ content: { parts: [{ text: "hello" }] } }] })
  resetLLMClient()
  resetLocalLimits()
  vi.stubEnv("LLM_PROVIDER", "gemini")
  vi.stubEnv("GEMINI_API_KEY_1", "test-key-not-real")
  vi.stubEnv("GEMINI_API_KEY_2", "")
  vi.stubEnv("GEMINI_API_KEY", "")
  vi.stubGlobal("fetch", async (url: string) => (calls.push(String(url)), reply()))
})
afterEach(() => {
  resetLLMClient()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe("getLLMClient", () => {
  it("stops calling Gemini once the cap for the day is reached", async () => {
    vi.stubEnv("MAX_DAILY_GEMINI_CALLS", "2")
    const client = getLLMClient()
    expect((await client.generate(ask)).ok).toBe(true)
    expect((await client.generate(ask)).ok).toBe(true)
    expect(await client.generate(ask)).toEqual({ ok: false, error: { kind: "daily_limit" } })
    expect(calls).toHaveLength(2)
  })

  it("counts each retry", async () => {
    vi.stubEnv("MAX_DAILY_GEMINI_CALLS", "2")
    reply = () => new Response("{}", { status: 503 })
    expect(await getLLMClient().generate(ask)).toEqual({ ok: false, error: { kind: "daily_limit" } })
    expect(calls).toHaveLength(2)
  })

  it("does not call Gemini in production when calls cannot be counted", async () => {
    vi.stubEnv("VERCEL_ENV", "production")
    expect(await getLLMClient().generate(ask)).toEqual({ ok: false, error: { kind: "limits_down" } })
    expect(calls).toHaveLength(0)
  })

  it("counts the mock model too, but not a server without keys", async () => {
    vi.stubEnv("MAX_DAILY_GEMINI_CALLS", "0")
    vi.stubEnv("GEMINI_API_KEY_1", "")
    expect(await getLLMClient().generate(ask)).toMatchObject({ error: { kind: "config" } })
    vi.stubEnv("LLM_PROVIDER", "mock")
    resetLLMClient()
    expect(await getLLMClient().generate(ask)).toEqual({ ok: false, error: { kind: "daily_limit" } })
  })
})

it("can meter the mock model in a test, and does not retry a timeout", async () => {
  let used = 0
  const inner = new MockClient({ responses: [{ ok: false, error: { kind: "timeout" } }] })
  const client = new MeteredClient(inner, { take: async () => (used++, { ok: true }) })
  expect(await client.generate(ask)).toEqual({ ok: false, error: { kind: "timeout" } })
  expect(used).toBe(1)
})
