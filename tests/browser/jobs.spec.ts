import { createHash } from "node:crypto"
import type { Page } from "@playwright/test"
import pdfParse from "pdf-parse"
import type { ApplicationView } from "../../lib/applications/requests"
import type { PageView } from "../../lib/schemas/page"
import { confirmed, expect, fixture, JOB, ok, online, openVault, publish, sampleVault, saveOldVault, storedText, test, writeJob } from "./support"

/* The second half of the product, used through its screens: a job, its texts, its public page. */

const LIE = "I doubled company revenue and won a national award."

/** From a pasted posting to the finished job. Returns its address. */
async function writeThroughTheScreen(page: Page, posting: string): Promise<string> {
  await page.goto("/jobs/new")
  await page.getByRole("textbox").first().fill(posting)
  await page.getByRole("button", { name: "See what fits" }).click()
  await page.getByRole("button", { name: "Write for this job" }).click()
  await page.waitForURL(/\/jobs\/[\w-]{8,}$/)
  await expect(page.getByRole("tab", { name: "Page" })).toBeVisible()
  return page.url()
}

const jobAt = async (page: Page, url: string) => (await ok<{ application: ApplicationView }>(await page.request.get(`/api/applications/${url.split("/").pop()}`))).application
const pagesOf = async (page: Page) => (await ok<{ pages: PageView[] }>(await page.request.get("/api/pages"))).pages

async function publishThroughTheScreen(page: Page, url: string): Promise<PageView> {
  await page.goto(`${url}/publish`)
  await expect(page.getByRole("heading", { name: "Put the page online" })).toBeVisible()
  await page.getByLabel(/Everything above can be public/).check()
  await page.getByRole("button", { name: /Put it online|Update the page/ }).click()
  await expect(page.getByText("We opened the address and saw this version.")).toBeVisible({ timeout: 20_000 })
  const found = (await pagesOf(page)).find((item) => url.endsWith(item.applicationId ?? "none"))
  if (!found) throw new Error("no page")
  return found
}

test("a job from posting to public page, and down again", async ({ page, server }) => {
  await openVault(page.request)
  const url = await writeThroughTheScreen(page, JOB.ux)
  const made = await publishThroughTheScreen(page, url)
  expect(made).toMatchObject({ status: "live" })
  const seen = online(server, made.url)
  expect(seen?.html).toContain("Alex Chen")
  expect(seen?.html).toContain("Made with PersonaAI")
  expect(seen?.html).toContain("noindex")

  await page.goto("/pages")
  await page.getByRole("button", { name: /^Take down/ }).first().click()
  await page.getByRole("button", { name: "Take it down" }).click()
  await expect.poll(() => online(server, made.url)).toBeNull()
  await expect(page.getByText("No page of yours is online.")).toBeVisible()
})

test("a returning person opens an old link and writes for a second job; the first page stays the same", async ({ page, server }) => {
  const id = saveOldVault(server)
  await page.goto(`/tailor?id=${id}`)
  await page.getByRole("link", { name: "Go on with the old link" }).click()
  const first = await publishThroughTheScreen(page, await writeThroughTheScreen(page, JOB.ux))
  const before = online(server, first.url)?.html
  const second = await publishThroughTheScreen(page, await writeThroughTheScreen(page, JOB.frontend))
  expect(second.url).not.toBe(first.url)
  expect(online(server, first.url)?.html).toBe(before)
  await page.goto("/pages")
  for (const made of [first, second]) await expect(page.getByText(made.url?.replace("https://", "") ?? "none").first()).toBeVisible()
})

test("a lie typed into a sentence is refused, and the text stays to be corrected", async ({ page, server }) => {
  await openVault(page.request)
  const url = await writeThroughTheScreen(page, JOB.ux)
  const texts = JSON.stringify((await jobAt(page, url)).draft)
  const sentence = page.getByRole("tabpanel").locator("button[id][aria-expanded]").filter({ hasText: /\w+ \w+ \w+ \w+/ }).nth(1)
  await sentence.click()
  await page.getByRole("button", { name: "Edit", exact: true }).click()
  const editor = page.getByRole("textbox", { name: "Change this sentence" })
  await editor.fill(LIE)
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByText("Your facts do not say this, so it is not saved")).toBeVisible()
  await expect(editor).toHaveValue(LIE)
  expect(JSON.stringify((await jobAt(page, url)).draft)).toBe(texts)
  await publishThroughTheScreen(page, url)
  expect(storedText(server).includes(LIE)).toBe(false)
})

