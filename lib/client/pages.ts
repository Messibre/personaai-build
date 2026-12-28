import type { PublicInfo } from "@/lib/publish/public-info"
import type { PageStatus, PageView } from "@/lib/schemas/page"
import { asFailure, request, RequestFailure } from "./request"

/** The same words as PAGE_MESSAGES on the server. A test keeps them equal, because that file cannot run in a browser. */
export const PAGE_TEXT: Record<PageStatus, string> = {
  building: "We are putting this page online. This usually takes less than a minute.",
  live: "This page is online. We opened the address and saw this version.",
  unverified: "We could not confirm that the address shows this version yet. It may show an older version, or nothing. Please check again in a few minutes.",
  failed: "This version could not be put online. If the page was online before, the address may still show the older version. You can publish again.",
  removed: "This page is no longer online.",
  taken_down: "This page was taken down by the site owner. It cannot be published again.",
  remove_failed: "We could not confirm that this page is gone. It may still be online. Please try to remove it again.",
}

export const PAGE_LABEL: Record<PageStatus, string> = {
  building: "Being put online",
  live: "Online",
  unverified: "Not confirmed yet",
  failed: "Not put online",
  removed: "Not online",
  taken_down: "Taken down by the site owner",
  remove_failed: "May still be online",
}

export const isGone = (page: PageView) => page.status === "removed" || page.status === "taken_down"

/** Two steps on the way. The address is known only after the host has finished. */
export function progressOf(page: Pick<PageView, "status" | "url">): "putting_online" | "checking" | null {
  if (page.status !== "building") return null
  return page.url ? "checking" : "putting_online"
}

export interface PagePreview {
  html: string
  /** Names exactly this page. It is sent back, so nothing else can go online than what was shown. */
  buildId: string
  publicInfo: PublicInfo
}

export function previewPage(applicationId: string, indexable?: boolean, signal?: AbortSignal): Promise<PagePreview> {
  return request<PagePreview>("/api/pages/preview", { method: "POST", body: { applicationId, ...(indexable === undefined ? {} : { indexable }) }, signal })
}

/** The build id is a hash of the page. So the same id means the same page. */
export const showsSamePage = (page: Pick<PageView, "buildId">, preview: Pick<PagePreview, "buildId">) => page.buildId === preview.buildId

export async function loadPages(signal?: AbortSignal): Promise<{ pages: PageView[]; warning?: string }> {
  return request("/api/pages", { signal })
}

/**
 * The list is what was true last time. A page that was online, or on its way, is opened again before anybody says "Online".
 * Without an answer it is "not confirmed", never "online".
 */
export async function loadPagesNow(signal?: AbortSignal, applicationId?: string): Promise<{ pages: PageView[]; warning?: string }> {
  const { pages, warning } = await loadPages(signal)
  const now = await Promise.all(
    pages.map((page) => ((!applicationId || page.applicationId === applicationId) && ["live", "building", "unverified"].includes(page.status) ? readPage(page.id, signal).catch((): PageView => (page.status === "live" ? { ...page, status: "unverified" } : page)) : page)),
  )
  return { pages: now, ...(warning ? { warning } : {}) }
}

export const readPage = async (id: string, signal?: AbortSignal) => (await request<{ page: PageView }>(`/api/pages/${id}`, { signal })).page

const isPage = (value: unknown): value is PageView => typeof value === "object" && value !== null && "id" in value && "status" in value

/** Some refusals carry the page as it is now. */
export function pageFrom(failure: RequestFailure): PageView | null {
  return isPage(failure.body.page) ? failure.body.page : null
}

/** Slower each time. After the last one we stop and say so. About two and a half minutes. */
export const LOOK_AGAIN_MS = [1500, 2000, 3000, 4000, 5000, 5000, 8000, 8000, 10_000, 10_000, 15_000, 15_000, 20_000, 20_000, 25_000]

export interface WatchOptions {
  signal: AbortSignal
  onPage: (page: PageView) => void
  read?: (id: string, signal: AbortSignal) => Promise<PageView>
  wait?: (ms: number, signal: AbortSignal) => Promise<void>
}

function waitOrStop(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true })
  })
}

/** Looks until the page is no longer being built. "gave_up" means nobody knows yet, not that it failed. */
export async function watchPage(id: string, { signal, onPage, read = readPage, wait = waitOrStop }: WatchOptions): Promise<"settled" | "gave_up" | "stopped"> {
  for (const ms of LOOK_AGAIN_MS) {
    await wait(ms, signal)
    if (signal.aborted) return "stopped"
    try {
      const page = await read(id, signal)
      if (signal.aborted) return "stopped"
      onPage(page)
      if (page.status !== "building") return "settled"
    } catch (error) {
      if (signal.aborted) return "stopped"
      const failure = asFailure(error)
      // A short break in the connection is not a reason to stop looking. A clear no is.
      if (failure.kind === "refused" || failure.kind === "locked") throw failure
    }
  }
  return "gave_up"
}
