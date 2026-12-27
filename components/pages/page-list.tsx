"use client"

import Link from "next/link"
import { useCallback, useEffect, useRef, useState } from "react"
import { LoadProblem, textLink, Waiting } from "@/components/jobs/parts"
import { AppPage } from "@/components/site/app-page"
import { Notice } from "@/components/site/notice"
import { OpenVault } from "@/components/site/open-vault"
import { Button } from "@/components/ui/button"
import { dateText } from "@/lib/client/jobs"
import { useLoaded } from "@/lib/client/jobs-load"
import { isGone, loadPages, pageFrom, PAGE_LABEL, PAGE_TEXT, readPage } from "@/lib/client/pages"
import { asFailure, request } from "@/lib/client/request"
import type { PageStatus, PageView } from "@/lib/schemas/page"
import { cn } from "@/lib/utils"
import { PageAddress } from "./page-status"

export function PageList() {
  return (
    <AppPage title="My pages" intro="Pages you put online, one for each job. Everyone with the link can open them.">
      <OpenVault>{() => <SavedPages />}</OpenVault>
    </AppPage>
  )
}

function SavedPages() {
  const { state, reload, update } = useLoaded(loadPages)
  const pages = state.status === "ready" ? state.data.pages : null
  const looked = useRef(new Set<string>())
  const latest = useRef(state)
  latest.current = state

  const change = useCallback(
    (page: PageView) => {
      const now = latest.current
      if (now.status === "ready") update({ ...now.data, pages: now.data.pages.map((item) => (item.id === page.id ? page : item)) })
    },
    [update],
  )

  // The list is what was true last time. A page on its way is looked at once, so this screen is not behind.
  useEffect(() => {
    for (const page of pages ?? []) {
      if (looked.current.has(page.id) || (page.status !== "building" && page.status !== "unverified")) continue
      looked.current.add(page.id)
      readPage(page.id).then(change, () => undefined)
    }
  }, [pages, change])

  if (state.status === "loading") return <Waiting>Loading your pages…</Waiting>
  if (state.status === "failed") return <LoadProblem title="Your pages could not be loaded" failure={state.failure} onRetry={reload} />
  return <PageRows {...state.data} onChange={change} />
}

export function PageRows({ pages, warning, onChange }: { pages: readonly PageView[]; warning?: string; onChange: (page: PageView) => void }) {
  const own = pages.filter((page) => page.applicationId)
  const active = own.filter((page) => !isGone(page))
  const older = pages.filter((page) => !page.applicationId && !isGone(page))
  const gone = pages.filter(isGone)
  return (
    <>
      {warning && <Notice title="There may be more pages">{warning}</Notice>}
      {active.length === 0 && older.length === 0 && (
        <div className="flex flex-col items-start gap-3">
          <p className="text-lg">No page of yours is online.</p>
          <p className="text-muted-foreground">Open a job and choose “Put this page online”. You see exactly what becomes public before it does. The link then shows up here, and you can take it down here.</p>
          <Button asChild variant="outline">
            <Link href="/jobs">See your jobs</Link>
          </Button>
        </div>
      )}
      {active.length > 0 && <Rows pages={active} onChange={onChange} />}
      {older.length > 0 && (
        <section aria-labelledby="older-pages" className="flex flex-col gap-3">
          <h2 id="older-pages" className="text-xl">
            Made before each job had its own page
          </h2>
          <p className="text-muted-foreground">These cannot be updated any more. You can take them down.</p>
          <Rows pages={older} onChange={onChange} />
        </section>
      )}
      {gone.length > 0 && (
        <section aria-labelledby="gone" className="flex flex-col gap-3">
          <h2 id="gone" className="text-xl">
            Not online any more
          </h2>
          <Rows pages={gone} onChange={onChange} />
        </section>
      )}
    </>
  )
}

const Rows = ({ pages, onChange }: { pages: readonly PageView[]; onChange: (page: PageView) => void }) => (
  <ul className="divide-y border-y">
    {pages.map((page) => (
      <PageRow key={page.id} page={page} onChange={onChange} />
    ))}
  </ul>
)

