import { z } from "zod"
import { COLOR_SCHEMES, TEMPLATE_OPTIONS, type ColorScheme, type TemplateStyle } from "@/lib/types"
import { draftSchema } from "./draft"
import { jobProfileSchema, projectPickSchema } from "./job"
import { gapSchema, removedSchema, sentenceStateSchema } from "./tailor"
import { contentSelectionSchema } from "./tailoring-preferences"

const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/)

export const templateSchema = z.enum(TEMPLATE_OPTIONS.map((option) => option.id) as [TemplateStyle, ...TemplateStyle[]])
export const colorSchemeSchema = z.enum(Object.keys(COLOR_SCHEMES) as [ColorScheme, ...ColorScheme[]])

/**
 * Proof that the server checked exactly this draft against exactly these facts.
 * It is written by the server only. The browser never sends a draft to publish, only an application id.
 */
export const checkStampSchema = z
  .object({
    checkedAt: z.string().datetime(),
    /** After this the draft must be checked again before it can be published. */
    expiresAt: z.string().datetime(),
    vaultVersion: z.number().int().nonnegative(),
    /** SHA-256 of the canonical JSON of the draft that was checked. */
    draftHash: sha256Schema,
    /** Fact id -> SHA-256 of the fact text at the time of the check. */
    facts: z.record(z.string(), sha256Schema),
    /** Sentence path -> how it was checked. Every sentence in the draft has one entry. */
    states: z.record(z.string(), sentenceStateSchema),
  })
  .strict()
export type CheckStamp = z.infer<typeof checkStampSchema>

export const applicationRecordSchema = z
  .object({
    /** Bumped on every save. Also the version KV.replaceVersion compares. */
    version: z.number().int().positive(),
    id: z.string().uuid(),
    vaultId: z.string().min(8).max(64),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
    company: z.string().max(200).optional(),
    postingText: z.string().max(200_000),
    postingHash: sha256Schema,
    job: jobProfileSchema,
    gaps: z.array(gapSchema),
    picks: z.array(projectPickSchema).max(4),
    selection: contentSelectionSchema,
    template: templateSchema,
    colorScheme: colorSchemeSchema,
    draft: draftSchema,
    removed: z.array(removedSchema),
    check: checkStampSchema,
    feedback: z.object({ accurate: z.boolean(), note: z.string().max(500).optional() }).strict().optional(),
  })
  .strict()
export type ApplicationRecord = z.infer<typeof applicationRecordSchema>

export interface ApplicationSummary {
  id: string
  jobTitle: string
  company?: string
  createdAt: string
  updatedAt: string
}
