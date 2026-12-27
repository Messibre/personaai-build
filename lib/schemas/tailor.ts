import { z } from "zod"
import { draftSchema } from "./draft"

export const gapSchema = z
  .object({
    requirementId: z.string().min(1).max(128),
    label: z.string().min(1).max(300),
    level: z.enum(["must", "nice"]),
    message: z.string().min(1).max(500),
  })
  .strict()
export type Gap = z.infer<typeof gapSchema>

/**
 * Why a sentence did not stay as it was.
 * - unknown_fact, unconfirmed_fact: it cites something the user never confirmed
 * - number_mismatch: a number, unit or count differs from the facts
 * - unsupported: it says something the cited facts do not
 * - changed_meaning: the words are in the facts, but together they say something else
 * - ai_rejected: the code found no problem, the AI check did
 * - ai_unavailable: the AI check could not run
 */
export const removedReasonSchema = z.enum([
  "unknown_fact",
  "unconfirmed_fact",
  "number_mismatch",
  "unsupported",
  "changed_meaning",
  "ai_rejected",
  "ai_unavailable",
])

export const removedSchema = z
  .object({
    section: z.enum(["tagline", "about", "project", "resume", "note"]),
    projectId: z.string().min(1).max(128).optional(),
    text: z.string(),
    reason: removedReasonSchema,
    /** The word or number without support, when the code check found one. */
    detail: z.string().max(200).optional(),
    /** The user's own fact that is shown in its place, when there is one. */
    replacedWith: z.string().optional(),
  })
  .strict()
export type Removed = z.infer<typeof removedSchema>

/**
 * How each piece of text in `clean` was checked. Keys are sentence paths, see `sentencePath`.
 * - exact: the text is the user's own confirmed fact, word for word
 * - ai: it passed the code checks and the AI check
 * - not_checked: the AI check could not run. It must be shown as "Not checked" and must never be published.
 */
export const sentenceStateSchema = z.enum(["exact", "ai", "not_checked"])
export type SentenceState = z.infer<typeof sentenceStateSchema>

export const checkResultSchema = z
  .object({
    clean: draftSchema,
    removed: z.array(removedSchema),
    /** One entry for every sentence in `clean`, and for the tagline when it is not empty. A missing entry means "nobody checked it". */
    states: z.record(z.string(), sentenceStateSchema).optional(),
  })
  .strict()
export type CheckResult = z.infer<typeof checkResultSchema>
/** What `checkDraft` returns: the states are always there. */
export type CheckedDraft = CheckResult & { states: Record<string, SentenceState> }

export type SentenceSection = "about" | "resumeBullets" | "note"

export function sentencePath(section: "tagline"): string
export function sentencePath(section: SentenceSection, index: number): string
export function sentencePath(section: "projects", index: number, projectId: string): string
export function sentencePath(section: "tagline" | "projects" | SentenceSection, index = 0, projectId = ""): string {
  if (section === "tagline") return "tagline"
  return section === "projects" ? `projects.${projectId}.${index}` : `${section}.${index}`
}
