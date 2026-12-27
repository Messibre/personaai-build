import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { POST as report } from "@/app/api/report/route"
import { MemoryKV } from "@/lib/kv"
import { checkBetaGate } from "@/lib/security/beta-gate"
import { resetLocalLimits } from "@/lib/security/limits"
import { startSession } from "@/lib/session/session"

/* Found by an outside review. */

beforeEach(resetLocalLimits)
afterEach(() => vi.unstubAllEnvs())

it("one visitor gets ten tries at the access code, also when they arrive together", async () => {
  vi.stubEnv("BETA_ACCESS_CODE", "right-code")
  const answers = await Promise.all(
    Array.from({ length: 50 }, (_, index) => checkBetaGate(new Request("https://app.example/api/vault", { method: "POST", headers: { "x-access-code": `wrong-${index}`, "x-forwarded-for": "9.9.9.9" } }))),
  )
  expect(answers.filter((answer) => answer?.status === 401).length).toBeLessThanOrEqual(10)
})

it("another website cannot send reports through its visitors", async () => {
  const answer = await report(
    new Request("https://app.example/api/report", {
      method: "POST",
      headers: { "content-type": "text/plain", origin: "https://evil.example", "sec-fetch-site": "cross-site", host: "app.example" },
      body: JSON.stringify({ page: "a".repeat(24), reason: "other" }),
    }),
  )
  expect(answer.status).toBe(403)
})

it("the cookie in production is Secure even when the server sees its own local address", async () => {
  vi.stubEnv("NODE_ENV", "production")
  vi.stubEnv("VERCEL_ENV", "production")
  // What `next start` puts in request.url, whatever Host the visitor used.
  const cookie = await startSession(new Request("http://localhost:4401/api/session", { headers: { host: "app.example" } }), { vaultId: "vault-0001", linkHash: "x" }, new MemoryKV())
  expect(cookie).toContain("Secure")
})
