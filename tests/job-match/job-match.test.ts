import { afterEach, describe, expect, it, vi } from "vitest"

const { safeFetchMock } = vi.hoisted(() => ({ safeFetchMock: vi.fn() }))
vi.mock("@/lib/security/safe-fetch", async (original) => ({ ...(await original<typeof import("@/lib/security/safe-fetch")>()), safeFetch: safeFetchMock }))

import { analyzeJob } from "@/lib/job-match/analyzer"
import { fetchJobPosting, validateJobUrl } from "@/lib/job-match/fetch-job"
import { checkRequirements } from "@/lib/job-match/matcher"
import type { ProfileEvidence } from "@/lib/job-match/types"
import { SafeFetchError } from "@/lib/security/safe-fetch"

const profile: ProfileEvidence = {
  login: "test-user",
  fetchedAt: new Date().toISOString(),
  projects: [{ id: "github:site", name: "site", url: "https://github.com/test/site", evidence: [] }],
  items: [{ skill: "react", source: "dependency", strength: 1, projectId: "github:site", projectName: "site", snippet: "package.json dependency: react" }],
}

afterEach(() => {
  safeFetchMock.mockReset()
})

describe("job match", () => {
  it("extracts requirements from a messy posting", async () => {
    const result = await analyzeJob("Senior Frontend Engineer\n\nRequirements:\n- Strong React and TypeScript experience.\n\nNice to have:\n- Kubernetes familiarity.\n\nBenefits and legal text")
    expect(result.roleType).toBe("frontend")
    expect(result.mustHaveRequirements.some((item) => item.skillId === "react")).toBe(true)
    expect(result.niceToHaveRequirements.some((item) => item.skillId === "kubernetes")).toBe(true)
  })

  it("never marks an unsupported required skill as covered", async () => {
    const analysis = await analyzeJob("Backend Engineer\nRequirements:\n- Kubernetes experience")
    const result = checkRequirements(profile, [], analysis)
    expect(result.checks[0]?.status).toBe("missing")
  })

  it("rejects private URLs", () => {
    expect(() => validateJobUrl("http://127.0.0.1/job")).toThrow(/valid|cannot/i)
    expect(() => validateJobUrl("http://localhost/job")).toThrow(/cannot/i)
    expect(() => validateJobUrl("ftp://example.com/job")).toThrow(/valid/i)
  })

  it("provides paste fallback on fetch failure", async () => {
    safeFetchMock.mockRejectedValue(new SafeFetchError("connect ECONNREFUSED 10.0.0.5", "network"))
    await expect(fetchJobPosting("https://jobs.example.com/posting")).rejects.toMatchObject({ code: "FETCH_BLOCKED", reason: "network", message: expect.stringMatching(/paste/i) })
  })

  it("asks users to paste for sites that block reading", async () => {
    await expect(fetchJobPosting("https://www.linkedin.com/jobs/view/1")).rejects.toThrow(/paste/i)
  })
})
