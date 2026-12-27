"use client"

import { CircleDashed, Check, Minus } from "lucide-react"
import Link from "next/link"
import { useId, useState } from "react"
import { CopyButton } from "@/components/outputs/copy-button"
import { Notice } from "@/components/site/notice"
import { FactLine } from "@/components/site/support"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import type { RequirementCheck, RequirementStatus } from "@/lib/job-match/types"
import { cn } from "@/lib/utils"
import { textLink } from "../public-page"
import type { Problem } from "../request-problem"
import { requestLetter, type FitResult } from "./request"

const GROUPS = [
  { status: "covered", title: "Your work shows this", mark: "mark-supported", icon: Check, colour: "text-supported" },
  { status: "partial", title: "Something close, but not the same", mark: "mark-unchecked", icon: CircleDashed, colour: "text-caution" },
  { status: "missing", title: "Nothing found", mark: "", icon: Minus, colour: "text-muted-foreground" },
] as const satisfies readonly { status: RequirementStatus; title: string; mark: string; icon: typeof Check; colour: string }[]

function Requirement({ check, mark }: { check: RequirementCheck; mark: string }) {
  const all = [...new Set(check.evidence)]
  // "React" as evidence for React says little when a whole sentence says it too.
  const longer = all.filter((item) => item.includes(" "))
  const evidence = (longer.length > 0 ? longer : all).slice(0, 2)
  return (
    <li>
      <p className="text-lg">
        <span className={cn("font-serif", mark)}>{check.requirement.label}</span>{" "}
        <span className="text-base text-muted-foreground">{check.requirement.tier === "must" ? "must have" : "nice to have"}</span>
      </p>
      {evidence.length > 0 && (
        <FactLine source={`From ${check.projects.slice(0, 3).join(", ")}`} className={check.status === "partial" ? "before:border-dotted before:border-caution" : undefined}>
          {evidence.map((item) => (
            <span key={item} className="block">
              {item}
            </span>
          ))}
        </FactLine>
      )}
    </li>
  )
}

function Letter({ analysisId }: { analysisId: string }) {
  const id = useId()
  const [text, setText] = useState<string | null>(null)
  const [working, setWorking] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)

  async function write() {
    if (working) return
    setWorking(true)
    setProblem(null)
    const answer = await requestLetter(analysisId)
    if (answer.ok) setText(answer.data.text)
    else setProblem(answer.problem)
    setWorking(false)
  }

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col items-start gap-4">
      <h3 id={`${id}-title`} className="text-2xl">
        A first draft of a letter
      </h3>
      <p className="max-w-prose text-pretty text-muted-foreground">It uses a fixed text and the matches above. Fill in the parts in {"{{brackets}}"}, and change it until it sounds like you.</p>
      {text !== null && (
        <>
          <label htmlFor={`${id}-text`} className="sr-only">
            Letter
          </label>
          <Textarea id={`${id}-text`} value={text} onChange={(event) => setText(event.target.value)} className="min-h-80 max-w-2xl" />
          <CopyButton text={text} label="Copy the letter" />
        </>
      )}
      {problem && (
        <Notice tone="problem" live title={problem.title}>
          <p>{problem.text}</p>
          <p>The report above still works. A letter can be made for 24 hours after the check.</p>
        </Notice>
      )}
      {text === null && (
        <Button type="button" variant="outline" onClick={write} aria-disabled={working}>
          {working ? "Writing…" : "Write a draft"}
        </Button>
      )}
    </section>
  )
}

function githubLink(url: string | undefined): string | null {
  return url?.startsWith("https://github.com/") ? url : null
}

export function FitReport({ result, onRefresh, working, problem }: { result: FitResult; onRefresh: () => void; working: boolean; problem: Problem | null }) {
  const { covered, partial, missing } = result.summary.mustHave
  const total = covered + partial + missing
  const count = result.requirementChecks.length
  return (
    <div className="flex flex-col gap-14">
      <div className="flex max-w-2xl flex-col gap-3">
        <p className="font-serif text-3xl leading-tight">{count === 0 ? "No result" : result.compatibility.label}</p>
        <p className="text-pretty text-lg leading-relaxed">
          {count === 0
            ? "We found no clear requirements in this text. Is it the whole posting?"
            : `Of ${total} must-haves, ${covered} ${covered === 1 ? "has" : "have"} direct evidence, ${partial} ${partial === 1 ? "has" : "have"} something close, and ${missing} ${missing === 1 ? "has" : "have"} none.`}
        </p>
        {count > 0 && result.compatibility.confidence === "low" && <p className="text-caution">There was little to compare, so do not read too much into this.</p>}
        {result.explanation.aiEnhanced && (
          <div className="border-t pt-3">
            <p className="text-pretty leading-relaxed">{result.explanation.paragraph}</p>
            <p className="pt-1 text-sm text-muted-foreground">Written by an AI model from the list below. It can be wrong.</p>
          </div>
        )}
        <p className="text-pretty text-muted-foreground">This looks for words and tools. It does not judge how good the work is, and it is not a prediction.</p>
      </div>

      {GROUPS.map(({ status, title, mark, icon: Icon, colour }) => {
        const checks = result.requirementChecks.filter((check) => check.status === status)
        if (checks.length === 0) return null
        return (
          <section key={status} aria-label={title} className="grid gap-x-10 gap-y-5 border-t pt-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <h3 className="flex items-start gap-2 text-2xl leading-snug">
              <Icon aria-hidden className={cn("mt-1.5 size-5 shrink-0", colour)} />
              {title}
            </h3>
            <ul className="flex flex-col gap-5">
              {checks.map((check) => (
                <Requirement key={`${check.requirement.tier}-${check.requirement.skillId}`} check={check} mark={mark} />
              ))}
            </ul>
          </section>
        )
      })}

      <section aria-labelledby="fit-projects" className="grid gap-x-10 gap-y-5 border-t pt-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <h3 id="fit-projects" className="text-2xl leading-snug">
          Repositories to mention first
        </h3>
        {result.selectedProjects.length === 0 ? (
          <p className="text-muted-foreground">No public repository matches this posting. Your resume can still have what they ask for.</p>
        ) : (
          <ul className="flex flex-col gap-5">
            {result.selectedProjects.map(({ project, covers }) => {
              const href = githubLink(project.url)
              return (
                <li key={project.id}>
                  <p className="font-serif text-lg">
                    {href ? (
                      <a href={href} target="_blank" rel="noreferrer" className={textLink}>
                        {project.name}
                      </a>
                    ) : (
                      project.name
                    )}
                  </p>
                  {project.description && <p>{project.description}</p>}
                  <p className="text-muted-foreground">Shows {covers.join(", ")}</p>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <Letter key={result.analysisId} analysisId={result.analysisId} />

      <div className="flex flex-col items-start gap-4 border-t pt-8">
        <h3 className="max-w-xl text-2xl leading-snug">Want a page, a resume and a note for this job?</h3>
        <p className="max-w-prose text-pretty text-muted-foreground">That starts with facts you confirm, not with matching words.</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button asChild>
            <Link href="/start">Start with your work</Link>
          </Button>
          <Button type="button" variant="outline" onClick={onRefresh} aria-disabled={working}>
            {working ? "Checking…" : "Check again with new GitHub data"}
          </Button>
        </div>
        {problem && (
          <Notice tone="caution" live title={problem.title}>
            <p>{problem.text.replace(" Your text is still here.", "")} The report above is the last one that worked.</p>
          </Notice>
        )}
      </div>
    </div>
  )
}
