import { getKV, keys, sha256, StorageError, upstashConfig, type KV } from "@/lib/kv"
import { VAULT_ID_PATTERN, vaultSchema, type Vault } from "@/lib/schemas/vault"
import { createSecret } from "@/lib/session/session"
import { FileVaultStore } from "./file-store"
import { createVaultId } from "./id"
import { checkVaultLimits } from "./limits"
import { createEmptyVault } from "./ops"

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

/** Where vaults from before feat/hardening live. */
export interface LegacySource {
  read(oldId: string): Promise<Vault | null>
  remove(oldId: string): Promise<void>
}

export function getLegacySource(kv: KV = getKV()): LegacySource {
  if (upstashConfig()) {
    return {
      async read(oldId) {
        const raw = await kv.get(keys.legacyVault(oldId))
        return raw === null ? null : parseVault(JSON.parse(raw))
      },
      async remove(oldId) {
        await kv.del(keys.legacyVault(oldId))
        await kv.removeFromSet(keys.legacyIndex, oldId)
      },
    }
  }
  const files = new FileVaultStore()
  return { read: (oldId) => files.get(oldId), remove: (oldId) => files.delete(oldId) }
}

function parseVault(value: unknown): Vault {
  const result = vaultSchema.safeParse(value)
  if (!result.success) throw new StorageError("corrupt", "This vault could not be read.")
  return result.data
}

function parseStored(raw: string): StoredVault {
  const row = JSON.parse(raw) as StoredVault
  return { vault: parseVault(row.vault), version: row.version, meta: row.meta }
}

export async function loadVault(vaultId: string, kv: KV = getKV()): Promise<StoredVault | null> {
  const raw = await kv.get(keys.vault(vaultId))
  return raw === null ? null : parseStored(raw)
}

async function putNew(vault: Vault, meta: VaultMeta, kv: KV): Promise<StoredVault> {
  const stored: StoredVault = { version: 1, meta, vault: vaultSchema.parse(vault) }
  await kv.replaceVersion(keys.vault(vault.id), null, JSON.stringify(stored))
  await kv.addToSet(keys.vaultIndex, vault.id)
  return stored
}

export async function createVault(name: string, kv: KV = getKV()): Promise<{ stored: StoredVault; secret: string; linkHash: string }> {
  const now = new Date().toISOString()
  const vault: Vault = { ...createEmptyVault(name), id: createVaultId() }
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
  await kv.del(keys.vault(vaultId))
  await kv.removeFromSet(keys.vaultIndex, vaultId)
}

/* ---------- private links ---------- */

export async function readLink(linkHash: string, kv: KV = getKV()): Promise<LinkRecord | null> {
  const raw = await kv.get(keys.link(linkHash))
  return raw === null ? null : (JSON.parse(raw) as LinkRecord)
}

async function writeLink(linkHash: string, record: LinkRecord, kv: KV): Promise<void> {
  await kv.set(keys.link(linkHash), JSON.stringify(record))
}

async function addLink(vaultId: string, kv: KV): Promise<{ secret: string; linkHash: string }> {
  const secret = createSecret()
  const linkHash = sha256(secret)
  await writeLink(linkHash, { vaultId, createdAt: new Date().toISOString() }, kv)
  return { secret, linkHash }
}

/** The old link and every session that came from it stop working at once. */
export async function replaceLink(vaultId: string, oldHash: string, kv: KV = getKV()): Promise<{ secret: string; linkHash: string }> {
  const next = await addLink(vaultId, kv)
  await kv.del(keys.link(oldHash))
  return next
}

/** True when the pasted secret is the one that opened this session. */
export async function markLinkSaved(secret: string, linkHash: string, kv: KV = getKV()): Promise<boolean> {
  if (sha256(secret) !== linkHash) return false
  const record = await readLink(linkHash, kv)
  if (!record) return false
  await writeLink(linkHash, { ...record, savedAt: new Date().toISOString() }, kv)
  return true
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
    const claim: LinkRecord = { vaultId: createVaultId(), createdAt: new Date().toISOString(), legacy: true, moving: true }
    await kv.setIfAbsent(keys.link(linkHash), JSON.stringify(claim))
    link = await readLink(linkHash, kv)
    if (!link) return null
  }

  if (link.moving) {
    const old = await legacy.read(secret)
    if (old) await putNew({ ...old, id: link.vaultId }, { createdAt: old.createdAt, legacyHash: linkHash.slice(0, 8) }, kv)
    if (!(await loadVault(link.vaultId, kv))) throw new StorageError("io", "Your vault could not be moved yet. Nothing was lost. Please try again.")
    // The mark goes last: if removing the old copy fails, the next open tries again.
    await legacy.remove(secret)
    await writeLink(linkHash, { ...link, moving: undefined }, kv)
  }
  return { vaultId: link.vaultId, linkHash, legacy: link.legacy === true }
}
