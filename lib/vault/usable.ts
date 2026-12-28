import { getSkill, findSkillIds } from "@/lib/job/skills"
import type { Fact, FactSource, Project, Skill, Vault } from "@/lib/schemas/vault"
import {
  DEFAULT_VAULT_NAME,
  VaultOpError,
  addSkill,
  confirmEducation,
  confirmExperience,
  confirmFact,
  confirmName,
  confirmProjectDetails,
  confirmSkill,
  editEducation,
  editExperience,
  editFact,
  editProjectDetails,
  removeEducation,
  removeExperience,
  removeFact,
  removeProjectDetails,
  removeSkill,
  setName,
  withBumpedTimestamp,
  type EducationEntry,
  type ExperienceHeader,
  type ProjectDetails,
} from "./ops"

/**
 * Stands in for a name nobody confirmed. A vault must have a name, and this one says plainly what is missing.
 * Callers that make something final must ask `nameNeedsConfirm` first and stop there.
 */
export const UNCONFIRMED_NAME = "Name not confirmed"

/** True when the name came from an import and was not confirmed, or was never given. Older vaults have no flag: their owner typed it. */
export function nameNeedsConfirm(vault: Vault): boolean {
  return vault.person.nameConfirmed === false || vault.person.name === DEFAULT_VAULT_NAME
}

const confirmedOnly = (facts: Fact[]): Fact[] => facts.filter((fact) => fact.confirmed === true)

function usableProject(project: Project): Project[] {
  const facts = confirmedOnly(project.facts)
  if (facts.length === 0) return []
  const base: Project = { id: project.id, name: project.name, techs: [], facts }
  if (project.detailsConfirmed !== true) return [base]
  return [
    {
      ...base,
      ...(project.url ? { url: project.url } : {}),
      techs: [...project.techs],
      detailsConfirmed: true,
      ...(project.primaryLanguage ? { primaryLanguage: project.primaryLanguage } : {}),
      ...(project.stats ? { stats: { ...project.stats } } : {}),
    },
  ]
}

/**
 * The only view of a vault that prompts and outputs may use: what the user confirmed, and nothing else.
 * Calling it twice gives the same result, so every prompt and output builder calls it itself.
 *
 * An experience without a confirmed header is left out together with its facts, because a fact without
 * its job would be shown under a title nobody confirmed.
 */
export function usableVault(vault: Vault): Vault {
  return {
    schemaVersion: vault.schemaVersion,
    id: vault.id,
    createdAt: vault.createdAt,
    updatedAt: vault.updatedAt,
    person: {
      ...vault.person,
      ...(nameNeedsConfirm(vault) ? { name: UNCONFIRMED_NAME, nameConfirmed: false } : {}),
      links: [...vault.person.links],
    },
    ...(vault.github ? { github: vault.github } : {}),
    projects: vault.projects.flatMap(usableProject),
    experience: vault.experience.filter((item) => item.confirmed === true).map((item) => ({ ...item, facts: confirmedOnly(item.facts) })),
    education: vault.education.filter((item) => item.confirmed === true),
    skills: vault.skills.filter((skill) => skill.confirmed === true),
    applications: [],
  }
}

export interface ConfirmedSummary {
  name: boolean
  projects: number
  experience: number
  education: number
  skills: number
  facts: number
  /** How many cards are left in the review queue. */
  toReview: number
}

export function confirmedSummary(vault: Vault): ConfirmedSummary {
  const usable = usableVault(vault)
  return {
    name: !nameNeedsConfirm(vault),
    projects: usable.projects.length,
    experience: usable.experience.length,
    education: usable.education.length,
    skills: usable.skills.length,
    facts: [...usable.projects, ...usable.experience].reduce((sum, owner) => sum + owner.facts.length, 0),
    toReview: reviewItems(vault).length,
  }
}

/* ---------- review queue ---------- */

