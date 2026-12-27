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

export const removedSchema = z
  .object({
    section: z.enum(["tagline", "about", "project", "resume", "note"]),
    projectId: z.string().min(1).max(128).optional(),
    text: z.string(),
    reason: z.enum(["unknown_fact", "unconfirmed_fact", "number_mismatch", "unsupported"]),
  })
  .strict()
export type Removed = z.infer<typeof removedSchema>

export const checkResultSchema = z
  .object({
    clean: draftSchema,
    removed: z.array(removedSchema),
  })
  .strict()
export type CheckResult = z.infer<typeof checkResultSchema>

/**
 * How each piece of text in `clean` was checked. Keys are sentence paths, see `sentencePath`.
 * - exact: the text is the user's own confirmed fact, word for word
 * - ai: it passed the code checks and the AI check
 * - not_checked: the AI check could not run. It must be shown as "Not checked" and must never be published.
 */
export const sentenceStateSchema = z.enum(["exact", "ai", "not_checked"])
export type SentenceState = z.infer<typeof sentenceStateSchema>

export type SentenceSection = "about" | "resumeBullets" | "note"

export function sentencePath(section: "tagline"): string
export function sentencePath(section: SentenceSection, index: number): string
export function sentencePath(section: "projects", index: number, projectId: string): string
export function sentencePath(section: "tagline" | "projects" | SentenceSection, index = 0, projectId = ""): string {
  if (section === "tagline") return "tagline"
  return section === "projects" ? `projects.${projectId}.${index}` : `${section}.${index}`
}