const LABEL_COLOUR: Partial<Record<PageStatus, string>> = { live: "text-supported", removed: "text-muted-foreground", taken_down: "text-muted-foreground", failed: "text-destructive", remove_failed: "text-destructive" }

function PageRow({ page, onChange }: { page: PageView; onChange: (page: PageView) => void }) {
  const [step, setStep] = useState<"closed" | "asking" | "working">("closed")
  const [problem, setProblem] = useState<string | null>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const gone = isGone(page)

  async function takeDown() {
    setStep("working")
    setProblem(null)
    try {
      const { page: next } = await request<{ page: PageView }>(`/api/pages/${page.id}`, { method: "DELETE" })
      onChange(next)
    } catch (error) {
      const failure = asFailure(error)
      const current = pageFrom(failure)
      if (current) onChange(current)
      // The state of the page says it already.
      if (failure.code !== "remove_failed" || !current) setProblem(failure.message)
    }
    setStep("closed")
    requestAnimationFrame(() => title.current?.focus())
  }

  return (
    <li className="flex flex-col gap-2 py-5">
      <div>
        <h3 ref={title} tabIndex={-1} className="text-xl outline-none">
          {page.jobTitle}
        </h3>
        <p className="text-muted-foreground">{[page.company, `${gone ? "Taken down" : "Put online"} ${dateText(page.updatedAt)}`].filter(Boolean).join(". ")}</p>
      </div>
      {page.status === "live" ? (
        <PageAddress page={page} />
      ) : (
        <div role={page.status === "remove_failed" ? "alert" : undefined}>
          <p className={cn("font-medium text-caution", LABEL_COLOUR[page.status])}>{PAGE_LABEL[page.status]}</p>
          <p className="text-muted-foreground">{PAGE_TEXT[page.status]}</p>
          {page.url && !gone && (
            <a href={page.url} target="_blank" rel="noopener noreferrer" className={textLink}>
              {page.url.replace("https://", "")}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
          {page.status === "remove_failed" && <p>Try again in a few minutes. If it stays online, use “Report a page” with this address, and the site owner takes it down. <Link href="/report" className="text-primary underline underline-offset-4">Report a page</Link></p>}
        </div>
      )}
      {!gone && page.applicationId && <p className="text-muted-foreground">{page.indexable ? "Search engines may list it." : "Search engines are asked to leave it out."}</p>}
      {problem && (
        <Notice tone="problem" live title="That did not work">
          {problem}
        </Notice>
      )}
      {!gone && step === "closed" && (
        <div className="flex flex-wrap gap-2">
          {page.applicationId && (
            <Button asChild variant="outline" size="sm">
              <Link href={`/jobs/${page.applicationId}/publish`}>Update</Link>
            </Button>
          )}
          <Button ref={opener} type="button" variant="ghost" size="sm" onClick={() => setStep("asking")}>
            Take down
          </Button>
        </div>
      )}
      {step !== "closed" && (
        <div role="group" aria-label={`Take down ${page.jobTitle}`} className="flex flex-col gap-3">
          <p>Take this page off the internet? The link stops working for everyone. {page.applicationId ? "The job stays, and you can put it online again later." : "It cannot be put back."}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              autoFocus
              disabled={step === "working"}
              onClick={() => {
                setStep("closed")
                requestAnimationFrame(() => opener.current?.focus())
              }}
            >
              Leave it online
            </Button>
            <Button type="button" variant="destructive" size="sm" aria-disabled={step === "working"} onClick={() => step === "asking" && void takeDown()}>
              {step === "working" ? "Taking it down…" : "Take it down"}
            </Button>
          </div>
          <p role="status" className="text-sm text-muted-foreground empty:hidden">
            {step === "working" ? "We also check that the address is really empty. This can take a few seconds." : ""}
          </p>
        </div>
      )}
    </li>
  )
}
