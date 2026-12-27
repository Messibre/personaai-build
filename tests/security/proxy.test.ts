import { unstable_doesMiddlewareMatch as doesProxyMatch } from "next/experimental/testing/server"
import { NextRequest } from "next/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import nextConfig, { SECURITY_HEADERS } from "@/next.config.mjs"
import { config, proxy } from "@/proxy"

const OLD_ID = "0123456789abcdef0123456789abcdef"
const visit = (path: string, headers: Record<string, string> = {}) => proxy(new NextRequest(`https://site.example${path}`, { headers }))
const policyOf = (response: Response) => response.headers.get("content-security-policy") ?? ""
const nonceOf = (response: Response) => policyOf(response).match(/'nonce-([^']+)'/)?.[1]

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe("old links with an id in the address", () => {
  it.each([
    [`/vault?id=${OLD_ID}`, `/open?next=/vault#k=${OLD_ID}`],
    [`/tailor?id=${OLD_ID}`, `/open?next=/jobs/new#k=${OLD_ID}`],
    [`/vault/?id=${OLD_ID}&utm=x&next=https://evil.example`, `/open?next=/vault#k=${OLD_ID}`],
    ["/vault?id=../../etc/passwd", "/open?next=/vault"],
    ["/vault?id=", "/open?next=/vault"],
    ["/vault?id=%23%0d%0aSet-Cookie:x", "/open?next=/vault"],
    ["/tailor", "/jobs/new"],
  ])("%s goes to %s", (from, to) => {
    const spies = (["log", "warn", "error", "info"] as const).map((level) => vi.spyOn(console, level))
    const response = visit(from)
    expect(response.status).toBe(307)
    expect(response.headers.get("location")).toBe(`https://site.example${to}`)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(response.headers.get("referrer-policy")).toBe("no-referrer")
    for (const spy of spies) expect(spy).not.toHaveBeenCalled()
  })

  it("leaves other pages and other parameters alone", () => {
    expect(visit("/vault?tab=facts").status).toBe(200)
    expect(visit(`/report?id=${OLD_ID}`).status).toBe(200)
  })
})

describe("script policy", () => {
  it("uses a new nonce for every request and passes it to Next.js", () => {
    const [first, second] = [visit("/"), visit("/")]
    expect(nonceOf(first)).toMatch(/^[A-Za-z0-9+/]{22}==$/)
    expect(nonceOf(first)).not.toBe(nonceOf(second))
    expect(first.headers.get("x-middleware-request-x-nonce")).toBe(nonceOf(first))
    expect(first.headers.get("x-middleware-request-content-security-policy")).toBe(policyOf(first))
  })

  it("does not take a nonce or a policy from the visitor", () => {
    const response = visit("/", { "x-nonce": "mine", "content-security-policy": "script-src 'nonce-mine'" })
    expect(response.headers.get("x-middleware-request-x-nonce")).toBe(nonceOf(response))
    expect(response.headers.get("x-middleware-request-content-security-policy")).not.toContain("mine")
  })

  it("allows no inline script without the nonce, no frames around us and no other base", () => {
    vi.stubEnv("NODE_ENV", "production")
    const policy = policyOf(visit("/vault"))
    const script = policy.split("; ").find((part) => part.startsWith("script-src"))
    expect(script).toMatch(/^script-src 'nonce-[^']+' 'strict-dynamic'$/)
    for (const rule of ["object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'", "connect-src 'self'"]) {
      expect(policy.split("; ")).toContain(rule)
    }
  })
})

describe("caching, search engines and referrer", () => {
  it.each(["/vault", "/vault/review", "/jobs/abc", "/pages", "/settings", "/open", "/start", "/admin", "/legacy", "/a-page-nobody-listed", "/api/vault", "/api/job-match"])("%s is private", (path) => {
    const { headers } = visit(path)
    expect(headers.get("cache-control")).toBe("no-store")
    expect(headers.get("x-robots-tag")).toContain("noindex")
    expect(headers.get("referrer-policy")).toBe("no-referrer")
  })

  it.each(["/", "/job-match", "/privacy", "/help"])("%s is public", (path) => {
    const { headers } = visit(path)
    expect(headers.get("x-robots-tag")).toBeNull()
    expect(headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin")
  })

  it("runs for pages and routes, not for built files", () => {
    const runs = (url: string) => doesProxyMatch({ config, nextConfig, url })
    for (const path of ["/", "/vault", "/api/vault", "/open", "/jobs/new"]) expect(runs(path), path).toBe(true)
    for (const path of ["/_next/static/chunks/a.js", "/icon.svg", "/apple-icon.png"]) expect(runs(path), path).toBe(false)
  })
})

it("sends the fixed security headers and does not name the framework", async () => {
  expect(nextConfig.poweredByHeader).toBe(false)
  const [rule] = (await nextConfig.headers?.()) ?? []
  expect(rule).toEqual({ source: "/:path*", headers: SECURITY_HEADERS })
  expect(SECURITY_HEADERS.map((header) => header.key)).toEqual(
    expect.arrayContaining(["Strict-Transport-Security", "X-Content-Type-Options", "X-Frame-Options", "Permissions-Policy"]),
  )
})
