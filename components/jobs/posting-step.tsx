"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import { Notice } from "@/components/site/notice"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import type { RequestFailure } from "@/lib/client/request"
import { POSTING_LIMITS } from "@/lib/tailor/limits"

interface PostingStepProps {
  postingText: string
  company: string
  working: boolean
  failure: RequestFailure | null
  note: string | null
  onType: (changes: { postingText?: string; company?: string }) => void
  onSubmit: (postingText: string, company: string) => void
  onStop: () => void
}

export function postingProblem(text: string): string | null {
  const length = text.trim().length
  if (length === 0) return "Paste the job posting here."
  if (length < POSTING_LIMITS.min) return "This is too short to be a whole posting. Paste all of it, with the requirements."
  if (length > POSTING_LIMITS.max) return `This is too long. Keep the part about the job, under ${POSTING_LIMITS.max.toLocaleString("en")} characters.`
  return null
}

export function PostingStep({ postingText, company, working, failure, note, onType, onSubmit, onStop }: PostingStepProps) {
  const field = useRef<HTMLTextAreaElement>(null)
  const submit = useRef<HTMLButtonElement>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const wasWorking = useRef(false)

  // The Stop button is gone when the work ends. The focus goes back to where it came from.
  useEffect(() => {
    if (wasWorking.current && !working && document.activeElement === document.body) submit.current?.focus()
    wasWorking.current = working
  }, [working])

  function send(event: FormEvent) {
    event.preventDefault()
    if (working) return
    const found = postingProblem(postingText)
    setProblem(found)
    if (found) field.current?.focus()
    else onSubmit(postingText, company)
  }

  return (
    <form onSubmit={send} noValidate className="flex max-w-2xl flex-col gap-7">
      <div className="flex flex-col gap-2">
        <label htmlFor="posting" className="font-semibold">
          Job posting
        </label>
        <Textarea
          ref={field}
          id="posting"
          value={postingText}
          onChange={(event) => {
            onType({ postingText: event.target.value })
            if (problem) setProblem(postingProblem(event.target.value))
          }}
          readOnly={working}
          aria-invalid={problem !== null}
          aria-describedby="posting-help"
          className="max-h-[32rem] min-h-64"
        />
        <p id="posting-help" className={problem ? "font-medium text-destructive" : "text-muted-foreground"}>
          {problem ?? "Paste all of it. The requirements matter most."}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="company" className="font-semibold">
          Company <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <Input id="company" value={company} maxLength={200} readOnly={working} autoComplete="off" onChange={(event) => onType({ company: event.target.value })} aria-describedby="company-help" className="max-w-sm" />
        <p id="company-help" className="text-muted-foreground">
          Used to greet them in the note.
        </p>
      </div>
      {failure && (
        <Notice tone={failure.kind === "refused" ? "problem" : "caution"} live title="We could not read this posting">
          {failure.message}
        </Notice>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button ref={submit} type="submit" size="lg" aria-disabled={working}>
          {working ? "Reading the posting…" : "See what fits"}
        </Button>
        {working && (
          <Button type="button" size="lg" variant="outline" onClick={onStop}>
            Stop
          </Button>
        )}
        <p role="status" className="text-muted-foreground empty:hidden">
          {working ? "We compare it with your facts." : note}
        </p>
      </div>
    </form>
  )
}
