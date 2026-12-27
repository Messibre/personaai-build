"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AppPage } from "@/components/site/app-page"
import { Notice } from "@/components/site/notice"
import { OpenVault } from "@/components/site/open-vault"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { PageLine } from "@/components/pages/page-line"
import type { ApplicationView } from "@/lib/applications/requests"
import { CONFIRMED_BY_YOU_MEANING } from "@/lib/check/wording"
import { dateText, deleteJob, loadJob } from "@/lib/client/jobs"
import { useDesk } from "@/lib/client/jobs-desk"
import { useLoaded } from "@/lib/client/jobs-load"
import { allSentences, factOwners, readingOf } from "@/lib/client/jobs-reading"
import { asFailure } from "@/lib/client/request"
import type { VaultSession } from "@/lib/client/vault-session"
import type { Vault } from "@/lib/schemas/vault"
import { IncludeChoices, includeSummary } from "./include-choices"
import { NoteSheet, PageSheet, ResumeSheetView } from "./job-sheets"
import { JobTabs, useTab } from "./job-tabs"
import { LookChoices, lookSummary } from "./look-choices"
import { LoadProblem, More, textLink, Waiting } from "./parts"
import { DeskContext, useDeskView } from "./sentence"
import { LostEdit } from "./sentence-editor"
import { NotShown, TakenOut } from "./taken-out"

export function JobResult({ id }: { id: string }) {
  const load = useCallback((signal: AbortSignal) => loadJob(id, signal), [id])
  const { state, reload } = useLoaded(load)
  const job = state.status === "ready" ? state.data : null
  return (
    <AppPage title={job?.job.title ?? "Job"} intro={job && [job.company, `Written ${dateText(job.createdAt)}`].filter(Boolean).join(". ")} wide>
      <OpenVault>
        {({ vault }, session) => {
          if (state.status === "loading") return <Waiting>Loading this job…</Waiting>
          if (state.status === "ready") return <OpenJob initial={state.data} vault={vault} session={session} />
          if (state.failure.code !== "not_found") return <LoadProblem title="This job could not be loaded" failure={state.failure} onRetry={reload} />
          return (
            <Notice title="This job is not here" action={<Link href="/jobs" className={textLink}>See your jobs</Link>}>
              It may have been deleted, or it belongs to other saved work.
            </Notice>
          )
        }}
      </OpenVault>
    </AppPage>
  )
}

function OpenJob({ initial, vault, session }: { initial: ApplicationView; vault: Vault; session: VaultSession }) {
  const desk = useDesk(initial, vault, session)
  const { application } = desk
  const [tab, setTab] = useTab()
  const reading = useMemo(() => readingOf(application, vault), [application, vault])
  const view = useMemo(() => ({ desk, vault, owners: factOwners(application, vault) }), [desk, vault, application])
  const waiting = desk.removing !== null || desk.busy !== null

  // One sentence starts open, so the first look shows what the lines are for.
  const { open } = desk
  useEffect(() => {
    const first = tab === "note" ? reading.note[0] : tab === "resume" ? (reading.resume[0] ?? reading.projects[0]?.sentences[0]) : (reading.about[0] ?? reading.projects[0]?.sentences[0])
    open(first?.path ?? null)
    // Only when another tab is opened. Later the user decides what is open.
  }, [tab, open])

  return (
    <DeskContext value={view}>
      <Blocked unchecked={allSentences(reading).filter((item) => item.state === "not_checked").length} />
      {desk.problem && (
        <Notice tone="problem" live title="That did not work">
          {desk.problem}
        </Notice>
      )}
      {desk.editing?.lost && <LostEdit editing={desk.editing} />}
      <p role="status" className="sr-only">
        {desk.said}
      </p>
      <div className="flex flex-col gap-6">
        <JobTabs tab={tab} onChoose={setTab} />
        <div id="results" role="tabpanel" aria-labelledby={`tab-${tab}`} tabIndex={-1} className="flex flex-col gap-8 outline-none">
          {tab === "page" && (
            <>
              <PageLine applicationId={application.id} applicationVersion={application.version} blocked={application.blocked !== null} beforeLeave={desk.settle} />
              <PageSheet reading={reading} />
              <PageChoices />
            </>
          )}
          {tab === "resume" && <ResumeSheetView reading={reading} waiting={waiting} />}
          {tab === "note" && <NoteSheet reading={reading} waiting={waiting} />}
        </div>
      </div>
      <p className="max-w-[38rem] text-sm text-muted-foreground">
        A green line means that a fact of yours supports the sentence. {CONFIRMED_BY_YOU_MEANING} Read everything before you send it.
      </p>
      <div className="flex max-w-[38rem] flex-col gap-10">
        <TakenOut removed={application.removed} />
        <NotShown gaps={application.gaps} />
        <Feedback />
        <DeleteJob id={application.id} />
      </div>
    </DeskContext>
  )
}

