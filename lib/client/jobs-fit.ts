import { adjacentSkillIds, buildEvidence, evidenceCovers, getSkill, requirementSkillId } from "@/lib/job/skills"
import type { JobProfile, Requirement } from "@/lib/schemas/job"
import type { Gap } from "@/lib/schemas/tailor"
import type { UnconfirmedCounts } from "@/lib/applications/requests"
import type { FactSource, Vault } from "@/lib/schemas/vault"
import { usableVault } from "@/lib/vault/usable"

const SOURCE: Record<FactSource, string> = {
  github: "From GitHub",
  resume: "From your resume",
  notion: "From your notes",
  user: "Written by you",
  "ai-draft": "Drafted with AI, confirmed by you",
}

export interface FactRef {
  id: string
  text: string
  /** Where it came from and what it belongs to, ready to show. */
  source: string
  /** The project or past job it sits under. */
  ownerId: string
}

/** Every confirmed fact, by id. */
export function factIndex(vault: Vault): Map<string, FactRef> {
  const usable = usableVault(vault)
  const owners = [
    ...usable.projects.map((item) => ({ id: item.id, name: item.name, facts: item.facts })),
    ...usable.experience.map((item) => ({ id: item.id, name: item.company, facts: item.facts })),
  ]
  return new Map(owners.flatMap(({ id, name, facts }) => facts.map((fact) => [fact.id, { id: fact.id, text: fact.text, source: `${SOURCE[fact.source]}, ${name}`, ownerId: id }] as const)))
}

export interface FitLine {
  id: string
  label: string
  required: boolean
  fact: { text: string; source: string } | null
  /** Names of things the user has that are near it. It is never called a match. */
  close: string[]
}

/** The job's requirements, required ones first, each with the user's own fact or with none. */
export function fitLines(job: JobProfile, gaps: readonly Gap[], vault: Vault): FitLine[] {
  const usable = usableVault(vault)
  const missing = new Set(gaps.map((gap) => gap.requirementId))
  const candidates = [
    ...factIndex(vault).values(),
    ...usable.skills.map((skill) => ({ id: `skill:${skill.name}`, text: skill.name, source: "In your skills" })),
  ].map((item) => ({ ...item, evidence: buildEvidence([item.text]) }))
  const all = buildEvidence(candidates.map((item) => item.text))
  const used = new Set<string>()

  const line = (requirement: Requirement): FitLine => {
    const covering = missing.has(requirement.id) ? [] : candidates.filter((item) => evidenceCovers(requirement, item.evidence))
    // A fact not shown yet says more than the same one again.
    const best = covering.find((item) => !used.has(item.id)) ?? covering[0]
    if (best) used.add(best.id)
    const skillId = requirementSkillId(requirement)
    const close = best || !skillId ? [] : adjacentSkillIds(skillId).filter((id) => all.skillIds.has(id)).map((id) => getSkill(id)?.name ?? id)
    return { id: requirement.id, label: requirement.label, required: requirement.level === "must", fact: best ? { text: best.text, source: best.source } : null, close }
  }
  const required = job.requirements.filter((item) => item.level === "must")
  return [...required, ...job.requirements.filter((item) => item.level !== "must")].map(line)
}

/** Requirements that the confirmed facts of one project cover. */
export function matchesOfProject(job: JobProfile, vault: Vault, projectId: string): string[] {
  const project = usableVault(vault).projects.find((item) => item.id === projectId)
  if (!project) return []
  const evidence = buildEvidence(project.facts.map((fact) => fact.text))
  return job.requirements.filter((requirement) => evidenceCovers(requirement, evidence)).map((requirement) => requirement.id)
}

export function listWords(words: readonly string[]): string {
  return new Intl.ListFormat("en", { type: "conjunction" }).format(words)
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

/** "3 facts and 1 past job", or null when there is nothing left to look at. */
export function unconfirmedText(counts: UnconfirmedCounts): string | null {
  const parts = [
    counts.name ? "your name" : "",
    counts.facts ? plural(counts.facts, "fact", "facts") : "",
    counts.experience ? plural(counts.experience, "past job", "past jobs") : "",
    counts.education ? plural(counts.education, "school or course", "schools or courses") : "",
    counts.skills ? plural(counts.skills, "skill", "skills") : "",
    counts.projectDetails ? `the tools of ${plural(counts.projectDetails, "project", "projects")}` : "",
  ].filter(Boolean)
  return parts.length > 0 ? listWords(parts) : null
}
