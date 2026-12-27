import { z } from "zod"
import { colorSchemeSchema, templateSchema, type ApplicationRecord } from "@/lib/schemas/application"
import { jobProfileSchema, projectPickSchema } from "@/lib/schemas/job"
import { gapSchema, type Removed } from "@/lib/schemas/tailor"
import { contentSelectionSchema } from "@/lib/schemas/tailoring-preferences"
import { MAX_PICKS } from "@/lib/tailor/limits"

/* Shapes shared by the job routes and the browser. Nothing here is server-only. */

const versionSchema = z.number().int().positive()
const postingSchema = z.string().max(200_000)
const companySchema = z.string().trim().max(200)

export const MAX_EDIT_CHARS = 400

export const analyzeRequestSchema = z.object({ postingText: postingSchema }).strict()

export const generateRequestSchema = z
  .object({
    requestId: z.uuid().toLowerCase(),
    postingText: postingSchema,
    company: companySchema.optional(),
    job: jobProfileSchema,
    /** Accepted, but the server works the gaps out again from the stored vault. */
    gaps: z.array(gapSchema).max(200).optional(),
    picks: z.array(projectPickSchema).max(MAX_PICKS),
    selection: contentSelectionSchema,
    template: templateSchema,
    colorScheme: colorSchemeSchema,
  })
  .strict()
export type GenerateRequest = z.infer<typeof generateRequestSchema>

export const cancelRequestSchema = z.object({ requestId: z.uuid().toLowerCase() }).strict()

export const applicationPatchSchema = z
  .object({
    version: versionSchema,
    /** An empty string removes the company. */
    company: companySchema.optional(),
    template: templateSchema.optional(),
    colorScheme: colorSchemeSchema.optional(),
    selection: contentSelectionSchema.optional(),
    feedback: z.object({ accurate: z.boolean(), note: z.string().trim().max(500).optional() }).strict().optional(),
  })
  .strict()
export type ApplicationPatch = z.infer<typeof applicationPatchSchema>

export const editRequestSchema = z
  .object({
    version: versionSchema,
    path: z.string().min(1).max(200),
    /** Empty text removes the sentence. */
    text: z.string().max(5_000),
    factIds: z.array(z.string().min(1).max(128)).max(20),
  })
  .strict()
export type EditRequest = z.infer<typeof editRequestSchema>

export const recheckRequestSchema = z.object({ version: versionSchema }).strict()

export type TaskStage = "writing" | "checking" | "saving"
export type TaskEvent =
  | { type: "stage"; stage: TaskStage }
  | { type: "done"; applicationId: string }
  | { type: "error"; code: string; error: string; retry: boolean }

export interface ApplicationOutputs {
  portfolioHtml: string
  resumeHtml: string
  resumeText: string
  noteText: string
  noteWordCount: number
}

export type ApplicationView = Omit<ApplicationRecord, "vaultId"> & {
  outputs: ApplicationOutputs
  /** Why it cannot be published right now, or null. */
  blocked: null | "not_checked" | "facts_changed" | "check_expired" | "name_not_confirmed"
  /** Paths of text that is left out of the outputs because a fact behind it changed or is gone. */
  leftOut: string[]
}

export interface EditResult {
  status: "supported" | "not_checked" | "unsupported"
  reason?: Removed["reason"]
  detail?: string
}

/** How many imported items still need a look before they may be used. */
export interface UnconfirmedCounts {
  name: number
  facts: number
  experience: number
  education: number
  skills: number
  projectDetails: number
}
