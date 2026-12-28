import { draftTexts, type DraftText } from "@/lib/applications/draft-texts"
import type { ApplicationView } from "@/lib/applications/requests"
import { buildResumeModel, type ResumeModel } from "@/lib/outputs/resume"
import type { SentenceState } from "@/lib/schemas/tailor"
import type { Vault } from "@/lib/schemas/vault"
import { selectedVault } from "@/lib/tailor/selected-vault"
import { usableVault } from "@/lib/vault/usable"
import { factIndex, type FactRef } from "./jobs-fit"

export interface ReadingSentence {
  path: string
  text: string
  factIds: string[]
  facts: FactRef[]
  state: SentenceState
  /** Not in the page, resume or note right now, because a fact behind it changed or is gone. */
  leftOut: boolean
}

export interface ReadingProject {
  id: string
  name: string
  sentences: ReadingSentence[]
}

export interface Reading {
  tagline: ReadingSentence | null
  about: ReadingSentence[]
  projects: ReadingProject[]
  resume: ReadingSentence[]
  note: ReadingSentence[]
}

/** The text of a job as sentences, each with the facts under it. */
export function readingOf(application: ApplicationView, vault: Vault): Reading {
  const facts = factIndex(vault)
  const names = new Map(vault.projects.map((project) => [project.id, project.name]))
  const leftOut = new Set(application.leftOut)
  const texts = draftTexts(application.draft)
  const toSentence = (item: DraftText): ReadingSentence => ({
    path: item.path,
    text: item.text,
    factIds: item.factIds,
    facts: item.factIds.flatMap((id) => facts.get(id) ?? []),
    state: application.check.states[item.path] ?? "not_checked",
    leftOut: leftOut.has(item.path),
  })
  const of = (section: DraftText["section"]) => texts.filter((item) => item.section === section)
  return {
    tagline: of("tagline").map(toSentence)[0] ?? null,
    about: of("about").map(toSentence),
    projects: application.draft.projects.map(({ projectId }) => ({
      id: projectId,
      name: names.get(projectId) ?? "A project you removed",
      sentences: of("project").filter((item) => item.projectId === projectId).map(toSentence),
    })),
    resume: of("resume").map(toSentence),
    note: of("note").map(toSentence),
  }
}

export function allSentences(reading: Reading): ReadingSentence[] {
  return [...(reading.tagline ? [reading.tagline] : []), ...reading.about, ...reading.projects.flatMap((item) => item.sentences), ...reading.resume, ...reading.note]
}

/** What the server prints on the resume, as data, so the browser can print it as real text on its own pages. */
export function resumeModelOf(application: ApplicationView, vault: Vault): ResumeModel {
  const reading = readingOf(application, vault)
  const keep = (items: ReadingSentence[]) => items.filter((item) => !item.leftOut).map(({ text, factIds }) => ({ text, factIds }))
  const projects = reading.projects.map((item) => ({ projectId: item.id, sentences: keep(item.sentences) })).filter((item) => item.sentences.length > 0)
  const shown = new Set(projects.map((item) => item.projectId))
  return buildResumeModel({
    vault: usableVault(selectedVault(vault, application.selection)),
    draft: { tagline: reading.tagline && !reading.tagline.leftOut ? reading.tagline.text : "", about: [], projects, resumeBullets: keep(reading.resume), note: [] },
    job: application.job,
    picks: application.picks.filter((pick) => shown.has(pick.projectId)),
  })
}

export interface FactOwner {
  type: "project" | "experience"
  id: string
  name: string
}

/** Where a new fact can go so that this job may use it. */
export function factOwners(application: ApplicationView, vault: Vault): FactOwner[] {
  return [
    ...vault.projects.map((item) => ({ type: "project" as const, id: item.id, name: item.name })),
    ...vault.experience
      .filter((item) => item.confirmed === true && application.selection.experience.includes(item.id))
      .map((item) => ({ type: "experience" as const, id: item.id, name: `${item.title}, ${item.company}` })),
  ]
}

/** The best guess for a sentence: the project it is written under, or the owner of the fact it used. */
export function likelyOwner(sentence: ReadingSentence, owners: readonly FactOwner[]): FactOwner | undefined {
  const projectId = sentence.path.startsWith("projects.") ? sentence.path.slice("projects.".length, sentence.path.lastIndexOf(".")) : undefined
  const id = projectId ?? sentence.facts[0]?.ownerId
  return owners.find((owner) => owner.id === id) ?? owners[0]
}

/** After another tab changed the job: where the sentence with this text is now, or null when it is gone. */
export function findSentence(reading: Reading, before: Pick<ReadingSentence, "path" | "text">): ReadingSentence | null {
  const all = allSentences(reading)
  const section = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("."))) || path
  return all.find((item) => section(item.path) === section(before.path) && item.text === before.text) ?? all.find((item) => item.path === before.path) ?? null
}
