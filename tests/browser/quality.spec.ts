import { AxeBuilder } from "@axe-core/playwright"
import type { Page } from "@playwright/test"
import { expect, JOB, openVault, publish, sampleVault, test, writeJob } from "./support"

/* Every screen: accessibility rules, small phones, touch targets, and both colour themes. */

const PUBLIC = ["/", "/job-match", "/privacy", "/help", "/report", "/nope"]
const LOCKED = ["/start", "/open", "/vault", "/jobs"]
const OPEN = ["/start", "/vault", "/vault/questions", "/settings", "/jobs", "/jobs/new", "/pages"]

/** Fonts are there, nothing says that it is loading, and the last movement is over. */
async function settled(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await expect(page.getByRole("status").filter({ hasText: /…$/ })).toHaveCount(0)
  await page.waitForTimeout(300)
}

async function check(page: Page, path: string): Promise<void> {
  await page.goto(path)
  await expect(page.locator("h1").first()).toBeVisible()
  await settled(page)

  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()
  expect.soft(violations.map(({ id, nodes }) => `${id}: ${nodes.slice(0, 3).map((node) => node.html.slice(0, 160)).join(" | ")}`), `${path}: accessibility`).toEqual([])

  const wide = await page.evaluate(() => {
    const width = document.documentElement.clientWidth
    if (document.documentElement.scrollWidth <= width) return []
    return [...document.querySelectorAll("body *")].filter((element) => element.getBoundingClientRect().right > width + 1).slice(0, 3).map((element) => element.outerHTML.slice(0, 160))
  })
  expect.soft(wide, `${path}: wider than the screen`).toEqual([])

  // Links inside a sentence are allowed to be small (WCAG 2.5.8). Everything else has to fit a thumb.
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("button, a[href], select, input, summary, [role=tab]")].flatMap((element) => {
      const target = element.matches("input[type=checkbox], input[type=radio]") ? (element.closest("label") ?? element) : element
      const { width, height } = target.getBoundingClientRect()
      const hidden = width <= 1 || height <= 1 || getComputedStyle(target).visibility === "hidden" || element.closest(".sr-only, [inert], [aria-hidden=true]") !== null
      const inSentence = element.matches("a") && getComputedStyle(element).display === "inline"
      return hidden || inSentence || height >= 43.5 ? [] : [`${Math.round(width)}x${Math.round(height)} ${element.outerHTML.slice(0, 140)}`]
    }),
  )
  expect.soft(small, `${path}: too small to touch`).toEqual([])
}

for (const theme of ["light", "dark"] as const) {
  test.describe(`${theme}, small phone or desktop`, () => {
    test.beforeEach(async ({ page, isMobile }) => {
      if (isMobile) await page.setViewportSize({ width: 360, height: 740 })
      await page.addInitScript((value) => {
        // The previews are sandboxed and have no storage, which is what we want there.
        if (window.top === window) localStorage.setItem("theme", value)
      }, theme)
      await page.emulateMedia({ reducedMotion: "reduce" })
    })

    test("public and locked screens", async ({ page }) => {
      test.setTimeout(90_000)
      for (const path of [...PUBLIC, ...LOCKED]) await check(page, path)
    })

    test("screens with work", async ({ page }) => {
      test.setTimeout(120_000)
      const { vault } = await openVault(page.request)
      const job = await writeJob(page.request, vault, JOB.ux, { company: "Northwind" })
      await publish(page.request, job)
      for (const path of [...OPEN, `/jobs/${job.id}`, `/jobs/${job.id}#resume`, `/jobs/${job.id}#note`, `/jobs/${job.id}/publish`]) await check(page, path)
    })

    test("the review", async ({ page }) => {
      await openVault(page.request, sampleVault())
      await check(page, "/vault/review")
    })
  })
}

test("the start page says everything without JavaScript", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto("/")
  await expect(page.locator("h1")).toBeVisible()
  expect((await page.locator("main").innerText()).length).toBeGreaterThan(1_000)
  await context.close()
})

test("private screens are not cached, indexed or measured", async ({ page }) => {
  const outside: string[] = []
  page.on("request", (request) => {
    if (!request.url().startsWith("http://localhost") && !request.url().startsWith("data:")) outside.push(request.url())
    if (/_vercel|insights/.test(request.url())) outside.push(request.url())
  })
  await openVault(page.request)
  for (const path of ["/vault", "/settings", "/jobs", "/pages", "/start", "/open", "/admin"]) {
    const answer = await page.goto(path)
    const headers = answer?.headers() ?? {}
    expect(headers["cache-control"], path).toContain("no-store")
    expect(headers["x-robots-tag"], path).toContain("noindex")
    expect(headers["referrer-policy"], path).toBe("no-referrer")
    await settled(page)
  }
  expect(outside).toEqual([])
})
