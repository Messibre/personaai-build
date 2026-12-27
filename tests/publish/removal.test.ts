import { afterEach, describe, expect, it, vi } from "vitest"
import { keys } from "@/lib/kv"
import { adminPages, findOlderPages, OLDER_PAGE_TITLE, removePagesForVault, takeDownPage, unpublishPage } from "@/lib/publish/removal"
import { getPage, listPages, previewPage, publishPage } from "@/lib/publish/service"
import { deleteProject } from "@/lib/publish/vercel"
import { APP_A, APP_B, PROVIDER_SECRET, setUp, VAULT_ID } from "./helpers"

const errors = vi.spyOn(console, "error").mockImplementation(() => undefined)
afterEach(() => void errors.mockClear())

type World = Awaited<ReturnType<typeof setUp>>
const HASH = "1a2b3c4d"

async function online(world: World, applicationId = APP_A) {
  const result = await publishPage(world.input({ applicationId }), world.deps)
  if (!result.ok) throw new Error(result.code)
  const checked = await getPage(VAULT_ID, result.page.id, world.deps)
  if (!checked.ok) throw new Error(checked.code)
  return checked.page
}

describe("unpublish", () => {
  it("removes the page, checks the address and leaves other pages online", async () => {
    const world = await setUp()
    const [a, b] = [await online(world), await online(world, APP_B)]
    expect(await unpublishPage({ vaultId: VAULT_ID, pageId: a.id }, world.deps)).toMatchObject({ ok: true, page: { status: "removed" } })
    expect(world.vercel.sites.has(a.host ?? "")).toBe(false)
    expect(world.vercel.sites.has(b.host ?? "")).toBe(true)
  })

  it.each(["refuse_delete", "stale_delete", "no_answer", "down"] as const)("says so and keeps it when the page may still be online (%s)", async (mode) => {
    const world = await setUp()
    const page = await online(world)
    world.vercel.mode = mode
    const result = await unpublishPage({ vaultId: VAULT_ID, pageId: page.id }, world.deps)
    expect(result).toMatchObject({ ok: false, status: 502, code: "remove_failed", page: { status: "remove_failed", url: page.url } })
    expect(JSON.stringify([result, errors.mock.calls])).not.toContain(PROVIDER_SECRET)
    expect(await listPages(VAULT_ID, world.kv)).toMatchObject([{ status: "remove_failed" }])

    world.vercel.mode = "ok"
    world.vercel.sites.delete(page.host ?? "")
    expect(await unpublishPage({ vaultId: VAULT_ID, pageId: page.id }, world.deps)).toMatchObject({ ok: true, page: { status: "removed" } })
  })

  it("is not confused when a stranger takes the free address", async () => {
    const world = await setUp()
    const page = await online(world)
    world.vercel.mode = "stale_delete"
    world.vercel.sites.set(page.host ?? "", "<h1>A stranger</h1>")
    expect(await unpublishPage({ vaultId: VAULT_ID, pageId: page.id }, world.deps)).toMatchObject({ ok: true, page: { status: "removed" } })
  })

  it("refuses another vault's page", async () => {
    const world = await setUp()
    const page = await online(world)
    expect(await unpublishPage({ vaultId: "another-vault-0001", pageId: page.id }, world.deps)).toMatchObject({ status: 404 })
    expect(world.vercel.sites.has(page.host ?? "")).toBe(true)
  })

  it("can be published again at the same address", async () => {
    const world = await setUp()
    const before = await online(world)
    await unpublishPage({ vaultId: VAULT_ID, pageId: before.id }, world.deps)
    expect(await online(world)).toMatchObject({ id: before.id, url: before.url, status: "live" })
  })

  it("never deletes a project this app did not make", async () => {
    const world = await setUp()
    await expect(deleteProject("personaai", { token: "t", fetchImpl: world.vercel.fetch })).rejects.toMatchObject({ code: "config" })
    expect(world.vercel.calls).toEqual([])
  })
})

