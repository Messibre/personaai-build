import { afterEach, describe, expect, it, vi } from "vitest"
import { MemoryKV, StorageError, keys, sha256 } from "@/lib/kv"
import { createVault, loadVault, markLinkSaved, openLink, readLink, removeVault, replaceLink, type LegacySource } from "@/lib/vault/repo"
import { loadAlexVault } from "../vault/helpers"

const noLegacy: LegacySource = { read: async () => null, remove: async () => undefined }
afterEach(() => { vi.restoreAllMocks() })

describe("private links when two requests meet", () => {
  it("leaves exactly one link when two tabs ask for a new one", async () => {
    const kv = new MemoryKV()
    const { linkHash, stored } = await createVault("Alex", kv)
    const results = await Promise.allSettled([replaceLink(stored.vault.id, linkHash, kv), replaceLink(stored.vault.id, linkHash, kv)])
    const made = results.flatMap((result) => (result.status === "fulfilled" ? [result.value.secret] : []))
    expect(made).toHaveLength(1)
    expect(await openLink(made[0], kv, noLegacy)).toMatchObject({ vaultId: stored.vault.id })
  })

  it("does not bring a replaced link back to life", async () => {
    const kv = new MemoryKV()
    const { secret, linkHash, stored } = await createVault("Alex", kv)
    // Another tab replaces the link between the read and the write of "I saved it".
    const get = kv.get.bind(kv)
    vi.spyOn(kv, "get").mockImplementationOnce(async (key) => {
      const row = await get(key)
      await replaceLink(stored.vault.id, linkHash, kv)
      return row
    })
    expect(await markLinkSaved(secret, linkHash, kv)).toBe(false)
    expect(await openLink(secret, kv, noLegacy)).toBeNull()
  })

  it("does not lock the user out when the answer of the storage is lost", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const kv = new MemoryKV()
    const { secret, linkHash, stored } = await createVault("Alex", kv)
    const replace = kv.replaceVersion.bind(kv)
    let calls = 0
    vi.spyOn(kv, "replaceVersion").mockImplementation(async (...args) => {
      const done = await replace(...args)
      if (++calls === 2) throw new StorageError("io", "timeout")
      return done
    })
    const next = await replaceLink(stored.vault.id, linkHash, kv)
    expect(await openLink(next.secret, kv, noLegacy)).toMatchObject({ vaultId: stored.vault.id })
    expect(await openLink(secret, kv, noLegacy)).toBeNull()
  })
})

describe("records that cannot be read", () => {
  it("says so with a storage error, for a vault and for a link", async () => {
    const kv = new MemoryKV()
    await kv.set(keys.vault("vault-damaged"), "{broken")
    await expect(loadVault("vault-damaged", kv)).rejects.toMatchObject({ code: "corrupt" })
    await kv.set(keys.link("abc"), '{"vaultId":5}')
    await expect(readLink("abc", kv)).rejects.toMatchObject({ code: "corrupt" })
  })

  it("a slow tab does not write an old vault back after it was deleted", async () => {
    const kv = new MemoryKV()
    const old = loadAlexVault()
    let stored: typeof old | null = old
    const legacy: LegacySource = { read: async () => stored, remove: async () => void (stored = null) }
    const slow: LegacySource = {
      ...legacy,
      read: async () => {
        const copy = stored
        // The other tab moves the vault, and the person deletes it, while this tab still holds the old copy.
        const opened = await openLink(old.id, kv, legacy)
        if (opened) {
          await kv.del(keys.link(opened.linkHash))
          await removeVault(opened.vaultId, kv)
        }
        return copy
      },
    }
    // This tab made its claim before, so it goes on with the move.
    await kv.set(keys.link(sha256(old.id)), JSON.stringify({ version: 1, vaultId: "new-internal-id-0001", createdAt: new Date().toISOString(), legacy: true, moving: true }))
    expect(await openLink(old.id, kv, slow)).toBeNull()
    expect(await kv.members(keys.vaultIndex)).toEqual([])
    expect(await loadVault("new-internal-id-0001", kv)).toBeNull()
  })

  it("a link whose vault was deleted opens nothing", async () => {
    const kv = new MemoryKV()
    const { secret, stored } = await createVault("Alex", kv)
    await kv.del(keys.vault(stored.vault.id))
    expect(await openLink(secret, kv, noLegacy)).toBeNull()
    // The same for an old link that was claimed but whose vault is gone.
    const old = loadAlexVault()
    await kv.set(keys.link(sha256(old.id)), JSON.stringify({ version: 1, vaultId: "gone-vault", createdAt: "x", legacy: true, moving: true }))
    expect(await openLink(old.id, kv, noLegacy)).toBeNull()
  })
})
