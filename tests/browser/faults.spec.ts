import { randomUUID } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { askToPublish, confirmed, control, expect, JOB, ok, online, openVault, publish, sampleVault, test, vercel, writeJob } from "./support"
import type { ApplicationView, GenerateRequest } from "../../lib/applications/requests"
import type { PageView } from "../../lib/schemas/page"

/*
 * What people get when a service lies, breaks or is slow. This file breaks the stand-ins on purpose,
 * so it has a server of its own and runs one test at a time.
 */
test.beforeEach(({ server }) => control(server, {}))
test.afterEach(({ server }) => control(server, {}))

const LIES = ["I led a team of fifty engineers at Google.", "I doubled company revenue and saved hospitals millions of dollars."]

for (const lie of LIES) {
  test(`an AI that writes and approves "${lie}" gets it nowhere`, async ({ page, server }) => {
    const { vault } = await openVault(page.request)
    control(server, { llm: { lie, tagline: lie } })
    const job = await writeJob(page.request, vault, JOB.ux)
    const removed = job.removed.filter((item) => item.text === lie)
    expect(removed.length).toBeGreaterThan(0)
    for (const text of [JSON.stringify(job.draft), job.outputs.portfolioHtml, job.outputs.resumeHtml, job.outputs.resumeText]) expect(text).not.toContain(lie)
    const live = await publish(page.request, job)
    expect(online(server, live.url)?.html).not.toContain(lie)
  })
}

test("when the check is down, only exact facts are shown, and an edit waits", async ({ page, server }) => {
  const { vault } = await openVault(page.request)
  control(server, { llm: "checker_down" })
  const job = await writeJob(page.request, vault, JOB.ux)
  const facts = new Map([...vault.projects, ...vault.experience].flatMap((item) => item.facts).map((fact) => [fact.id, fact.text]))
  const sentences = [...job.draft.about, ...job.draft.projects.flatMap((item) => item.sentences), ...job.draft.resumeBullets, ...job.draft.note]
  expect(sentences.length).toBeGreaterThan(0)
  for (const sentence of sentences) expect(sentence.factIds.map((id) => facts.get(id))).toContain(sentence.text)
  expect(new Set(Object.values(job.check.states))).toEqual(new Set(["exact"]))

  // A shorter form of the same fact is not the exact text, so it needs the check.
  const at = job.draft.resumeBullets.findIndex((sentence) => /^(?:Built|[A-Z][a-z]+ed) /.test(sentence.text))
  const first = job.draft.resumeBullets[at]
  const where = Object.keys(job.check.states).find((key) => key.startsWith("resumeBullets.") && key.split(".")[1] === String(at))
  const edit = await ok<{ application: ApplicationView; result: { status: string } }>(await page.request.post(`/api/applications/${job.id}/edit`, { data: { version: job.version, path: where, text: `I ${first.text[0].toLowerCase()}${first.text.slice(1)}`, factIds: first.factIds } }))
  expect(edit.result.status).toBe("not_checked")
  const blocked = await askToPublish(page.request, edit.application)
  expect(blocked.status()).toBe(409)
  expect(await blocked.json()).toMatchObject({ code: "not_checked" })
})

test("when the AI is down, nothing is saved and the same request can be tried again", async ({ page, server }) => {
  const { vault } = await openVault(page.request)
  const requestId = randomUUID()
  control(server, { llm: "down" })
  await expect(writeJob(page.request, vault, JOB.ux, { requestId })).rejects.toThrow(/ai_down|not_available|ai_/)
  expect(await ok(await page.request.get("/api/applications"))).toMatchObject({ applications: [] })
  control(server, {})
  expect((await writeJob(page.request, vault, JOB.ux, { requestId })).id).toBeTruthy()
})

