import fs from "node:fs"
import path from "node:path"
import type { Page } from "@playwright/test"
import { confirmed, control, expect, JOB, ok, online, openVault, publish, sampleVault, test, vercel, writeJob } from "./support"
import type { ServerInfo } from "../../playwright.config"
import type { ApplicationView } from "../../lib/applications/requests"

/* What an outside review found in the finished product. Each of these failed once. */

test.afterEach(({ server }) => control(server, {}))

/** The host lost the page: deleted by hand at Vercel, or the account was closed. */
function loseEverythingOnline(server: ServerInfo) {
  fs.writeFileSync(path.join(server.dir, "fakes", "vercel.json"), JSON.stringify({ ...vercel(server), projects: {}, aliases: {}, deployments: {} }))
}
/** Types it as a person does, after the page has started. */
async function typeResume(page: Page) {
  await expect(async () => {
    await page.getByRole("textbox").first().fill(RESUME)
    await expect(page.getByLabel("The text of your resume")).toBeVisible({ timeout: 500 })
  }).toPass()
  await expect(page.getByLabel("The text of your resume")).toHaveValue(RESUME)
}
const RESUME = "Jordan Example, 12 Hidden Street. Worked at a clinic for people with a private illness from 2019 to 2022."

for (const [fact, lie] of [
  ["Worked as a doctor in a TV series.", "I worked as a doctor."],
  ["Cut load time by 40%. This later turned out to be a measuring error.", "I cut load time by 40%."],
  ["Built a Lego hospital.", "I built a hospital."],
]) {
  test(`does not publish as checked: ${lie}`, async ({ request, server }) => {
    const vault = confirmed(sampleVault())
    vault.projects[0].facts.push({ id: "review-1", text: fact, kind: "built", source: "user", confirmed: true })
    const opened = await openVault(request, vault)
    const job = await writeJob(request, opened.vault, JOB.ux)
    control(server, { llm: { lie: "x" } })
    const edited = await ok<{ result: { status: string }; application?: ApplicationView }>(await request.post(`/api/applications/${job.id}/edit`, { data: { version: job.version, path: "about.0", text: lie, factIds: ["review-1"] } }))
    if (edited.application?.check.states["about.0"] !== "ai") return
    const page = await publish(request, edited.application)
    expect(page.status).toBe("live")
    expect(online(server, page.url)?.html.includes(lie), "the lie is on the public page").toBe(false)
  })
}

test("My pages does not say Online about an address that is empty", async ({ page, server }) => {
  const { vault } = await openVault(page.request)
  const live = await publish(page.request, await writeJob(page.request, vault, JOB.ux))
  expect(live.status).toBe("live")
  loseEverythingOnline(server)
  await page.goto("/pages")
  await expect(page.getByRole("heading", { name: live.jobTitle })).toBeVisible()
  await page.waitForTimeout(3000)
  await expect(page.getByText("Online", { exact: true })).toHaveCount(0)
})

test("the publish screen does not say that an empty address shows exactly this version", async ({ page, server }) => {
  const { vault } = await openVault(page.request)
  const job = await writeJob(page.request, vault, JOB.ux)
  await publish(page.request, job)
  loseEverythingOnline(server)
  await page.goto(`/jobs/${job.id}/publish`)
  await expect(page.getByRole("heading", { name: "What everyone can see" })).toBeVisible()
  await page.waitForTimeout(3000)
  await expect(page.getByText("It shows exactly this version.")).toHaveCount(0)
})

test("Delete my work does not say there are no public pages while an older version is online", async ({ page, server }) => {
  const { vault } = await openVault(page.request)
  const job = await writeJob(page.request, vault, JOB.ux)
  const live = await publish(page.request, job)
  control(server, { vercel: "fail_build" })
  const failed = await publish(page.request, job, true)
  expect(failed.status).toBe("failed")
  expect(online(server, live.url)).not.toBeNull()
  await page.goto("/settings")
  await page.getByRole("button", { name: "Delete my work…" }).click()
  await expect(page.getByLabel(/Type “delete”/)).toBeVisible()
  await page.waitForTimeout(1500)
  await expect(page.getByText("You have no public pages.")).toHaveCount(0)
})

test("a resume typed by one person is not shown after another person's work was opened in the tab", async ({ page, playwright, baseURL }) => {
  await openVault(page.request)
  await page.goto("/start?with=resume")
  await typeResume(page)
  const other = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { "x-test-client": "10.9.8.7" } })
  const { secret } = await openVault(other)
  await page.goto(`/open#k=${secret}`)
  await page.getByRole("button", { name: "Open the other work" }).click()
  await page.waitForURL("**/vault")
  await page.goto("/start?with=resume")
  await page.waitForTimeout(1500)
  expect(await page.getByRole("textbox").first().inputValue()).toBe("")
})

test("Lock on this device also clears what was typed in a second tab", async ({ page, context }) => {
  await openVault(page.request)
  const second = await context.newPage()
  await second.goto("/start?with=resume")
  await typeResume(second)
  await page.goto("/settings")
  await page.getByRole("button", { name: "Lock on this device" }).click()
  await page.getByRole("button", { name: "Lock anyway" }).click()
  await expect(page.getByRole("button", { name: "Lock anyway" })).toHaveCount(0)
  await expect.poll(() => second.getByRole("textbox").first().inputValue().catch(() => "loading")).toBe("")
})

test("a wanted job next to the name is not published as a checked sentence", async ({ request, server }) => {
  const { vault } = await openVault(request)
  const analysis = await ok<{ job: ApplicationView["job"] }>(await request.post("/api/tailor/analyze", { data: { postingText: JOB.ux } }))
  const job = await writeJob(request, vault, JOB.ux, { job: { ...analysis.job, title: "Doctor" } })
  control(server, { llm: { lie: "x" } })
  const text = `${vault.person.name}, Doctor`
  const edited = await ok<{ application?: ApplicationView }>(await request.post(`/api/applications/${job.id}/edit`, { data: { version: job.version, path: "tagline", text, factIds: [] } }))
  if (edited.application?.check.states.tagline !== "ai") return
  const page = await publish(request, edited.application)
  expect(online(server, page.url)?.html.includes(`${text}<`), "the tagline is on the public page").toBe(false)
})
