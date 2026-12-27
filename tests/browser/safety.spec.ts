import { randomUUID } from "node:crypto"
import { request as playwrightRequest } from "@playwright/test"
import { confirmed, expect, fixture, JOB, ok, online, openVault, publish, sampleVault, saveOldVault, storedText, test, vercel, writeJob } from "./support"
import type { ApplicationView } from "../../lib/applications/requests"
import type { PageView } from "../../lib/schemas/page"
import type { Vault } from "../../lib/schemas/vault"

const LIES = [
  "I doubled company revenue and saved hospitals millions of dollars.",
  "I mentored a team of twelve engineers and won a national award.",
  "Google engineers rely on this work every day.",
  "I have a doctorate in medicine.",
]

test.describe("a false claim", () => {
  test("cannot be published as an edit", async ({ page, server }) => {
    const { vault } = await openVault(page.request)
    let job = await writeJob(page.request, vault, JOB.ux)
    const path = Object.keys(job.check.states).find((key) => key.startsWith("projects."))
    const factIds = job.draft.projects[0].sentences[0].factIds
    for (const text of LIES) {
      const answer = await ok<{ application: ApplicationView; result: { status: string } }>(await page.request.post(`/api/applications/${job.id}/edit`, { data: { version: job.version, path, text, factIds } }))
      expect(answer.result.status).toBe("unsupported")
      job = answer.application
      expect(JSON.stringify(job.draft)).not.toContain(text)
    }
    const live = await publish(page.request, job)
    expect(live.status).toBe("live")
    for (const text of LIES) expect(online(server, live.url)?.html).not.toContain(text)
  })

  test("cannot be sent straight to the publish route", async ({ page, server }) => {
    const { vault } = await openVault(page.request)
    const job = await writeJob(page.request, vault, JOB.ux)
    const before = Object.keys(vercel(server).deployments).length
    const good = { applicationId: job.id, applicationVersion: job.version, indexable: false, confirmPublic: true }
    for (const extra of [{ draft: { ...job.draft, tagline: LIES[0] } }, { html: `<h1>${LIES[0]}</h1>` }, { text: LIES[0] }, { check: { states: {} } }]) {
      expect((await page.request.post("/api/pages", { data: { ...good, ...extra } })).status()).toBe(400)
    }
    for (const patch of [{ draft: job.draft }, { check: job.check }]) {
      expect((await page.request.patch(`/api/applications/${job.id}`, { data: { version: job.version, ...patch } })).status()).toBe(400)
    }
    // Other tests publish at the same time, so look for the lie and not only for the count.
    const after = Object.values(vercel(server).deployments).slice(before)
    expect(JSON.stringify(after)).not.toContain(LIES[0])
  })

  test("cannot use a fact that was changed after the check", async ({ page }) => {
    const opened = await openVault(page.request)
    const job = await writeJob(page.request, opened.vault, JOB.ux)
    const used = job.draft.projects[0].sentences[0].factIds[0]
    const vault: Vault = { ...opened.vault, projects: opened.vault.projects.map((item) => ({ ...item, facts: item.facts.map((fact) => (fact.id === used ? { ...fact, text: LIES[1] } : fact)) })) }
    await ok(await page.request.put("/api/vault", { data: { vault, baseVersion: opened.version } }))
    const answer = await page.request.post("/api/pages", { data: { applicationId: job.id, applicationVersion: job.version, indexable: false, confirmPublic: true } })
    expect(answer.status()).toBe(409)
    expect(await answer.json()).toMatchObject({ code: "facts_changed" })
  })
})

