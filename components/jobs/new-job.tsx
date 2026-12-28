"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"
import { AppPage } from "@/components/site/app-page"
import { Notice } from "@/components/site/notice"
import { OpenVault } from "@/components/site/open-vault"
import { Button } from "@/components/ui/button"
import { analyzePosting } from "@/lib/client/jobs"
import { matchesOfProject } from "@/lib/client/jobs-fit"
import { choiceProblem, clearForm, firstChoices, loadForm, nextRequest, saveForm, toPreferences, type JobChoices, type JobForm } from "@/lib/client/jobs-form"
import { asFailure, RequestFailure } from "@/lib/client/request"
import { cancelTask, runTask } from "@/lib/client/task-stream"
import type { VaultSession } from "@/lib/client/vault-session"
import type { GenerateRequest, TaskStage } from "@/lib/applications/requests"
import type { Vault } from "@/lib/schemas/vault"
import { confirmedSummary } from "@/lib/vault/usable"
import { FitStep } from "./fit-step"
import { PostingStep } from "./posting-step"
import { WritingStep } from "./writing-step"

export function NewJob() {
  return (
    <AppPage title="New job" wide>
      <OpenVault>
        {({ vault }, session) => (confirmedSummary(vault).facts === 0 ? <NothingConfirmed vault={vault} /> : <NewJobForm key={vault.id} vault={vault} session={session} />)}
      </OpenVault>
    </AppPage>
  )
}

function NothingConfirmed({ vault }: { vault: Vault }) {
  const waiting = confirmedSummary(vault).toReview
  return (
    <div className="flex max-w-2xl flex-col items-start gap-5">
      <p className="text-lg text-pretty">
        {waiting > 0
          ? `Nothing you brought in has your OK yet, and we only write from facts you confirmed. ${waiting === 1 ? "One thing is" : `${waiting} things are`} waiting for you.`
          : "We only write from facts you confirmed, and there are none yet. Bring a resume or your GitHub projects first."}
      </p>
      <Button asChild>
        <Link href={waiting > 0 ? "/vault/review" : "/start"}>{waiting > 0 ? "Look at them" : "Start with your work"}</Link>
      </Button>
    </div>
  )
}

function NewJobForm({ vault, session }: { vault: Vault; session: VaultSession }) {
  const router = useRouter()
  const [form, setForm] = useState<JobForm>(() => loadForm(vault.id))
  const latest = useRef(form)
  const [reading, setReading] = useState(false)
  const [stage, setStage] = useState<TaskStage | null>(null)
  const [stopping, setStopping] = useState(false)
  const [failure, setFailure] = useState<RequestFailure | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const work = useRef<AbortController | null>(null)

  /** Kept in the tab at once, not after the next paint, so even a reload in the same second loses nothing. */
  const change = useCallback((changes: Partial<JobForm>) => {
    latest.current = { ...latest.current, ...changes }
    saveForm(latest.current)
    setForm(latest.current)
  }, [])

  const write = useCallback(
    async (body: GenerateRequest) => {
      if (work.current) return
      const controller = new AbortController()
      work.current = controller
      setFailure(null)
      setNote(null)
      setStage(null)
      change({ sent: body, running: true })
      const result = await runTask(body, { signal: controller.signal, onStage: setStage })
      if (work.current === controller) work.current = null
      // Either this screen was closed, and the task goes on without it, or Stop already cleaned up.
      if (controller.signal.aborted || result.type === "stopped") return
      if (result.type === "done") {
        clearForm()
        router.push(`/jobs/${result.applicationId}`)
        return
      }
      setFailure(result.failure)
      change({ running: false, sent: result.again ? body : null })
    },
    [change, router],
  )

  // After a reload the task is still running, or its result is there. The same id finds it.
  useEffect(() => {
    const { running, sent } = latest.current
    if (running && sent) void write(sent)
    return () => {
      work.current?.abort()
      work.current = null
    }
  }, [write])

  async function read(postingText: string, company: string) {
    if (work.current) return
    const controller = new AbortController()
    work.current = controller
    setReading(true)
    setFailure(null)
    setNote(null)
    change({ postingText, company })
    try {
      const analysis = await analyzePosting(postingText, controller.signal)
      if (!controller.signal.aborted) change({ analysis, choices: firstChoices(vault, analysis.picks), sent: null })
    } catch (error) {
      if (!controller.signal.aborted) setFailure(asFailure(error))
    } finally {
      if (work.current === controller) {
        work.current = null
        setReading(false)
      }
    }
  }

  function stopReading() {
    work.current?.abort()
    work.current = null
    setReading(false)
    setNote("Stopped. Your text is still here.")
  }

  async function stopWriting() {
    const { sent } = latest.current
    if (!sent || stopping) return
    setStopping(true)
    setFailure(null)
    try {
      if (await cancelTask(sent.requestId)) {
        work.current?.abort()
        work.current = null
        change({ running: false, sent: null })
        setNote("Stopped. Nothing was saved.")
      } else {
        setNote("It is finished already. We are opening it.")
      }
    } catch (error) {
      const { message, code } = asFailure(error)
      setFailure(new RequestFailure("down", `It is still running. ${message}`, code))
    } finally {
      setStopping(false)
    }
  }

  function start() {
    const { choices } = latest.current
    const job = latest.current.analysis?.job
    if (!choices || !job || work.current) return
    const problem = choiceProblem(vault, choices)
    if (problem) return setFailure(new RequestFailure("refused", problem, "choice"))
    const body = nextRequest(latest.current, (projectId) => matchesOfProject(job, vault, projectId))
    if (!body) return
    // Not worth stopping for. A failed save is shown at the top of the page.
    session.change((current) => ({ ...current, tailoringPreferences: toPreferences(choices) })).catch(() => undefined)
    void write(body)
  }

  if (form.running && form.sent) {
    return <WritingStep title={form.sent.job.title} stage={stage} stopping={stopping} failure={failure} note={note} onStop={() => void stopWriting()} />
  }
  if (!form.analysis || !form.choices) {
    return (
      <PostingStep
        postingText={form.postingText}
        company={form.company}
        working={reading}
        failure={failure}
        note={note}
        onType={(changes) => change(changes)}
        onSubmit={(postingText, company) => void read(postingText, company)}
        onStop={stopReading}
      />
    )
  }
  return (
    <>
      <FitStep
        vault={vault}
        job={form.analysis.job}
        picks={form.analysis.picks}
        company={form.company}
        choices={form.choices}
        again={form.sent !== null}
        closedToday={failure?.code === "daily_limit"}
        onChange={(changes: Partial<JobChoices>) => form.choices && change({ choices: { ...form.choices, ...changes } })}
        onPosting={() => {
          setFailure(null)
          setNote(null)
          change({ analysis: null, choices: null, sent: null })
        }}
        onWrite={start}
      >
        {failure && (
          <Notice tone={failure.kind === "refused" && failure.code !== "choice" ? "problem" : "caution"} live title={failure.code === "choice" ? "Something is missing" : "This job was not written yet"}>
            {failure.message}
            {failure.code === "daily_limit" && " The posting and your choices stay in this tab. You can also keep the posting text yourself."}
          </Notice>
        )}
        <p role="status" className="text-muted-foreground empty:hidden">
          {note}
        </p>
      </FitStep>
    </>
  )
}
