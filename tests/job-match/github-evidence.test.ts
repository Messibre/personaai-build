import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { safeFetchMock } = vi.hoisted(() => ({ safeFetchMock: vi.fn() }))
vi.mock("@/lib/security/safe-fetch", async (original) => ({ ...(await original<typeof import("@/lib/security/safe-fetch")>()), safeFetch: safeFetchMock }))

import { fetchProfileEvidence } from "@/lib/job-match/github-evidence"

const restRepos = [
  { name: "uniShare", description: "Campus sharing app built with Next.js and TypeScript", html_url: "https://github.com/u/uniShare", pushed_at: new Date().toISOString(), stargazers_count: 3, archived: false, fork: false, language: "TypeScript", topics: ["nextjs"] },
  { name: "forked-lib", description: "A fork", html_url: "https://github.com/u/forked-lib", pushed_at: new Date().toISOString(), stargazers_count: 0, archived: false, fork: true, language: "Go", topics: [] },
  { name: "old-thing", description: "Old", html_url: "https://github.com/u/old-thing", pushed_at: new Date().toISOString(), stargazers_count: 0, archived: true, fork: false, language: "Python", topics: [] },
]

function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" }, ...init })
}

describe("fetchProfileEvidence", () => {
  const fetchMock = vi.fn()
  let counter = 0
  const nextLogin = () => `user-${(counter += 1)}`

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock)
    vi.stubEnv("GITHUB_TOKEN", "")
    fetchMock.mockReset()
    safeFetchMock.mockReset()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it("reads the public REST listing when no token is configured", async () => {
    safeFetchMock.mockResolvedValue(jsonResponse(restRepos))
    const evidence = await fetchProfileEvidence(nextLogin())

    expect(safeFetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = safeFetchMock.mock.calls[0]
    expect(String(url)).toContain("https://api.github.com/users/")
    expect(String(url)).toContain("/repos")
    expect(init.headers.Authorization).toBeUndefined()
    expect(evidence.projects.map((project) => project.name)).toEqual(["uniShare"])
    expect(evidence.items.some((item) => item.skill === "typescript")).toBe(true)
  })

  it("uses authenticated GraphQL when a token is configured", async () => {
    vi.stubEnv("GITHUB_TOKEN", "test-token")
    fetchMock.mockResolvedValue(jsonResponse({ data: { user: { repositories: { nodes: [] } } } }))
    await fetchProfileEvidence(nextLogin())

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("https://api.github.com/graphql")
    expect(init.headers.Authorization).toBe("bearer test-token")
  })

  it("tells a rate limit, a missing user and a problem on our side apart", async () => {
    safeFetchMock.mockResolvedValueOnce(new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0" } }))
    await expect(fetchProfileEvidence(nextLogin())).rejects.toMatchObject({ code: "GITHUB_ERROR", reason: "rate_limit", message: expect.stringMatching(/rate limit/i) })
    safeFetchMock.mockResolvedValueOnce(new Response("{}", { status: 404 }))
    await expect(fetchProfileEvidence(nextLogin())).rejects.toMatchObject({ reason: "not_found", message: expect.stringMatching(/not found/i) })
    safeFetchMock.mockResolvedValueOnce(new Response("{}", { status: 403 }))
    await expect(fetchProfileEvidence(nextLogin())).rejects.toMatchObject({ reason: "status_403" })
  })

  it("never shows how the server is set up, or what GitHub wrote", async () => {
    vi.stubEnv("GITHUB_TOKEN", "bad")
    for (const answer of [new Response("{}", { status: 401 }), jsonResponse({ errors: [{ type: "FORBIDDEN", message: "token ghp_x is bad" }] }), new Response("<html>")]) {
      fetchMock.mockResolvedValueOnce(answer)
      const error: unknown = await fetchProfileEvidence(nextLogin()).catch((reason: unknown) => reason)
      expect(error).toMatchObject({ code: "GITHUB_ERROR", message: "We cannot read GitHub right now. Please try again later." })
    }
  })

  it("keeps at most 200 profiles in memory", async () => {
    safeFetchMock.mockImplementation(async () => jsonResponse([]))
    const first = nextLogin()
    await fetchProfileEvidence(first)
    await fetchProfileEvidence(first)
    expect(safeFetchMock).toHaveBeenCalledTimes(1)
    for (let index = 0; index < 200; index++) await fetchProfileEvidence(nextLogin())
    await fetchProfileEvidence(first)
    expect(safeFetchMock).toHaveBeenCalledTimes(202)
  })
})
