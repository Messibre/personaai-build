import type { LLMClient } from "@/lib/llm/types"
import type { Draft, Sentence } from "@/lib/schemas/draft"
import { sentencePath, type CheckedDraft, type Removed, type SentenceState } from "@/lib/schemas/tailor"
import type { Experience, Fact, Project, Vault } from "@/lib/schemas/vault"
import { nameNeedsConfirm } from "@/lib/vault/usable"
import { askEntailment, type EntailmentItem, type Verdict } from "./entailment"
import { findProblem, plainJobTitle, type AllowedNames, type Problem } from "./support"
import { plainText } from "./tokens"

export interface CheckOptions {
  /** The job applied for. Only the tagline may name it ("Frontend engineer building ..."). */
  jobTitle?: string
  /**
   * What to do with a sentence that passed the code check when the AI check could not run.
   * - use_exact_fact (default): generated text. Show the cited fact word for word instead.
   * - mark: the user typed it. Keep it with the state "not_checked".
   */
  onUnavailable?: "use_exact_fact" | "mark"
  /** Also show the exact fact in place of a sentence that failed a check. Off by default: it is only removed. */
  replaceRejected?: boolean
}

type Owner = { kind: "project"; item: Project } | { kind: "experience"; item: Experience }
interface OwnedFact {
  fact: Fact
  owner: Owner
}
type FactIndex = ReadonlyMap<string, OwnedFact>

type List = "about" | "projects" | "resumeBullets" | "note"
const SECTION: Record<List, Removed["section"]> = { about: "about", projects: "project", resumeBullets: "resume", note: "note" }

interface Item {
  list: List
  projectId?: string
  sentence: Sentence
}

type Outcome = { state: SentenceState } | Problem | { reason: Removed["reason"]; detail?: string }

function indexFacts(vault: Vault): FactIndex {
  const map = new Map<string, OwnedFact>()
  for (const item of vault.projects) for (const fact of item.facts) map.set(fact.id, { fact, owner: { kind: "project", item } })
  for (const item of vault.experience) for (const fact of item.facts) map.set(fact.id, { fact, owner: { kind: "experience", item } })
  return map
}

function citedFacts(sentence: Sentence, facts: FactIndex): OwnedFact[] {
  return [...new Set(sentence.factIds)].flatMap((id) => facts.get(id) ?? [])
}

/** The same rule as `usableVault`: a fact under a job header nobody confirmed does not count yet. */
function isUsable(entry: OwnedFact | undefined): entry is OwnedFact {
  return entry?.fact.confirmed === true && (entry.owner.kind === "project" || entry.owner.item.confirmed === true)
}

function citationProblem(item: Item, facts: FactIndex): Removed["reason"] | null {
  const ids = item.sentence.factIds
  if (ids.length === 0) return "unsupported"
  if (ids.some((id) => !facts.has(id))) return "unknown_fact"
  if (ids.some((id) => !isUsable(facts.get(id)))) return "unconfirmed_fact"
  // Text under a project speaks about that project, so it may only cite that project.
  if (item.list === "projects" && ids.some((id) => facts.get(id)?.owner.item.id !== item.projectId)) return "unsupported"
  return null
}

/** Case, spacing, quote style and a final full stop do not change what a sentence says. Nothing else is ignored. */
function exactKey(text: string): string {
  return plainText(text, "NFC").toLowerCase().replace(/[.\s]+$/, "")
}

/** True when the text is the facts themselves, whole and in any order, and nothing more. */
export function isExactText(text: string, facts: readonly string[]): boolean {
  const keys = [...new Set(facts.map(exactKey))].filter(Boolean)
  const consume = (rest: string, left: string[]): boolean => {
    if (rest === "") return true
    return left.some((key) => {
      if (!rest.startsWith(key)) return false
      const tail = rest.slice(key.length)
      if (tail === "") return true
      const boundary = tail.match(/^[.;!]\s+/)
      return boundary !== null && consume(tail.slice(boundary[0].length), left.filter((other) => other !== key))
    })
  }
  const target = exactKey(text)
  return target !== "" && consume(target, keys)
}

function confirmedPerson(vault: Vault): string | undefined {
  return nameNeedsConfirm(vault) ? undefined : vault.person.name
}

