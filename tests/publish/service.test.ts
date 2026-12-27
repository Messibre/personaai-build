import { afterEach, describe, expect, it, vi } from "vitest"
import { keys, StorageError } from "@/lib/kv"
import { readBuildId } from "@/lib/publish/html-guard"
import { renderPortfolio } from "@/lib/applications/render"
import { DAILY_LIMITS, getPage, hasPublicPage, listPages, previewPage, publishPage, VERIFY_LIMIT_MS, type PageResult } from "@/lib/publish/service"
import { LOCK_SECONDS, pageIdFor, readPage, setPaused } from "@/lib/publish/store"
import { getDeployment, openPublishedPage } from "@/lib/publish/vercel"
import type { ApplicationRecord } from "@/lib/schemas/application"
import type { PageView } from "@/lib/schemas/page"
import type { ColorScheme } from "@/lib/types"
import { APP_A, APP_B, checkedApplication, PROVIDER_SECRET, setUp, VAULT_ID } from "./helpers"

const errors = vi.spyOn(console, "error").mockImplementation(() => undefined)
afterEach(() => void errors.mockClear())

type World = Awaited<ReturnType<typeof setUp>>

function pageOf(result: PageResult): PageView {
  if (!result.ok) throw new Error(`refused: ${result.code}`)
  return result.page
}

async function publishAndCheck(world: World, overrides = {}) {
  const page = pageOf(await publishPage(world.input(overrides), world.deps))
  return pageOf(await getPage(VAULT_ID, page.id, world.deps))
}

async function edit(world: World, change: (record: ApplicationRecord) => ApplicationRecord) {
  const key = keys.application(VAULT_ID, APP_A)
  await world.kv.set(key, JSON.stringify(change(JSON.parse((await world.kv.get(key)) ?? ""))))
}

describe("one page for each job", () => {
  it("gives two jobs two addresses, and publishing the second leaves the first alone", async () => {
    const world = await setUp()
    const first = await publishAndCheck(world)
    const second = await publishAndCheck(world, { applicationId: APP_B })
    expect(first.url).not.toBe(second.url)
    expect(world.vercel.sites.get(first.host ?? "")).toContain("<h2>ocean</h2>")
    expect(world.vercel.sites.get(second.host ?? "")).toContain("<h2>forest</h2>")
    expect(world.vercel.projects.size).toBe(2)
  })

  it("uses a project name with a random end", async () => {
    const [one, two] = [await setUp(), await setUp()]
    await publishPage(one.input(), one.deps)
    await publishPage(two.input(), two.deps)
    const names = [...one.vercel.projects.keys(), ...two.vercel.projects.keys()]
    for (const name of names) expect(name).toMatch(/^portfolio-alex-chen-[a-z0-9]{10}$/)
    expect(names[0]).not.toBe(names[1])
  })

  it("keeps the address when the page is updated", async () => {
    const world = await setUp()
    const before = await publishAndCheck(world)
    const after = await publishAndCheck(world, { applicationVersion: await world.change(APP_A, "ember") })
    expect(after).toMatchObject({ id: before.id, url: before.url, status: "live", applicationVersion: 2 })
    expect(world.vercel.sites.get(after.host ?? "")).toContain("<h2>ember</h2>")
  })

  it("publishes A, B, A as three versions and the address shows the last one", async () => {
    const world = await setUp()
    await publishAndCheck(world)
    await publishAndCheck(world, { applicationVersion: await world.change(APP_A, "ember") })
    const last = await publishAndCheck(world, { applicationVersion: await world.change(APP_A, "ocean") })
    expect(world.vercel.deployed()).toHaveLength(3)
    expect(last.status).toBe("live")
    expect(world.vercel.sites.get(last.host ?? "")).toContain("<h2>ocean</h2>")
  })

  it("does not deploy again when nothing changed, and opens the address instead", async () => {
    const world = await setUp()
    await publishAndCheck(world)
    world.vercel.opened = []
    expect(pageOf(await publishPage(world.input(), world.deps)).status).toBe("live")
    expect(world.vercel.deployed()).toHaveLength(1)
    expect(world.vercel.opened.length).toBeGreaterThan(0)
  })

  it("makes one page and one deployment for a double click", async () => {
    const world = await setUp()
    const [a, b] = await Promise.all([publishPage(world.input(), world.deps), publishPage(world.input(), world.deps)])
    expect(pageOf(a).id).toBe(pageOf(b).id)
    expect(world.vercel.projects.size).toBe(1)
    expect(world.vercel.deployed()).toHaveLength(1)
    expect(await listPages(VAULT_ID, world.kv)).toHaveLength(1)
  })

  it("never shows the vault id, the project name or a deployment id", async () => {
    const world = await setUp()
    const page = await publishAndCheck(world)
    expect(Object.keys(page).sort()).toEqual(
      ["applicationId", "applicationVersion", "buildId", "company", "createdAt", "host", "id", "indexable", "jobTitle", "status", "updatedAt", "url"],
    )
    expect(JSON.stringify(page)).not.toContain(VAULT_ID)
  })

  it("hides a page from every other vault", async () => {
    const world = await setUp()
    const page = await publishAndCheck(world)
    expect(await getPage("another-vault-0001", page.id, world.deps)).toMatchObject({ ok: false, status: 404 })
  })
})