/** What the item holds, and the shape `fixItem` takes back. `skills` is the list of names to keep. */
export type ReviewValue =
  | { kind: "name"; name: string }
  | ({ kind: "project_details" } & ProjectDetails)
  | ({ kind: "experience" } & ExperienceHeader)
  | ({ kind: "education" } & EducationEntry)
  | { kind: "skills"; names: string[] }
  | { kind: "fact"; text: string }

export interface ReviewItem {
  /** Stable while the content is the same. */
  id: string
  /** The project, fact, job or school this is about. Empty for the name and for skills. */
  targetId: string
  /** The project or company, or "You", "Education", "Skills". */
  group: string
  /** Everything that a yes would confirm, in one readable line. */
  text: string
  source: FactSource
  evidence?: string
  value: ReviewValue
}

/** Few enough to read before saying yes. */
export const MAX_SKILLS_PER_ITEM = 6

const dates = (start?: string, end?: string) => (start || end ? ` (${[start ?? "?", end ?? "now"].join(" to ")})` : "")

function detailsText(details: ProjectDetails): string {
  return [
    details.primaryLanguage ? `Main language: ${details.primaryLanguage}` : "",
    details.techs.length > 0 ? `Tools: ${details.techs.join(", ")}` : "",
    details.stats ? `${details.stats.stars} stars, ${details.stats.forks} forks` : "",
    details.url ? `Link: ${details.url}` : "",
  ]
    .filter(Boolean)
    .join(". ")
}

function factItem(fact: Fact, group: string): ReviewItem {
  return {
    id: `fact:${fact.id}`,
    targetId: fact.id,
    group,
    text: fact.text,
    source: fact.source,
    ...(fact.evidence ? { evidence: fact.evidence } : {}),
    value: { kind: "fact", text: fact.text },
  }
}

/** Skills keep no quote, so they are grouped by where they came from and what sort of skill they are. */
function skillItems(skills: readonly Skill[]): ReviewItem[] {
  const groups = new Map<string, Skill[]>()
  for (const skill of skills) {
    if (skill.confirmed) continue
    const [known] = findSkillIds(skill.name)
    const key = `${skill.source}:${(known && getSkill(known)?.category) || "other"}`
    groups.set(key, [...(groups.get(key) ?? []), skill])
  }
  return [...groups.values()].flatMap((group) => {
    const items: ReviewItem[] = []
    for (let start = 0; start < group.length; start += MAX_SKILLS_PER_ITEM) {
      const part = group.slice(start, start + MAX_SKILLS_PER_ITEM)
      const names = part.map((skill) => skill.name)
      items.push({
        id: `skills:${names.map((name) => name.toLowerCase()).join("|")}`,
        targetId: "",
        group: "Skills",
        text: names.join(", "),
        source: part[0].source,
        value: { kind: "skills", names },
      })
    }
    return items
  })
}

/** One entry for each thing the user has not confirmed, in the order they should read them. */
export function reviewItems(vault: Vault): ReviewItem[] {
  const items: ReviewItem[] = []
  if (nameNeedsConfirm(vault)) {
    // The default name is not a guess at a name, so there is nothing to keep: the field starts empty.
    const name = vault.person.name === DEFAULT_VAULT_NAME ? "" : vault.person.name
    items.push({ id: "name", targetId: "", group: "You", text: name, source: "resume", value: { kind: "name", name } })
  }
  for (const project of vault.projects) {
    const details: ProjectDetails = {
      techs: project.techs,
      ...(project.url ? { url: project.url } : {}),
      ...(project.primaryLanguage ? { primaryLanguage: project.primaryLanguage } : {}),
      ...(project.stats ? { stats: project.stats } : {}),
    }
    const text = detailsText(details)
    if (project.detailsConfirmed !== true && text) {
      const source = project.sourceSnapshot || project.stats ? "github" : "resume"
      items.push({ id: `details:${project.id}`, targetId: project.id, group: project.name, text, source, value: { kind: "project_details", ...details } })
    }
    items.push(...project.facts.filter((fact) => !fact.confirmed).map((fact) => factItem(fact, project.name)))
  }
  for (const entry of vault.experience) {
    if (entry.confirmed !== true) {
      const { company, title, start, end } = entry
      items.push({
        id: `experience:${entry.id}`,
        targetId: entry.id,
        group: company,
        text: `${title} at ${company}${dates(start, end)}`,
        source: "resume",
        value: { kind: "experience", company, title, ...(start ? { start } : {}), ...(end ? { end } : {}) },
      })
    }
    items.push(...entry.facts.filter((fact) => !fact.confirmed).map((fact) => factItem(fact, entry.company)))
  }
  for (const entry of vault.education) {
    if (entry.confirmed === true) continue
    const { institution, degree, start, end } = entry
    items.push({
      id: `education:${entry.id}`,
      targetId: entry.id,
      group: "Education",
      text: `${degree ? `${degree}, ` : ""}${institution}${dates(start, end)}`,
      source: "resume",
      value: { kind: "education", institution, ...(degree ? { degree } : {}), ...(start ? { start } : {}), ...(end ? { end } : {}) },
    })
  }
  return [...items, ...skillItems(vault.skills)]
}