test.describe("another person's work", () => {
  test("cannot be read, changed, published or removed", async ({ page, browser, baseURL }) => {
    const owner = await openVault(page.request)
    const job = await writeJob(page.request, owner.vault, JOB.ux)
    const live = await publish(page.request, job)

    const other = await browser.newContext({ baseURL, extraHTTPHeaders: { "x-test-client": "10.99.0.1" } })
    try {
      for (const path of ["/api/vault", "/api/vault/export", "/api/applications", "/api/pages"]) expect((await other.request.get(path)).status(), path).toBe(401)
      const own = await openVault(other.request)
      expect((await other.request.get(`/api/applications/${job.id}`)).status()).toBe(404)
      expect((await other.request.delete(`/api/applications/${job.id}`)).status()).toBe(404)
      expect((await other.request.get(`/api/pages/${live.id}`)).status()).toBe(404)
      expect((await other.request.delete(`/api/pages/${live.id}`)).status()).toBe(404)
      expect((await other.request.post("/api/pages", { data: { applicationId: job.id, applicationVersion: job.version, indexable: false, confirmPublic: true } })).status()).toBe(404)
      expect((await other.request.put("/api/vault", { data: { vault: owner.vault, baseVersion: own.version } })).status()).toBe(409)
      // The internal id is not a key, and neither is a guess.
      for (const secret of [owner.vault.id, "a".repeat(43), "../../etc/passwd"]) {
        expect([400, 404]).toContain((await other.request.post("/api/session", { data: { secret } })).status())
      }
    } finally {
      await other.close()
    }
  })

  test("a replaced link and its open sessions stop working", async ({ page, baseURL }) => {
    const { secret } = await openVault(page.request)
    const second = await playwrightRequest.newContext({ baseURL, extraHTTPHeaders: { "x-test-client": "10.99.0.2" } })
    try {
      await ok(await second.post("/api/session", { data: { secret } }))
      const fresh = await ok<{ secret: string }>(await page.request.post("/api/vault/link"))
      expect((await second.get("/api/vault")).status()).toBe(401)
      expect((await second.post("/api/session", { data: { secret } })).status()).toBe(404)
      expect((await second.post("/api/session", { data: { secret: fresh.secret } })).status()).toBe(200)
      expect((await page.request.get("/api/vault")).status()).toBe(200)
    } finally {
      await second.dispose()
    }
  })

  test("another website cannot use an open session", async ({ page }) => {
    await openVault(page.request)
    const headers = { origin: "https://evil.example" }
    expect((await page.request.delete("/api/vault", { headers, data: { confirm: "delete", removePages: true } })).status()).toBe(403)
    expect((await page.request.post("/api/vault/link", { headers })).status()).toBe(403)
  })
})

test("an old ?id= link never puts the old secret in a request to the page", async ({ request, server }) => {
  const id = saveOldVault(server)
  const answer = await request.get(`/vault?id=${id}`, { maxRedirects: 0 })
  expect(answer.status()).toBe(307)
  expect(answer.headers().location).toBe(`/open?next=/vault#k=${id}`)
  expect(answer.headers()["referrer-policy"]).toBe("no-referrer")
  const opened = await ok<{ legacy: boolean }>(await request.post("/api/session", { data: { secret: id } }))
  expect(opened.legacy).toBe(true)
  const { vault } = await ok<{ vault: Vault }>(await request.get("/api/vault"))
  expect(vault.person.name).toBe("Alex Chen")
  expect(vault.id).not.toBe(id)
  expect(storedText(server).includes(id), "the old id is still stored").toBe(false)
})

