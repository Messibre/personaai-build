import { randomInt } from "node:crypto"
import { keys, sha256, StorageError, type KV } from "@/lib/kv"
import { pageRecordSchema, pageUrl, type PageRecord, type PageStatus, type PageView } from "@/lib/schemas/page"

/** Longer than any request may run, so a lock never ends while its owner still works. */
export const LOCK_SECONDS = 90
const LOCK_WAIT_MS = 300

/** Kept on a page whose vault was deleted while the page could not be removed. */
export const DELETED_VAULT = "deleted-vault"

export const isPageId = (value: string) => /^[a-f0-9]{24}$/.test(value)

/** The same job always gives the same id, so two clicks can only ever make one page. */
export function pageIdFor(vaultId: string, applicationId: string): string {
  return sha256(`page:${vaultId}:${applicationId}`).slice(0, 24)
}

/** Made from the old project name, so two vaults can never both own one old page. */
export function olderPageId(projectName: string): string {
  return sha256(`older-page:${projectName}`).slice(0, 24)
}

export function nameSlug(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
  return slug || "me"
}

/** The random part means nobody can work out one address from another, or from the name. */
export function newProjectName(personName: string): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789"
  const random = Array.from({ length: 10 }, () => alphabet[randomInt(alphabet.length)]).join("")
  return `portfolio-${nameSlug(personName).replace(/-+$/, "")}-${random}`
}

function parse(raw: string): PageRecord {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    throw new StorageError("corrupt", "A saved page could not be read.")
  }
  const result = pageRecordSchema.safeParse(value)
  if (!result.success) throw new StorageError("corrupt", "A saved page could not be read.")
  return result.data
}

export async function readPage(id: string, kv: KV): Promise<PageRecord | null> {
  const raw = await kv.get(keys.page(id))
  return raw === null ? null : parse(raw)
}

/** False when the page exists already. The lists go first: an id without a page is ignored, a page without an id would be lost. */
export async function createPage(page: Omit<PageRecord, "version">, kv: KV): Promise<boolean> {
  const next = pageRecordSchema.parse({ ...page, version: 1 })
  await kv.addToSet(keys.allPages, next.id)
  await kv.addToSet(keys.pages(next.vaultId), next.id)
  return kv.replaceVersion(keys.page(next.id), null, JSON.stringify(next))
}

/** Applies `edit` to the newest copy. `edit` returns null when the change no longer makes sense. */
export async function changePage(id: string, kv: KV, edit: (page: PageRecord) => PageRecord | null): Promise<PageRecord | null> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const current = await readPage(id, kv)
    const edited = current && edit(current)
    if (!current || !edited) return null
    const next = pageRecordSchema.parse({ ...edited, version: current.version + 1 })
    if (await kv.replaceVersion(keys.page(id), current.version, JSON.stringify(next))) return next
  }
  throw new StorageError("io", "The page is being changed by someone else. Please try again.")
}

async function readPages(ids: string[], kv: KV): Promise<PageRecord[]> {
  const rows = await kv.mget(ids.map((id) => keys.page(id)))
  const pages = rows.flatMap((raw) => {
    if (raw === null) return []
    try {
      return [parse(raw)]
    } catch {
      console.error("[pages] skipped a damaged record")
      return []
    }
  })
  return pages.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function pagesOfVault(vaultId: string, kv: KV): Promise<PageRecord[]> {
  return (await readPages(await kv.members(keys.pages(vaultId)), kv)).filter((page) => page.vaultId === vaultId)
}

export async function everyPage(kv: KV): Promise<PageRecord[]> {
  return readPages(await kv.members(keys.allPages), kv)
}

export async function forgetPage(page: PageRecord, kv: KV): Promise<void> {
  await kv.del(keys.page(page.id))
  await kv.removeFromSet(keys.pages(page.vaultId), page.id)
  await kv.removeFromSet(keys.allPages, page.id)
}

export function toPageView(page: PageRecord): PageView {
  const { vaultId: _vaultId, version: _version, projectName: _projectName, deploymentId: _deploymentId, ...view } = page
  const url = pageUrl(page)
  return { ...view, ...(url ? { url } : {}) }
}

/* ---------- one worker at a time per page ---------- */

export type Release = () => Promise<void>

/** Ends on its own after LOCK_SECONDS, so a crash cannot block a page forever. */
export async function lockPage(id: string, kv: KV, wait: (ms: number) => Promise<void>, tries = 1): Promise<Release | null> {
  const key = keys.flag(`page-lock:${id}`)
  const token = crypto.randomUUID()
  for (let attempt = 0; attempt < tries; attempt += 1) {
    if (attempt > 0) await wait(LOCK_WAIT_MS)
    if (await kv.setIfAbsent(key, token, { ttlSeconds: LOCK_SECONDS })) {
      return async () => {
        if ((await kv.get(key)) === token) await kv.del(key)
      }
    }
  }
  return null
}

/* ---------- small switches ---------- */

const PAUSED = keys.flag("publishing-paused")

export async function isPaused(kv: KV): Promise<boolean> {
  return (await kv.get(PAUSED)) !== null
}

export async function setPaused(paused: boolean, kv: KV): Promise<void> {
  if (paused) await kv.set(PAUSED, "1")
  else await kv.del(PAUSED)
}

/** Set while a page the owner took down is still online because Vercel did not remove it. */
export const stillOnlineKey = (id: string) => keys.flag(`page-still-online:${id}`)

/** Set when the site owner took a page of this vault down. A second job with the same text must not bring it back. */
export const blockedVaultKey = (vaultId: string) => keys.flag(`publishing-blocked:${sha256(vaultId)}`)

/** Plain words for each state. The interface may show them as they are. */
export const PAGE_MESSAGES: Record<PageStatus, string> = {
  building: "We are putting this page online. This usually takes less than a minute.",
  live: "This page is online. We opened the address and saw this version.",
  unverified: "We could not confirm that the address shows this version yet. It may show an older version, or nothing. Please check again in a few minutes.",
  failed: "This version could not be put online. If the page was online before, the address may still show the older version. You can publish again.",
  removed: "This page is no longer online.",
  taken_down: "This page was taken down by the site owner. It cannot be published again.",
  remove_failed: "We could not confirm that this page is gone. It may still be online. Please try to remove it again.",
}
