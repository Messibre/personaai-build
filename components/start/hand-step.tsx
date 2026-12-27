"use client"

import { useState, type FormEvent } from "react"
import { AppPage } from "@/components/site/app-page"
import { FailureNotice } from "@/components/vault/failure-notice"
import { Field } from "@/components/vault/field"
import { Button } from "@/components/ui/button"
import { saveWork } from "@/lib/client/import"
import { useTypedText } from "@/lib/client/typed-text"
import type { VaultSession } from "@/lib/client/vault-session"
import { createEmptyVault, VaultOpError } from "@/lib/vault/ops"
import { BackButton } from "./back-button"
import { addFirstWork, type FirstWork } from "./first-work"
import type { Outcome } from "./saved"
import { useTask } from "./use-task"

interface HandStepProps {
  session: VaultSession
  needsName: boolean
  onBack: () => void
  onSaved: (outcome: Outcome) => void
}

export function HandStep({ session, needsName, onBack, onSaved }: HandStepProps) {
  const task = useTask()
  const [name, setName] = useTypedText("start.name")
  const [project, setProject] = useTypedText("start.project")
  const [title, setTitle] = useTypedText("start.title")
  const [company, setCompany] = useTypedText("start.company")
  const [fact, setFact] = useTypedText("start.fact")
  const [kindText, setKind] = useTypedText("start.kind")
  const [problem, setProblem] = useState<string | null>(null)
  const kind = kindText === "job" ? "job" : "project"

  function save(event: FormEvent) {
    event.preventDefault()
    const typed: FirstWork = { name, kind, project, title, company, fact }
    try {
      // A dry run, so that nothing is created for a form with a gap in it.
      addFirstWork(createEmptyVault("check"), typed, needsName)
    } catch (error) {
      if (!(error instanceof VaultOpError)) throw error
      setProblem(error.message)
      return
    }
    setProblem(null)
    void task.run(async (say) => {
      say("Saving…")
      const saved = await saveWork(session, (vault) => addFirstWork(vault, typed, needsName))
      for (const clear of [setName, setProject, setTitle, setCompany, setFact, setKind]) clear("")
      onSaved({ ...saved, leftOut: 0 })
    })
  }

  return (
    <AppPage title="Tell us one thing you did" intro="Start with one project or one job. You can add the rest later, one fact at a time.">
      <form onSubmit={save} className="flex flex-col gap-6">
        {task.failure && <FailureNotice failure={task.failure}>What you typed is still here.</FailureNotice>}
        {needsName && <Field label="Your name" value={name} onText={setName} autoComplete="name" maxLength={200} />}
        <fieldset className="flex flex-wrap gap-x-8">
          <legend className="font-semibold">What is it about?</legend>
          {(["project", "job"] as const).map((value) => (
            <label key={value} className="flex min-h-11 items-center gap-3">
              <input type="radio" name="kind" checked={kind === value} onChange={() => setKind(value)} className="size-5 accent-primary" />
              {value === "project" ? "A project" : "A job I had"}
            </label>
          ))}
        </fieldset>
        {kind === "project" ? (
          <Field label="Name of the project" value={project} onText={setProject} maxLength={200} autoComplete="off" />
        ) : (
          <>
            <Field label="Job title" value={title} onText={setTitle} maxLength={200} autoComplete="organization-title" />
            <Field label="Company" value={company} onText={setCompany} maxLength={200} autoComplete="organization" />
          </>
        )}
        <Field
          long
          label="One thing you did there"
          value={fact}
          onText={setFact}
          maxLength={500}
          hint="One sentence that you can explain in an interview. For example: “Built the booking page that three clinics use.”"
        />
        {problem && (
          <p role="alert" className="text-destructive">
            {problem}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={task.doing !== null}>
            {task.doing ?? "Save it"}
          </Button>
          <BackButton onBack={onBack} />
        </div>
      </form>
    </AppPage>
  )
}