/** The answer must be about what the user saw. If the vault changed since, they have to read it again. */
function requireCurrent(vault: Vault, item: ReviewItem): void {
  const current = reviewItems(vault).find((candidate) => candidate.id === item.id)
  if (!current || current.text !== item.text) throw new VaultOpError("This has changed. Read it again, then decide.")
}

function unreachable(value: never): never {
  throw new VaultOpError(`Unknown review item: ${String(value)}`)
}

/** "Yes, this is true." To undo, put the previous vault back. */
export function keepItem(vault: Vault, item: ReviewItem): Vault {
  requireCurrent(vault, item)
  const { value } = item
  switch (value.kind) {
    case "name":
      return confirmName(vault)
    case "project_details":
      return confirmProjectDetails(vault, item.targetId)
    case "experience":
      return confirmExperience(vault, item.targetId)
    case "education":
      return confirmEducation(vault, item.targetId)
    case "skills":
      return value.names.reduce(confirmSkill, vault)
    case "fact":
      return confirmFact(vault, item.targetId)
    default:
      return unreachable(value)
  }
}

/** Saves the user's own version and confirms it. For skills, names that are left out are removed. */
export function fixItem(vault: Vault, item: ReviewItem, newValue: ReviewValue): Vault {
  requireCurrent(vault, item)
  switch (newValue.kind) {
    case "name":
      return setName(vault, newValue.name)
    case "project_details":
      return editProjectDetails(vault, item.targetId, newValue)
    case "experience":
      return editExperience(vault, item.targetId, newValue)
    case "education":
      return editEducation(vault, item.targetId, newValue)
    case "skills": {
      if (item.value.kind !== "skills") throw new VaultOpError("This is not a list of skills.")
      const kept = new Set(newValue.names.map((name) => name.trim().toLowerCase()))
      const shown = item.value.names
      const trimmed = shown.filter((name) => !kept.has(name.toLowerCase())).reduce(removeSkill, vault)
      const before = new Set(shown.map((name) => name.toLowerCase()))
      return newValue.names.reduce((next, name) => (before.has(name.trim().toLowerCase()) ? confirmSkill(next, name) : addSkill(next, name)), trimmed)
    }
    case "fact":
      return editFact(vault, item.targetId, newValue.text)
    default:
      return unreachable(newValue)
  }
}

/** Removing a job also removes the facts under it. Removing a name leaves the vault without one. */
export function removeItem(vault: Vault, item: ReviewItem): Vault {
  requireCurrent(vault, item)
  const { value } = item
  switch (value.kind) {
    case "name":
      return withBumpedTimestamp({ ...vault, person: { ...vault.person, name: DEFAULT_VAULT_NAME, nameConfirmed: false } })
    case "project_details":
      return removeProjectDetails(vault, item.targetId)
    case "experience":
      return removeExperience(vault, item.targetId)
    case "education":
      return removeEducation(vault, item.targetId)
    case "skills":
      return value.names.reduce(removeSkill, vault)
    case "fact":
      return removeFact(vault, item.targetId)
    default:
      return unreachable(value)
  }
}
