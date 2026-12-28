"use client"

import Link from "next/link"
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react"
import { ChoiceRow, LoadProblem, PageFrame, textLink, Waiting } from "@/components/jobs/parts"
import { AppPage } from "@/components/site/app-page"
import { Notice } from "@/components/site/notice"
import { OpenVault } from "@/components/site/open-vault"
import { Button } from "@/components/ui/button"
import type { ApplicationView } from "@/lib/applications/requests"
import { loadJob } from "@/lib/client/jobs"
import { useLoaded } from "@/lib/client/jobs-load"
import { loadPagesNow, pageFrom, PAGE_TEXT, previewPage, showsSamePage, watchPage, type PagePreview } from "@/lib/client/pages"
import { asFailure, request, type RequestFailure } from "@/lib/client/request"
import type { PublicInfo } from "@/lib/publish/public-info"
import type { PageView } from "@/lib/schemas/page"
import { PageAddress, PageProgress } from "./page-status"

interface Review {
  job: ApplicationView
  page: PageView | null
  /** Null together with `refused`: the server does not let this page go online as it is. */
  preview: PagePreview | null
  refused: RequestFailure | null
}

async function loadReview(applicationId: string, signal: AbortSignal): Promise<Review> {
  const [job, { pages }, seen] = await Promise.all([
    loadJob(applicationId, signal),
    loadPagesNow(signal, applicationId),
    previewPage(applicationId, undefined, signal).then(
      (preview) => ({ preview, refused: null }),
      (error: unknown) => {
        const failure = asFailure(error)
        if (failure.kind !== "refused") throw failure
        return { preview: null, refused: failure }
      },
    ),
  ])
  return { job, page: pages.find((item) => item.applicationId === applicationId) ?? null, ...seen }
}

export function PublishReview({ applicationId }: { applicationId: string }) {
  const load = useCallback((signal: AbortSignal) => loadReview(applicationId, signal), [applicationId])
  const { state, reload } = useLoaded(load)
  const back = `/jobs/${applicationId}`
  const job = state.status === "ready" ? state.data.job : null
  return (
    <AppPage title="Put the page online" intro={job ? [job.job.title, job.company].filter(Boolean).join(", ") : undefined} wide>
      <OpenVault>
        {() => {
          if (state.status === "loading") return <Waiting>Getting the page ready…</Waiting>
          if (state.status === "failed") return <LoadProblem title="The page could not be loaded" failure={state.failure} onRetry={reload} />
          return <ReviewScreen key={state.data.job.version} {...state.data} back={back} onReload={reload} />
        }}
      </OpenVault>
    </AppPage>
  )
}

/** What to do about a no. Everything else can simply be tried again. */
function Refused({ failure, back, onReload }: { failure: RequestFailure; back: string; onReload: () => void }) {
  const help: Record<string, { title: string; action?: ReactNode }> = {
    publishing_off: { title: "Nothing can go online right now" },
    daily_limit: { title: "That is enough for today" },
    publishing_blocked: { title: "You cannot put pages online" },
    limits_down: { title: "Not possible right now" },
    taken_down: { title: "This page was taken down", action: <Link href={back} className={textLink}>Back to the job</Link> },
    unsafe_page: { title: "This page cannot go online as it is", action: <Link href={back} className={textLink}>Choose another look</Link> },
    too_large: { title: "This page is too large", action: <Link href={back} className={textLink}>Back to the job</Link> },
    not_checked: { title: "Some sentences are not checked", action: <Link href={back} className={textLink}>Check them</Link> },
    facts_changed: { title: "Your facts changed", action: <Link href={back} className={textLink}>Check the job again</Link> },
    check_expired: { title: "The last check is too old", action: <Link href={back} className={textLink}>Check the job again</Link> },
    name_not_confirmed: { title: "Your name is not confirmed yet", action: <Link href="/vault/review#name" className={textLink}>Confirm your name</Link> },
    version_conflict: {
      title: "The job changed in another tab",
      action: (
        <Button type="button" variant="outline" onClick={onReload}>
          Show the newest page
        </Button>
      ),
    },
  }
  const known = help[failure.code] ?? { title: "The page did not go online" }
  return (
    <Notice tone={failure.kind === "refused" ? "problem" : "caution"} live title={known.title} action={known.action}>
      {failure.message}
    </Notice>
  )
}

