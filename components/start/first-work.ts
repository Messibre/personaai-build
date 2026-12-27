import type { Vault } from "@/lib/schemas/vault"
import { addExperience, addOwnFact, addProject, setName, VaultOpError } from "@/lib/vault/ops"

export interface FirstWork {
  /** Empty when the open vault already has a name. */
  name: string
  kind: "project" | "job"
  project: string
  title: string
  company: string
  fact: string
}

/** The user typed all of this, so it is confirmed. Throws a sentence to show when something is missing. */
export function addFirstWork(vault: Vault, typed: FirstWork, needsName: boolean): Vault {
  if (!typed.fact.trim()) throw new VaultOpError("Write one thing you did. One sentence is enough.")
  const named = needsName ? setName(vault, typed.name) : vault
  if (typed.kind === "project") {
    const next = addProject(named, { name: typed.project })
    return addOwnFact(next, { type: "project", id: next.projects[next.projects.length - 1].id }, typed.fact, "built")
  }
  const next = addExperience(named, { title: typed.title, company: typed.company })
  return addOwnFact(next, { type: "experience", id: next.experience[next.experience.length - 1].id }, typed.fact, "role")
}
