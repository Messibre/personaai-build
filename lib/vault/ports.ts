import { getKV, keys, type KV } from "@/lib/kv"
import type { ApplicationRecord } from "@/lib/schemas/application"
import { pageUrl } from "@/lib/schemas/page"
import type { Application } from "@/lib/schemas/vault"
import { listPublicPages } from "./contents"

/* Stand-ins for code other branches own. Everything the merge has to swap for the vault routes is here. */

export interface RemovedPage {
  url: string
  jobTitle: string
  removed: boolean
}

// lead: swap after merging hardening/publishing (lib/publish/service.ts).
// Nothing is removed here, and the answer says so.
export async function removePagesForVault(vaultId: string): Promise<RemovedPage[]> {
  return (await listPublicPages(vaultId)).map((page) => ({ url: pageUrl(page) ?? "", jobTitle: page.jobTitle, removed: false }))
}

// lead: swap after merging hardening/applications (lib/applications/store.ts).
export async function deleteAllApplications(vaultId: string, kv: KV = getKV()): Promise<void> {
  const ids = await kv.members(keys.applications(vaultId))
  await kv.del(...ids.map((id) => keys.application(vaultId, id)), keys.applications(vaultId))
}

// lead: swap after merging hardening/applications (lib/applications/store.ts).
export function toMetricApplication(record: ApplicationRecord): Application {
  return {
    id: record.id,
    createdAt: record.createdAt,
    jobTitle: record.job.title,
    jobTextHash: record.postingHash,
    ...(record.company ? { company: record.company } : {}),
    ...(record.feedback ? { feedback: record.feedback } : {}),
  }
}
