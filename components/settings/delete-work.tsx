"use client"

import { useCallback, useEffect, useId, useState, type FormEvent } from "react"
import { FailureNotice } from "@/components/vault/failure-notice"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { asFailure, request, type RequestFailure } from "@/lib/client/request"
import type { PageStatus, PageView } from "@/lib/schemas/page"

export interface DeletedPage {
  url: string
  jobTitle: string
  removed: boolean
}

/** A failed update leaves the version before it online, and then the page has an address. */
const PUBLIC: PageStatus[] = ["building", "live", "unverified", "remove_failed"]
export const publicPages = (pages: PageView[]) => pages.filter((page) => PUBLIC.includes(page.status) || (page.status === "failed" && page.url))

/** Shows what is public first, then asks for the word "delete". */
export function DeleteWork({ onDeleted, onCancel }: { onDeleted: (pages: DeletedPage[]) => void; onCancel: () => void }) {
  const fieldId = useId()
  const [pages, setPages] = useState<PageView[] | null>(null)
  const [listFailure, setListFailure] = useState<RequestFailure | null>(null)
  const [removePages, setRemovePages] = useState(true)
  const [typed, setTyped] = useState("")
  const [working, setWorking] = useState(false)
  const [failure, setFailure] = useState<RequestFailure | null>(null)

  const load = useCallback(async () => {
    setListFailure(null)
    try {
      setPages(publicPages((await request<{ pages: PageView[] }>("/api/pages")).pages))
    } catch (error) {
      setListFailure(asFailure(error))
    }
  }, [])
  useEffect(() => void load(), [load])

  async function remove(event: FormEvent) {
    event.preventDefault()
    setWorking(true)
    setFailure(null)
    try {
      const answer = await request<{ pages: DeletedPage[] }>("/api/vault", { method: "DELETE", body: { confirm: "delete", removePages } })
      onDeleted(answer.pages)
    } catch (error) {
      setFailure(asFailure(error))
      setWorking(false)
    }
  }

  return (
    <form onSubmit={(event) => void remove(event)} className="flex flex-col gap-5 border-s-2 border-destructive ps-4">
      <p>This deletes your facts, your jobs with their texts, and your private link. It cannot be undone. If you want a copy, download your data first.</p>
      {listFailure ? (
        <FailureNotice
          failure={listFailure}
          title="We could not list your public pages"
          action={
            <Button type="button" variant="outline" onClick={() => void load()}>
              Try again
            </Button>
          }
        />
      ) : pages === null ? (
        <p role="status" className="text-muted-foreground">
          Looking for public pages…
        </p>
      ) : pages.length === 0 ? (
        <p>You have no public pages.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="font-semibold">{pages.length === 1 ? "This page is public:" : `These ${pages.length} pages are public:`}</p>
          <ul className="divide-y border-y">
            {pages.map((page) => (
              <li key={page.id} className="py-2.5">
                <p className="font-serif">{[page.jobTitle, page.company].filter(Boolean).join(", ")}</p>
                <p className="text-sm text-muted-foreground">{page.url ?? "Being built, no address yet"}</p>
              </li>
            ))}
          </ul>
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" checked={removePages} onChange={(event) => setRemovePages(event.target.checked)} className="size-5 shrink-0 accent-primary" />
            Take {pages.length === 1 ? "this page" : "these pages"} offline too
          </label>
          {!removePages && (
            <p role="status" className="text-caution">
              Then {pages.length === 1 ? "it stays" : "they stay"} public with your name. Nothing here will be connected to you any more, so you can no longer take {pages.length === 1 ? "it" : "them"} down from here.
            </p>
          )}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={fieldId} className="font-semibold">
          Type “delete” to go on
        </label>
        <Input id={fieldId} value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" autoCapitalize="none" className="max-w-xs" />
      </div>
      {failure && <FailureNotice failure={failure} title="Your work was not deleted" />}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="destructive" disabled={working || pages === null || typed.trim().toLowerCase() !== "delete"}>
          {working ? (removePages && pages?.length ? "Taking pages offline and deleting…" : "Deleting…") : "Delete all my work"}
        </Button>
        <Button type="button" variant="ghost" disabled={working} onClick={onCancel}>
          Keep my work
        </Button>
      </div>
    </form>
  )
}

const inlineLink = "text-primary underline underline-offset-4"

/** The last screen. Nothing is open any more, so it says exactly what is gone and what is not. */
export function DeletedSummary({ pages }: { pages: DeletedPage[] }) {
  const gone = pages.filter((page) => page.removed)
  const left = pages.filter((page) => !page.removed)
  return (
    <div className="flex flex-col gap-8">
      <ul className="divide-y border-y font-serif text-lg">
        <li className="py-3">Your facts, projects, jobs and skills are deleted.</li>
        <li className="py-3">Every job posting and every text made for it is deleted.</li>
        <li className="py-3">Your private link does not work any more, on any device.</li>
        {gone.map((page, index) => (
          <li key={page.url || index} className="py-3">
            The page for {page.jobTitle} is offline.
            {page.url && <span className="block font-sans text-sm text-muted-foreground">{page.url}</span>}
          </li>
        ))}
      </ul>
      {left.length > 0 && (
        <section aria-labelledby="still-public" className="flex flex-col gap-3">
          <h2 id="still-public" className="text-2xl">
            Still public
          </h2>
          <ul className="divide-y border-y">
            {left.map((page, index) => (
              <li key={page.url || index} className="py-3">
                <p className="font-serif text-lg">{page.jobTitle}</p>
                {page.url ? (
                  <a href={page.url} rel="noreferrer noopener" target="_blank" className={`${inlineLink} inline-flex min-h-11 items-center`}>
                    {page.url}
                  </a>
                ) : (
                  <p className="text-muted-foreground">It had no address yet. It may still appear.</p>
                )}
              </li>
            ))}
          </ul>
          <p>
            Copy {left.length === 1 ? "this address" : "these addresses"} now: you will not see {left.length === 1 ? "it" : "them"} here again. To get a page taken down, use{" "}
            <a href="/report" className={inlineLink}>
              Report a page
            </a>{" "}
            and say that it is your own page. The owner of this site can take it down.
          </p>
        </section>
      )}
    </div>
  )
}
