import { sha256 } from "@/lib/kv"
import type { ApplicationRecord, CheckStamp } from "@/lib/schemas/application"
import type { Draft } from "@/lib/schemas/draft"
import type { SentenceState } from "@/lib/schemas/tailor"
import type { Vault } from "@/lib/schemas/vault"
import { outputVault } from "@/lib/tailor/output-vault"
import { nameNeedsConfirm } from "@/lib/vault/usable"
import { draftTexts, type DraftText } from "./draft-texts"

export const CHECK_VALID_MS = 7 * 24 * 60 * 60 * 1000

export type BlockedReason = null | "not_checked" | "facts_changed" | "check_expired" | "name_not_confirmed"

/** Same content, same text, whatever order the keys are in. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`
  if (typeof value !== "object" || value === null) return JSON.stringify(value) ?? "null"
  const entries = Object.entries(value).filter(([, item]) => item !== undefined)
  return `{${entries.sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`
}

export function draftHash(draft: Draft): string {
  return sha256(canonicalJson(draft))
}

/**
 * Hashes of everything that can back a piece of text. Facts use their own id. Names the checker also
 * accepts (person, project, employer and title, skill) use keys that start with "@".
 */
interface Backing {
  hashes: Map<string, string>
  owners: Map<string, string[]>
}

function backingOf(vault: Vault): Backing {
  const hashes = new Map<string, string>([["@person", sha256(vault.person.name)]])
  const owners = new Map<string, string[]>()
  const add = (owner: string, name: string, facts: Vault["projects"][number]["facts"]) => {
    hashes.set(owner, sha256(name))
    for (const fact of facts) {
      if (!fact.confirmed) continue
      const hash = sha256(fact.text)
      const other = hashes.get(fact.id)
      // Two facts with one id: a change to either of them must be noticed.
      hashes.set(fact.id, other && other !== hash ? sha256(`${other}${hash}`) : hash)
      owners.set(fact.id, [...(owners.get(fact.id) ?? []), owner])
    }
  }
  for (const item of vault.projects) add(`@project:${item.id}`, item.name, item.facts)
  for (const item of vault.experience) {
    add(`@experience:${item.id}`, JSON.stringify([item.title, item.company, item.start ?? "", item.end ?? ""]), item.facts)
  }
  for (const skill of vault.skills) if (skill.confirmed) hashes.set(`@skill:${skill.name.toLowerCase()}`, sha256(skill.name))
  return { hashes, owners }
}

/** A tagline cites nothing, so it depends on everything the checker could have used for it. */
function backingKeys(item: DraftText, { hashes, owners }: Backing): string[] {
  if (item.section === "tagline") return [...hashes.keys()]
  return ["@person", ...item.factIds, ...item.factIds.flatMap((id) => owners.get(id) ?? [])]
}

export interface StampInput {
  draft: Draft
  states: Record<string, SentenceState>
  /** The vault the check ran on: `outputVault(vault, selection)`. */
  vault: Vault
  vaultVersion: number
  now: Date
}

export function stampDraft({ draft, states, vault, vaultVersion, now }: StampInput): CheckStamp {
  const backing = backingOf(vault)
  const texts = draftTexts(draft)
  const facts: Record<string, string> = {}
  for (const key of texts.flatMap((item) => backingKeys(item, backing))) {
    const hash = backing.hashes.get(key)
    if (hash) facts[key] = hash
  }
  return {
    checkedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + CHECK_VALID_MS).toISOString(),
    vaultVersion,
    draftHash: draftHash(draft),
    facts,
    // A missing state is never read as "fine".
    states: Object.fromEntries(texts.map((item) => [item.path, states[item.path] ?? "not_checked"])),
  }
}

/** current: nothing changed. renamed: only a name around it changed. unbacked: a fact it rests on changed or is gone. */
export type TextStanding = "current" | "renamed" | "unbacked"

/** Compares each piece of text with the vault as it is now. */
export function textStandings(record: ApplicationRecord, vault: Vault): Array<DraftText & { standing: TextStanding }> {
  const backing = backingOf(outputVault(vault, record.selection))
  const stamped = record.check.facts
  return draftTexts(record.draft).map((item) => {
    const keys = item.section === "tagline" ? Object.keys(stamped) : backingKeys(item, backing)
    const changed = keys.filter((key) => !stamped[key] || stamped[key] !== backing.hashes.get(key))
    const uncited = item.section !== "tagline" && item.factIds.length === 0
    // A tagline may rest on a skill. When the skill it names is gone, nothing says the text is still true.
    const lostSkill = item.section === "tagline" && changed.some((key) => key.startsWith("@skill:") && item.text.toLowerCase().includes(key.slice("@skill:".length)))
    const standing = uncited || lostSkill || changed.some((key) => !key.startsWith("@")) ? "unbacked" : changed.length > 0 ? "renamed" : "current"
    return { ...item, standing }
  })
}

/**
 * The only gate for publishing. It proves again, from the stored record and the stored vault, that this
 * exact draft was checked, that every sentence passed, and that every fact behind it is unchanged.
 */
export function blockedReason(record: ApplicationRecord, vault: Vault, now: Date = new Date()): BlockedReason {
  // Every page and resume carries the name, so nobody may publish one the user has not looked at.
  if (nameNeedsConfirm(vault)) return "name_not_confirmed"
  const { check, draft } = record
  if (check.draftHash !== draftHash(draft)) return "not_checked"

  const texts = draftTexts(draft)
  const paths = new Set(texts.map((item) => item.path))
  // Two texts with one path would let the second one hide behind the first one's state.
  if (paths.size !== texts.length || Object.keys(check.states).length !== paths.size) return "not_checked"
  for (const path of paths) if (!Object.hasOwn(check.states, path) || check.states[path] === "not_checked") return "not_checked"

  if (textStandings(record, vault).some((item) => item.standing !== "current")) return "facts_changed"
  return Date.parse(check.expiresAt) > now.getTime() ? null : "check_expired"
}
