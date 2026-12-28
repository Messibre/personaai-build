import { describe, expect, it } from "vitest"
import { blockedReason, CHECK_VALID_MS, draftHash, stampDraft } from "@/lib/applications/check-stamp"
import { renderApplication } from "@/lib/applications/render"
import { applicationRecordSchema, type ApplicationRecord } from "@/lib/schemas/application"
import type { Fact, Vault } from "@/lib/schemas/vault"
import { outputVault } from "@/lib/tailor/output-vault"
import { visibleText } from "../helpers/e2e"
import { BUILT, NOW, sampleDraft, sampleRecord, sampleVault } from "./helpers"

function changeFact(vault: Vault, id: string, change: (fact: Fact) => Fact[]): Vault {
  const facts = (items: Fact[]) => items.flatMap((fact) => (fact.id === id ? change(fact) : [fact]))
  return {
    ...vault,
    projects: vault.projects.map((item) => ({ ...item, facts: facts(item.facts) })),
    experience: vault.experience.map((item) => ({ ...item, facts: facts(item.facts) })),
  }
}

/** Without a tagline, which rests on every fact, a test shows what one sentence does on its own. */
function withoutTagline(vault = sampleVault()): ApplicationRecord {
  return sampleRecord(vault, { draft: { ...sampleDraft(), tagline: "" } })
}

describe("draftHash", () => {
  it("does not depend on key order, and changes with any text, fact id or order of sentences", () => {
    const draft = sampleDraft()
    const { note, resumeBullets, projects, about, tagline } = draft
    expect(draftHash({ note, resumeBullets, projects, about, tagline })).toBe(draftHash(draft))
    const others = [
      { ...draft, tagline: `${draft.tagline}.` },
      { ...draft, note: [{ ...note[0], factIds: [] }] },
      { ...draft, about: note, note: about },
      { ...draft, projects: [{ ...projects[0], sentences: [...projects[0].sentences].reverse() }] },
    ]
    for (const other of others) expect(draftHash(other)).not.toBe(draftHash(draft))
  })
})

describe("stampDraft", () => {
  it("fits the stored record, and lasts seven days", () => {
    const record = sampleRecord()
    expect(applicationRecordSchema.parse(record)).toEqual(record)
    expect(blockedReason(record, sampleVault(), NOW)).toBeNull()
    expect(blockedReason(record, sampleVault(), new Date(NOW.getTime() + CHECK_VALID_MS - 1))).toBeNull()
    expect(blockedReason(record, sampleVault(), new Date(NOW.getTime() + CHECK_VALID_MS))).toBe("check_expired")
  })

  it("reads a missing state as not checked", () => {
    const draft = sampleDraft()
    const vault = sampleVault()
    const record = sampleRecord(vault)
    const check = stampDraft({ draft, states: {}, vault: outputVault(vault, record.selection), vaultVersion: 1, now: NOW })
    expect(new Set(Object.values(check.states))).toEqual(new Set(["not_checked"]))
    expect(blockedReason({ ...record, check }, vault, NOW)).toBe("not_checked")
  })
})

describe("an imported name", () => {
  it("blocks publishing until the user confirmed it", () => {
    const vault = sampleVault()
    const imported = { ...vault, person: { ...vault.person, nameConfirmed: false } }
    expect(blockedReason(sampleRecord(imported), imported, NOW)).toBe("name_not_confirmed")
    const confirmed = { ...vault, person: { ...vault.person, nameConfirmed: true } }
    expect(blockedReason(sampleRecord(confirmed), confirmed, NOW)).toBeNull()
  })
})

