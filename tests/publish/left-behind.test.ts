import { describe, expect, it } from "vitest"
import { hasPublicPage } from "@/lib/applications/public-page"
import { keys } from "@/lib/kv"
import { guardHtml } from "@/lib/publish/html-guard"
import { adminPages, leavePagesOnline, removePagesForVault, takeDownPage } from "@/lib/publish/removal"
import { publishPage } from "@/lib/publish/service"
import { everyPage } from "@/lib/publish/store"
import { saveApplication } from "@/lib/applications/store"
import { APP_A, checkedApplication, setUp, VAULT_ID } from "./helpers"

/* Ways in which a page could stay online, or come back, without anybody knowing. Found by an outside review. */

const APP_C = "33333333-3333-4333-8333-333333333333"

describe("a page stays online and nobody knows", () => {
  it("vault deleted while Vercel works, and the clean-up is refused", async () => {
    const { deps, kv, vercel, input } = await setUp()
    vercel.beforeDeploy = async () => {
      expect(await removePagesForVault(VAULT_ID, deps)).toMatchObject([{ removed: true }])
      await kv.del(keys.vault(VAULT_ID))
      vercel.mode = "refuse_delete"
    }
    await publishPage(input(), deps)
    expect(vercel.sites.size).toBe(1)
    expect(await everyPage(kv), "a public page that is in no list").toHaveLength(1)
  })

  it("taken down while Vercel works, and the clean-up is refused", async () => {
    const { deps, kv, vercel, input } = await setUp()
    vercel.beforeDeploy = async () => {
      await takeDownPage((await everyPage(kv))[0].id, deps)
      vercel.mode = "refuse_delete"
    }
    await publishPage(input(), deps)
    expect(vercel.sites.size).toBe(1)
    expect((await adminPages(deps))[0].stillOnline).toBe(true)
  })

  it("Vercel made the page but its answer was lost: it is not called failed, and the job cannot be deleted", async () => {
    const { deps, kv, vercel, input } = await setUp()
    deps.vercel = {
      token: "tok",
      fetchImpl: async (url, init) => {
        const answer = await vercel.fetch(url, init)
        if (init.method === "POST" && url.includes("/deployments")) throw new TypeError("connection lost")
        return answer
      },
    }
    await publishPage(input(), deps)
    expect(vercel.sites.size).toBe(1)
    expect(await hasPublicPage(VAULT_ID, APP_A, kv)).toBe(true)
  })

  it("vault deleted during the first build, page kept: the user gets its address", async () => {
    const { deps, vercel, input } = await setUp()
    await publishPage(input(), deps)
    expect(vercel.sites.size).toBe(1)
    expect((await leavePagesOnline(VAULT_ID, deps))[0].url).not.toBe("")
  })
})

it("nothing of a vault is left when it is deleted while a publish starts", async () => {
  const { deps, kv, input } = await setUp()
  const count = deps.withinDailyCap
  let deleted = false
  deps.withinDailyCap = async (...args) => {
    if (!deleted) {
      deleted = true
      await removePagesForVault(VAULT_ID, deps)
      await kv.del(keys.vault(VAULT_ID))
    }
    return count(...args)
  }
  expect(await publishPage(input(), deps)).toMatchObject({ ok: false, code: "page_removed" })
  expect(await everyPage(kv)).toEqual([])
})

it("a page that was taken down does not come back as a second job with the same posting", async () => {
  const { deps, kv, vault, input } = await setUp()
  await publishPage(input(), deps)
  await takeDownPage((await everyPage(kv))[0].id, deps)
  await saveApplication(checkedApplication(vault, { id: APP_C }), null, kv)
  expect(await publishPage(input({ applicationId: APP_C }), deps)).toMatchObject({ ok: false })
})

it("a tagline that starts with JavaScript can be published", () => {
  expect(guardHtml('<!DOCTYPE html><meta name="description" content="JavaScript engineer"><p>x</p>', false)).toMatchObject({ ok: true })
})