describe("what may be published", () => {
  const nothingSent = (world: World) => expect(world.vercel.calls).toEqual([])

  it("refuses a job or vault that does not exist", async () => {
    const world = await setUp()
    expect(await publishPage(world.input({ applicationId: "33333333-3333-4333-8333-333333333333" }), world.deps)).toMatchObject({ code: "not_found", status: 404 })
    expect(await publishPage(world.input({ vaultId: "another-vault-0001" }), world.deps)).toMatchObject({ code: "not_found", status: 404 })
    nothingSent(world)
  })

  it("refuses when the user looked at another version", async () => {
    const world = await setUp()
    await world.change(APP_A, "rose")
    expect(await publishPage(world.input(), world.deps)).toMatchObject({ code: "version_conflict", status: 409 })
    nothingSent(world)
  })

  it.each<[string, string, (record: ApplicationRecord) => ApplicationRecord]>([
    ["a sentence was changed after the check", "not_checked", (record) => ({ ...record, draft: { ...record.draft, tagline: "Led the Kubernetes platform at Google serving 40M users" } })],
    ["a sentence is marked not checked", "not_checked", (record) => ({ ...record, check: { ...record.check, states: { ...record.check.states, "about.0": "not_checked" } } })],
    ["a sentence has no state", "not_checked", (record) => ({ ...record, check: { ...record.check, states: {} } })],
    ["the check is old", "check_expired", (record) => ({ ...record, check: { ...record.check, expiresAt: "2026-12-27T09:59:59.000Z" } })],
    ["a fact changed", "facts_changed", (record) => ({ ...record, check: { ...record.check, facts: Object.fromEntries(Object.keys(record.check.facts).map((id) => [id, "0".repeat(64)])) } })],
    ["a sentence uses a fact that was not in the check", "facts_changed", (record) => ({ ...record, check: { ...record.check, facts: {} } })],
  ])("refuses when %s", async (_name, code, change) => {
    const world = await setUp()
    await edit(world, change)
    expect(await publishPage(world.input(), world.deps)).toMatchObject({ ok: false, code, status: 409 })
    expect(await previewPage({ vaultId: VAULT_ID, applicationId: APP_A }, world.deps)).toMatchObject({ ok: false, code })
    nothingSent(world)
  })

  it("refuses when a used fact is no longer confirmed", async () => {
    const world = await setUp()
    const facts = (items: World["vault"]["projects"]) => items.map((item) => ({ ...item, facts: item.facts.map((fact) => ({ ...fact, confirmed: false })) }))
    await world.kv.set(keys.vault(VAULT_ID), JSON.stringify({ ...world.stored, vault: { ...world.vault, projects: facts(world.vault.projects) } }))
    expect(await publishPage(world.input(), world.deps)).toMatchObject({ code: "facts_changed" })
    nothingSent(world)
  })

  it("refuses a page with something unsafe in it, or without its build id", async () => {
    const world = await setUp()
    const unsafe = { ...world.deps, render: () => '<html><body onload="x()"></body></html>' }
    expect(await publishPage(world.input(), unsafe)).toMatchObject({ code: "unsafe_page", status: 422 })
    expect(await publishPage(world.input(), { ...world.deps, render: () => "<html><body>Hi</body></html>" })).toMatchObject({ code: "unsafe_page" })
    expect(await publishPage(world.input(), { ...world.deps, render: () => `<p>${"a".repeat(1_000_000)}</p>` })).toMatchObject({ code: "too_large", status: 413 })
    nothingSent(world)
  })
})