describe("attacks on a stored draft", () => {
  const vault = sampleVault()
  const good = sampleRecord(vault)
  const note = good.draft.note[0]

  it("refuses a changed sentence, an extra sentence and a removed one", () => {
    const drafts = [
      { ...good.draft, note: [{ ...note, text: "I led a team of 50 at a bank." }] },
      { ...good.draft, note: [note, { text: "I led a team of 50 at a bank.", factIds: note.factIds }] },
      { ...good.draft, note: [] },
      { ...good.draft, note: [{ ...note, factIds: ["fact_cf-built"] }] },
      { ...good.draft, tagline: "CEO of a bank" },
    ]
    for (const draft of drafts) expect(blockedReason({ ...good, draft }, vault, NOW)).toBe("not_checked")
  })

  it("refuses them even when the hash was made to fit", () => {
    const resealed = (draft: ApplicationRecord["draft"], states = good.check.states) => ({
      ...good,
      draft,
      check: { ...good.check, draftHash: draftHash(draft), states },
    })
    const extra = { ...good.draft, note: [note, note] }
    expect(blockedReason(resealed(extra), vault, NOW)).toBe("not_checked")
    // The same project twice: both sentences would answer to the path "projects.<id>.0".
    const twice = { ...good.draft, projects: [...good.draft.projects, { projectId: good.draft.projects[0].projectId, sentences: [note] }] }
    expect(blockedReason(resealed(twice), vault, NOW)).toBe("not_checked")
    const uncited = { ...good.draft, note: [{ ...note, factIds: [] }] }
    expect(blockedReason(resealed(uncited), vault, NOW)).toBe("facts_changed")
    const unknown = { ...good.draft, note: [{ ...note, factIds: ["constructor"] }] }
    expect(blockedReason(resealed(unknown), vault, NOW)).toBe("facts_changed")
  })

  it("refuses a missing state, a state for text that is not there, and not_checked", () => {
    const { "note.0": state, ...rest } = good.check.states
    for (const states of [rest, { ...good.check.states, "note.9": state }, { ...rest, "note.9": state }, { ...rest, "note.0": "not_checked" as const }]) {
      expect(blockedReason({ ...good, check: { ...good.check, states } }, vault, NOW)).toBe("not_checked")
    }
  })
})

describe("facts that changed after the check", () => {
  const changes: Array<[string, (vault: Vault) => Vault]> = [
    ["deleted", (vault) => changeFact(vault, "fact_lf-outcome", () => [])],
    ["no longer confirmed", (vault) => changeFact(vault, "fact_lf-outcome", (fact) => [{ ...fact, confirmed: false }])],
    ["edited", (vault) => changeFact(vault, "fact_lf-outcome", (fact) => [{ ...fact, text: "Reduced Time to Interactive from 4.2s to 3.9s" }])],
    ["removed with its whole job", (vault) => ({ ...vault, experience: vault.experience.filter((item) => item.id !== "exp_loomflow") })],
    ["under a job title that is no longer confirmed", (vault) => ({ ...vault, experience: vault.experience.map((item) => ({ ...item, confirmed: item.id !== "exp_loomflow" })) })],
  ]

  it.each(changes)("blocks publishing and leaves the outputs: %s", (_name, change) => {
    const record = withoutTagline()
    const vault = change(sampleVault())
    expect(blockedReason(record, vault, NOW)).toBe("facts_changed")

    const outputs = renderApplication(record, vault)
    expect(outputs.noteText).toBe("")
    for (const html of [outputs.portfolioHtml, outputs.resumeHtml]) expect(visibleText(html)).not.toContain("4.2s to 1.1s")
    // Other text is still there.
    expect(outputs.resumeText).toContain(BUILT)
  })

  it("blocks when a job title or a project is renamed", () => {
    const record = withoutTagline()
    const vault = sampleVault()
    const retitled = { ...vault, experience: vault.experience.map((item) => ({ ...item, title: `Head of ${item.title}` })) }
    const renamed = { ...vault, projects: vault.projects.map((item) => ({ ...item, name: `${item.name}-2` })) }
    expect(blockedReason(record, retitled, NOW)).toBe("facts_changed")
    expect(blockedReason(record, renamed, NOW)).toBe("facts_changed")
  })

  it("does not block when a fact nobody cites changes, or a new one is added", () => {
    const record = withoutTagline()
    const other = changeFact(sampleVault(), "fact_apex-tech", (fact) => [{ ...fact, text: "Something else" }, { ...fact, id: "fact_new", text: "A new fact" }])
    expect(blockedReason(record, other, NOW)).toBeNull()
  })

  it("treats a tagline as resting on every fact, because it cites none", () => {
    const record = sampleRecord()
    const vault = changeFact(sampleVault(), "fact_apex-tech", () => [])
    expect(blockedReason(record, vault, NOW)).toBe("facts_changed")
    expect(renderApplication(record, vault).resumeText).not.toContain(record.draft.tagline)
  })

  it("notices a change when two facts share one id", () => {
    const vault = sampleVault()
    const doubled = changeFact(vault, "fact_lf-outcome", (fact) => [fact, { ...fact, text: "A second fact with the same id" }])
    const record = withoutTagline(doubled)
    expect(blockedReason(record, doubled, NOW)).toBeNull()
    expect(blockedReason(record, vault, NOW)).toBe("facts_changed")
  })
})
