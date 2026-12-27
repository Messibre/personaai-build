import { getKV, keys, StorageError, type KV } from "@/lib/kv"
import { pageRecordSchema, type PageRecord } from "@/lib/schemas/page"

/** Anything that is, or may still be, open to the public. "Could not be removed" counts as public. */
function isPublic(page: PageRecord): boolean {
  if (page.status === "removed" || page.status === "taken_down") return false
  // A failed first build never had an address. A failed update still shows the earlier version.
  return page.status !== "failed" || page.host !== undefined
}

export async function hasPublicPage(vaultId: string, applicationId: string, kv: KV = getKV()): Promise<boolean> {
  const ids = await kv.members(keys.pages(vaultId))
  const rows = await kv.mget(ids.map((id) => keys.page(id)))
  return rows.some((raw) => {
    if (raw === null) return false
    const page = pageRecordSchema.safeParse(JSON.parse(raw))
    // A page we cannot read may be public, so the job must not be deleted.
    if (!page.success) throw new StorageError("corrupt", "A page record could not be read.")
    return page.data.applicationId === applicationId && isPublic(page.data)
  })
}
