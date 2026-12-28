import {
  educationSchema,
  experienceSchema,
  factSchema,
  projectSchema,
  skillSchema,
  vaultSchema,
  type Experience,
  type Fact,
  type FactKind,
  type FactSource,
  type Project,
  type Skill,
  type Vault,
} from "@/lib/schemas/vault"

/** The name of a vault whose owner has not given one yet. It is never shown as a person's name. */
export const DEFAULT_VAULT_NAME = "New vault"

export class VaultOpError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "VaultOpError"
  }
}

export interface NewFact {
  text: string
  kind: FactKind
  source: FactSource
  evidence?: string
  confirmed?: boolean
}

export type FactTarget = { type: "project"; id: string } | { type: "experience"; id: string }

/** Strictly increasing even when two ops land in the same millisecond. */
export function nextTimestamp(previous: string): string {
  const now = new Date().toISOString()
  return now > previous ? now : new Date(Date.parse(previous) + 1).toISOString()
}

export function withBumpedTimestamp(vault: Vault): Vault {
  return { ...vault, updatedAt: nextTimestamp(vault.updatedAt) }
}

export function createEmptyVault(name: string): Vault {
  const now = new Date().toISOString()
  const vault: Vault = {
    schemaVersion: 1,
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
    person: { name: name.trim(), links: [] },
    projects: [],
    experience: [],
    education: [],
    skills: [],
    applications: [],
  }
  const result = vaultSchema.safeParse(vault)
  if (!result.success) throw new VaultOpError("A vault needs a non-empty name.")
  return result.data
}

function upsertById<T extends { id: string }>(items: T[], item: T): T[] {
  const exists = items.some((existing) => existing.id === item.id)
  return exists ? items.map((existing) => (existing.id === item.id ? item : existing)) : [...items, item]
}

export function upsertProject(vault: Vault, project: Project): Vault {
  const result = projectSchema.safeParse(project)
  if (!result.success) throw new VaultOpError("Project failed validation.")
  return withBumpedTimestamp({ ...vault, projects: upsertById(vault.projects, structuredClone(result.data)) })
}

export function upsertExperience(vault: Vault, experience: Experience): Vault {
  const result = experienceSchema.safeParse(experience)
  if (!result.success) throw new VaultOpError("Experience failed validation.")
  return withBumpedTimestamp({
    ...vault,
    experience: upsertById(vault.experience, structuredClone(result.data)),
  })
}

/**
 * New facts start unconfirmed. Only a fact the user wrote themselves (source "user")
 * may arrive pre-confirmed; anything derived from a document or a model needs an explicit confirmFact.
 */
export function addFacts(vault: Vault, target: FactTarget, facts: NewFact[]): Vault {
  const created: Fact[] = facts.map((input) => {
    const candidate: Fact = {
      id: crypto.randomUUID(),
      text: input.text,
      kind: input.kind,
      source: input.source,
      confirmed: input.confirmed === true && input.source === "user",
      ...(input.evidence === undefined ? {} : { evidence: input.evidence }),
    }
    const result = factSchema.safeParse(candidate)
    if (!result.success) throw new VaultOpError("Fact failed validation.")
    return result.data
  })

  if (target.type === "project") {
    if (!vault.projects.some((project) => project.id === target.id)) {
      throw new VaultOpError("Project not found.")
    }
    return withBumpedTimestamp({
      ...vault,
      projects: vault.projects.map((project) =>
        project.id === target.id ? { ...project, facts: [...project.facts, ...created] } : project,
      ),
    })
  }

  if (!vault.experience.some((entry) => entry.id === target.id)) {
    throw new VaultOpError("Experience not found.")
  }
  return withBumpedTimestamp({
    ...vault,
    experience: vault.experience.map((entry) =>
      entry.id === target.id ? { ...entry, facts: [...entry.facts, ...created] } : entry,
    ),
  })
}

/** Applies `update` to the fact with this id wherever it lives; `null` removes it. Throws if no fact matches. */
function mapFact(vault: Vault, factId: string, update: (fact: Fact) => Fact | null): Vault {
  let found = false
  const apply = (facts: Fact[]): Fact[] => {
    const next: Fact[] = []
    for (const fact of facts) {
      if (fact.id !== factId) {
        next.push(fact)
        continue
      }
      found = true
      const updated = update(fact)
      if (updated) next.push(updated)
    }
    return next
  }

  const projects = vault.projects.map((project) => ({ ...project, facts: apply(project.facts) }))
  const experience = vault.experience.map((entry) => ({ ...entry, facts: apply(entry.facts) }))
  if (!found) throw new VaultOpError("Fact not found.")
  return withBumpedTimestamp({ ...vault, projects, experience })
}

export function confirmFact(vault: Vault, factId: string): Vault {
  return mapFact(vault, factId, (fact) => ({ ...fact, confirmed: true }))
}

