import { getKV, keys, StorageError, type KV } from "@/lib/kv"
import { applicationRecordSchema, type ApplicationRecord, type ApplicationSummary } from "@/lib/schemas/application"
import type { Application } from "@/lib/schemas/vault"

function parse(raw: string): ApplicationRecord {
  const result = applicationRecordSchema.safeParse(JSON.parse(raw))
  if (!result.success) throw new StorageError("corrupt", "A saved job could not be read.")
  return result.data
}

export async function getApplication(vaultId: string, id: string, kv: KV = getKV()): Promise<ApplicationRecord | null> {
  const raw = await kv.get(keys.application(vaultId, id))
  return raw === null ? null : parse(raw)
}

/** Creates (expected null) or updates. The stored version is always `expected + 1`. */
export async function saveApplication(
  record: ApplicationRecord,
  expected: number | null,
  kv: KV = getKV(),
): Promise<{ ok: true; record: ApplicationRecord } | { ok: false; code: "version_conflict" }> {
  const next = applicationRecordSchema.parse({ ...record, version: (expected ?? 0) + 1 })
  const saved = await kv.replaceVersion(keys.application(next.vaultId, next.id), expected, JSON.stringify(next))
  if (!saved) return { ok: false, code: "version_conflict" }
  await kv.addToSet(keys.applications(next.vaultId), next.id)
  return { ok: true, record: next }
}

/** Newest first. A damaged record is left out rather than hiding all the others. */
export async function listApplications(vaultId: string, kv: KV = getKV()): Promise<ApplicationRecord[]> {
  const ids = await kv.members(keys.applications(vaultId))
  const rows = await kv.mget(ids.map((id) => keys.application(vaultId, id)))
  const records = rows.flatMap((raw) => {
    if (raw === null) return []
    try {
      return [parse(raw)]
    } catch {
      console.error("[applications] skipped a damaged record")
      return []
    }
  })
  return records.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function deleteApplication(vaultId: string, id: string, kv: KV = getKV()): Promise<void> {
  await kv.del(keys.application(vaultId, id))
  await kv.removeFromSet(keys.applications(vaultId), id)
}

export async function deleteAllApplications(vaultId: string, kv: KV = getKV()): Promise<void> {
  const ids = await kv.members(keys.applications(vaultId))
  await kv.del(...ids.map((id) => keys.application(vaultId, id)), keys.applications(vaultId))
}

export function toApplicationSummary(record: ApplicationRecord): ApplicationSummary {
  return {
    id: record.id,
    jobTitle: record.job.title,
    ...(record.company ? { company: record.company } : {}),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

/** For the return-loop metrics, which count saved jobs together with the older entries in the vault. */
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
