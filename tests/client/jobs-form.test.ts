import { describe, expect, it } from "vitest"
import { choiceProblem, clearForm, defaultSelection, emptyForm, firstChoices, loadForm, nextRequest, saveForm, toggleProject, toPreferences, type JobForm } from "@/lib/client/jobs-form"
import { generateRequestSchema } from "@/lib/applications/requests"
import { MAX_PICKS } from "@/lib/tailor/limits"
import { loadReviewedAlexVault, uxJob, uxPicks } from "../rewrite/helpers"

const vault = loadReviewedAlexVault()

function memory() {
  const kept = new Map<string, string>()
  const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) }
  return { kept, open: () => store }
}
const blocked = () => {
  throw new Error("Storage is blocked")
}
const filled = (): JobForm => ({ ...emptyForm(vault.id), postingText: "A posting ".repeat(30), company: " Acme ", analysis: { job: uxJob, picks: uxPicks }, choices: firstChoices(vault, uxPicks) })

describe("the new-job form", () => {
  it("survives a reload, but only for the same person's work", () => {
    const { open, kept } = memory()
    saveForm(filled(), open)
    expect(loadForm(vault.id, open)).toEqual(filled())
    expect(loadForm("someone-else", open)).toEqual(emptyForm("someone-else"))
    clearForm(open)
    expect(kept.size).toBe(0)
  })

  it("still works when storage is blocked or damaged", () => {
    saveForm(filled(), blocked)
    clearForm(blocked)
    expect(loadForm(vault.id, blocked)).toEqual(emptyForm(vault.id))
    const { open, kept } = memory()
    saveForm(filled(), open)
    for (const key of kept.keys()) kept.set(key, "{half")
    expect(loadForm(vault.id, open)).toEqual(emptyForm(vault.id))
  })

  it("starts with everything confirmed, and with contacts and GitHub off", () => {
    const selection = defaultSelection(vault)
    expect(selection).toMatchObject({ contacts: [], github: false })
    expect(selection.experience).toHaveLength(vault.experience.length)
    const unconfirmed = { ...vault, experience: vault.experience.map((item, index) => ({ ...item, confirmed: index > 0 })) }
    expect(defaultSelection(unconfirmed).experience).not.toContain(vault.experience[0].id)
  })

  it("starts the next job from the last choices, without keeping the posting twice", () => {
    const last = { ...firstChoices(vault, uxPicks), template: "terminal" as const, colorScheme: "forest" as const, selection: { ...defaultSelection(vault), experience: [vault.experience[0].id] } }
    const saved = toPreferences(last)
    expect(saved).toMatchObject({ postingText: "", company: "", projects: [] })
    const next = firstChoices({ ...vault, tailoringPreferences: saved }, uxPicks)
    expect(next).toMatchObject({ template: "terminal", colorScheme: "forest", selection: { experience: [vault.experience[0].id] } })
    expect(next.projectIds).toEqual(uxPicks.map((pick) => pick.projectId))
  })

  it("sends the same choices with the same id, and other choices with a new one", () => {
    let made = 0
    const newId = () => `00000000-0000-4000-8000-00000000000${++made}`
    const matches = () => []
    const first = nextRequest(filled(), matches, newId)
    if (!first) throw new Error("Nothing to send")
    expect(generateRequestSchema.safeParse(first).success).toBe(true)
    expect(first.company).toBe("Acme")
    // The server works out what is missing itself.
    expect(first).not.toHaveProperty("gaps")
    const sent = { ...filled(), sent: JSON.parse(JSON.stringify(first)) as typeof first }
    expect(nextRequest(sent, matches, newId)?.requestId).toBe(first.requestId)
    expect(nextRequest({ ...sent, company: "Other" }, matches, newId)?.requestId).not.toBe(first.requestId)
    expect(nextRequest(emptyForm(vault.id), matches, newId)).toBeNull()
  })

  it("asks for a project or a job with facts, and never takes more projects than allowed", () => {
    const choices = firstChoices(vault, [])
    expect(choiceProblem(vault, choices)).toBeNull()
    expect(choiceProblem(vault, { ...choices, selection: { ...choices.selection, experience: [] } })).toMatch(/Choose at least one project/)
    const many = Array.from({ length: MAX_PICKS }, (_, index) => `p${index}`)
    expect(toggleProject(many, "one-more")).toEqual(many)
    expect(toggleProject(many, "p0")).toEqual(many.slice(1))
  })
})