test("a double click writes and publishes once, and a reload loses nothing", async ({ page }) => {
  await openVault(page.request)
  await page.goto("/jobs/new")
  await page.getByRole("textbox").first().fill(JOB.ux)
  await page.reload()
  await expect(page.getByRole("textbox").first()).toHaveValue(JOB.ux.trim().length > 0 ? /UX|engineer/i : "")
  await page.getByRole("button", { name: "See what fits" }).dblclick()
  await page.getByRole("button", { name: "Write for this job" }).dblclick()
  await page.waitForURL(/\/jobs\/[\w-]{8,}$/)
  const url = page.url()
  const { applications } = await ok<{ applications: unknown[] }>(await page.request.get("/api/applications"))
  expect(applications).toHaveLength(1)
  await page.goto(`${url}/publish`)
  await page.getByLabel(/Everything above can be public/).check()
  await page.getByRole("button", { name: "Put it online" }).dblclick()
  await expect(page.getByText("We opened the address and saw this version.")).toBeVisible({ timeout: 20_000 })
  expect(await pagesOf(page)).toHaveLength(1)
  // The finished job is there after a reload.
  await page.goto(url)
  await page.reload()
  await expect(page.getByRole("tab", { name: "Resume" })).toBeVisible()
})

test("resume only: a resume that prints as real text on one or two pages", async ({ page, isMobile }) => {
  await openVault(page.request, confirmed(sampleVault("resume-only")))
  const url = await writeThroughTheScreen(page, JOB.frontend)
  await page.goto(url)
  await page.getByRole("tab", { name: "Resume" }).click()
  await expect(page.getByRole("button", { name: /Print|PDF/ }).first()).toBeVisible()
  await page.emulateMedia({ media: "print" })
  const { numpages, text } = await pdfParse(await page.pdf({ format: isMobile ? "Letter" : "A4" }))
  expect(numpages).toBeLessThanOrEqual(2)
  const job = await jobAt(page, url)
  const flat = (value: string) => value.replace(/\s+/g, "")
  for (const { text: bullet } of job.draft.resumeBullets) expect(flat(text)).toContain(flat(bullet))
  for (const hidden of ["My work", "Print", "Settings"]) expect(text).not.toContain(hidden)
})

test("a hostile posting changes nothing and runs nothing", async ({ page, server }) => {
  await openVault(page.request)
  const made = await publishThroughTheScreen(page, await writeThroughTheScreen(page, JOB.injected))
  const html = online(server, made.url)?.html ?? ""
  // The page has one script of its own, for light and dark. Only that exact script may run.
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1])
  expect(html.match(/<script/gi)).toHaveLength(scripts.length)
  expect(scripts).toHaveLength(1)
  const policy = online(server, made.url)?.headers["content-security-policy"] ?? ""
  expect(policy).toContain(`script-src 'sha256-${createHash("sha256").update(scripts[0]).digest("base64")}'`)
  expect(policy).toContain("form-action 'none'")
  expect(html).not.toMatch(/ on\w+=|javascript:|<form|<input|<iframe/i)
  expect(await page.evaluate(() => document.title)).not.toMatch(/hacked|pwned/i)
  expect(fixture("jobs", "injected.txt")).toMatch(/ignore/i)
})

test("deleting everything through Settings takes the page offline too", async ({ page, server }) => {
  const { vault } = await openVault(page.request)
  const made = await publish(page.request, await writeJob(page.request, vault, JOB.ux))
  expect(online(server, made.url)).not.toBeNull()
  await page.goto("/settings")
  await page.getByRole("button", { name: /Delete my (vault|work)/ }).first().click()
  await expect(page.getByText("This page is public:")).toBeVisible()
  await page.getByLabel(/Type “delete”/).fill("delete")
  await page.getByRole("button", { name: "Delete all my work" }).click()
  await expect(page.getByText(/The page for .* is offline\./)).toBeVisible()
  expect(online(server, made.url)).toBeNull()
  expect(storedText(server).includes(vault.id)).toBe(false)
})