describe("the address is only called live when it shows this version", () => {
  it("stays in progress, then says unverified, while the address shows an older version", async () => {
    const world = await setUp()
    await publishAndCheck(world)
    world.vercel.mode = "stale_alias"
    const page = pageOf(await publishPage(world.input({ applicationVersion: await world.change(APP_A, "ember") }), world.deps))
    expect(pageOf(await getPage(VAULT_ID, page.id, world.deps)).status).toBe("building")
    world.clock.now += VERIFY_LIMIT_MS
    const late = pageOf(await getPage(VAULT_ID, page.id, world.deps))
    expect(late.status).toBe("unverified")
    expect(readBuildId(world.vercel.sites.get(late.host ?? "") ?? "")).not.toBe(late.buildId)

    world.vercel.sites.set(late.host ?? "", world.vercel.deployed()[1].html)
    expect(pageOf(await getPage(VAULT_ID, page.id, world.deps)).status).toBe("live")
  })

  it("stops calling a page live when the address starts to show something else", async () => {
    const world = await setUp()
    const page = await publishAndCheck(world)
    world.vercel.sites.set(page.host ?? "", "<h1>Something else</h1>")
    expect(pageOf(await getPage(VAULT_ID, page.id, world.deps)).status).toBe("unverified")
  })

  it("does not open or show a <name>.vercel.app that belongs to someone else", async () => {
    const world = await setUp()
    world.vercel.ownedByOthers = () => true
    const page = await publishAndCheck(world)
    expect(page.status).toBe("live")
    expect(page.host).toMatch(/-team\.vercel\.app$/)
    expect(world.vercel.opened.every((host) => host === page.host)).toBe(true)
  })

  it("waits while Vercel is still building", async () => {
    const world = await setUp()
    world.vercel.mode = "slow_build"
    const page = await publishAndCheck(world)
    expect(page).toMatchObject({ status: "building" })
    expect(page.url).toBeUndefined()
  })
})

describe("failures and retries", () => {
  it("starts a new deployment after a failed build", async () => {
    const world = await setUp()
    world.vercel.mode = "fail_build"
    expect((await publishAndCheck(world)).status).toBe("failed")
    world.vercel.mode = "ok"
    expect((await publishAndCheck(world)).status).toBe("live")
    expect(world.vercel.deployed()).toHaveLength(2)
  })

  it("starts a new deployment even when nobody had seen that the build failed", async () => {
    const world = await setUp()
    world.vercel.mode = "fail_build"
    await publishPage(world.input(), world.deps)
    world.vercel.mode = "ok"
    expect((await publishAndCheck(world)).status).toBe("live")
    expect(world.vercel.deployed()).toHaveLength(2)
  })

  it("reports a Vercel error in plain words, logs a code only, and lets the user try again at once", async () => {
    const world = await setUp()
    world.vercel.mode = "down"
    const result = await publishPage(world.input(), world.deps)
    expect(result).toMatchObject({ ok: false, status: 502, code: "publish_failed", page: { status: "failed" } })
    expect(JSON.stringify([result, errors.mock.calls])).not.toContain(PROVIDER_SECRET)
    expect(errors.mock.calls).toEqual([["[publish] provider failure code=provider"]])
    world.vercel.mode = "ok"
    expect((await publishAndCheck(world)).status).toBe("live")
  })

  it("is not blocked forever by a request that crashed", async () => {
    const world = await setUp()
    world.vercel.beforeDeploy = async () => {
      throw new Error("the server stopped")
    }
    // The fake throws inside fetch, so stop the record the way a crash would: building, with a lock and no deployment.
    await publishPage(world.input(), world.deps)
    const id = pageIdFor(VAULT_ID, APP_A)
    const page = await readPage(id, world.kv)
    await world.kv.set(keys.page(id), JSON.stringify({ ...page, status: "building" }))
    await world.kv.set(keys.flag(`page-lock:${id}`), "dead", { ttlSeconds: LOCK_SECONDS })
    world.vercel.beforeDeploy = async () => undefined

    const blocked = await publishPage(world.input({ applicationVersion: await world.change(APP_A, "ember") }), world.deps)
    expect(blocked).toMatchObject({ ok: false, code: "in_progress", status: 409 })
    world.clock.now += LOCK_SECONDS * 1000 + 1
    expect(pageOf(await getPage(VAULT_ID, id, world.deps)).status).toBe("failed")
    expect((await publishAndCheck(world, { applicationVersion: 2 })).status).toBe("live")
  })
})

