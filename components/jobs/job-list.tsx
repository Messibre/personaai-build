"use client"

import Link from "next/link"
import { AppPage } from "@/components/site/app-page"
import { Notice } from "@/components/site/notice"
import { OpenVault } from "@/components/site/open-vault"
import { FactLine, SentenceText } from "@/components/site/support"
import { Button } from "@/components/ui/button"
import { HERO, FACTS, POSTING } from "@/components/landing/sample"
import { dateText, loadJobs, pagesByJob, type JobsAnswer } from "@/lib/client/jobs"
import { useLoaded } from "@/lib/client/jobs-load"
import { loadPages, PAGE_LABEL } from "@/lib/client/pages"
import type { PageView } from "@/lib/schemas/page"
import { LoadProblem, Waiting } from "./parts"

interface Everything extends JobsAnswer {
  /** Null when the pages could not be loaded. The jobs are still worth showing. */
  pages: PageView[] | null
}

async function loadEverything(signal: AbortSignal): Promise<Everything> {
  const [jobs, pages] = await Promise.all([
    loadJobs(signal),
    loadPages(signal).then(
      (answer) => answer.pages,
      () => null,
    ),
  ])
  return { ...jobs, pages }
}

export function JobList() {
  return (
    <AppPage
      title="Jobs"
      action={
        <Button asChild>
          <Link href="/jobs/new">New job</Link>
        </Button>
      }
    >
      <OpenVault>{() => <SavedJobs />}</OpenVault>
    </AppPage>
  )
}

function SavedJobs() {
  const { state, reload } = useLoaded(loadEverything)
  if (state.status === "loading") return <Waiting>Loading your jobs…</Waiting>
  if (state.status === "failed") return <LoadProblem title="Your jobs could not be loaded" failure={state.failure} onRetry={reload} />
  return <JobRows {...state.data} />
}

export function JobRows({ applications, older, pages }: Everything) {
  const pageOf = pagesByJob(pages ?? [])
  return (
    <>
      {pages === null && applications.length > 0 && <Notice title="We could not look up your pages">The list shows your jobs, but not which of them have a page online.</Notice>}
      {applications.length === 0 ? (
        <NoJobs />
      ) : (
        <ul className="divide-y border-y">
          {applications.map((job) => {
            const page = pageOf.get(job.id)
            return (
              <li key={job.id} className="relative flex flex-col gap-0.5 py-4 hover:bg-muted sm:-mx-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6 sm:px-3">
                <div className="min-w-0">
                  {/* The link covers the whole row. */}
                  <Link href={`/jobs/${job.id}`} className="font-serif text-xl font-medium after:absolute after:inset-0">
                    {job.jobTitle}
                  </Link>
                  {job.company && <p>{job.company}</p>}
                </div>
                <p className="shrink-0 text-muted-foreground sm:text-end">
                  {dateText(job.createdAt)}
                  {pages !== null && <span className="before:content-['_·_'] sm:block sm:before:content-none">{page ? `Page: ${PAGE_LABEL[page.status].toLowerCase()}` : "No page online"}</span>}
                </p>
              </li>
            )
          })}
        </ul>
      )}
      {older.length > 0 && (
        <section aria-labelledby="older" className="flex flex-col gap-3">
          <h2 id="older" className="text-xl">
            Made before results were saved
          </h2>
          <p className="text-muted-foreground">Only the title and the date were kept, so there is nothing to open. Paste the posting again to get new results.</p>
          <ul className="divide-y border-y">
            {older.map((job) => (
              <li key={job.id} className="flex flex-wrap justify-between gap-x-6 py-3">
                <span>{[job.jobTitle, job.company].filter(Boolean).join(", ")}</span>
                <span className="text-muted-foreground">{dateText(job.createdAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

/** Shows the thing itself: one line of a posting, the sentence written for it, and the fact under it. */
function NoJobs() {
  return (
    <div className="flex flex-col gap-6">
      <p className="text-lg text-pretty">Paste a job posting. You get a page, a resume and a short note for that job, and every sentence shows the fact it comes from.</p>
      <figure className="flex flex-col gap-4 border-y py-6">
        <p>
          <span className="block text-sm text-muted-foreground">The job asks</span>
          <span className="font-serif text-lg italic">{POSTING.hero}</span>
        </p>
        <div>
          <p>
            <span className="block text-sm text-muted-foreground">You send</span>
            <span className="font-serif text-2xl leading-relaxed">
              <SentenceText state={HERO.sentence.state}>{HERO.sentence.text}</SentenceText>
            </span>
          </p>
          <FactLine source={FACTS[HERO.sentence.factId].source}>{FACTS[HERO.sentence.factId].text}</FactLine>
        </div>
        <figcaption className="text-sm text-muted-foreground">Sample. Alex Chen is an invented person.</figcaption>
      </figure>
    </div>
  )
}