/** Names are identity, not claims. A title and company may appear only when every cited fact is from that one confirmed job. */
function namesFor(cited: readonly OwnedFact[], vault: Vault): AllowedNames {
  const owners = [...new Map(cited.map((entry) => [entry.owner.item.id, entry.owner])).values()]
  const [only] = owners
  return {
    person: confirmedPerson(vault),
    projects: owners.flatMap((owner) => (owner.kind === "project" ? [owner.item.name] : [])),
    ...(owners.length === 1 && only.kind === "experience" && only.item.confirmed === true
      ? { role: { title: only.item.title, company: only.item.company } }
      : {}),
  }
}

function nameLines(names: AllowedNames): string[] {
  return [
    ...(names.person ? [`The person is ${names.person}`] : []),
    ...(names.projects ?? []).map((name) => `These facts are about the person's own project ${name}`),
    ...(names.role ? [`These facts are from the person's job: ${names.role.title} at ${names.role.company}`] : []),
    ...(names.jobTitle ? [`Wanted job: ${names.jobTitle}`] : []),
  ]
}

/** Work cited together from two places must not read as if one place was home to both. */
function mixesPlaces(text: string, cited: readonly OwnedFact[]): Problem | null {
  const owners = [...new Map(cited.map((entry) => [entry.owner.item.id, entry.owner])).values()]
  if (owners.length < 2) return null
  const lower = plainText(text).toLowerCase()
  const named = owners.flatMap((owner) => (owner.kind === "experience" ? [owner.item.company, owner.item.title] : [])).find((name) => lower.includes(plainText(name).toLowerCase()))
  return named ? { reason: "changed_meaning", detail: named } : null
}

const supportFact = ({ fact, owner }: OwnedFact) => ({ text: fact.text, kind: fact.kind, ownProject: owner.kind === "project" })

interface TaglinePlan {
  outcome?: Outcome
  item?: EntailmentItem
}

/**
 * The tagline has no citations, so it is held to everything the user confirmed.
 * Once it names an employer, the wanted job title is off limits: "Staff engineer at Acme" would be a false job.
 */
function planTagline(text: string, vault: Vault, facts: FactIndex, options: CheckOptions): TaglinePlan {
  const confirmed = [...facts.values()].filter(isUsable)
  if (confirmed.some((entry) => isExactText(text, [entry.fact.text]))) return { outcome: { state: "exact" } }

  const lower = plainText(text).toLowerCase()
  const job = vault.experience.find((item) => item.confirmed === true && lower.includes(plainText(item.company).toLowerCase()))
  const names: AllowedNames = {
    person: confirmedPerson(vault),
    projects: vault.projects.filter((project) => project.facts.some((fact) => fact.confirmed)).map((project) => project.name),
    ...(job ? { role: { title: job.title, company: job.company } } : options.jobTitle ? { jobTitle: plainJobTitle(options.jobTitle) } : {}),
  }
  const skills = vault.skills.filter((skill) => skill.confirmed).map((skill) => skill.name)
  const issue = findProblem(text, [...confirmed.map(supportFact), ...skills.map((name) => ({ text: name }))], names)
  if (issue) return { outcome: issue }
  return {
    item: {
      text,
      facts: [...nameLines(names), ...confirmed.map((entry) => entry.fact.text), ...(skills.length ? [`Skills: ${skills.join(", ")}`] : [])],
    },
  }
}

const isProblem = (outcome: Outcome): outcome is Exclude<Outcome, { state: SentenceState }> => "reason" in outcome

function fromVerdict(verdict: Verdict, onUnavailable: NonNullable<CheckOptions["onUnavailable"]>): Outcome {
  if (verdict === "supported") return { state: "ai" }
  if (verdict === "rejected") return { reason: "ai_rejected" }
  return onUnavailable === "mark" ? { state: "not_checked" } : { reason: "ai_unavailable" }
}

/**
 * Checks every sentence against the facts it cites.
 *
 * A sentence that is the user's own confirmed fact, word for word, is `exact` and needs nothing else.
 * Any other sentence needs the code check and an AI answer for that very sentence. No answer is never approval.
 *
 * `vault` may be the whole vault or `usableVault(vault)`: only confirmed facts, names and jobs count either way.
 * Text in `clean` is either the text that was sent in or the exact text of a confirmed fact it cited. Nothing is written here.
 */
