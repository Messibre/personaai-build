import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { AdminTable } from "@/components/admin/admin-table"
import { FitList } from "@/components/jobs/fit-list"
import { groupRemoved, NotShown, TakenOut } from "@/components/jobs/taken-out"
import { tabFromHash } from "@/components/jobs/job-tabs"
import { postingProblem } from "@/components/jobs/posting-step"
import { ResumeSheet } from "@/components/outputs/resume-sheet"
import { toApplicationView } from "@/lib/applications/view"
import { resumeModelOf } from "@/lib/client/jobs-reading"
import type { Removed } from "@/lib/schemas/tailor"
import { NOW, sampleRecord, sampleVault } from "../applications/helpers"

const lie: Removed = { section: "about", text: "I led fifty people.", reason: "ai_rejected" }
const swapped: Removed = { section: "note", text: "I built a fast canvas.", reason: "ai_rejected", replacedWith: "Built a canvas" }

describe("what was taken out", () => {
  it("shows what is gone openly, and keeps what went back to own words closed", () => {
    const markup = renderToStaticMarkup(createElement(TakenOut, { removed: [lie, swapped] }))
    const [open, closed] = markup.split("<details")
    expect(open).toContain(lie.text)
    expect(open).not.toContain(swapped.text)
    expect(closed).toContain("Built a canvas")
    expect(closed).toContain("Your own fact, shown instead")
    expect(markup).not.toContain("<details open")
  })

  it("counts one sentence once, however many places refused it", () => {
    expect(groupRemoved([lie, { ...lie, section: "note" }, swapped]).gone).toHaveLength(1)
    expect(renderToStaticMarkup(createElement(TakenOut, { removed: [] }))).toContain("Every sentence that was written passed the check")
  })

  it("says that a project is not shown, and does not strike that message through", () => {
    const text = "canvas-flow: no sentence could be backed by your confirmed facts."
    const markup = renderToStaticMarkup(createElement(TakenOut, { removed: [{ section: "project", text, reason: "unsupported" }] }))
    expect(markup).toContain("is not shown")
    expect(markup).not.toContain(text)
  })

  it("names what the job asks for and was not shown, required first", () => {
    const markup = renderToStaticMarkup(
      createElement(NotShown, {
        gaps: [
          { requirementId: "a", label: "Vercel", level: "nice", message: "" },
          { requirementId: "b", label: "Jest", level: "must", message: "" },
        ],
      }),
    )
    expect(markup.indexOf("Jest")).toBeLessThan(markup.indexOf("Vercel"))
  })
})

describe("small parts", () => {
  it("shows a fact under what fits, and says plainly when there is none", () => {
    const markup = renderToStaticMarkup(
      createElement(FitList, {
        lines: [
          { id: "1", label: "React", required: true, fact: { text: "Built it with React", source: "From GitHub, canvas" }, close: [] },
          { id: "2", label: "Jest", required: true, fact: null, close: ["JavaScript"] },
        ],
      }),
    )
    expect(markup).toContain("Built it with React")
    expect(markup).toContain("No fact for this")
  })

  it("opens the tab in the address, or the page", () => {
    expect(tabFromHash("#note")).toBe("note")
    expect(tabFromHash("#elsewhere")).toBe("page")
  })

  it("asks for the whole posting", () => {
    expect(postingProblem("Too short")).toBeTruthy()
    expect(postingProblem("We look for an engineer who knows React. ".repeat(20))).toBeNull()
  })

  it("prints the resume as text, with nothing that can run", () => {
    const vault = sampleVault()
    const model = resumeModelOf(toApplicationView(sampleRecord(vault), vault, NOW), vault)
    const markup = renderToStaticMarkup(createElement(ResumeSheet, { model: { ...model, name: "<script>x</script>" } }))
    expect(markup).not.toContain("<script")
    for (const role of model.experience) expect(markup).toContain(role.company)
  })

  it("keeps a table a table for a screen reader on a phone", () => {
    const markup = renderToStaticMarkup(createElement(AdminTable<{ id: string }>, { caption: "Pages", columns: [{ title: "Id", cell: (row) => row.id }], rows: [{ id: "p1" }], rowKey: (row) => row.id }))
    expect(markup).toContain('role="table"')
    expect(markup).toContain('role="columnheader"')
    expect(markup).toContain('role="cell"')
  })
})
