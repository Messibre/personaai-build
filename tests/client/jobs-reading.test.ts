import { describe, expect, it, vi } from "vitest"
import { toApplicationView } from "@/lib/applications/view"
import { fitLines, listWords, matchesOfProject } from "@/lib/client/jobs-fit"
import { addFact } from "@/lib/client/jobs-desk"
import { allSentences, factOwners, findSentence, likelyOwner, readingOf, resumeModelOf } from "@/lib/client/jobs-reading"
import type { VaultSession } from "@/lib/client/vault-session"
import { detectGaps } from "@/lib/job/gaps"
import { buildResumeHtml, buildResumePlainText } from "@/lib/outputs/resume"
import type { Vault } from "@/lib/schemas/vault"
import { NOW, sampleRecord, sampleVault } from "../applications/helpers"
import { uxJob } from "../rewrite/helpers"

const vault = sampleVault()
const view = toApplicationView(sampleRecord(vault), vault, NOW)

describe("what fits and what is missing", () => {
  it("misses exactly what the server says is missing, with required things first", () => {
    const lines = fitLines(uxJob, vault)
    expect(lines).toHaveLength(uxJob.requirements.length)
    expect(lines.filter((line) => !line.fact).map((line) => line.id).sort()).toEqual(detectGaps(uxJob, vault).map((gap) => gap.requirementId).sort())
    const firstNice = lines.findIndex((line) => !line.required)
    expect(lines.slice(firstNice).every((line) => !line.required)).toBe(true)
  })

  it("never shows a fact that is not confirmed", () => {
    const closed: Vault = {
      ...vault,
      skills: vault.skills.map((item) => ({ ...item, confirmed: false })),
      projects: vault.projects.map((item) => ({ ...item, facts: item.facts.map((fact) => ({ ...fact, confirmed: false })) })),
      experience: vault.experience.map((item) => ({ ...item, confirmed: false })),
    }
    expect(fitLines(uxJob, closed).every((line) => line.fact === null)).toBe(true)
    expect(matchesOfProject(uxJob, closed, vault.projects[0].id)).toEqual([])
    expect(listWords(["React", "CSS", "Go"])).toBe("React, CSS, and Go")
  })
})

describe("the reading view", () => {
  it("has every sentence once, each with its own facts", () => {
    const sentences = allSentences(readingOf(view, vault))
    expect(new Set(sentences.map((item) => item.path)).size).toBe(sentences.length)
    expect(sentences.map((item) => item.path).sort()).toEqual(Object.keys(view.check.states).sort())
    for (const item of sentences) expect(item.facts.map((fact) => fact.id)).toEqual(item.factIds)
  })

  it("prints exactly the resume that the server made", () => {
    const model = resumeModelOf(view, vault)
    expect(buildResumePlainText(model)).toBe(view.outputs.resumeText)
    expect(buildResumeHtml(model)).toBe(view.outputs.resumeHtml)
  })

  it("leaves out of print what the server leaves out", () => {
    const [first] = vault.projects
    const less: Vault = { ...vault, projects: vault.projects.map((item) => (item.id === first.id ? { ...item, facts: item.facts.slice(1) } : item)) }
    const later = toApplicationView(sampleRecord(vault), less, NOW)
    expect(later.leftOut.length).toBeGreaterThan(0)
    expect(allSentences(readingOf(later, less)).filter((item) => item.leftOut).map((item) => item.path).sort()).toEqual([...later.leftOut].sort())
    expect(buildResumePlainText(resumeModelOf(later, less))).toBe(later.outputs.resumeText)
  })

  it("finds a sentence again after its place moved, and says when it is gone", () => {
    const reading = readingOf(view, vault)
    const [sentence] = reading.note
    const moved = { ...reading, note: [{ ...sentence, text: "New first", path: "note.0" }, { ...sentence, path: "note.1" }] }
    expect(findSentence(moved, sentence)?.path).toBe("note.1")
    expect(findSentence({ ...reading, note: [] }, sentence)).toBeNull()
  })
})

describe("adding a sentence as an own fact", () => {
  const owners = factOwners(view, vault)
  const [sentence] = readingOf(view, vault).projects[0].sentences

  it("suggests the project the sentence is about", () => {
    expect(likelyOwner(sentence, owners)?.id).toBe(readingOf(view, vault).projects[0].id)
  })

  it("adds it once, also when the same sentence is tried again", async () => {
    let open = vault
    const change = vi.fn(async (edit: (current: Vault) => Vault) => void (open = edit(open)))
    const retry = vi.fn(async () => undefined)
    const session = { change, retry, snapshot: () => ({ status: "open", vault: open }) } as unknown as Pick<VaultSession, "change" | "retry" | "snapshot">
    const id = await addFact(session, owners[0], " I tested it with ten people. ", "built")
    const again = await addFact(session, owners[0], "I tested it with ten people.", "built")
    expect(again).toBe(id)
    expect(change).toHaveBeenCalledTimes(1)
    const added = open.projects.flatMap((item) => item.facts).filter((fact) => fact.id === id)
    expect(added).toMatchObject([{ source: "user", confirmed: true, text: "I tested it with ten people." }])
  })
})