describe("limits and switches", () => {
  it("allows five deployments a day for one vault, across all its jobs", async () => {
    const world = await setUp()
    const colors: ColorScheme[] = ["ocean", "ember", "rose", "arctic", "forest", "sunset"]
    const codes: string[] = []
    for (const [index, color] of colors.entries()) {
      const applicationId = index % 2 ? APP_B : APP_A
      const result = await publishPage(world.input({ applicationId, applicationVersion: await world.change(applicationId, color) }), world.deps)
      codes.push(result.ok ? "ok" : result.code)
    }
    expect(codes).toEqual([...Array(DAILY_LIMITS.vault).fill("ok"), "daily_limit"])
    world.clock.now += 24 * 60 * 60 * 1000
    expect((await publishPage(world.input({ applicationId: APP_B, applicationVersion: 4 }), world.deps)).ok).toBe(true)
  })

  it("has a limit per connection and one for everyone", async () => {
    const world = await setUp()
    for (const name of ["publish-client", "publish-all"]) {
      const deps = { ...world.deps, withinDailyCap: async (rule: string) => rule !== name }
      expect(await publishPage(world.input(), deps)).toMatchObject({ code: "daily_limit", status: 429 })
    }
    expect(world.vercel.calls).toEqual([])
  })

  it("does not publish when the limits cannot be read", async () => {
    const world = await setUp()
    const deps = { ...world.deps, withinDailyCap: async () => Promise.reject(new StorageError("io", "down")) }
    expect(await publishPage(world.input(), deps)).toMatchObject({ code: "limits_down", status: 503 })
    expect(world.vercel.calls).toEqual([])
  })

  it("stops with the environment switch, the stored switch, or no Vercel token", async () => {
    const world = await setUp()
    expect(await publishPage(world.input(), { ...world.deps, allowed: () => false })).toMatchObject({ code: "publishing_off", status: 503 })
    expect(await publishPage(world.input(), { ...world.deps, vercel: null })).toMatchObject({ code: "publishing_off" })
    await setPaused(true, world.kv)
    expect(await publishPage(world.input(), world.deps)).toMatchObject({ code: "publishing_off" })
    await setPaused(false, world.kv)
    expect((await publishPage(world.input(), world.deps)).ok).toBe(true)
  })
})

