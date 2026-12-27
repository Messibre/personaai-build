import { z } from "zod"
import { getKV, keys, sha256, StorageError, type KV } from "@/lib/kv"
import { VAULT_ID_PATTERN, vaultSchema, type Vault } from "@/lib/schemas/vault"
import { createSecret } from "@/lib/session/session"
import { createVaultId } from "./id"
import { getLegacySource, type LegacySource } from "./legacy"
import { checkVaultLimits } from "./limits"
import { createEmptyVault, DEFAULT_VAULT_NAME } from "./ops"

/*
 * Server only. A vault has an internal id (not a password) and a private link secret (the password).
 * The secret is never stored, only its hash.
 */

export interface VaultMeta {
  createdAt: string
  /** First 8 hex characters of sha256(old id). Old published pages have it in their project name. */
  legacyHash?: string
}

export interface StoredVault {
  vault: Vault
  version: number
  meta: VaultMeta
}

export interface LinkRecord {
  /** Links are changed with KV.replaceVersion, so a slow request cannot bring back a link that was replaced. */
  version: number
  vaultId: string
  createdAt: string
  /** The secret was an old vault id, which may have been in browser history and server logs. */
  legacy?: boolean
  /** Set when the user pasted the link back, so we know they have it. */
  savedAt?: string
  /** The old copy still has to be moved. Set only while a move is running. */
  moving?: boolean
}

export type SaveResult =
  | { ok: true; stored: StoredVault }
  | { ok: false; code: "version_conflict"; current: StoredVault }
  | { ok: false; code: "not_found" }
  | { ok: false; code: "too_much"; message: string }

export { getLegacySource, type LegacySource } from "./legacy"

const storedVaultSchema = z.object({
  version: z.number().int().positive(),
  meta: z.object({ createdAt: z.string(), legacyHash: z.string().optional() }),
  vault: vaultSchema,
})
const linkRecordSchema = z.object({
  version: z.number().int().positive(),
  vaultId: z.string(),
  createdAt: z.string(),
  legacy: z.boolean().optional(),
  savedAt: z.string().optional(),
  moving: z.boolean().optional(),
})

function parseRow<T>(raw: string, schema: z.ZodType<T>): T {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    throw new StorageError("corrupt", "This vault could not be read.")
  }
  const result = schema.safeParse(value)
  if (!result.success) throw new StorageError("corrupt", "This vault could not be read.")
  return result.data
}

export async function loadVault(vaultId: string, kv: KV = getKV()): Promise<StoredVault | null> {
  const raw = await kv.get(keys.vault(vaultId))
  return raw === null ? null : parseRow<StoredVault>(raw, storedVaultSchema)
}

async function putNew(vault: Vault, meta: VaultMeta, kv: KV): Promise<StoredVault> {
  const stored: StoredVault = { version: 1, meta, vault: vaultSchema.parse(vault) }
  await kv.replaceVersion(keys.vault(vault.id), null, JSON.stringify(stored))
  await kv.addToSet(keys.vaultIndex, vault.id)
  return stored
}

export async function createVault(name: string, kv: KV = getKV()): Promise<{ stored: StoredVault; secret: string; linkHash: string }> {
  const now = new Date().toISOString()
  // Without a name the vault gets a placeholder that is marked as not confirmed, so it is never shown as a fact.
  const empty = createEmptyVault(name.trim() || DEFAULT_VAULT_NAME)
  const vault: Vault = { ...empty, id: createVaultId(), ...(name.trim() ? {} : { person: { ...empty.person, nameConfirmed: false } }) }
  const stored = await putNew(vault, { createdAt: now }, kv)
  return { stored, ...(await addLink(vault.id, kv)) }
}

/** Saves only when nobody else saved since the caller read `baseVersion`. */
export async function saveVault(vault: Vault, baseVersion: number, kv: KV = getKV()): Promise<SaveResult> {
  const current = await loadVault(vault.id, kv)
  if (!current) return { ok: false, code: "not_found" }
  if (current.version !== baseVersion) return { ok: false, code: "version_conflict", current }
  const problem = checkVaultLimits(vault, current.vault)
  if (problem) return { ok: false, code: "too_much", message: problem }
  const stored: StoredVault = { version: baseVersion + 1, meta: current.meta, vault: vaultSchema.parse({ ...vault, updatedAt: new Date().toISOString() }) }
  if (await kv.replaceVersion(keys.vault(vault.id), baseVersion, JSON.stringify(stored))) return { ok: true, stored }
  const latest = await loadVault(vault.id, kv)
  return latest ? { ok: false, code: "version_conflict", current: latest } : { ok: false, code: "not_found" }
}

/** Removes the vault itself. Applications, pages and the link are removed by the delete route. */
export async function removeVault(vaultId: string, kv: KV = getKV()): Promise<void> {
  // Left first and for a short time: a slow tab that is still moving an old vault must not write it back.
  await kv.set(keys.deletedVault(sha256(vaultId)), "1", { ttlSeconds: 60 * 60 })
  await kv.del(keys.vault(vaultId))
  await kv.removeFromSet(keys.vaultIndex, vaultId)
}

