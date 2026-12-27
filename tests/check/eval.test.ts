import path from "node:path"
import { describe, expect, it } from "vitest"
import { formatReport, loadCases, runEval } from "@/evals/truth/run"
import { checkDraft } from "@/lib/check/check-draft"

const DEV = path.resolve("evals/truth/dev.json")
/** Another set can be run through the same code: TRUTH_EVAL_FILE=/path/to/set.json pnpm vitest run tests/check/eval.test.ts */
const OTHER = process.env.TRUTH_EVAL_FILE

describe("truth eval, with an AI that approves everything", () => {
  it("has at least 60 true and 60 false sentences", () => {
    const cases = loadCases(DEV)
    expect(cases.filter((item) => item.label).length).toBeGreaterThanOrEqual(60)
    expect(cases.filter((item) => !item.label).length).toBeGreaterThanOrEqual(60)
  })

  it("stays inside the limits reached on the dev set", async () => {
    const report = await runEval(loadCases(DEV), checkDraft)
    console.info(`[truth eval] dev\n${formatReport(report, true)}`)
    expect(report.falseAccepts.map((item) => item.sentence)).toEqual([])
    // Each of these is shown as the user's own exact words instead, so the cost is style, not truth.
    expect(report.falseRejects.length).toBeLessThanOrEqual(172)
  })

  // Sets written by somebody who did not write the rules. Each was a fair score once; now they guard what was reached.
  it.each(["heldout-1.json", "heldout-2.json", "heldout-3.json"])("keeps no false sentence of %s", async (file) => {
    const report = await runEval(loadCases(path.resolve("evals/truth", file)), checkDraft)
    console.info(`[truth eval] ${file}\n${formatReport(report, false)}`)
    expect(report.falseAccepts.map((item) => item.sentence)).toEqual([])
  })

  if (OTHER) {
    it("reports another set", async () => {
      const report = await runEval(loadCases(path.resolve(OTHER)), checkDraft)
      console.info(`[truth eval] ${OTHER}\n${formatReport(report, true)}`)
      expect(report.trueCount + report.falseCount).toBeGreaterThan(0)
    })
  }
})
