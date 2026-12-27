"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { applyChange } from "@/lib/client/change"
import { answerInput, canSaveAnswer } from "@/lib/client/questions"
import { useTypedText } from "@/lib/client/typed-text"
import type { VaultSession } from "@/lib/client/vault-session"
import { confirmAnswer } from "@/lib/questions/confirm"
import { MAX_ANSWER_CHARS, type AnswerDraft } from "@/lib/questions/questions"
import type { Project } from "@/lib/schemas/vault"
import { Evidence } from "./evidence"
import { Field } from "./field"

interface AnswerFormProps {
  project: Project
  questionId: string
  draft?: AnswerDraft
  session: VaultSession
  onSkip: () => void
}

/** One answer. Saving it makes it a confirmed fact, so the button is the confirmation. */
export function AnswerForm({ project, questionId, draft, session, onSkip }: AnswerFormProps) {
  const [text, setText, ready] = useTypedText(`answer.${project.id}.${questionId}`)
  const [problem, setProblem] = useState<string | null>(null)
  const offered = useRef<AnswerDraft | undefined>(undefined)
  const suggestion = draft?.status === "drafted" ? draft.text : undefined

  // A suggestion fills an empty field once. It never replaces what the user typed.
  useEffect(() => {
    if (!ready || !suggestion || offered.current === draft) return
    offered.current = draft
    if (!text.trim()) setText(suggestion)
  }, [draft, ready, suggestion, text, setText])

  const input = answerInput(text, draft)
  function save(event: FormEvent) {
    event.preventDefault()
    const result = applyChange(session, (vault) => confirmAnswer(vault, project.id, questionId, input))
    if (!result.ok) return setProblem(result.message)
    setText("")
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-5">
      {draft?.status === "needs_user" && <p>Your README does not say. {draft.followUp}</p>}
      <Field long label="Your answer" value={text} onText={setText} maxLength={MAX_ANSWER_CHARS} problem={problem} className="min-h-32 text-lg" hint="One or two sentences, as you would say them in an interview." />
      {suggestion && !input.edited && <Evidence text={text} source="ai-draft" evidence={draft?.evidence} />}
      {suggestion && input.edited && (
        <p className="text-muted-foreground">
          These are your own words now.{" "}
          <Button type="button" variant="link" className="px-0 underline" onClick={() => setText(suggestion)}>
            Use the suggestion
          </Button>
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={!canSaveAnswer(text)}>
          {input.edited ? "Save my answer" : "This is true, save it"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            if (!input.edited) setText("")
            onSkip()
          }}
        >
          Skip
        </Button>
      </div>
    </form>
  )
}
