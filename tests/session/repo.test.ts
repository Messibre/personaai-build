import { describe, expect, it } from "vitest"
import { MemoryKV, keys, sha256 } from "@/lib/kv"
import { requireSession, startSession, VAULT_REF_HEADER } from "@/lib/session/session"
import { createVault, loadVault, markLinkSaved, openLink, readLink, replaceLink, saveVault, type LegacySource } from "@/lib/vault/repo"
import { mergeImport } from "@/lib/ingest/merge"
import type { Vault } from "@/lib/schemas/vault"
import { reviewItems } from "@/lib/vault/usable"
import { loadAlexVault } from "../vault/helpers"

const noLegacy: LegacySource = { read: async () => null, remove: async () => undefined }

function legacyWith(vault: Vault) {
  const store = new Map([[vault.id, vault]])
  const source: LegacySource = { read: async (id) => store.get(id) ?? null, remove: async (id) => void store.delete(id) }
  return { store, source }
}

async function requestFor(kv: MemoryKV, session: { vaultId: string; linkHash: string }, init: RequestInit = {}) {
  const cookie = (await startSession(new Request("http://localhost/"), session, kv)).split(";")[0]
  return new Request("http://localhost/api/vault", { ...init, headers: { cookie, ...(init.headers as Record<string, string>) } })
}

describe("a vault without a name", () => {
  it("asks for the name with an empty field, and takes the name from an import", async () => {
    const { vault } = (await createVault("", new MemoryKV())).stored
    expect(reviewItems(vault)).toMatchObject([{ id: "name", text: "" }])
    const imported = mergeImport(vault, { personName: "Alex Chen" })
    expect(reviewItems(imported)).toMatchObject([{ id: "name", text: "Alex Chen" }])
  })
})

describe("private links", () => {
  it("stores only a hash of the secret", async () => {
    const kv = new MemoryKV()
    const { secret, stored } = await createVault("Alex", kv)
    const everything = JSON.stringify([await kv.get(keys.link(sha256(secret))), await kv.get(keys.vault(stored.vault.id))])
    expect(everything).not.toContain(secret)
    expect(await kv.get(keys.link(secret))).toBeNull()
    expect(await openLink(secret, kv, noLegacy)).toMatchObject({ vaultId: stored.vault.id, legacy: false })
  })

  it("does not open with the internal vault id", async () => {
    const kv = new MemoryKV()
    const { stored } = await createVault("Alex", kv)
    expect(await openLink(stored.vault.id, kv, noLegacy)).toBeNull()
  })

  it("stops the old link and its sessions when a new link is made", async () => {
    const kv = new MemoryKV()
    const { secret, linkHash, stored } = await createVault("Alex", kv)
    const request = await requestFor(kv, { vaultId: stored.vault.id, linkHash })
    expect((await requireSession(request, kv)).ok).toBe(true)
    const next = await replaceLink(stored.vault.id, linkHash, kv)
    expect(await openLink(secret, kv, noLegacy)).toBeNull()
    expect(await requireSession(request, kv)).toMatchObject({ ok: false, response: { status: 401 } })
    expect(await openLink(next.secret, kv, noLegacy)).toMatchObject({ vaultId: stored.vault.id })
  })

  it("records that the user has the link only when they paste the right one", async () => {
    const kv = new MemoryKV()
    const { secret, linkHash } = await createVault("Alex", kv)
    expect(await markLinkSaved("wrong-secret-value", linkHash, kv)).toBe(false)
    expect(await markLinkSaved(secret, linkHash, kv)).toBe(true)
    expect((await readLink(linkHash, kv))?.savedAt).toBeTruthy()
  })
})

describe("old ?id= links", () => {
  it("moves the vault to a new id, removes the old copy, and keeps the old link working", async () => {
    const kv = new MemoryKV()
    const old = loadAlexVault()
    const { store, source } = legacyWith(old)
    const first = await openLink(old.id, kv, source)
    expect(first?.legacy).toBe(true)
    expect(first?.vaultId).not.toBe(old.id)
    expect(store.size).toBe(0)
    const moved = await loadVault(first!.vaultId, kv)
    expect({ ...moved!.vault, id: old.id }).toEqual(old)
    expect(moved!.meta.legacyHash).toBe(sha256(old.id).slice(0, 8))
    expect(await openLink(old.id, kv, source)).toEqual(first)
  })

  it("moves once when two tabs open it together", async () => {
    const kv = new MemoryKV()
    const old = loadAlexVault()
    const { source } = legacyWith(old)
    const [a, b] = await Promise.all([openLink(old.id, kv, source), openLink(old.id, kv, source)])
    expect(a?.vaultId).toBe(b?.vaultId)
    expect(await kv.members(keys.vaultIndex)).toEqual([a!.vaultId])
  })

  it("finishes a move that stopped half way", async () => {
    const kv = new MemoryKV()
    const old = loadAlexVault()
    const { store, source } = legacyWith(old)
    const broken: LegacySource = { ...source, remove: async () => { throw new Error("lost connection") } }
    await expect(openLink(old.id, kv, broken)).rejects.toThrow()
    const again = await openLink(old.id, kv, source)
    expect((await loadVault(again!.vaultId, kv))?.vault.person.name).toBe("Alex Chen")
    expect(store.size).toBe(0)
  })
})

describe("saving", () => {
  it("refuses a save made from an older version and returns the newer one", async () => {
    const kv = new MemoryKV()
    const { stored } = await createVault("Alex", kv)
    const rename = (name: string): Vault => ({ ...stored.vault, person: { ...stored.vault.person, name } })
    expect(await saveVault(rename("First tab"), 1, kv)).toMatchObject({ ok: true, stored: { version: 2 } })
    expect(await saveVault(rename("Second tab"), 1, kv)).toMatchObject({
      ok: false,
      code: "version_conflict",
      current: { version: 2, vault: { person: { name: "First tab" } } },
    })
  })
})

describe("requireSession", () => {
  it("refuses other sites, other vaults and no cookie", async () => {
    const kv = new MemoryKV()
    const { stored, linkHash } = await createVault("Alex", kv)
    const session = { vaultId: stored.vault.id, linkHash }
    const status = async (request: Request) => {
      const result = await requireSession(request, kv)
      return result.ok ? 200 : result.response.status
    }
    expect(await status(await requestFor(kv, session, { headers: { origin: "https://evil.example", host: "localhost" } }))).toBe(403)
    expect(await status(await requestFor(kv, session, { headers: { [VAULT_REF_HEADER]: "another-vault" } }))).toBe(409)
    expect(await status(new Request("http://localhost/api/vault"))).toBe(401)
    expect(await status(await requestFor(kv, session))).toBe(200)
  })
})
