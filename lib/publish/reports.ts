import { z } from "zod"
import { keys, type KV } from "@/lib/kv"
import { everyPage, isPageId } from "./store"

/** Why a visitor reports a page. The report form shows the labels. */
export const REPORT_REASONS = {
  not_true: "It says things that are not true",
  private_data: "It shows someone's private details",
  impersonation: "It pretends to be someone else",
  harmful: "It is harmful or offensive",
  other: "Something else",
} as const

const KEEP_SECONDS = 180 * 24 * 60 * 60
const PAGE_ADDRESS = /^(?:https:\/\/)?[a-z0-9-]+\.vercel\.app\/?$/i

export const reportRequestSchema = z
  .object({
    /** A page id from the link at the bottom of a page, or the address of the page. */
    page: z.string().trim().max(200).refine((value) => isPageId(value) || PAGE_ADDRESS.test(value), "Not a page id or address"),
    reason: z.enum(Object.keys(REPORT_REASONS) as [keyof typeof REPORT_REASONS, ...(keyof typeof REPORT_REASONS)[]]),
    details: z.string().trim().max(1000).optional(),
  })
  .strict()
export type ReportRequest = z.infer<typeof reportRequestSchema>

const reportSchema = reportRequestSchema.extend({ id: z.string(), createdAt: z.string(), pageId: z.string().optional() })
export type Report = z.infer<typeof reportSchema>

/** Nothing about the person who reports is stored, not even a hashed address. */
export async function saveReport(input: ReportRequest, kv: KV, now: number): Promise<void> {
  const host = isPageId(input.page) ? null : input.page.toLowerCase().replace(/^https:\/\/|\/$/g, "")
  const pages = await everyPage(kv)
  const pageId = pages.find((page) => (host ? page.host === host : page.id === input.page))?.id
  const report: Report = { ...input, ...(host ? { page: `https://${host}` } : {}), id: crypto.randomUUID(), createdAt: new Date(now).toISOString(), ...(pageId ? { pageId } : {}) }
  await kv.addToSet(keys.reports, report.id)
  await kv.set(keys.report(report.id), JSON.stringify(report), { ttlSeconds: KEEP_SECONDS })
}

/** Newest first. Ids of reports that ended are dropped from the list here. */
export async function listReports(kv: KV): Promise<Report[]> {
  const ids = await kv.members(keys.reports)
  const rows = await kv.mget(ids.map((id) => keys.report(id)))
  const reports: Report[] = []
  for (const [index, raw] of rows.entries()) {
    if (raw === null) {
      await kv.removeFromSet(keys.reports, ids[index])
      continue
    }
    const parsed = reportSchema.safeParse(JSON.parse(raw))
    if (parsed.success) reports.push(parsed.data)
    else console.error("[reports] skipped a damaged record")
  }
  return reports.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}