function ReviewScreen({ job, page: firstPage, preview: firstPreview, refused, back, onReload }: Review & { back: string; onReload: () => void }) {
  const [page, setPage] = useState(firstPage)
  const [preview, setPreview] = useState(firstPreview)
  const [indexable, setIndexable] = useState(firstPreview?.publicInfo.indexable ?? false)
  const [confirmed, setConfirmed] = useState(false)
  const [missing, setMissing] = useState(false)
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<RequestFailure | null>(null)
  /** The status takes the place of the form once something was sent, or while a page is on its way. */
  const [showStatus, setShowStatus] = useState(firstPage?.status === "building" || firstPage?.status === "unverified")
  const [gaveUp, setGaveUp] = useState(false)
  const [looking, setLooking] = useState(0)
  const confirmBox = useRef<HTMLInputElement>(null)
  const top = useRef<HTMLElement>(null)
  const pageId = page?.id
  const status = page?.status

  // The preview is always exactly what would go online, with this choice too.
  const shownIndexable = preview?.publicInfo.indexable
  const settling = shownIndexable !== indexable
  /** The site owner decides about this. Another try would get the same answer. */
  const closed = failure?.code === "publishing_blocked"
  useEffect(() => {
    if (shownIndexable === undefined || shownIndexable === indexable) return
    const stop = new AbortController()
    previewPage(job.id, indexable, stop.signal).then(
      (next) => !stop.signal.aborted && setPreview(next),
      (error: unknown) => {
        if (stop.signal.aborted) return
        // The choice goes back to what the preview shows, so the two always agree.
        setIndexable(shownIndexable)
        setFailure(asFailure(error))
      },
    )
    return () => stop.abort()
  }, [job.id, indexable, shownIndexable])

  useEffect(() => {
    if (!pageId || !showStatus || (status !== "building" && looking === 0)) return
    const stop = new AbortController()
    setGaveUp(false)
    watchPage(pageId, { signal: stop.signal, onPage: setPage }).then(
      (end) => !stop.signal.aborted && setGaveUp(end === "gave_up"),
      (error: unknown) => !stop.signal.aborted && setFailure(asFailure(error)),
    )
    return () => stop.abort()
    // `status` is left out on purpose: each answer changes it, and that must not start the watch again.
  }, [pageId, showStatus, looking])

  // Only after the new preview is on the screen is there something to go to.
  useEffect(() => {
    if (failure?.code === "preview_changed") top.current?.focus()
  }, [failure])

  async function publish() {
    if (sending || settling || !preview) return
    setSending(true)
    setFailure(null)
    try {
      const answer = await request<{ page: PageView }>("/api/pages", {
        method: "POST",
        body: { applicationId: job.id, applicationVersion: job.version, indexable, buildId: preview.buildId, confirmPublic: true },
      })
      setPage(answer.page)
      setLooking((value) => value + 1)
      setShowStatus(true)
      focusTop()
    } catch (error) {
      const refusal = asFailure(error)
      const current = pageFrom(refusal)
      if (current) setPage(current)
      if (refusal.code === "preview_changed") await showChanged(refusal)
      else if (refusal.code === "publish_failed" && current) {
        setShowStatus(true)
        focusTop()
      } else setFailure(refusal)
    } finally {
      setSending(false)
    }
  }

  /** What was agreed to is not what would go online now. So it is shown again, and asked again. */
  async function showChanged(refusal: RequestFailure) {
    setConfirmed(false)
    try {
      setPreview(await previewPage(job.id, indexable))
      setFailure(refusal)
    } catch (error) {
      setPreview(null)
      setFailure(asFailure(error))
    }
    setShowStatus(false)
  }

  const focusTop = () => requestAnimationFrame(() => (window.scrollTo({ top: 0 }), top.current?.focus({ preventScroll: true })))

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!confirmed) {
      setMissing(true)
      confirmBox.current?.focus()
      return
    }
    void publish()
  }

  if (showStatus && page) {
    return (
      <div className="flex max-w-2xl flex-col gap-6">
        <h2 ref={top as RefObject<HTMLHeadingElement>} tabIndex={-1} className="sr-only">
          How it goes
        </h2>
        <StatusPanel page={page} gaveUp={gaveUp} sending={sending} closed={closed} onLook={() => setLooking((value) => value + 1)} onRetry={() => void publish()} onReview={() => setShowStatus(false)} />
        {failure && <Refused failure={failure} back={back} onReload={onReload} />}
        <Link href={back} className={textLink}>
          Back to the job
        </Link>
      </div>
    )
  }

  if (!preview) {
    const why = failure ?? refused
    return why && <Refused failure={why} back={back} onReload={onReload} />
  }

  const online = page?.status === "live"
  const current = online && showsSamePage(page, preview)
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-10">
      {failure?.code === "preview_changed" && (
        <div ref={top as RefObject<HTMLDivElement>} tabIndex={-1} className="max-w-2xl outline-none">
          <Notice tone="caution" live title="The page changed since you looked at it">
            Nothing went online. Below is the page as it is now. Read it again, then say again that it can be public.
          </Notice>
        </div>
      )}
      {online && (
        <div className="flex flex-col gap-2">
          <PageAddress page={page} />
          <p className="text-muted-foreground">{current ? "It shows exactly this version. There is nothing to update." : "It shows an older version. Below is what would replace it. The address stays the same."}</p>
        </div>
      )}
      <section aria-labelledby="public" className="flex max-w-2xl flex-col gap-4">
        <h2 id="public" className="text-2xl">
          What everyone can see
        </h2>
        <PublicList info={preview.publicInfo} />
        <Link href={back} className={textLink}>
          Change something first
        </Link>
      </section>
      <section aria-labelledby="exact" className="flex flex-col gap-3">
        <h2 id="exact" className="text-2xl">
          The page, exactly as it will be
        </h2>
        <PageFrame html={preview.html} title="The page as it will be online" />
      </section>
      <div className="flex max-w-2xl flex-col gap-3">
        <ChoiceRow
          label="Let search engines find it"
          detail="Off: we ask Google and others to leave it out, and only people with the link find it. On: it can come up when someone searches for your name. It can take weeks to disappear from search again."
          checked={indexable}
          onChange={(event) => setIndexable(event.target.checked)}
        />
        <ChoiceRow
          ref={confirmBox}
          label="I read the page. Everything above can be public."
          checked={confirmed}
          aria-invalid={missing && !confirmed}
          aria-describedby={missing && !confirmed ? "confirm-first" : undefined}
          onChange={(event) => setConfirmed(event.target.checked)}
        />
        {missing && !confirmed && (
          <p id="confirm-first" className="font-medium text-destructive">
            Say that it can be public first.
          </p>
        )}
        {failure && failure.code !== "preview_changed" && <Refused failure={failure} back={back} onReload={onReload} />}
        {!closed && (
          <div className="flex flex-col items-start gap-2 pt-2">
            <Button type="submit" size="lg" aria-disabled={sending || settling}>
              {sending ? "Sending…" : settling ? "Getting the page ready…" : online ? "Update the page" : "Put it online"}
            </Button>
            <p className="text-sm text-muted-foreground">You can take it down again in My pages.</p>
          </div>
        )}
      </div>
    </form>
  )
}

