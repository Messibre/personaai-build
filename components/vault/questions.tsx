"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useState } from "react"
import { AppPage } from "@/components/site/app-page"
import { OpenVault } from "@/components/site/open-vault"
import { Button } from "@/components/ui/button"
import { answered, nextQuestion, projectsWithQuestions, QUESTION_COUNT, requestDrafts } from "@/lib/client/questions"
import { useVault } from "@/lib/client/use-vault"
import type { VaultSession } from "@/lib/client/vault-session"
import type { AnswerDraft } from "@/lib/questions/questions"
import type { Project, Vault } from "@/lib/schemas/vault"
import { AnswerForm } from "./answer-form"
import { FailureNotice } from "./failure-notice"
import { useFocusTitle } from "./use-focus-title"
import { useTask } from "@/components/start/use-task"

/** Each project gets its own state, so a suggestion never shows up under another project. */
export function Questions() {
  const id = useSearchParams().get("project")
  const { state } = useVault()
  const project = state.status === "open" ? state.vault.projects.find((item) => item.id === id) : undefined
  useFocusTitle(project?.id ?? "list")
  if (project) return <ProjectQuestions key={project.id} project={project} />
  return (
    <AppPage title="Say more about your projects" intro="Three short questions for each one: what was hard, what you decided, what came of it. A repository cannot tell that, and it is what people ask in an interview.">
      <OpenVault>{({ vault }) => <ProjectList vault={vault} />}</OpenVault>
    </AppPage>
  )
}

function ProjectList({ vault }: { vault: Vault }) {
  if (vault.projects.length === 0) {
    return (
      <Button asChild className="self-start">
        <Link href="/vault?add=project">Add a project</Link>
      </Button>
    )
  }
  return (
    <ul className="divide-y border-y">
      {vault.projects.map((project) => (
        <li key={project.id}>
          <Link href={`/vault/questions?project=${encodeURIComponent(project.id)}`} className="flex min-h-13 items-center justify-between gap-4 py-2 hover:bg-muted">
            <span className="font-serif text-lg">{project.name}</span>
            <span className="shrink-0 text-sm text-muted-foreground">
              {answered(project)} of {QUESTION_COUNT} answered
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function ProjectQuestions({ project }: { project: Project }) {
  const [skipped, setSkipped] = useState<string[]>([])
  const question = nextQuestion(project, skipped)
  return (
    <AppPage title={question ? question.text : skipped.length > 0 ? "That is all for now" : `You answered all three`} intro={question ? `About ${project.name}. ${answered(project)} of ${QUESTION_COUNT} answered.` : undefined}>
      <OpenVault>
        {({ vault }, session) => <Ask vault={vault} project={project} session={session} questionId={question?.id ?? null} onSkip={(id) => setSkipped([...skipped, id])} skipped={skipped.length} onAgain={() => setSkipped([])} />}
      </OpenVault>
    </AppPage>
  )
}

interface AskProps {
  vault: Vault
  project: Project
  session: VaultSession
  questionId: string | null
  skipped: number
  onSkip: (id: string) => void
  onAgain: () => void
}

function Ask({ vault, project, session, questionId, skipped, onSkip, onAgain }: AskProps) {
  const suggest = useTask()
  const [drafts, setDrafts] = useState<AnswerDraft[] | null>(null)
  const question = nextQuestion(project)
  useFocusTitle(questionId ?? "done")

  if (!questionId || !question) {
    const other = projectsWithQuestions(vault).find((item) => item.id !== project.id)
    return (
      <>
        <p className="text-lg">
          {answered(project) > 0 ? `Your answers about ${project.name} are confirmed facts now. They can be used for any job.` : "Nothing was saved. You can come back at any time."}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button asChild>{other ? <Link href={`/vault/questions?project=${encodeURIComponent(other.id)}`}>Next: {other.name}</Link> : <Link href="/jobs/new">Write for a job</Link>}</Button>
          {skipped > 0 && (
            <Button type="button" variant="outline" onClick={onAgain}>
              Look at the skipped ones
            </Button>
          )}
          <Button asChild variant="ghost">
            <Link href="/vault">My work</Link>
          </Button>
        </div>
      </>
    )
  }

  const draft = drafts?.find((item) => item.questionId === questionId)
  return (
    <>
      <AnswerForm key={questionId} project={project} questionId={questionId} draft={draft} session={session} onSkip={() => onSkip(questionId)} />
      {project.sourceSnapshot?.readme && !drafts && (
        <div className="flex flex-col items-start gap-3 border-t pt-6">
          {suggest.failure && (
            <FailureNotice failure={suggest.failure} title="No suggestion this time">
              You can write the answer yourself.
            </FailureNotice>
          )}
          <p className="text-muted-foreground">Not sure what to write? Google Gemini can look for an answer in your README and show the line it comes from. You decide if it is true.</p>
          <Button type="button" variant="outline" onClick={() => (suggest.doing ? suggest.stop() : void suggest.run(async (say, signal) => {
            say("Reading your README…")
            setDrafts(await requestDrafts(project.id, signal))
          }))}>
            {suggest.doing ? "Stop" : "Suggest from my README"}
          </Button>
          <p role="status" className="text-muted-foreground empty:hidden">
            {suggest.doing}
          </p>
        </div>
      )}
    </>
  )
}
