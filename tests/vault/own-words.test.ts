import { describe, expect, it } from "vitest"
import { vaultSchema, type Vault } from "@/lib/schemas/vault"
import * as ops from "@/lib/vault/ops"

function imported(text = "Built a kite tracker"): Vault {
  const vault = ops.createEmptyVault("Robin")
  vault.projects = [
    { id: "p1", name: "kites", techs: ["Rust"], facts: [{ id: "f1", text, kind: "built", source: "resume", evidence: text, confirmed: false }] },
  ]
  return vault
}

describe("editing a fact", () => {
  it("drops a quote that no longer backs the words, and says the user wrote them", () => {
    const [fact] = ops.editFact(imported(), "f1", "Led ten people to build a kite tracker").projects[0].facts
    expect(fact.source).toBe("user")
    expect(fact.evidence).toBeUndefined()
  })

  it("keeps the quote when only spacing, case or punctuation changed", () => {
    const [fact] = ops.editFact(imported(), "f1", " built a  kite tracker. ").projects[0].facts
    expect(fact).toMatchObject({ source: "resume", evidence: "Built a kite tracker" })
  })

  it.each([
    ["Cut costs by 1.5 million", "Cut costs by 15 million"],
    ["Built it in C", "Built it in C++"],
    ["Growth was -5%", "Growth was 5%"],
  ])("does not take %s and %s for the same wording", (before, after) => {
    expect(ops.editFact(imported(before), "f1", after).projects[0].facts[0].evidence).toBeUndefined()
  })
})

describe("things added by hand", () => {
  it("are confirmed and come from the user", () => {
    let vault = ops.addProject(imported(), { name: "boats", techs: ["Go"] })
    vault = ops.addExperience(vault, { company: "Fern", title: "Engineer" })
    vault = ops.addEducation(vault, { institution: "Westmere" })
    vault = ops.addSkill(vault, "Sewing")
    const project = vault.projects.find((item) => item.name === "boats")
    if (!project) throw new Error("no project")
    vault = ops.addOwnFact(vault, { type: "project", id: project.id }, "Built boats", "built")
    expect(vault.projects.find((item) => item.id === project.id)).toMatchObject({ detailsConfirmed: true, facts: [{ source: "user", confirmed: true }] })
    expect(vault.experience[0].confirmed).toBe(true)
    expect(vault.education[0].confirmed).toBe(true)
    expect(vault.skills).toEqual([{ name: "Sewing", source: "user", confirmed: true }])
    expect(vaultSchema.safeParse(vault).success).toBe(true)
  })

  it("can be edited and removed, and an unknown id is an error", () => {
    let vault = ops.addExperience(imported(), { company: "Fern", title: "Engineer", start: "2019" })
    const { id } = vault.experience[0]
    vault = ops.editExperience(vault, id, { company: "Fern Labs", title: "Engineer" })
    expect(vault.experience[0]).toMatchObject({ company: "Fern Labs", confirmed: true })
    expect(ops.removeExperience(vault, id).experience).toEqual([])
    expect(ops.removeProject(vault, "p1").projects).toEqual([])
    expect(() => ops.confirmExperience(vault, "nope")).toThrow(ops.VaultOpError)
    expect(() => ops.confirmEducation(vault, "nope")).toThrow(ops.VaultOpError)
  })
})
