import { getKV, keys, type KV } from "@/lib/kv"
import { applicationRecordSchema, type ApplicationRecord } from "@/lib/schemas/application"
import { pageRecordSchema, type PageRecord } from "@/lib/schemas/page"
import type { z } from "zod"

const READ_AT_ONCE = 20

/** Everything saved for a vault next to the vault itself. A damaged row is skipped and counted. */
async function readRows<T>(rowKeys: string[], schema: z.ZodType<T>, kv: KV): Promise<{ rows: T[]; unreadable: number }> {
  const rows: T[] = []
  let unreadable = 0
  for (let start = 0; start < rowKeys.length; start += READ_AT_ONCE) {
    for (const raw of await kv.mget(rowKeys.slice(start, start + READ_AT_ONCE))) {
      if (raw === null) continue
      const parsed = schema.safeParse(parseJson(raw))
      if (parsed.success) rows.push(parsed.data)
      else unreadable += 1
    }
  }
  return { rows, unreadable }
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}

export async function readApplications(vaultId: string, kv: KV = getKV()): Promise<{ rows: ApplicationRecord[]; unreadable: number }> {
  const ids = await kv.members(keys.applications(vaultId))
  return readRows(ids.map((id) => keys.application(vaultId, id)), applicationRecordSchema, kv)
}

export async function readPages(vaultId: string, kv: KV = getKV()): Promise<{ rows: PageRecord[]; unreadable: number }> {
  const ids = await kv.members(keys.pages(vaultId))
  return readRows(ids.map((id) => keys.page(id)), pageRecordSchema, kv)
}

/** Pages a visitor can open, or may be able to open soon. */
export async function listPublicPages(vaultId: string, kv: KV = getKV()): Promise<PageRecord[]> {
  const { rows } = await readPages(vaultId, kv)
  return rows.filter((page) => ["building", "live", "unverified", "remove_failed"].includes(page.status))
}

/**
 * A task has the same id as the application it makes, so this must run while the applications are still listed.
 * A task that never made one holds no user text and expires on its own.
 */
export async function deleteTasks(vaultId: string, kv: KV = getKV()): Promise<void> {
  const ids = await kv.members(keys.applications(vaultId))
  await kv.del(...ids.flatMap((id) => [keys.task(vaultId, id), keys.task(vaultId, `${id}:decision`)]))
}
