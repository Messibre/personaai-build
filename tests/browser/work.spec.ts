import type { Page } from "@playwright/test"
import { expect, fixture, ok, openVault, sampleVault, saveOldVault, storedText, test } from "./support"
import type { Vault } from "../../lib/schemas/vault"

/* The first half of the product, used through its screens the way a person does. */

const vaultOf = async (page: Page) => (await ok<{ vault: Vault }>(await page.request.get("/api/vault"))).vault
const noSidewaysScroll = (page: Page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)

/** Saves the link that is shown once, and proves it by pasting it back. Returns the link. */
async function saveLink(page: Page): Promise<string> {
  await expect(page.getByRole("heading", { name: "Save your private link" })).toBeVisible()
  const link = (await page.getByText(/\/open#k=/).first().innerText()).replace(/\s/g, "")
  await page.getByRole("textbox").last().fill(link)
  await page.getByRole("button", { name: "Check", exact: true }).click()
  return link
}

/** Answers every question of the review with Keep. */
async function keepAll(page: Page): Promise<number> {
  const keep = page.getByRole("button", { name: /^Keep/ })
  const done = page.getByRole("heading", { name: /Everything is checked|You are through/ })
  let kept = 0
  while (true) {
    await expect(keep.or(done).first()).toBeVisible()
    if (await done.isVisible()) return kept
    await keep.click()
    kept += 1
    if (kept > 80) throw new Error("The review does not end")
  }
}

test("resume only: from a PDF to confirmed facts", async ({ page, context }) => {
  const paper = await context.newPage()
  await paper.setContent(`<pre style="font:12px Arial;white-space:pre-wrap">${fixture("personas", "alex-chen", "resume.txt").replace(/&/g, "&amp;").replace(/</g, "&lt;")}</pre>`)
  const pdf = await paper.pdf({ format: "A4" })
  await paper.close()

  await page.goto("/start")
  await page.getByRole("button", { name: /A resume/ }).or(page.getByRole("link", { name: /A resume/ })).first().click()
  await page.locator('input[type="file"]').setInputFiles({ name: "resume.pdf", mimeType: "application/pdf", buffer: pdf })
  const link = await saveLink(page)
  expect(page.url()).not.toContain("#k=")
  await page.getByRole("link", { name: /Check \d+ things/ }).or(page.getByRole("button", { name: /Check \d+ things/ })).first().click()

  // Nothing counts before the person said yes.
  const before = await vaultOf(page)
  const facts = [...before.projects, ...before.experience].flatMap((item) => item.facts)
  expect(facts.length).toBeGreaterThan(2)
  expect(facts.every((fact) => !fact.confirmed)).toBe(true)

  expect(await keepAll(page)).toBeGreaterThan(2)
  await expect.poll(async () => [...(await vaultOf(page)).experience].every((item) => item.confirmed && item.facts.every((fact) => fact.confirmed))).toBe(true)
  await noSidewaysScroll(page)

  // The link opens the same work in another browser.
  const other = await page.context().browser()?.newContext()
  if (!other) throw new Error("no browser")
  const there = await other.newPage()
  await there.goto(link)
  await expect(there.getByRole("heading", { name: "My work" })).toBeVisible()
  expect(there.url()).not.toContain("k=")
  await there.goBack().catch(() => undefined)
  expect(there.url()).not.toContain("k=")
  await other.close()
})

test("GitHub: import, review with Fix, Remove and Undo", async ({ page, isMobile }) => {
  await page.goto("/start")
  await page.getByRole("button", { name: /GitHub/ }).or(page.getByRole("link", { name: /GitHub/ })).first().click()
  await page.getByLabel("GitHub username").fill("alexchen-ui")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("heading", { name: "Which ones show your work?" })).toBeVisible()
  await page.getByRole("checkbox").first().check()
  await page.getByRole("button", { name: /^Read 1 repository/ }).click()
  await page.getByRole("button", { name: /Not now/ }).or(page.getByRole("link", { name: /Not now/ })).first().click()
  await page.goto("/vault/review")
  await page.getByRole("textbox").fill("Alex Chen")
  await page.getByRole("button", { name: "Save my name" }).click()
  await expect(page.getByRole("button", { name: /^Keep/ })).toBeVisible()

  const press = async (key: string, name: RegExp) => (isMobile ? page.getByRole("button", { name }).click() : page.keyboard.press(key))
  const removedCount = async () => (await vaultOf(page)).projects.flatMap((item) => item.facts).length
  const all = await removedCount()

  // Walk past the project's details to its first fact, then remove it and take that back.
  const shown = page.locator("main p.font-serif").first()
  const factTexts = (await vaultOf(page)).projects.flatMap((item) => item.facts.map((fact) => fact.text))
  for (let step = 0; step < 6 && !factTexts.includes(await shown.innerText()); step += 1) {
    const before = await shown.innerText()
    await press("k", /^Keep/)
    await expect(shown).not.toHaveText(before)
  }
  await press("r", /^Remove/)
  await expect.poll(removedCount).toBe(all - 1)
  await press("u", /^Undo/)
  await expect.poll(removedCount).toBe(all)

  // A false "fix" is the person's own claim: it loses the quote and is labelled as theirs.
  await press("f", /^Fix/)
  await page.getByRole("textbox").first().fill("Led a team of 50 at a bank")
  await page.getByRole("button", { name: /^Save/ }).first().click()
  await expect.poll(async () => (await vaultOf(page)).projects.flatMap((item) => item.facts).find((fact) => fact.text === "Led a team of 50 at a bank")).toMatchObject({ source: "user", confirmed: true })
  expect((await vaultOf(page)).projects.flatMap((item) => item.facts).find((fact) => fact.text === "Led a team of 50 at a bank")?.evidence).toBeUndefined()
})

test("by hand, without GitHub, a resume or an AI", async ({ page }) => {
  await page.goto("/start")
  await page.getByRole("button", { name: /I will type it/ }).or(page.getByRole("link", { name: /I will type it/ })).first().click()
  await page.getByLabel("Your name").fill("Robin Example")
  await page.getByLabel("A job I had").check()
  await page.getByLabel("Job title").fill("Baker")
  await page.getByLabel("Company").fill("Corner Bakery")
  await page.getByLabel("One thing you did there").fill("Baked 200 loaves of bread every morning")
  await page.getByRole("button", { name: "Save it" }).click()
  await saveLink(page)
  const { person, experience } = await vaultOf(page)
  expect(person).toMatchObject({ name: "Robin Example" })
  expect(experience).toMatchObject([{ title: "Baker", confirmed: true, facts: [{ text: "Baked 200 loaves of bread every morning", source: "user", confirmed: true }] }])
})

test("an old ?id= link opens, is cleaned from the address, and can be replaced", async ({ page, server }) => {
  const id = saveOldVault(server)
  const asked: string[] = []
  page.on("request", (request) => asked.push(request.url()))
  await page.goto(`/vault?id=${id}`)
  await expect(page.getByRole("heading", { name: "Your link is an old one" })).toBeVisible()
  expect(page.url()).not.toContain(id)
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain(id)
  // Only the first request of the old link itself had the id.
  expect(asked.filter((url) => url.includes(id)).map((url) => new URL(url).pathname)).toEqual(["/vault", "/open"].slice(0, asked.filter((url) => url.includes(id)).length))

  await page.getByRole("button", { name: "Make a new link" }).click()
  await page.getByRole("button", { name: "Replace the old link" }).click()
  await expect(page.getByRole("heading", { name: "Save your new link" })).toBeVisible()
  await page.goto(`/vault?id=${id}`)
  await expect(page.getByRole("heading", { name: "This link does not open anything" })).toBeVisible()
  expect(storedText(server).includes(id)).toBe(false)
})

test("somebody else's link does not replace open work without asking", async ({ page, browser, baseURL }) => {
  const other = await browser.newContext({ baseURL })
  const { secret } = await openVault(other.request)
  await other.close()
  const mine = await openVault(page.request)
  await page.goto(`/open#k=${secret}`)
  await expect(page.getByRole("heading", { name: "This link opens other work" })).toBeVisible()
  expect((await vaultOf(page)).id).toBe(mine.vault.id)
  await page.getByRole("link", { name: "Stay in my work" }).click()
  await expect(page.getByRole("heading", { name: "My work" })).toBeVisible()
})

test("two tabs: both changes are kept", async ({ page, context }) => {
  await openVault(page.request)
  const second = await context.newPage()
  for (const tab of [page, second]) {
    await tab.goto("/settings")
    await expect(tab.getByLabel(/Email/)).toBeVisible()
  }
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Alexandra Chen")
  await page.getByRole("button", { name: /^Save/ }).first().click()
  await expect.poll(async () => (await vaultOf(page)).person.name).toBe("Alexandra Chen")
  await second.getByLabel(/Email/).fill("alex@example.com")
  await second.getByRole("button", { name: /^Save/ }).first().click()
  await expect.poll(async () => (await vaultOf(page)).person).toMatchObject({ name: "Alexandra Chen", email: "alex@example.com" })
})

test("no network: the change stays on the screen and is saved later", async ({ page, context }) => {
  await openVault(page.request, sampleVault())
  await page.goto("/vault/review")
  await expect(page.getByRole("button", { name: /^Keep/ })).toBeVisible()
  const { version } = await ok<{ version: number }>(await page.request.get("/api/vault"))
  await context.setOffline(true)
  await page.getByRole("button", { name: /^Keep/ }).click()
  await expect(page.getByText(/offline|no connection|not saved/i).first()).toBeVisible()
  await context.setOffline(false)
  await page.getByRole("button", { name: /Try again|Save again/ }).first().click()
  await expect.poll(async () => (await ok<{ version: number }>(await page.request.get("/api/vault"))).version).toBeGreaterThan(version)
})

test("settings: download, lock, and delete everything", async ({ page, server }) => {
  const { vault, secret } = await openVault(page.request)
  await page.goto("/settings")
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download my data" }).click()])
  const saved = await (await import("node:fs/promises")).readFile(await file.path(), "utf8")
  expect(saved).toContain("Alex Chen")
  expect(saved.includes(secret)).toBe(false)

  await page.getByRole("button", { name: /^Lock/ }).first().click()
  const sure = page.getByRole("button", { name: /Lock (it )?anyway|^Lock/ }).last()
  if (await sure.isVisible()) await sure.click()
  await expect.poll(async () => (await page.request.get("/api/vault")).status()).toBe(401)

  await page.goto(`/open?next=/settings#k=${secret}`)
  await page.getByRole("button", { name: /Delete my (vault|work)/ }).first().click()
  const last = page.getByRole("button", { name: "Delete all my work" })
  await expect(last).toBeDisabled()
  await page.getByLabel(/Type “delete”/).fill("delete")
  await last.click()
  await expect(page.getByText("Your facts, projects, jobs and skills are deleted.")).toBeVisible()
  expect(storedText(server).includes(vault.id)).toBe(false)
})

test("keyboard: a review can be done without a mouse, and focus is never lost", async ({ page }) => {
  await openVault(page.request, sampleVault())
  await page.goto("/vault/review")
  await expect(page.getByRole("button", { name: /^Keep/ })).toBeVisible()
  for (let count = 0; count < 20 && !(await page.getByRole("button", { name: /^Keep/ }).evaluate((element) => element === document.activeElement)); count += 1) await page.keyboard.press("Tab")
  for (const key of ["Enter", "k", "f", "Escape", "l", "u", "r", "u"]) {
    await page.keyboard.press(key)
    if (key === "Escape" && (await page.getByRole("button", { name: "Cancel" }).isVisible())) await page.getByRole("button", { name: "Cancel" }).press("Enter")
    await expect.poll(() => page.evaluate(() => document.activeElement !== null && document.activeElement !== document.body), { message: `focus after ${key}` }).toBe(true)
  }
  // Undo moves the focus to the question a moment later. It is there already from the undo before, so only time helps here.
  await page.waitForTimeout(200)
  await expect(page.locator("main h1")).toBeFocused()
  await page.keyboard.press("Tab")
  const ring = () => page.evaluate(() => {
    const { outlineStyle, boxShadow } = getComputedStyle(document.activeElement ?? document.body)
    return document.activeElement?.tagName === "BUTTON" && (outlineStyle !== "none" || boxShadow !== "none")
  })
  await expect.poll(ring, { message: "the focused button has a visible ring" }).toBe(true)
})
