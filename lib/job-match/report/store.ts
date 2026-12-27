import { z } from "zod"
import { getKV, keys, type KV } from "@/lib/kv"
import type { EvidenceLedger } from "./ledger"

const ONE_DAY_SECONDS = 24 * 60 * 60

/**
 * Only what the cover letter needs. The posting, the resume and the evidence are personal,
 * so they are not kept after the answer is sent.
 */
const fitReportSchema = z.object({
  roleTitle: z.string(),
  topRequirement: z.string().optional(),
  firstGap: z.string().optional(),
  firstValue: z.string().optional(),
  projects: z.array(z.object({ id: z.string(), name: z.string(), covers: z.array(z.string()) })),
})
export type FitReport = z.infer<typeof fitReportSchema>

export function toFitReport(ledger: EvidenceLedger): FitReport {
  return fitReportSchema.parse({
    roleTitle: ledger.roleTitle,
    topRequirement: ledger.requirements[0]?.label,
    firstGap: ledger.checks.find((check) => check.status === "missing")?.requirement.label,
    firstValue: ledger.values[0],
    projects: ledger.selectedProjects.map(({ project, covers }) => ({ id: project.id, name: project.name, covers: covers.slice(0, 2) })),
  })
}

export async function saveFitReport(id: string, report: FitReport, kv: KV = getKV()): Promise<void> {
  await kv.set(keys.fitReport(id), JSON.stringify(report), { ttlSeconds: ONE_DAY_SECONDS })
}

export async function getFitReport(id: string, kv: KV = getKV()): Promise<FitReport | null> {
  const raw = await kv.get(keys.fitReport(id))
  return raw === null ? null : fitReportSchema.parse(JSON.parse(raw))
}