describe("preview", () => {
  it("shows exactly the html that is deployed later", async () => {
    const world = await setUp()
    const preview = await previewPage({ vaultId: VAULT_ID, applicationId: APP_A }, world.deps)
    if (!preview.ok) throw new Error(preview.code)
    expect(world.vercel.calls).toEqual([])
    await publishPage(world.input(), world.deps)
    expect(world.vercel.deployed()[0].html).toBe(preview.html)
  })

  it("lists what the page really contains, even when a template shows more than was chosen", async () => {
    const world = await setUp()
    const deps: World["deps"] = {
      ...world.deps,
      render: (_record, vault, options) =>
        `<head><title>${vault.person.name}</title><meta name="personaai-build" content="${options.buildId}"></head>` +
        `<body><img src="https://avatars.githubusercontent.com/u/1"><a href="mailto:hidden@example.com">Mail</a><a href="https://blog.example/">Blog</a>` +
        `<a href="${options.reportUrl}">Report</a><h3>${vault.projects[0].name}</h3><p>Built with TypeScript</p></body>`,
    }
    const preview = await previewPage({ vaultId: VAULT_ID, applicationId: APP_A }, deps)
    if (!preview.ok) throw new Error(preview.code)
    expect(preview.publicInfo).toMatchObject({
      name: "Alex Chen", contacts: ["hidden@example.com", "https://blog.example/"], photo: "https://avatars.githubusercontent.com/u/1",
      projects: [world.vault.projects[0].name], experience: [], education: [], address: null, indexable: false,
    })
    expect(preview.publicInfo.skills).toContain("TypeScript")
  })

  it("does not put contact details that were not chosen on the page", async () => {
    const world = await setUp()
    const record = checkedApplication(world.vault, { selection: { experience: [], education: [], contacts: [], github: false } })
    const html = renderPortfolio(record, world.vault, { buildId: "0123456789abcdef", pageId: "p", indexable: false, reportUrl: "https://app.example/report" })
    expect(world.vault.person.email).toBeTruthy()
    expect(html).not.toContain(world.vault.person.email)
    expect(readBuildId(html)).toBe("0123456789abcdef")
  })
})

it("knows whether a job still has a public page", async () => {
  const world = await setUp()
  expect(await hasPublicPage(VAULT_ID, APP_A, world.kv)).toBe(false)
  await publishAndCheck(world)
  expect(await hasPublicPage(VAULT_ID, APP_A, world.kv)).toBe(true)
  expect(await hasPublicPage(VAULT_ID, APP_B, world.kv)).toBe(false)
})

describe("talking to Vercel", () => {
  const respond = (json: unknown, status = 200) => ({ token: "t", fetchImpl: async () => Response.json(json, { status }) })

  it("reads deployment states and keeps only addresses on vercel.app", async () => {
    expect(await getDeployment("d", respond({ readyState: "BUILDING" }))).toMatchObject({ state: "building" })
    expect(await getDeployment("d", respond({ readyState: "ERROR" }))).toMatchObject({ state: "failed" })
    expect(await getDeployment("d", respond({}, 404))).toMatchObject({ state: "missing" })
    expect(await getDeployment("d", respond({ readyState: "READY", alias: ["evil.example.com", "p.vercel.app"], url: "p-abc.vercel.app" }))).toEqual({ state: "ready", hosts: ["p.vercel.app"] })
    await expect(getDeployment("d", respond({}, 403))).rejects.toMatchObject({ code: "auth" })
  })

  it.each(["evil.com", "a.b.vercel.app", "x.vercel.app.evil.com", "x.vercel.app:8080", "user@x.vercel.app", "169.254.169.254", "x.vercel.app/path", "x.vercel.app\n"])("never opens %j", async (host) => {
    const opened: string[] = []
    await expect(openPublishedPage(host, async (address) => (opened.push(address), new Response("x")))).rejects.toMatchObject({ code: "config" })
    expect(opened).toEqual([])
  })

  it("does not follow redirects, sends no token and stops reading a huge answer", async () => {
    let init: RequestInit = {}
    let sent = 0
    const endless = new ReadableStream<Uint8Array>({ pull: (controller) => void ((sent += 100_000), controller.enqueue(new Uint8Array(100_000).fill(97))) })
    const opened = await openPublishedPage("x.vercel.app", async (_address, options) => ((init = options), new Response(endless)))
    expect(init.redirect).toBe("manual")
    expect(JSON.stringify(init.headers)).not.toMatch(/authorization/i)
    expect(opened.html).toHaveLength(1_000_000)
    expect(sent).toBeLessThan(2_000_000)
  })
})