describe("deleting a vault", () => {
  it("removes every page and forgets them", async () => {
    const world = await setUp({ legacyHash: HASH })
    const old = world.vercel.addOldPage(`portfolio-alex-chen-${HASH}`)
    const [a, b] = [await online(world), await online(world, APP_B)]
    const removed = await removePagesForVault(VAULT_ID, world.deps)
    expect(removed).toHaveLength(3)
    expect(removed).toEqual(expect.arrayContaining([
      { url: a.url, jobTitle: a.jobTitle, removed: true }, { url: b.url, jobTitle: b.jobTitle, removed: true }, { url: `https://${old}`, jobTitle: OLDER_PAGE_TITLE, removed: true },
    ]))
    expect(world.vercel.sites.size).toBe(0)
    expect(await world.kv.members(keys.allPages)).toEqual([])
    expect(await world.kv.get(keys.page(a.id))).toBeNull()
  })

  it("keeps a page it could not remove for the owner, without the vault, the job or the company", async () => {
    const world = await setUp()
    const page = await online(world)
    world.vercel.mode = "refuse_delete"
    expect(await removePagesForVault(VAULT_ID, world.deps)).toEqual([{ url: page.url, jobTitle: page.jobTitle, removed: false }])
    expect(await world.kv.members(keys.pages(VAULT_ID))).toEqual([])
    const raw = (await world.kv.get(keys.page(page.id))) ?? ""
    for (const secret of [VAULT_ID, APP_A, page.jobTitle, "Northwind", "Alex Chen"]) expect(raw).not.toContain(secret)
    expect(await adminPages(world.deps)).toMatchObject([{ id: page.id, url: page.url, status: "remove_failed", vaultDeleted: true, stillOnline: true }])

    world.vercel.mode = "ok"
    expect(await takeDownPage(page.id, world.deps)).toMatchObject({ ok: true })
    expect(await adminPages(world.deps)).toEqual([])
  })

  it("removes a page that was still being published when the vault was deleted", async () => {
    const world = await setUp()
    world.vercel.beforeDeploy = async () => {
      await removePagesForVault(VAULT_ID, world.deps)
      await world.kv.del(keys.vault(VAULT_ID))
    }
    expect(await publishPage(world.input(), world.deps)).toMatchObject({ ok: false, code: "page_removed" })
    expect(world.vercel.projects.size).toBe(0)
    expect(world.vercel.sites.size).toBe(0)
  })
})

describe("pages made before each job had its own", () => {
  it("offers the old page, also after the person changed their name", async () => {
    const world = await setUp({ legacyHash: HASH })
    const current = world.vercel.addOldPage(`portfolio-alex-chen-${HASH}`)
    const earlier = world.vercel.addOldPage(`portfolio-alexander-${HASH}`)
    world.vercel.addOldPage("portfolio-someone-99999999")
    expect(await findOlderPages(VAULT_ID, world.deps)).toBe("done")
    await findOlderPages(VAULT_ID, world.deps)
    const pages = await listPages(VAULT_ID, world.kv)
    expect(pages.map((page) => page.host).sort()).toEqual([current, earlier].sort())
    for (const page of pages) {
      expect(page).toMatchObject({ status: "live", jobTitle: OLDER_PAGE_TITLE })
      expect(page.applicationId).toBeUndefined()
    }
  })

  it("is never touched by a new publish, and can be removed", async () => {
    const world = await setUp({ legacyHash: HASH })
    const host = world.vercel.addOldPage(`portfolio-alex-chen-${HASH}`)
    await findOlderPages(VAULT_ID, world.deps)
    await online(world)
    expect(world.vercel.sites.get(host)).toBe("<h1>Old page</h1>")
    expect(world.vercel.deployed(`portfolio-alex-chen-${HASH}`)).toEqual([])
    const old = (await listPages(VAULT_ID, world.kv)).find((page) => page.host === host)
    expect(await unpublishPage({ vaultId: VAULT_ID, pageId: old?.id ?? "" }, world.deps)).toMatchObject({ ok: true, page: { status: "removed" } })
    expect(world.vercel.sites.has(host)).toBe(false)
  })

  it("says it does not know when Vercel cannot be asked, and looks again next time", async () => {
    const world = await setUp({ legacyHash: HASH })
    world.vercel.addOldPage(`portfolio-alex-chen-${HASH}`)
    world.vercel.mode = "down"
    expect(await findOlderPages(VAULT_ID, world.deps)).toBe("unknown")
    expect(await removePagesForVault(VAULT_ID, world.deps)).toEqual([{ url: "", jobTitle: OLDER_PAGE_TITLE, removed: false }])
    world.vercel.mode = "ok"
    expect(await findOlderPages(VAULT_ID, world.deps)).toBe("done")
    expect(await listPages(VAULT_ID, world.kv)).toHaveLength(1)
  })

  it("asks Vercel nothing for a vault that never had one", async () => {
    const world = await setUp()
    expect(await findOlderPages(VAULT_ID, world.deps)).toBe("done")
    expect(world.vercel.calls).toEqual([])
  })
})

