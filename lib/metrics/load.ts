import { getKV, keys, sha256, type KV } from "@/lib/kv"
import type { Vault } from "@/lib/schemas/vault"
import { readApplications } from "@/lib/vault/contents"
import { getLegacySource, listLegacyIds } from "@/lib/vault/legacy"
import { toMetricApplication } from "@/lib/applications/store"
import { loadVault } from "@/lib/vault/repo"

const READ_AT_ONCE = 10

async function inBatches<T>(items: readonly T[], work: (item: T) => Promise<Vault | null>): Promise<{ vaults: Vault[]; unreadable: number }> {
  const vaults: Vault[] = []
  let unreadable = 0
  for (let start = 0; start < items.length; start += READ_AT_ONCE) {
    for (const result of await Promise.allSettled(items.slice(start, start + READ_AT_ONCE).map(work))) {
      if (result.status === "rejected") unreadable += 1
      else if (result.value) vaults.push(result.value)
    }
  }
  return { vaults, unreadable }
}

/** Every vault with all its jobs, new and old, including vaults that still wait in the old storage. */
export async function loadVaultsForMetrics(kv: KV = getKV()): Promise<{ vaults: Vault[]; unreadable: number }> {
  const [ids, legacyIds] = await Promise.all([kv.members(keys.vaultIndex), listLegacyIds(kv)])
  const legacy = getLegacySource(kv)

  const current = await inBatches(ids, async (id) => {
    const stored = await loadVault(id, kv)
    if (!stored) return null
    const saved = (await readApplications(id, kv)).rows.map(toMetricApplication)
    return { ...stored.vault, applications: [...stored.vault.applications, ...saved] }
  })
  const waiting = await inBatches(legacyIds, async (oldId) => {
    // A link means that the move has started. The new copy is counted once it is there.
    const link = await kv.get(keys.link(sha256(oldId)))
    const movedTo = link ? (JSON.parse(link) as { vaultId?: string }).vaultId : undefined
    return movedTo && ids.includes(movedTo) ? null : legacy.read(oldId)
  })
  return { vaults: [...current.vaults, ...waiting.vaults], unreadable: current.unreadable + waiting.unreadable }
}
