"use client"

import Link from "next/link"
import { useEffect, useMemo, useRef, type ReactNode } from "react"
import { Notice } from "@/components/site/notice"
import { Button } from "@/components/ui/button"
import { fitLines, listWords, matchesOfProject } from "@/lib/client/jobs-fit"
import { toggleProject, type JobChoices } from "@/lib/client/jobs-form"
import type { JobProfile, ProjectPick } from "@/lib/schemas/job"
import type { Vault } from "@/lib/schemas/vault"
import { MAX_PICKS } from "@/lib/tailor/limits"
import { confirmedSummary, usableVault } from "@/lib/vault/usable"
import { FitList } from "./fit-list"
import { IncludeChoices, includeSummary } from "./include-choices"
import { LookChoices, lookSummary } from "./look-choices"
import { ChoiceRow, More, textLink } from "./parts"

interface FitStepProps {
  vault: Vault
  job: JobProfile
  picks: readonly ProjectPick[]
  company: string
  choices: JobChoices
  /** A request was sent before and may still have a result. */
  again: boolean
  /** The limit for today is used up. Another try now would end the same way. */
  closedToday: boolean
  onChange: (changes: Partial<JobChoices>) => void
  onPosting: () => void
  onWrite: () => void
  /** What happened, next to the button that caused it. */
  children?: ReactNode
}

export function FitStep({ vault, job, picks, company, choices, again, closedToday, onChange, onPosting, onWrite, children }: FitStepProps) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    window.scrollTo({ top: 0 })
  }, [])
  const lines = useMemo(() => fitLines(job, vault), [job, vault])
  const { toReview, name } = confirmedSummary(vault)

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h2 ref={heading} tabIndex={-1} className="text-2xl leading-snug outline-none">
          {[job.title, company.trim()].filter(Boolean).join(", ")}
        </h2>
        <button type="button" onClick={onPosting} className={textLink}>
          Change the posting
        </button>
      </div>
      {!name ? (
        <Notice tone="caution" title="Your name is not confirmed yet" action={<Link href="/vault/review#name" className={textLink}>Confirm your name</Link>}>
          The page and the resume need it. What you did here is kept.
        </Notice>
      ) : (
        toReview > 0 && (
          <p>
            {toReview === 1 ? "One thing in your work still needs" : `${toReview} things in your work still need`} your OK, so we do not use {toReview === 1 ? "it" : "them"} here.{" "}
            <Link href="/vault/review" className="text-primary underline underline-offset-4">
              Look at {toReview === 1 ? "it" : "them"}
            </Link>
          </p>
        )
      )}
      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:gap-16">
        <section aria-labelledby="fit" className="flex flex-col gap-5">
          <h2 id="fit" className="text-2xl">
            What fits and what is missing
          </h2>
          <FitList lines={lines} />
        </section>
        <div className="flex flex-col gap-6 lg:sticky lg:top-8 lg:self-start">
          <Projects vault={vault} job={job} picks={picks} chosen={choices.projectIds} onChange={(projectIds) => onChange({ projectIds })} />
          <div className="divide-y border-y">
            <More className="py-1" summary={<Summary title="Also included" text={includeSummary(vault, choices.selection)} />}>
              <IncludeChoices vault={vault} selection={choices.selection} onChange={(selection) => onChange({ selection })} />
            </More>
            <More className="py-1" summary={<Summary title="Look of the page" text={lookSummary(choices.template, choices.colorScheme)} />}>
              <LookChoices template={choices.template} colorScheme={choices.colorScheme} onChange={onChange} />
            </More>
          </div>
          {children}
          {!closedToday && (
            <div className="flex flex-col items-start gap-2">
            <Button type="button" size="lg" onClick={onWrite}>
              {again ? "Try again" : "Write for this job"}
            </Button>
            <p className="text-sm text-muted-foreground">You get a page, a resume and a note. Nobody else sees them.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function Summary({ title, text }: { title: string; text: string }) {
  return (
    <span className="inline-block max-w-[calc(100%-1.5rem)] align-top">
      <span className="font-semibold">{title}</span>
      <span className="block text-muted-foreground">{text}</span>
    </span>
  )
}

interface ProjectsProps {
  vault: Vault
  job: JobProfile
  picks: readonly ProjectPick[]
  chosen: readonly string[]
  onChange: (ids: string[]) => void
}

function Projects({ vault, job, picks, chosen, onChange }: ProjectsProps) {
  const { projects } = usableVault(vault)
  if (projects.length === 0) return null
  const labels = new Map(job.requirements.map((item) => [item.id, item.label]))
  const suggested = picks.flatMap((pick) => projects.find((project) => project.id === pick.projectId) ?? [])
  const others = projects.filter((project) => !suggested.includes(project))
  const row = (project: (typeof projects)[number]) => {
    const shows = matchesOfProject(job, vault, project.id).map((id) => labels.get(id) ?? "")
    return (
      <ChoiceRow
        key={project.id}
        label={<span className="font-serif text-lg leading-6">{project.name}</span>}
        detail={shows.length > 0 ? `Shows ${listWords(shows)}` : "Shows nothing this job asks for"}
        checked={chosen.includes(project.id)}
        disabled={!chosen.includes(project.id) && chosen.length >= MAX_PICKS}
        onChange={() => onChange(toggleProject(chosen, project.id))}
      />
    )
  }
  return (
    <fieldset>
      <legend className="font-serif text-2xl font-medium">Projects to show</legend>
      <p className="pt-1.5 text-muted-foreground">{suggested.length > 0 ? "We suggest these, because they show the most of what the job asks for." : "None of your projects matches this job clearly. You can still show one."}</p>
      <div className="mt-2">{suggested.map(row)}</div>
      {others.length > 0 && (
        <More summary={`Other projects (${others.length})`}>
          {others.map(row)}
        </More>
      )}
      {chosen.length >= MAX_PICKS && projects.length > MAX_PICKS && <p className="text-sm text-muted-foreground">{MAX_PICKS} is the most. Take one off to choose another.</p>}
    </fieldset>
  )
}
