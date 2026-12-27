import fs from "node:fs/promises"
import path from "node:path"
import { dataDir, getKV, keys, StorageError, upstashConfig, type KV } from "@/lib/kv"
import { VAULT_ID_PATTERN, vaultSchema, type Vault } from "@/lib/schemas/vault"

/*
 * Vaults saved before feat/hardening. Their id was in the address and was the only password.
 * They are only read here, to move them. Nothing writes this format any more.
 */
export interface LegacySource {
  read(oldId: string): Promise<Vault | null>
  remove(oldId: string): Promise<void>
}

function parseLegacy(raw: string, oldId: string): Vault {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    throw new StorageError("corrupt", "This vault could not be read.")
  }
  const result = vaultSchema.safeParse(value)
  if (!result.success || result.data.id !== oldId) throw new StorageError("corrupt", "This vault could not be read.")
  return result.data
}

/** The pattern has no dots and no slashes, so the path cannot leave the folder. */
function legacyFile(oldId: string): string {
  if (!VAULT_ID_PATTERN.test(oldId)) throw new StorageError("io", "Storage could not be read.")
  return path.join(/*turbopackIgnore: true*/ dataDir(), `${oldId}.json`)
}

const LOCAL_FILES: LegacySource = {
  async read(oldId) {
    let raw: string
    try {
      raw = await fs.readFile(legacyFile(oldId), "utf8")
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null
      throw new StorageError("io", "Storage could not be read.")
    }
    return parseLegacy(raw, oldId)
  },
  async remove(oldId) {
    try {
      await fs.rm(legacyFile(oldId), { force: true })
    } catch {
      throw new StorageError("io", "Storage could not be written.")
    }
  },
}

export function getLegacySource(kv: KV = getKV()): LegacySource {
  if (!upstashConfig()) return LOCAL_FILES
  return {
    async read(oldId) {
      const raw = await kv.get(keys.legacyVault(oldId))
      return raw === null ? null : parseLegacy(raw, oldId)
    },
    async remove(oldId) {
      await kv.del(keys.legacyVault(oldId))
      await kv.removeFromSet(keys.legacyIndex, oldId)
    },
  }
}

/** Old ids that were not moved yet. They are passwords: use them to read, never show or log them. */
export async function listLegacyIds(kv: KV = getKV()): Promise<string[]> {
  if (upstashConfig()) return kv.members(keys.legacyIndex)
  try {
    const names = await fs.readdir(/*turbopackIgnore: true*/ dataDir())
    return names.flatMap((name) => (name.endsWith(".json") && VAULT_ID_PATTERN.test(name.slice(0, -5)) ? [name.slice(0, -5)] : []))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return []
    throw new StorageError("io", "Storage could not be read.")
  }
}