/** Why the page cannot go online, with the one thing that fixes it. */
function Blocked({ unchecked }: { unchecked: number }) {
  const { desk } = useDeskView()
  const { blocked, leftOut } = desk.application
  if (blocked === null) return null
  if (blocked === "name_not_confirmed") {
    return (
      <Notice tone="caution" title="Your name is not confirmed yet" action={<Button asChild variant="outline"><Link href="/vault/review#name">Confirm your name</Link></Button>}>
        The page cannot go online without it, and the resume and the note do not show it.
      </Notice>
    )
  }
  const checkAgain = (
    <Button type="button" variant="outline" aria-disabled={desk.busy === "recheck"} onClick={() => void desk.recheck()}>
      {desk.busy === "recheck" ? "Checking…" : "Check again"}
    </Button>
  )
  const text = {
    not_checked: {
      title: unchecked === 1 ? "One sentence is not checked" : `${unchecked || "Some"} sentences are not checked`,
      body: "The check could not run, so we do not know if your facts support this. It is saved. The page cannot go online until it is checked.",
    },
    facts_changed: {
      title: "Your facts changed after this was written",
      body:
        leftOut.length > 0
          ? `${leftOut.length === 1 ? "One sentence rests" : `${leftOut.length} sentences rest`} on a fact that changed or is gone, so we left ${leftOut.length === 1 ? "it" : "them"} out of the page, the resume and the note. Check again to compare everything with your facts as they are now.`
          : "Check again to compare everything with your facts as they are now. The page cannot go online before that.",
    },
    check_expired: { title: "The last check is more than a week old", body: "Check it once more before you put the page online. The text stays as it is." },
  }[blocked]
  return (
    <Notice tone="caution" title={text.title} action={checkAgain}>
      {text.body}
    </Notice>
  )
}

function PageChoices() {
  const { desk, vault } = useDeskView()
  const { application, patch } = desk
  // Shown at once, saved behind it. When saving fails, the choice goes back to what is saved.
  const [chosen, setChosen] = useState(application)
  useEffect(() => setChosen(application), [application])
  const { selection, template, colorScheme } = chosen
  const choose = async (changes: Partial<Pick<ApplicationView, "selection" | "template" | "colorScheme">>) => {
    setChosen((current) => ({ ...current, ...changes }))
    if (!(await patch(changes))) setChosen(application)
  }
  const row = (title: string, text: string) => (
    <span className="inline-block max-w-[calc(100%-1.5rem)] align-top">
      <span className="font-semibold">{title}</span>
      <span className="block text-muted-foreground">{text}</span>
    </span>
  )
  return (
    <div className="divide-y border-y">
      <More className="py-1" summary={row("Change the look", lookSummary(template, colorScheme))}>
        <LookChoices template={template} colorScheme={colorScheme} onChange={(look) => void choose(look)} />
      </More>
      <More className="py-1" summary={row("Change what is included", includeSummary(vault, selection))}>
        <p className="text-muted-foreground">This changes the page and the resume.</p>
        <IncludeChoices vault={vault} selection={selection} onChange={(next) => void choose({ selection: next })} />
      </More>
    </div>
  )
}

function Feedback() {
  const { desk } = useDeskView()
  const { feedback } = desk.application
  const [note, setNote] = useState(feedback?.note ?? "")
  const answer = (accurate: boolean) => void desk.patch({ feedback: { accurate, ...(accurate || !note.trim() ? {} : { note: note.trim() }) } })
  return (
    <section aria-labelledby="feedback" className="flex flex-col gap-2 border-t pt-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 id="feedback" className="font-sans text-base font-normal">
          Is this accurate?
        </h2>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant={feedback?.accurate === true ? "secondary" : "outline"} aria-pressed={feedback?.accurate === true} onClick={() => answer(true)}>
            Yes
          </Button>
          <Button type="button" size="sm" variant={feedback?.accurate === false ? "secondary" : "outline"} aria-pressed={feedback?.accurate === false} onClick={() => answer(false)}>
            Not quite
          </Button>
        </div>
        {feedback?.accurate === true && <span className="text-muted-foreground">Thank you.</span>}
      </div>
      {feedback?.accurate === false && (
        <form
          className="flex flex-col items-start gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            answer(false)
          }}
        >
          <label htmlFor="feedback-note">
            What is wrong? <span className="text-muted-foreground">(optional, the owner of this site can read it)</span>
          </label>
          <Textarea id="feedback-note" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
          <Button type="submit" size="sm" variant="outline" disabled={note.trim() === (feedback.note ?? "")}>
            {feedback.note && note.trim() === feedback.note ? "Sent" : "Send"}
          </Button>
        </form>
      )}
    </section>
  )
}

function DeleteJob({ id }: { id: string }) {
  const router = useRouter()
  const { desk } = useDeskView()
  const [step, setStep] = useState<"closed" | "asking" | "deleting">("closed")
  const [problem, setProblem] = useState<{ text: string; hasPage: boolean } | null>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  useEffect(() => {
    if (step === "closed" && wasOpen.current) opener.current?.focus()
    wasOpen.current = step !== "closed"
  }, [step])

  async function remove() {
    setStep("deleting")
    setProblem(null)
    await desk.settle()
    try {
      await deleteJob(id)
      router.replace("/jobs")
    } catch (error) {
      const failure = asFailure(error)
      setProblem({ text: failure.message, hasPage: failure.code === "has_page" })
      setStep("closed")
    }
  }

  return (
    <div className="flex flex-col items-start gap-3 border-t pt-5">
      {step === "closed" ? (
        <Button ref={opener} type="button" variant="ghost" size="sm" className="-ms-3 text-destructive" onClick={() => setStep("asking")}>
          Delete this job
        </Button>
      ) : (
        <div role="group" aria-labelledby="delete-job" className="flex flex-col items-start gap-3">
          <p id="delete-job">Delete this job with its page text, resume and note? Your facts stay. This cannot be undone.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" autoFocus disabled={step === "deleting"} onClick={() => setStep("closed")}>
              Keep it
            </Button>
            <Button type="button" variant="destructive" aria-disabled={step === "deleting"} onClick={() => step === "asking" && void remove()}>
              {step === "deleting" ? "Deleting…" : "Delete this job"}
            </Button>
          </div>
        </div>
      )}
      {problem && (
        <Notice tone={problem.hasPage ? "caution" : "problem"} live title="This job was not deleted" action={problem.hasPage && <Link href="/pages" className={textLink}>Go to My pages</Link>}>
          {problem.text}
        </Notice>
      )}
    </div>
  )
}
