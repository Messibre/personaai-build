"use client"

import { useRouter } from "next/navigation"
import { useCallback, useEffect, useState } from "react"
import { useLoaded } from "@/lib/client/jobs-load"
import { asFailure, type RequestFailure } from "@/lib/client/request"
import { loadPagesNow, previewPage, showsSamePage, watchPage } from "@/lib/client/pages"
import { Button } from "@/components/ui/button"
import type { PageView } from "@/lib/schemas/page"
import { PageAddress } from "./page-status"
import { textLink } from "@/components/jobs/parts"

/** "same", "older", or "unknown" when nobody could look. */
type Freshness = "same" | "older" | "unknown"

interface PageLineProps {
  applicationId: string
  applicationVersion: number
  blocked: boolean
  /** Waits until every change is saved, so the review shows the newest text. */
  beforeLeave: () => Promise<void>
}

/** One line about this job's public page: is it online, and does it show the text that is here now. */
export function PageLine({ applicationId, applicationVersion, blocked, beforeLeave }: PageLineProps) {
  const router = useRouter()
  const load = useCallback(async (signal: AbortSignal) => (await loadPagesNow(signal, applicationId)).pages.find((page) => page.applicationId === applicationId) ?? null, [applicationId])
  const { state, reload, update } = useLoaded(load)
  const page = state.status === "ready" ? state.data : null
  const [freshness, setFreshness] = useState<Freshness>("unknown")
  const pageId = page?.id
  const status = page?.status

  useEffect(() => {
    if (!pageId || status !== "building") return
    const stop = new AbortController()
    watchPage(pageId, { signal: stop.signal, onPage: update }).catch(() => undefined)
    return () => stop.abort()
  }, [pageId, status, update])

  useEffect(() => {
    if (!page || page.status !== "live") return setFreshness("unknown")
    if (page.applicationVersion === applicationVersion) return setFreshness("same")
    const stop = new AbortController()
    // A saved change does not always change the page. The page itself is the only sure answer.
    previewPage(applicationId, undefined, stop.signal).then(
      (preview) => !stop.signal.aborted && setFreshness(showsSamePage(page, preview) ? "same" : "older"),
      (error: unknown) => {
        const failure: RequestFailure = asFailure(error)
        if (!stop.signal.aborted) setFreshness(["facts_changed", "not_checked"].includes(failure.code) ? "older" : "unknown")
      },
    )
    return () => stop.abort()
  }, [page, applicationId, applicationVersion])

  const review = async () => {
    await beforeLeave()
    router.push(`/jobs/${applicationId}/publish`)
  }
  const reviewButton = (label: string, main = true) => (
    <Button type="button" variant={main ? "default" : "outline"} disabled={blocked} onClick={() => void review()}>
      {label}
    </Button>
  )

  if (state.status === "loading") return <p className="min-h-11 py-2.5 text-muted-foreground">Looking up the page…</p>
  if (state.status === "failed") {
    return (
      <p className="flex flex-wrap items-center gap-x-3">
        We could not look up whether this page is online.
        <button type="button" onClick={reload} className={textLink}>
          Look again
        </button>
      </p>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      {describe(page, freshness, blocked, reviewButton)}
    </div>
  )
}

function describe(page: PageView | null, freshness: Freshness, blocked: boolean, button: (label: string, main?: boolean) => React.ReactNode) {
  const later = blocked ? " See above what to do first." : ""
  if (!page || page.status === "removed") {
    return (
      <>
        {button("Put this page online")}
        <p className="text-muted-foreground">Only you can see it now.{later || " You look at it once more before it goes online."}</p>
      </>
    )
  }
  switch (page.status) {
    case "live":
      return (
        <>
          <PageAddress page={page} />
          {freshness === "older" && (
            <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2">
              {button("Update the page")}
              <p className="text-caution">The page online is older than the text here.{later}</p>
            </div>
          )}
        </>
      )
    case "building":
      return <p role="status">The page is being put online. It is not confirmed yet.</p>
    case "taken_down":
      return <p>The page for this job was taken down by the site owner. It cannot go online again. Your resume and note still work.</p>
    case "failed":
      return (
        <>
          {button("Try again")}
          <p>The last version could not be put online.{later}</p>
        </>
      )
    case "unverified":
      return (
        <>
          {button("Look at it", false)}
          <p>We could not confirm yet that the page is online.</p>
        </>
      )
    case "remove_failed":
      return <p>The page may still be online. Take it down again in My pages.</p>
  }
}
