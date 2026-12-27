import type { Vault } from "@/lib/schemas/vault"

export const VAULT_LIMITS = {
  projects: 60,
  factsPerItem: 60,
  techsPerProject: 60,
  experience: 40,
  education: 20,
  skills: 200,
  links: 20,
  applications: 200,
} as const

interface Count {
  label: string
  max: number
  size: number
}

function count(vault: Vault): Map<string, Count> {
  const counts = new Map<string, Count>()
  const add = (key: string, label: string, max: number, size: number) => counts.set(key, { label, max, size })
  add("projects", "projects", VAULT_LIMITS.projects, vault.projects.length)
  add("experience", "jobs", VAULT_LIMITS.experience, vault.experience.length)
  add("education", "education entries", VAULT_LIMITS.education, vault.education.length)
  add("skills", "skills", VAULT_LIMITS.skills, vault.skills.length)
  add("links", "profile links", VAULT_LIMITS.links, vault.person.links.length)
  add("applications", "past applications", VAULT_LIMITS.applications, vault.applications.length)
  for (const item of vault.projects) {
    add(`facts:${item.id}`, `facts in ${item.name}`, VAULT_LIMITS.factsPerItem, item.facts.length)
    add(`techs:${item.id}`, `tools in ${item.name}`, VAULT_LIMITS.techsPerProject, item.techs.length)
  }
  for (const item of vault.experience) add(`facts:${item.id}`, `facts in ${item.company}`, VAULT_LIMITS.factsPerItem, item.facts.length)
  return counts
}

/** A vault that was already over a limit can still be saved, as long as it does not grow there. */
export function checkVaultLimits(next: Vault, previous?: Vault): string | null {
  const before = previous ? count(previous) : new Map<string, Count>()
  for (const [key, { label, max, size }] of count(next)) {
    if (size > max && size > (before.get(key)?.size ?? 0)) return `You can keep up to ${max} ${label}. Remove some first.`
  }
  return null
}
