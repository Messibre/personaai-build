"use client"

import { useEffect, useRef, useState } from "react"
import { AccessCodePrompt } from "@/components/security/access-code-prompt"
import type { Problem } from "../request-problem"
import { FitForm } from "./fit-form"
import { FitReport } from "./fit-result"
import { requestFit, type FitInput, type FitResult } from "./request"

const SLOW_AFTER_MS = 8000

/** The last good report stays on the page until a new one replaces it, also when a later try fails. */
export function FitCheck() {
  const [report, setReport] = useState<{ result: FitResult; input: FitInput } | null>(null)
  const [problem, setProblem] = useState<{ problem: Problem; refresh: boolean } | null>(null)
  const [phase, setPhase] = useState<"idle" | "working" | "slow">("idle")
  const running = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => () => running.current?.abort(), [])
  useEffect(() => {
    if (report) heading.current?.focus()
  }, [report])

  async function check(input: FitInput) {
    if (running.current) return
    const controller = new AbortController()
    running.current = controller
    setProblem(null)
    setPhase("working")
    const slowTimer = setTimeout(() => setPhase("slow"), SLOW_AFTER_MS)
    try {
      const answer = await requestFit(input, controller.signal)
      if (answer.ok) setReport({ result: answer.data, input: { ...input, refresh: undefined } })
      else setProblem({ problem: answer.problem, refresh: Boolean(input.refresh) })
    } catch (error) {
      if (!controller.signal.aborted) throw error
    } finally {
      clearTimeout(slowTimer)
      running.current = null
      setPhase("idle")
    }
  }

  const working = phase !== "idle"
  return (
    <>
      <AccessCodePrompt />
      <FitForm working={working} slow={phase === "slow"} problem={problem && !problem.refresh ? problem.problem : null} onSubmit={check} onStop={() => running.current?.abort()} />
      {report && (
        <section aria-labelledby="fit-report" className="flex flex-col gap-6 border-t-2 border-foreground pt-10">
          <h2 id="fit-report" ref={heading} tabIndex={-1} className="scroll-mt-6 text-muted-foreground">
            <span className="text-lg">{report.result.analysis.roleTitle} and {report.input.githubUsername}</span>
          </h2>
          <FitReport result={report.result} working={working} problem={problem?.refresh ? problem.problem : null} onRefresh={() => check({ ...report.input, refresh: true })} />
        </section>
      )}
    </>
  )
}