/* ---------- private links ---------- */

export async function readLink(linkHash: string, kv: KV = getKV()): Promise<LinkRecord | null> {
  const raw = await kv.get(keys.link(linkHash))
  return raw === null ? null : parseRow<LinkRecord>(raw, linkRecordSchema)
}

/** False when the link was changed or removed since `record` was read. */
async function changeLink(linkHash: string, record: LinkRecord, change: Partial<LinkRecord>, kv: KV): Promise<boolean> {
  return kv.replaceVersion(keys.link(linkHash), record.version, JSON.stringify({ ...record, ...change, version: record.version + 1 }))
}

async function addLink(vaultId: string, kv: KV): Promise<{ secret: string; linkHash: string }> {
  const secret = createSecret()
  const linkHash = sha256(secret)
  const record: LinkRecord = { version: 1, vaultId, createdAt: new Date().toISOString() }
  await kv.replaceVersion(keys.link(linkHash), null, JSON.stringify(record))
  return { secret, linkHash }
}

/** The old link and every session that came from it stop working at once. */
export async function replaceLink(vaultId: string, oldHash: string, kv: KV = getKV()): Promise<{ secret: string; linkHash: string }> {
  const old = await readLink(oldHash, kv)
  if (!old) throw new StorageError("io", "This link was changed somewhere else.")
  // The new link is made first: if a later step fails, the user is not locked out.
  const next = await addLink(vaultId, kv)
  let won = true
  try {
    // Two tabs can ask at once. Only the one that takes the old link away may keep its new one.
    won = await changeLink(oldHash, old, { vaultId: "" }, kv)
  } catch (error) {
    // The answer was lost, so the old link may be gone already. Removing it is safe to repeat.
    console.error(`[vault] link change not confirmed error=${error instanceof Error ? error.name : "unknown"}`)
    await kv.del(keys.link(oldHash))
  }
  if (!won) {
    await kv.del(keys.link(next.linkHash))
    throw new StorageError("io", "This link was changed somewhere else.")
  }
  // An emptied link opens nothing, so a failure here only leaves a dead row behind.
  await kv.del(keys.link(oldHash)).catch(() => console.error("[vault] an old link row was not removed"))
  return next
}

/** True when the pasted secret is the one that opened this session. */
export async function markLinkSaved(secret: string, linkHash: string, kv: KV = getKV()): Promise<boolean> {
  if (sha256(secret) !== linkHash) return false
  const record = await readLink(linkHash, kv)
  return record !== null && changeLink(linkHash, record, { savedAt: new Date().toISOString() }, kv)
}

const SECRET_PATTERN = /^[A-Za-z0-9_-]{8,64}$/

/**
 * Opens a private link. An old ?id= value is accepted once more as a secret: the vault is copied to a
 * new internal id, read back, and only then is the old copy removed. Every step can be run again, so
 * a crash or two tabs at once cannot lose the vault.
 */
export async function openLink(
  secret: string,
  kv: KV = getKV(),
  legacy: LegacySource = getLegacySource(kv),
): Promise<{ vaultId: string; linkHash: string; legacy: boolean } | null> {
  if (!SECRET_PATTERN.test(secret)) return null
  const linkHash = sha256(secret)
  let link = await readLink(linkHash, kv)

  if (!link) {
    if (!VAULT_ID_PATTERN.test(secret) || !(await legacy.read(secret))) return null
    const claim: LinkRecord = { version: 1, vaultId: createVaultId(), createdAt: new Date().toISOString(), legacy: true, moving: true }
    await kv.setIfAbsent(keys.link(linkHash), JSON.stringify(claim))
    link = await readLink(linkHash, kv)
    if (!link) return null
  }

  if (link.moving) {
    const old = await legacy.read(secret)
    if (old) await putNew({ ...old, id: link.vaultId }, { createdAt: old.createdAt, legacyHash: linkHash.slice(0, 8) }, kv)
    if (!(await loadVault(link.vaultId, kv))) {
      if (old) throw new StorageError("io", "Your vault could not be moved yet. Nothing was lost. Please try again.")
      // Neither the old nor the new copy exists: the vault was deleted.
      return null
    }
    if (await kv.get(keys.deletedVault(sha256(link.vaultId)))) {
      await removeVault(link.vaultId, kv)
      await legacy.remove(secret)
      return null
    }
    // The mark goes last: if removing the old copy fails, the next open tries again.
    await legacy.remove(secret)
    // Another tab may have finished the move first. Then this changes nothing.
    await changeLink(linkHash, link, { moving: undefined }, kv)
  } else if (!(await loadVault(link.vaultId, kv))) {
    return null
  }
  return { vaultId: link.vaultId, linkHash, legacy: link.legacy === true }
}
