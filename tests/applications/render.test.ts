import { describe, expect, it } from "vitest"
import { renderApplication, renderPortfolio } from "@/lib/applications/render"
import { visibleText } from "../helpers/e2e"
import { loadAlexVault } from "../rewrite/helpers"
import { BUILT, sampleRecord, sampleVault } from "./helpers"

describe("renderApplication", () => {
  it("makes a page, a resume and a note with no holes in them", () => {
    const outputs = renderApplication(sampleRecord(), sampleVault())
    for (const text of [visibleText(outputs.portfolioHtml), visibleText(outputs.resumeHtml), outputs.resumeText, outputs.noteText]) {
      expect(text.trim().length).toBeGreaterThan(0)
      expect(text).not.toMatch(/\bundefined\b|\bnull\b|\bNaN\b/)
    }
    expect(outputs.noteText).toMatch(/^Hi Northwind Studio team,/)
    expect(outputs.noteWordCount).toBe(outputs.noteText.split(/\s+/).length)
    expect(renderPortfolio(sampleRecord(), sampleVault())).toBe(outputs.portfolioHtml)
  })

  it("shows nothing that is not confirmed, even when it was ticked", () => {
    // Older vaults: facts are confirmed, but nobody was ever asked about job titles, schools and tools.
    const vault = loadAlexVault()
    vault.projects[0].techs = ["Zebrafinch"]
    const outputs = renderApplication(sampleRecord(vault), vault)
    const everything = [outputs.portfolioHtml, outputs.resumeHtml, outputs.resumeText, outputs.noteText].map(visibleText).join("\n")
    for (const text of ["DesignOS", "LoomFlow", "Berkeley", "Zebrafinch", "Three.js", "Adopted by 45+"]) expect(everything).not.toContain(text)
    expect(outputs.resumeText).toContain(BUILT)
  })

  it("drops a sentence at once when the user leaves out the job it rests on, and brings it back", () => {
    const vault = sampleVault()
    const record = sampleRecord(vault)
    const without = { ...record, selection: { ...record.selection, experience: ["exp_designos"] } }
    expect(renderApplication(without, vault).noteText).toBe("")
    expect(renderApplication(record, vault).noteText).toContain("LoomFlow")
  })

  it("escapes what the user typed", () => {
    const vault = sampleVault()
    vault.projects[0].facts[0].text = "<img src=x onerror=alert(1)>"
    const record = sampleRecord(vault, {
      draft: { tagline: "", about: [], projects: [], note: [], resumeBullets: [{ text: "<script>alert(1)</script>", factIds: ["fact_cf-hard"] }] },
    })
    expect(renderApplication(record, vault).resumeHtml).not.toContain("<script>alert")
  })
})