/** Letters, digits and signs that change a meaning ("C++", "1.5", "40%"). Case, spacing and other punctuation do not. */
function wordingKey(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/(?<!\d)[.,]|[.,](?!\d)/g, " ")
    .replace(/(?<![\p{L}\p{N}])[-\u2010-\u2015\u2212](?=[$€£]?\d)/gu, "minus ")
    .replace(/['’]/g, "")
    .replace(/[;:!"“”()\-‐-―]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

export function sameWording(a: string, b: string): boolean {
  return wordingKey(a) === wordingKey(b)
}

/**
 * A user edit confirms the fact. New wording also makes the user its author and drops the old quote,
 * because the quote was evidence for the old words. A change of case, spacing or punctuation keeps both.
 */
export function editFact(vault: Vault, factId: string, newText: string): Vault {
  return mapFact(vault, factId, (fact) => {
    const { evidence, ...rest } = fact
    const edited: Fact = sameWording(fact.text, newText)
      ? { ...rest, text: newText, confirmed: true, ...(evidence === undefined ? {} : { evidence }) }
      : { ...rest, text: newText, source: "user", confirmed: true }
    const result = factSchema.safeParse(edited)
    if (!result.success) throw new VaultOpError("Fact text must be 1 to 500 characters.")
    return result.data
  })
}

export function removeFact(vault: Vault, factId: string): Vault {
  return mapFact(vault, factId, () => null)
}

export function getConfirmedProjectFacts(project: Project): Fact[] {
  return project.facts.filter((fact) => fact.confirmed === true).map((fact) => ({ ...fact }))
}

export function getConfirmedFacts(vault: Vault): Fact[] {
  return [
    ...vault.projects.flatMap((project) => getConfirmedProjectFacts(project)),
    ...vault.experience.flatMap((entry) =>
      entry.facts.filter((fact) => fact.confirmed === true).map((fact) => ({ ...fact })),
    ),
  ]
}

/* ---------- what the user says about a header, a skill or a name ---------- */

const optionalText = (value: string | undefined): string | undefined => value?.trim() || undefined

function mapItem<T extends { id: string }>(items: T[], id: string, what: string, update: (item: T) => T | null): T[] {
  if (!items.some((item) => item.id === id)) throw new VaultOpError(`${what} not found.`)
  return items.flatMap((item) => (item.id === id ? (update(item) ?? []) : [item]))
}

function checked<T>(result: { success: true; data: T } | { success: false }, message: string): T {
  if (!result.success) throw new VaultOpError(message)
  return result.data
}

/** What the user typed is confirmed: they are the one saying it. */
export function setName(vault: Vault, name: string): Vault {
  const next = { ...vault, person: { ...vault.person, name: name.trim(), nameConfirmed: true } }
  if (next.person.name === DEFAULT_VAULT_NAME || !vaultSchema.shape.person.safeParse(next.person).success) {
    throw new VaultOpError("Write your name, up to 200 characters.")
  }
  return withBumpedTimestamp(next)
}

export function confirmName(vault: Vault): Vault {
  return setName(vault, vault.person.name)
}

export interface ExperienceHeader {
  company: string
  title: string
  start?: string
  end?: string
}

function headerOf(input: ExperienceHeader) {
  return { company: input.company.trim(), title: input.title.trim(), start: optionalText(input.start), end: optionalText(input.end) }
}

const BAD_EXPERIENCE = "Write a job title and a company, up to 200 characters each."

export function addExperience(vault: Vault, header: ExperienceHeader): Vault {
  const created = checked(experienceSchema.safeParse({ id: crypto.randomUUID(), ...headerOf(header), confirmed: true, facts: [] }), BAD_EXPERIENCE)
  return withBumpedTimestamp({ ...vault, experience: [...vault.experience, created] })
}

/** Confirms company, title and dates only. The facts under the job are confirmed one by one. */
export function confirmExperience(vault: Vault, id: string): Vault {
  return withBumpedTimestamp({ ...vault, experience: mapItem(vault.experience, id, "Experience", (item) => ({ ...item, confirmed: true })) })
}

export function editExperience(vault: Vault, id: string, header: ExperienceHeader): Vault {
  const experience = mapItem(vault.experience, id, "Experience", (item) =>
    checked(experienceSchema.safeParse({ ...item, ...headerOf(header), confirmed: true }), BAD_EXPERIENCE),
  )
  return withBumpedTimestamp({ ...vault, experience })
}

/** Removes the job and every fact under it. */
export function removeExperience(vault: Vault, id: string): Vault {
  return withBumpedTimestamp({ ...vault, experience: mapItem(vault.experience, id, "Experience", () => null) })
}

export interface EducationEntry {
  institution: string
  degree?: string
  start?: string
  end?: string
}

function entryOf(input: EducationEntry) {
  return {
    institution: input.institution.trim(),
    degree: optionalText(input.degree),
    start: optionalText(input.start),
    end: optionalText(input.end),
  }
}

const BAD_EDUCATION = "Write the school or course, up to 200 characters."

export function addEducation(vault: Vault, entry: EducationEntry): Vault {
  const created = checked(educationSchema.safeParse({ id: crypto.randomUUID(), ...entryOf(entry), confirmed: true }), BAD_EDUCATION)
  return withBumpedTimestamp({ ...vault, education: [...vault.education, created] })
}

export function confirmEducation(vault: Vault, id: string): Vault {
  return withBumpedTimestamp({ ...vault, education: mapItem(vault.education, id, "Education", (item) => ({ ...item, confirmed: true })) })
}

export function editEducation(vault: Vault, id: string, entry: EducationEntry): Vault {
  const education = mapItem(vault.education, id, "Education", (item) =>
    checked(educationSchema.safeParse({ ...item, ...entryOf(entry), confirmed: true }), BAD_EDUCATION),
  )
  return withBumpedTimestamp({ ...vault, education })
}

export function removeEducation(vault: Vault, id: string): Vault {
  return withBumpedTimestamp({ ...vault, education: mapItem(vault.education, id, "Education", () => null) })
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

function mapSkill(vault: Vault, name: string, update: (skill: Skill) => Skill | null): Vault {
  if (!vault.skills.some((skill) => sameName(skill.name, name))) throw new VaultOpError("Skill not found.")
  return withBumpedTimestamp({ ...vault, skills: vault.skills.flatMap((skill) => (sameName(skill.name, name) ? (update(skill) ?? []) : [skill])) })
}

/** Adding a skill that was imported before is the same as typing it: it becomes the user's own, confirmed skill. */
export function addSkill(vault: Vault, name: string): Vault {
  const skill = checked(skillSchema.safeParse({ name: name.trim(), source: "user", confirmed: true }), "Write a skill, up to 100 characters.")
  if (vault.skills.some((existing) => sameName(existing.name, name))) return mapSkill(vault, name, () => skill)
  return withBumpedTimestamp({ ...vault, skills: [...vault.skills, skill] })
}

export function confirmSkill(vault: Vault, name: string): Vault {
  return mapSkill(vault, name, (skill) => ({ ...skill, confirmed: true }))
}

export function editSkill(vault: Vault, name: string, newName: string): Vault {
  if (sameName(name, newName)) return mapSkill(vault, name, (skill) => ({ ...skill, name: newName.trim(), confirmed: true }))
  return addSkill(removeSkill(vault, name), newName)
}

export function removeSkill(vault: Vault, name: string): Vault {
  return mapSkill(vault, name, () => null)
}

export interface ProjectDetails {
  /** The link belongs to the details: an imported one can point anywhere. Leave it out to keep the one that is there. */
  url?: string
  techs: string[]
  primaryLanguage?: string
  stats?: { stars: number; forks: number }
}

function mapProject(vault: Vault, id: string, update: (project: Project) => Project | null): Vault {
  return withBumpedTimestamp({ ...vault, projects: mapItem(vault.projects, id, "Project", update) })
}

function detailsOf(input: ProjectDetails) {
  const techs = input.techs.map((tech) => tech.trim()).filter(Boolean)
  return {
    techs: techs.filter((tech, index) => techs.findIndex((other) => sameName(other, tech)) === index),
    primaryLanguage: optionalText(input.primaryLanguage),
    stats: input.stats,
    ...(input.url === undefined ? {} : { url: input.url.trim() || undefined }),
  }
}

export function confirmProjectDetails(vault: Vault, id: string): Vault {
  return mapProject(vault, id, (project) => ({ ...project, detailsConfirmed: true }))
}

/** Replaces language, tools, stars and, when given, the link with exactly what the user kept or typed. */
export function editProjectDetails(vault: Vault, id: string, details: ProjectDetails): Vault {
  return mapProject(vault, id, (project) =>
    checked(projectSchema.safeParse({ ...project, ...detailsOf(details), detailsConfirmed: true }), "Keep each tool under 100 characters."),
  )
}

export function removeProjectDetails(vault: Vault, id: string): Vault {
  return mapProject(vault, id, (project) => ({ ...project, url: undefined, techs: [], primaryLanguage: undefined, stats: undefined, detailsConfirmed: undefined }))
}

export interface NewProject extends Partial<ProjectDetails> {
  name: string
  url?: string
}

export function addProject(vault: Vault, input: NewProject): Vault {
  const project = checked(
    projectSchema.safeParse({
      id: crypto.randomUUID(),
      name: input.name.trim(),
      url: optionalText(input.url),
      ...detailsOf({ techs: input.techs ?? [], primaryLanguage: input.primaryLanguage, stats: input.stats }),
      detailsConfirmed: true,
      facts: [],
    }),
    "Write a project name, up to 200 characters. A link must start with https:// or http://.",
  )
  return withBumpedTimestamp({ ...vault, projects: [...vault.projects, project] })
}

export function removeProject(vault: Vault, id: string): Vault {
  return mapProject(vault, id, () => null)
}

/** A fact the user typed by hand. It is confirmed, and shown as "Written by you". */
export function addOwnFact(vault: Vault, target: FactTarget, text: string, kind: FactKind): Vault {
  return addFacts(vault, target, [{ text: text.trim(), kind, source: "user", confirmed: true }])
}
