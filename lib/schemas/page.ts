import { z } from "zod"

/** building: Vercel is working. live: the address was opened and shows this version. */
export const pageStatusSchema = z.enum(["building", "live", "unverified", "failed", "removed", "taken_down", "remove_failed"])
export type PageStatus = z.infer<typeof pageStatusSchema>

/** One public page for one application. It keeps its own Vercel project and address for its whole life. */
export const pageRecordSchema = z
  .object({
    version: z.number().int().positive(),
    id: z.string().min(8).max(64),
    vaultId: z.string().min(8).max(64),
    /** Missing for a page made before each job had its own address. */
    applicationId: z.string().uuid().optional(),
    projectName: z.string().min(1).max(100),
    host: z.string().max(253).optional(),
    jobTitle: z.string().max(200),
    company: z.string().max(200).optional(),
    status: pageStatusSchema,
    deploymentId: z.string().max(200).optional(),
    /** Short hash printed inside the page, so the app can see which version an address shows. */
    buildId: z.string().max(64).optional(),
    applicationVersion: z.number().int().positive().optional(),
    /** False by default: search engines are asked to stay away. */
    indexable: z.boolean(),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
  })
  .strict()
export type PageRecord = z.infer<typeof pageRecordSchema>

/** What the browser sees. No vault id. */
export type PageView = Omit<PageRecord, "vaultId" | "version" | "projectName" | "deploymentId"> & { url?: string }

export function pageUrl(page: Pick<PageRecord, "host">): string | undefined {
  return page.host ? `https://${page.host}` : undefined
}
