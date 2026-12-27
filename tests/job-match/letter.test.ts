import { describe, expect, it } from "vitest"
import { quotesOnly } from "@/lib/job-match/analyzer"
import { fitLetter } from "@/lib/job-match/letter"
import type { FitReport } from "@/lib/job-match/report/store"

const report: FitReport = { roleTitle: "Platform Engineer", firstGap: "Kubernetes", projects: [{ id: "p1", name: "uniShare", covers: ["React"] }] }

describe("the letter of the quick fit check", () => {
  it("says only what the check found, and nothing about learning or experience", () => {
    const { text } = fitLetter(report, { addressGaps: true })
    expect(text).toContain("My public project uniShare shows React.")
    expect(text).toContain("My public projects do not show Kubernetes.")
    expect(text).not.toMatch(/learning|background|experience/i)
  })

  it("claims nothing when no project fits", () => {
    for (const projects of [[], [{ id: "p1", name: "uniShare", covers: [] }]]) {
      expect(fitLetter({ ...report, projects }, { addressGaps: false }).text).not.toMatch(/shows|uniShare/)
    }
  })
})

it("drops a requirement whose quote is not in the posting", () => {
  const requirement = { skillId: "react", label: "React", aliases: [], tier: "must" as const, confidence: 1 }
  const real = { ...requirement, quote: "You know   React." }
  expect(quotesOnly([real, { ...requirement, quote: "You have ten years of React." }], "Job\nYou know React.\n")).toEqual([real])
})
