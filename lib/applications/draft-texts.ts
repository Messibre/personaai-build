import type { Draft, Sentence } from "@/lib/schemas/draft"
import { sentencePath, type Removed, type SentenceState } from "@/lib/schemas/tailor"

/** One piece of text in a draft, with the path that names it everywhere else. */
export interface DraftText {
  path: string
  section: Removed["section"]
  projectId?: string
  text: string
  /** Empty for the tagline: it is backed by the vault as a whole. */
  factIds: string[]
}

export function draftTexts(draft: Draft): DraftText[] {
  const list = (section: "about" | "resume" | "note", key: "about" | "resumeBullets" | "note", sentences: Sentence[]): DraftText[] =>
    sentences.map((sentence, index) => ({ path: sentencePath(key, index), section, ...sentence }))
  return [
    ...(draft.tagline ? [{ path: sentencePath("tagline"), section: "tagline" as const, text: draft.tagline, factIds: [] }] : []),
    ...list("about", "about", draft.about),
    ...draft.projects.flatMap(({ projectId, sentences }) =>
      sentences.map((sentence, index) => ({
        path: sentencePath("projects", index, projectId),
        section: "project" as const,
        projectId,
        ...sentence,
      })),
    ),
    ...list("resume", "resumeBullets", draft.resumeBullets),
    ...list("note", "note", draft.note),
  ]
}

/** The reverse of `draftTexts`. A project with no text left is dropped. */
export function draftFromTexts(texts: readonly DraftText[]): Draft {
  const of = (section: Removed["section"]) => texts.filter((item) => item.section === section)
  const sentences = (items: readonly DraftText[]): Sentence[] => items.map(({ text, factIds }) => ({ text, factIds }))
  const projects = of("project")
  return {
    tagline: of("tagline")[0]?.text ?? "",
    about: sentences(of("about")),
    projects: [...new Set(projects.map((item) => item.projectId ?? ""))].map((projectId) => ({
      projectId,
      sentences: sentences(projects.filter((item) => item.projectId === projectId)),
    })),
    resumeBullets: sentences(of("resume")),
    note: sentences(of("note")),
  }
}

export type CheckedText = DraftText & { state: SentenceState }

/** Rebuilds a draft after a change. Paths move when a sentence is removed, so states move with their text. */
export function rebuildDraft(texts: readonly CheckedText[]): { draft: Draft; states: Record<string, SentenceState> } {
  const draft = draftFromTexts(texts)
  const states = Object.fromEntries(draftTexts(draft).map((item, index) => [item.path, texts[index].state]))
  return { draft, states }
}