export async function checkDraft(draft: Draft, vault: Vault, llm?: LLMClient, options: CheckOptions = {}): Promise<CheckedDraft> {
  const facts = indexFacts(vault)
  const onUnavailable = options.onUnavailable ?? "use_exact_fact"
  const items: Item[] = [
    ...draft.about.map((sentence): Item => ({ list: "about", sentence })),
    ...draft.projects.flatMap(({ projectId, sentences }) => sentences.map((sentence): Item => ({ list: "projects", projectId, sentence }))),
    ...draft.resumeBullets.map((sentence): Item => ({ list: "resumeBullets", sentence })),
    ...draft.note.map((sentence): Item => ({ list: "note", sentence })),
  ]

  const outcomes = new Map<Item, Outcome>()
  const waiting: Item[] = []
  const questions: EntailmentItem[] = []
  for (const item of items) {
    const citation = citationProblem(item, facts)
    if (citation) {
      outcomes.set(item, { reason: citation })
      continue
    }
    const cited = citedFacts(item.sentence, facts)
    const texts = cited.map((entry) => entry.fact.text)
    if (isExactText(item.sentence.text, texts)) {
      outcomes.set(item, { state: "exact" })
      continue
    }
    const names = namesFor(cited, vault)
    const issue = mixesPlaces(item.sentence.text, cited) ?? findProblem(item.sentence.text, cited.map(supportFact), names)
    if (issue) {
      outcomes.set(item, issue)
      continue
    }
    waiting.push(item)
    questions.push({ text: item.sentence.text, facts: [...texts, ...nameLines(names)] })
  }

  const hasTagline = draft.tagline.trim() !== ""
  const tagline = hasTagline ? planTagline(draft.tagline, vault, facts, options) : {}
  if (tagline.item) questions.push(tagline.item)

  const verdicts = await askEntailment(llm, questions)
  waiting.forEach((item, index) => outcomes.set(item, fromVerdict(verdicts[index], onUnavailable)))
  const taglineOutcome = tagline.item ? fromVerdict(verdicts[waiting.length], onUnavailable) : tagline.outcome

  const removed: Removed[] = []
  const states: Record<string, SentenceState> = {}

  let cleanTagline = ""
  if (taglineOutcome && isProblem(taglineOutcome)) removed.push({ section: "tagline", text: draft.tagline, ...taglineOutcome })
  else if (taglineOutcome) {
    cleanTagline = draft.tagline
    states[sentencePath("tagline")] = taglineOutcome.state
  }

  const settle = (own: Item[], pathOf: (index: number) => string): Sentence[] => {
    const kept: Sentence[] = []
    const shown = new Set(own.filter((item) => !isProblem(outcomes.get(item) ?? { reason: "unsupported" })).map((item) => exactKey(item.sentence.text)))
    const keep = (sentence: Sentence, state: SentenceState) => {
      states[pathOf(kept.length)] = state
      kept.push(sentence)
    }
    for (const item of own) {
      const outcome = outcomes.get(item) ?? { reason: "unsupported" }
      if (!isProblem(outcome)) {
        keep(item.sentence, outcome.state)
        continue
      }
      const mayReplace = outcome.reason === "ai_unavailable" || (options.replaceRejected === true && citationProblem(item, facts) === null)
      const spare = mayReplace ? citedFacts(item.sentence, facts).find((entry) => !shown.has(exactKey(entry.fact.text)))?.fact : undefined
      removed.push({
        section: SECTION[item.list],
        ...(item.projectId ? { projectId: item.projectId } : {}),
        text: item.sentence.text,
        reason: outcome.reason,
        ...(outcome.detail ? { detail: outcome.detail.slice(0, 200) } : {}),
        ...(spare ? { replacedWith: spare.text } : {}),
      })
      if (!spare) continue
      shown.add(exactKey(spare.text))
      keep({ text: spare.text, factIds: [spare.id] }, "exact")
    }
    return kept
  }

  const inList = (list: List) => items.filter((item) => item.list === list)
  // One entry per project, so that two entries can never share a sentence path.
  const projectIds = [...new Set(draft.projects.map((project) => project.projectId))]
  const clean: Draft = {
    tagline: cleanTagline,
    about: settle(inList("about"), (index) => sentencePath("about", index)),
    projects: projectIds.map((projectId) => ({
      projectId,
      sentences: settle(inList("projects").filter((item) => item.projectId === projectId), (index) => sentencePath("projects", index, projectId)),
    })),
    resumeBullets: settle(inList("resumeBullets"), (index) => sentencePath("resumeBullets", index)),
    note: settle(inList("note"), (index) => sentencePath("note", index)),
  }
  return { clean, removed, states }
}