describe("taking a page down", () => {
  it("works by id or address, and the job cannot be published or previewed again", async () => {
    const world = await setUp()
    const [a, b] = [await online(world), await online(world, APP_B)]
    expect(await takeDownPage(a.id, world.deps)).toMatchObject({ ok: true, page: { status: "taken_down" } })
    expect(await takeDownPage(`${b.url}/`, world.deps)).toMatchObject({ ok: true, page: { id: b.id, status: "taken_down" } })
    expect(world.vercel.sites.size).toBe(0)
    expect(await publishPage(world.input(), world.deps)).toMatchObject({ ok: false, code: "taken_down", status: 403 })
    expect(await previewPage({ vaultId: VAULT_ID, applicationId: APP_A }, world.deps)).toMatchObject({ ok: false, code: "taken_down" })
    expect(await unpublishPage({ vaultId: VAULT_ID, pageId: a.id }, world.deps)).toMatchObject({ ok: true, page: { status: "taken_down" } })
  })

  it("blocks the job and shows that the page is still online when Vercel does not remove it", async () => {
    const world = await setUp()
    const page = await online(world)
    world.vercel.mode = "refuse_delete"
    expect(await takeDownPage(page.id, world.deps)).toMatchObject({ ok: false, code: "remove_failed", page: { status: "taken_down" } })
    expect(await adminPages(world.deps)).toMatchObject([{ status: "taken_down", stillOnline: true }])
    world.vercel.mode = "ok"
    expect(await publishPage(world.input(), world.deps)).toMatchObject({ code: "taken_down" })
    expect(await takeDownPage(page.id, world.deps)).toMatchObject({ ok: true })
    expect(await adminPages(world.deps)).toMatchObject([{ stillOnline: false }])
  })

  it("wins over a publish that is running", async () => {
    const world = await setUp()
    const page = await online(world)
    world.vercel.beforeDeploy = async () => void (await takeDownPage(page.id, world.deps))
    const applicationVersion = await world.change(APP_A, "ember")
    expect(await publishPage(world.input({ applicationVersion }), world.deps)).toMatchObject({ ok: false })
    expect(world.vercel.sites.size).toBe(0)
    expect(await adminPages(world.deps)).toMatchObject([{ status: "taken_down" }])
  })

  it("handles an old address nobody opened a vault for, but no other address", async () => {
    const world = await setUp()
    const host = world.vercel.addOldPage("portfolio-old-person-12345678")
    expect(await takeDownPage(`https://${host}`, world.deps)).toEqual({ ok: true, page: null })
    expect(world.vercel.projects.size).toBe(0)
    for (const target of ["https://example.com", "personaai.vercel.app", "f".repeat(24)]) {
      expect(await takeDownPage(target, world.deps)).toMatchObject({ ok: false, status: 404 })
    }
  })
})