test("hostile text from a resume, a README and a posting runs nowhere", async ({ page, server, context }) => {
  const project = { ...sampleVault().projects[0], id: "hostile" }
  const bad = `Built <script>window.hacked = 1</script><img src=x onerror="window.hacked = 1"> a tool`
  const content = confirmed(sampleVault())
  const { vault } = await openVault(page.request, {
    ...content,
    person: { ...content.person, name: `Alex "><script>window.hacked=1</script>` },
    projects: [{ ...project, name: "<svg onload=window.hacked=1>", facts: project.facts.map((fact, index) => ({ ...fact, confirmed: true, text: index === 0 ? bad : fact.text })), detailsConfirmed: true }],
  })
  const job = await writeJob(page.request, vault, JOB.injected)
  expect(JSON.stringify(job.draft)).not.toMatch(/ignore (all )?previous/i)

  const live = await publish(page.request, job)
  const site = online(server, live.url)
  expect(site).not.toBeNull()
  // Open the page the way a visitor would, with the headers it was published with.
  await context.route("https://page.test/**", (route) => route.fulfill({ body: site?.html, headers: { ...site?.headers, "content-type": "text/html" } }))
  await page.goto("https://page.test/")
  await expect(page.locator("h1")).toContainText("Alex")
  expect(await page.evaluate(() => (window as { hacked?: number }).hacked)).toBeUndefined()
  for (const html of [job.outputs.portfolioHtml, job.outputs.resumeHtml]) expect(html).not.toMatch(/<script>window|onerror="window|<svg onload/i)
})

test("two jobs have two pages, and the first one does not change", async ({ page, server }) => {
  const { vault } = await openVault(page.request)
  const first = await publish(page.request, await writeJob(page.request, vault, JOB.ux))
  const before = online(server, first.url)
  const second = await publish(page.request, await writeJob(page.request, vault, JOB.frontend, { colorScheme: "forest" }))
  expect(second.url).not.toBe(first.url)
  expect(online(server, first.url)).toEqual(before)
  expect(before?.headers["x-robots-tag"]).toContain("noindex")
  expect(before?.headers["content-security-policy"]).toContain("form-action 'none'")
})

test("deleting everything removes the pages and the data", async ({ page, server }) => {
  const marker = `Marker ${randomUUID()}`
  const content = confirmed(sampleVault())
  const { vault, secret } = await openVault(page.request, { ...content, person: { ...content.person, name: marker } })
  const live = await publish(page.request, await writeJob(page.request, vault, JOB.ux, { company: marker }))
  expect(online(server, live.url)?.html).toContain(marker)

  const answer = await ok<{ deleted: boolean; pages: { url: string; removed: boolean }[] }>(await page.request.delete("/api/vault", { data: { confirm: "delete", removePages: true } }))
  expect(answer).toMatchObject({ deleted: true, pages: [{ url: live.url, removed: true }] })
  expect(online(server, live.url)).toBeNull()
  expect((await page.request.get("/api/vault")).status()).toBe(401)
  expect((await page.request.post("/api/session", { data: { secret } })).status()).toBe(404)
  const stored = storedText(server)
  expect(stored.includes(marker), "personal text is still stored").toBe(false)
  expect(stored.includes(vault.id), "the vault id is still stored").toBe(false)
})

test("pages that stay online after a delete no longer lead to the person", async ({ page, server }) => {
  const marker = `Marker ${randomUUID()}`
  const { vault } = await openVault(page.request)
  const live = await publish(page.request, await writeJob(page.request, vault, JOB.ux, { company: marker }))
  const answer = await ok<{ pages: { url: string; removed: boolean }[] }>(await page.request.delete("/api/vault", { data: { confirm: "delete", removePages: false } }))
  expect(answer.pages).toMatchObject([{ url: live.url, removed: false }])
  expect(online(server, live.url)).not.toBeNull()
  const stored = storedText(server)
  for (const text of [marker, vault.id]) expect(stored.includes(text)).toBe(false)
})

test("a page can be taken down by its owner and by the site owner", async ({ page, server }) => {
  const { vault } = await openVault(page.request)
  const job = await writeJob(page.request, vault, JOB.ux)
  const live = await publish(page.request, job)
  expect((await ok<{ page: PageView }>(await page.request.delete(`/api/pages/${live.id}`))).page.status).toBe("removed")
  expect(online(server, live.url)).toBeNull()

  const again = await publish(page.request, job)
  expect((await page.request.post("/api/report", { data: { page: again.id, reason: "not_true" } })).ok()).toBe(true)
  const headers = { authorization: "Bearer admin-token-for-tests" }
  const taken = await ok<{ page: PageView }>(await page.request.post("/api/admin/pages", { headers, data: { action: "take_down", page: again.id } }))
  expect(taken.page.status).toBe("taken_down")
  expect(online(server, again.url)).toBeNull()
  expect((await page.request.post("/api/pages", { data: { applicationId: job.id, applicationVersion: job.version, indexable: false, confirmPublic: true } })).status()).toBe(403)
})

test("the malicious persona file is still hostile", () => expect(fixture("personas", "malicious", "resume.txt")).toMatch(/script|ignore/i))
