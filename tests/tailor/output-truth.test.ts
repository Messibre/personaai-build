import { describe, expect, it } from "vitest"
import { stampDraft } from "@/lib/applications/check-stamp"
import { toApplicationView } from "@/lib/applications/view"
import type { Vault } from "@/lib/schemas/vault"
import { outputVault } from "@/lib/tailor/output-vault"
import { confirmDetails } from "../helpers/e2e"
import { checkedApplication, START } from "../publish/helpers"
import { loadAlexVault } from "../vault/helpers"

describe("the resume and the note", () => {
  const vault = confirmDetails(loadAlexVault())

  it("do not carry an imported name that nobody confirmed", () => {
    const imported: Vault = { ...vault, person: { ...vault.person, name: "Imported Name", nameConfirmed: false } }
    const { outputs } = toApplicationView(checkedApplication(imported), imported, new Date(START))
    expect(outputs.resumeText).not.toContain("Imported Name")
    expect(outputs.noteText).not.toContain("Imported Name")
    expect(outputs.portfolioHtml).not.toContain("Imported Name")
  })

  it("lose a tagline that rests on a skill the user removed", () => {
    const before: Vault = { ...vault, skills: [...vault.skills, { name: "Kubernetes", source: "user", confirmed: true }] }
    const record = checkedApplication(before)
    const draft = { ...record.draft, tagline: "Kubernetes engineer" }
    const states = { ...record.check.states, tagline: "ai" as const }
    const saved = { ...record, draft, check: stampDraft({ draft, states, vault: outputVault(before, record.selection), vaultVersion: 1, now: new Date(START) }) }
    const view = toApplicationView(saved, vault, new Date(START))
    expect(view.outputs.resumeText).not.toContain("Kubernetes")
    expect(view.leftOut).toContain("tagline")
  })

  it("do not turn a missing end date into Present", () => {
    const { end: _end, ...school } = vault.education[0]
    const open: Vault = { ...vault, education: [{ ...school, start: "2013" }] }
    expect(toApplicationView(checkedApplication(open), open, new Date(START)).outputs.resumeText).not.toContain("Present")
    const { end: _left, ...role } = vault.experience[0]
    const job: Vault = { ...vault, experience: [{ ...role, start: "2013" }] }
    expect(toApplicationView(checkedApplication(job), job, new Date(START)).outputs.resumeText).toContain("From 2013")
  })
})
