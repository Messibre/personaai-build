"use client"

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
import { Notice } from "@/components/site/notice"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import type { Problem } from "../request-problem"
import type { FitInput } from "./request"

const DRAFT_KEY = "personaai.fit-check"
const FIELDS = ["jobText", "jobUrl", "githubUsername", "resumeText"] as const
type Field = (typeof FIELDS)[number]

function readFields(form: HTMLFormElement): Record<Field, string> {
  const data = new FormData(form)
  return Object.fromEntries(FIELDS.map((name) => [name, String(data.get(name) ?? "")])) as Record<Field, string>
}

function savedFields(): Partial<Record<Field, unknown>> {
  try {
    return (JSON.parse(window.sessionStorage.getItem(DRAFT_KEY) ?? "{}") as Partial<Record<Field, unknown>> | null) ?? {}
  } catch {
    // Storage is blocked or damaged. The form then simply starts empty.
    return {}
  }
}

function FieldBlock({ id, label, optional, help, error, children }: { id: string; label: string; optional?: boolean; help: ReactNode; error?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="font-semibold">
        {label} {optional && <span className="font-normal text-muted-foreground">(optional)</span>}
      </label>
      {children}
      <p id={`${id}-help`} className={error ? "font-medium text-destructive" : "text-muted-foreground"}>
        {error ?? help}
      </p>
    </div>
  )
}

interface FitFormProps {
  working: boolean
  slow: boolean
  problem: Problem | null
  onSubmit: (input: FitInput) => void
  onStop: () => void
}

/** The fields keep their own text. It is also kept for this tab, so a reload does not lose it. */
export function FitForm({ working, slow, problem, onSubmit, onStop }: FitFormProps) {
  const form = useRef<HTMLFormElement>(null)
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})

  useEffect(() => {
    if (!form.current) return
    const typed = readFields(form.current)
    for (const [name, value] of Object.entries(savedFields())) {
      const field = form.current.elements.namedItem(name)
      const editable = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
      if (editable && typeof value === "string" && !typed[name as Field]) field.value = value
    }
  }, [])

  function remember() {
    if (!form.current) return
    try {
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(readFields(form.current)))
    } catch {
      // Storage is blocked. The text stays in the fields, it just does not survive a reload.
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (working) return
    const fields = readFields(event.currentTarget)
    const [jobText, jobUrl, githubUsername, resumeText] = FIELDS.map((name) => fields[name].trim())
    const username = githubUsername.replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, "").replace(/^@|\/.*$/g, "")
    const found: Partial<Record<Field, string>> = {}
    if (!jobText && !jobUrl) found.jobText = "Paste the posting, or give its web address below."
    if (!jobText && jobUrl && !/^https?:\/\/\S+$/i.test(jobUrl)) found.jobUrl = "Give the whole address. It starts with https://"
    if (!username) found.githubUsername = "Add a GitHub username. The check compares the job with public repositories."
    else if (!/^[a-z\d-]{1,39}$/i.test(username)) found.githubUsername = "A GitHub username has only letters, numbers and hyphens."
    setErrors(found)
    const first = FIELDS.find((name) => found[name])
    if (first) {
      event.currentTarget.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
      return
    }
    onSubmit({ githubUsername: username, ...(jobText ? { jobText } : { jobUrl }), ...(resumeText ? { resumeText } : {}) })
  }

  const describe = (name: Field) => ({ id: name, name, "aria-describedby": `${name}-help`, "aria-invalid": Boolean(errors[name]) })

  return (
    <form ref={form} onSubmit={submit} onInput={remember} noValidate className="flex max-w-2xl flex-col gap-8">
      <FieldBlock id="jobText" label="Job posting" error={errors.jobText} help="Paste all of it. The requirements matter most.">
        <Textarea {...describe("jobText")} maxLength={15000} className="max-h-96 min-h-44" />
      </FieldBlock>
      <FieldBlock id="jobUrl" label="Or its web address" error={errors.jobUrl} help="Used only when the field above is empty. LinkedIn, Indeed and Glassdoor do not let us read their pages.">
        <Input {...describe("jobUrl")} type="url" inputMode="url" maxLength={2048} autoComplete="off" />
      </FieldBlock>
      <FieldBlock id="githubUsername" label="GitHub username" error={errors.githubUsername} help="Only the name. You do not sign in, and we see public repositories only.">
        <Input {...describe("githubUsername")} maxLength={100} autoComplete="off" autoCapitalize="none" spellCheck={false} className="max-w-xs" />
      </FieldBlock>
      <FieldBlock id="resumeText" label="Resume text" optional help="Add it if your best work is not on GitHub.">
        <Textarea {...describe("resumeText")} maxLength={30000} className="max-h-72 min-h-28" />
      </FieldBlock>

      <div className="flex flex-col items-start gap-4">
        {problem && (
          <Notice tone={problem.kind === "refused" ? "problem" : "caution"} live title={problem.title}>
            <p>{problem.text}</p>
          </Notice>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="lg" aria-disabled={working}>
            {working ? "Checking…" : "Check the fit"}
          </Button>
          {working && (
            <Button type="button" size="lg" variant="outline" onClick={onStop}>
              Stop
            </Button>
          )}
        </div>
        <p role="status" className="text-muted-foreground empty:hidden">
          {!working ? "" : slow ? "Still working. This can take up to a minute. Your text is safe." : "Reading the posting and the public repositories."}
        </p>
        <noscript>
          <p>This check needs JavaScript. Turn it on to use it.</p>
        </noscript>
      </div>
    </form>
  )
}
