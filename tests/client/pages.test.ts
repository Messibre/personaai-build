import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import { REASONS } from "@/components/public/report-form"
import { PageRows } from "@/components/pages/page-list"
import { StatusPanel } from "@/components/pages/publish-review"
import { LOOK_AGAIN_MS, PAGE_TEXT, progressOf, showsSamePage, watchPage } from "@/lib/client/pages"
import { RequestFailure } from "@/lib/client/request"
import { REPORT_REASONS } from "@/lib/publish/reports"
import { PAGE_MESSAGES } from "@/lib/publish/store"
import type { PageStatus, PageView } from "@/lib/schemas/page"

const page = (changes: Partial<PageView> = {}): PageView => ({
  id: "page-0001",
  applicationId: "11111111-1111-4111-8111-111111111111",
  jobTitle: "Frontend Engineer",
  company: "Acme",
  status: "building",
  indexable: false,
  createdAt: "2026-06-01T10:00:00.000Z",
  updatedAt: "2026-06-01T10:00:00.000Z",
  ...changes,
})
const URL = "https://portfolio-alex.example.app"
const panel = (view: PageView, gaveUp = false, closed = false) => renderToStaticMarkup(createElement(StatusPanel, { page: view, gaveUp, sending: false, closed, onLook: () => undefined, onRetry: () => undefined, onReview: () => undefined }))

describe("the words about pages", () => {
  it("are the same as on the server", () => {
    expect(PAGE_TEXT).toEqual(PAGE_MESSAGES)
  })

  it("name every reason for a report in the admin list", () => {
    expect(REASONS.map(([id]) => id).sort()).toEqual(Object.keys(REPORT_REASONS).sort())
  })
})

describe("the status of a page", () => {
  it("says online only when the server saw it", () => {
    for (const status of Object.keys(PAGE_TEXT) as PageStatus[]) {
      const markup = panel(page({ status, url: URL }))
      expect(markup.includes("Your page is online"), status).toBe(status === "live")
      expect(markup.includes(`href="${URL}"`), status).toBe(status === "live")
    }
  })

  it("goes from putting online to checking, and is honest when it takes too long", () => {
    expect(progressOf({ status: "building" })).toBe("putting_online")
    expect(progressOf({ status: "building", url: URL })).toBe("checking")
    expect(progressOf({ status: "live", url: URL })).toBeNull()
    expect(panel(page(), true)).toContain("Look again")
  })

  it("offers no new try for a page the site owner took down", () => {
    expect(panel(page({ status: "failed" }))).toContain("Try again")
    expect(panel(page({ status: "taken_down" }))).not.toContain("Try again")
    expect(panel(page({ status: "failed" }), false, true)).not.toContain("Try again")
  })

  it("knows if the address shows this version", () => {
    expect(showsSamePage({ buildId: "abc123" }, { buildId: "abc123" })).toBe(true)
    expect(showsSamePage({ buildId: "abc123" }, { buildId: "def456" })).toBe(false)
    expect(showsSamePage({}, { buildId: "abc123" })).toBe(false)
  })
})

describe("looking at a page on its way", () => {
  const wait = async () => undefined
  const { signal } = new AbortController()

  it("stops when it is settled, also after a short break in the connection", async () => {
    const read = vi.fn<(id: string, signal: AbortSignal) => Promise<PageView>>()
    read.mockResolvedValueOnce(page()).mockRejectedValueOnce(new RequestFailure("offline", "Offline", "offline")).mockResolvedValueOnce(page({ status: "live", url: URL }))
    const onPage = vi.fn()
    expect(await watchPage("page-0001", { signal, onPage, read, wait })).toBe("settled")
    expect(onPage).toHaveBeenLastCalledWith(expect.objectContaining({ status: "live" }))
  })

  it("does not look for ever, and stops at a clear no", async () => {
    const read = vi.fn(async () => page())
    expect(await watchPage("page-0001", { signal, onPage: () => undefined, read, wait })).toBe("gave_up")
    expect(read).toHaveBeenCalledTimes(LOOK_AGAIN_MS.length)
    const gone = async () => Promise.reject(new RequestFailure("refused", "Gone", "not_found"))
    await expect(watchPage("page-0001", { signal, onPage: () => undefined, read: gone, wait })).rejects.toThrow("Gone")
  })
})

describe("my pages", () => {
  const rows = (pages: PageView[]) => renderToStaticMarkup(createElement(PageRows, { pages, onChange: () => undefined }))

  it("leads to the review for an update, and lists older pages apart with take down only", () => {
    expect(rows([page({ status: "live", url: URL })])).toContain("/jobs/11111111-1111-4111-8111-111111111111/publish")
    const older = rows([page({ applicationId: undefined, status: "live", url: URL })])
    expect(older).toContain("Take down")
    expect(older).not.toContain("/publish")
  })

  it("explains itself when there is nothing", () => {
    expect(rows([])).toContain("No page of yours is online")
  })
})
