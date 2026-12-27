"use client"

import { useEffect, useId, useRef, useState, type FormEvent } from "react"
import { Notice } from "@/components/site/notice"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { reportTarget } from "./report-target"
import { OFFLINE, problemFrom, type Problem } from "./request-problem"

/** Same keys as REPORT_REASONS in lib/publish/reports.ts, which cannot be imported here: it needs the server. */
export const REASONS = [
  ["not_true", "It says things that are not true"],
  ["private_data", "It shows someone’s private details"],
  ["impersonation", "It pretends to be someone else"],
  ["harmful", "It is harmful or offensive"],
  ["other", "Something else"],
] as const

type State = { step: "writing"; problem?: Problem } | { step: "sending" } | { step: "sent" }
type Missing = "page" | "reason" | null

export function ReportForm({ page }: { page: string }) {
  const id = useId()
  const form = useRef<HTMLFormElement>(null)
  const [state, setState] = useState<State>({ step: "writing" })
  const sent = useRef<HTMLDivElement>(null)
  const [missing, setMissing] = useState<Missing>(null)

  // The form is gone after sending, so the focus moves to the text that took its place.
  useEffect(() => {
    if (state.step === "sent") sent.current?.focus()
  }, [state.step])

  // The fields keep their own text, so a failed request or a slow start can never clear them.
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (state.step === "sending") return
    const data = new FormData(event.currentTarget)
    const target = reportTarget(String(data.get("page") ?? ""))
    const reason = data.get("reason")
    const details = String(data.get("details") ?? "").trim()
    const gap: Missing = !target ? "page" : !reason ? "reason" : null
    setMissing(gap)
    if (gap) {
      form.current?.querySelector<HTMLInputElement>(`[name="${gap}"]`)?.focus()
      return
    }
    setState({ step: "sending" })
    try {
      const response = await fetch("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ page: target, reason, ...(details ? { details } : {}) }),
      })
      setState(response.ok ? { step: "sent" } : { step: "writing", problem: await problemFrom(response) })
    } catch {
      setState({ step: "writing", problem: OFFLINE })
    }
  }

  if (state.step === "sent") {
    return (
      <div ref={sent} tabIndex={-1} className="max-w-xl">
        <Notice title="Your report was sent">
          <p>The owner of this site can read it now. We cannot answer you, because we did not ask who you are.</p>
        </Notice>
      </div>
    )
  }

  const sending = state.step === "sending"
  return (
    <form ref={form} onSubmit={send} noValidate className="flex max-w-xl flex-col gap-8">
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-page`} className="font-semibold">
          Address of the page
        </label>
        <Input
          id={`${id}-page`}
          name="page"
          defaultValue={page}
          maxLength={200}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={missing === "page"}
          aria-describedby={`${id}-page-help`}
        />
        <p id={`${id}-page-help`} className={missing === "page" ? "font-medium text-destructive" : "text-muted-foreground"}>
          {missing === "page" ? "Add the address of the page you want to report." : "Copy it from the address bar. It ends in .vercel.app."}
        </p>
      </div>

      <fieldset aria-describedby={missing === "reason" ? `${id}-reason-help` : undefined}>
        <legend className="pb-1 font-semibold">What is wrong with it?</legend>
        {missing === "reason" && (
          <p id={`${id}-reason-help`} className="font-medium text-destructive">
            Choose one reason.
          </p>
        )}
        {REASONS.map(([value, label]) => (
          <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3 py-1">
            <input type="radio" name="reason" value={value} className="size-5 shrink-0 accent-primary" />
            {label}
          </label>
        ))}
      </fieldset>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-details`} className="font-semibold">
          What should we look at? <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <Textarea id={`${id}-details`} name="details" maxLength={1000} aria-describedby={`${id}-details-help`} />
        <p id={`${id}-details-help`} className="text-muted-foreground">
          Only the owner of this site reads this. Do not add private details that are not needed.
        </p>
      </div>

      <div className="flex flex-col items-start gap-4">
        {state.step === "writing" && state.problem && (
          <Notice tone="problem" live title={state.problem.title}>
            <p>{state.problem.text}</p>
          </Notice>
        )}
        <Button type="submit" size="lg" aria-disabled={sending}>
          {sending ? "Sending…" : "Send the report"}
        </Button>
        <p role="status" className="sr-only">
          {sending ? "Sending your report" : ""}
        </p>
      </div>
      <noscript>
        <p>This form needs JavaScript. Turn it on to send a report.</p>
      </noscript>
    </form>
  )
}