function PublicList({ info }: { info: PublicInfo }) {
  const list = (items: readonly string[], none: string) => (items.length > 0 ? items : [none])
  const rows: { term: string; items: readonly string[]; empty: boolean }[] = [
    { term: "Name", items: [info.name || "Not shown"], empty: !info.name },
    { term: "Contacts", items: list(info.contacts, "None. People cannot write to you from this page."), empty: info.contacts.length === 0 },
    { term: "Photo", items: [info.photo ? "Your photo" : "None"], empty: !info.photo },
    { term: "Projects", items: list(info.projects, "None"), empty: info.projects.length === 0 },
    { term: "Past jobs", items: list(info.experience, "None"), empty: info.experience.length === 0 },
    { term: "Education", items: list(info.education, "None"), empty: info.education.length === 0 },
    { term: "Skills and tools", items: info.skills.length > 0 ? [info.skills.join(", ")] : ["None"], empty: info.skills.length === 0 },
    { term: "Address", items: [info.address?.replace("https://", "") ?? "Made when it goes online. It has your name in it."], empty: !info.address },
  ]
  return (
    <dl className="divide-y border-y">
      {rows.map(({ term, items, empty }) => (
        <div key={term} className="grid gap-x-6 py-3 sm:grid-cols-[10rem_1fr]">
          <dt className="text-muted-foreground">{term}</dt>
          <dd className={empty ? "text-muted-foreground" : "font-serif text-lg leading-snug"}>
            {items.map((item) => (
              <span key={item} className="block">
                {item}
              </span>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  )
}

interface StatusPanelProps {
  page: PageView
  /** We looked many times and the page is still on its way. */
  gaveUp: boolean
  sending: boolean
  closed: boolean
  onLook: () => void
  onRetry: () => void
  onReview: () => void
}

/** What is true about the page now. "Online" is only said after the server opened the address itself. */
export function StatusPanel({ page, gaveUp, sending, closed, onLook, onRetry, onReview }: StatusPanelProps) {
  if (page.status === "live") {
    return (
      <>
        <h2 role="status" className="text-2xl">
          Your page is online
        </h2>
        <PageAddress page={page} />
        <p className="text-muted-foreground">
          We opened the address and saw this version. {page.indexable ? "Search engines may list it." : "Only people with the link find it. Search engines are asked to leave it out."}
        </p>
      </>
    )
  }
  if (page.status === "building" && !gaveUp) {
    return (
      <>
        <h2 role="status" className="text-2xl">
          {page.url ? "Checking the address" : "Putting your page online"}
        </h2>
        <PageProgress page={page} />
        <p className="text-muted-foreground">This usually takes less than a minute. You can leave this page. My pages shows how it went.</p>
      </>
    )
  }
  const unclear = page.status === "building" || page.status === "unverified"
  return (
    <Notice
      tone={unclear ? "caution" : "problem"}
      live
      title={unclear ? "We could not confirm yet that it is online" : page.status === "failed" ? "The page did not go online" : "This page is not online"}
      action={
        unclear ? (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={onLook}>
              Look again
            </Button>
            <Button type="button" variant="ghost" onClick={onReview}>
              Show what I sent
            </Button>
          </div>
        ) : page.status === "taken_down" || closed ? undefined : (
          <Button type="button" aria-disabled={sending} onClick={onRetry}>
            {sending ? "Sending…" : "Try again"}
          </Button>
        )
      }
    >
      {page.status === "building" ? "It takes longer than usual. It may still work. Look again in a few minutes." : PAGE_TEXT[page.status]}
    </Notice>
  )
}