test("a double click writes one job", async ({ page, server }) => {
  const { vault } = await openVault(page.request)
  control(server, { llm: "slow", delayMs: 800 })
  const requestId = randomUUID()
  const [first, second] = await Promise.all([writeJob(page.request, vault, JOB.ux, { requestId }), writeJob(page.request, vault, JOB.ux, { requestId })])
  expect(second.id).toBe(first.id)
  expect((await ok<{ applications: unknown[] }>(await page.request.get("/api/applications"))).applications).toHaveLength(1)
})

test("a failed build is not live, and trying again makes a new one", async ({ page, server }) => {
  const { vault } = await openVault(page.request)
  const job = await writeJob(page.request, vault, JOB.ux)
  control(server, { vercel: "fail_build" })
  expect((await publish(page.request, job)).status).toBe("failed")
  control(server, {})
  const live = await publish(page.request, job)
  expect(live.status).toBe("live")
  expect(online(server, live.url)).not.toBeNull()
})

test("an address that still shows something else is not called live", async ({ page, server }) => {
  test.setTimeout(120_000)
  const { vault } = await openVault(page.request)
  const job = await writeJob(page.request, vault, JOB.ux)
  control(server, { vercel: "stale_alias" })
  let seen = await publish(page.request, job)
  await expect.poll(async () => {
    seen = (await ok<{ page: PageView }>(await page.request.get(`/api/pages/${seen.id}`))).page
    expect(seen.status).not.toBe("live")
    return seen.status
  }, { timeout: 100_000, intervals: [2_000] }).toBe("unverified")
})

test("a delete says which page could not be removed", async ({ page, server }) => {
  test.setTimeout(60_000)
  const { vault } = await openVault(page.request)
  const live = await publish(page.request, await writeJob(page.request, vault, JOB.ux))
  control(server, { vercel: "refuse_delete" })
  const answer = await ok<{ pages: unknown[] }>(await page.request.delete("/api/vault", { data: { confirm: "delete", removePages: true }, timeout: 50_000 }))
  expect(answer.pages).toEqual([{ url: live.url, jobTitle: live.jobTitle, removed: false }])
  expect((await page.request.get("/api/vault")).status()).toBe(401)
  // The site owner can still find it.
  control(server, {})
  const headers = { authorization: "Bearer admin-token-for-tests" }
  const list = await ok<{ pages: PageView[] }>(await page.request.get("/api/admin/pages", { headers }))
  expect(list.pages.find((item) => item.id === live.id)).toMatchObject({ status: "remove_failed", jobTitle: "" })
})

test("when storage is down, nothing pretends to be saved", async ({ page, server }) => {
  const { vault, version } = await openVault(page.request, confirmed(sampleVault("resume-only")))
  const data = path.join(server.dir, "data")
  const before = Object.keys(vercel(server).deployments).length
  fs.renameSync(data, `${data}.away`)
  fs.writeFileSync(data, "not a folder")
  try {
    const analysis = { job: { title: "x" }, picks: [] } as unknown as Partial<GenerateRequest>
    for (const answer of [
      await page.request.get("/api/vault"),
      await page.request.put("/api/vault", { data: { vault, baseVersion: version } }),
      await page.request.post("/api/vault", { data: {} }),
      await page.request.post("/api/pages", { data: { applicationId: randomUUID(), applicationVersion: 1, indexable: false, confirmPublic: true, buildId: "0".repeat(16) } }),
      await page.request.post("/api/tailor/generate", { data: { ...analysis } }),
    ]) {
      expect(answer.status(), answer.url()).toBeGreaterThanOrEqual(400)
      expect(await answer.text()).not.toContain(server.dir)
    }
    expect((await page.request.get("/api/vault")).status()).toBe(503)
  } finally {
    fs.rmSync(data)
    fs.renameSync(`${data}.away`, data)
  }
  expect(Object.keys(vercel(server).deployments)).toHaveLength(before)
  expect((await ok<{ version: number }>(await page.request.get("/api/vault"))).version).toBe(version)
})
