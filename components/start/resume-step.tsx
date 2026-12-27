"use client"

import { useState, type FormEvent } from "react"
import { AppPage } from "@/components/site/app-page"
import { FailureNotice } from "@/components/vault/failure-notice"
import { Field } from "@/components/vault/field"
import { Button, buttonVariants } from "@/components/ui/button"
import { addBundle, isEmptyBundle, MAX_RESUME_CHARS, readPdf, readResume, saveWork } from "@/lib/client/import"
import { RequestFailure } from "@/lib/client/request"
import type { VaultSession } from "@/lib/client/vault-session"
import type { ImportBundle } from "@/lib/ingest/merge"
import { cn } from "@/lib/utils"
import { BackButton } from "./back-button"
import type { Outcome } from "./saved"
import { useTask } from "./use-task"
import { Working } from "./working"

interface ResumeStepProps {
  session: VaultSession
  text: string
  onText: (text: string) => void
  onBack: () => void
  onByHand: () => void
  onSaved: (outcome: Outcome) => void
}

/** Codes that mean "the file is the problem". Pasting always works then. */
const FILE_PROBLEM: Record<string, string> = {
  no_text: "This PDF is a picture",
  unreadable: "This PDF could not be read",
  not_pdf: "This is not a PDF",
  too_large: "This is too big",
}

export function ResumeStep({ session, text, onText, onBack, onByHand, onSaved }: ResumeStepProps) {
  const task = useTask()
  /** Read by the AI, but not saved yet, so a failed save does not pay for it again. */
  const [found, setFound] = useState<{ text: string; bundle: ImportBundle; dropped: number } | null>(null)
  const tooLong = text.length > MAX_RESUME_CHARS

  async function readAndSave(resume: string, say: (doing: string) => void, signal: AbortSignal) {
    let result = found?.text === resume ? found : null
    if (!result) {
      say("Looking for facts in your resume. This can take a minute or two…")
      result = { text: resume, ...(await readResume(resume, signal)) }
      if (isEmptyBundle(result.bundle)) {
        throw new RequestFailure("refused", "We could not find any job, project, school or skill in this text. Check that it is your whole resume, or type your work by hand.", "nothing_found")
      }
      setFound(result)
    }
    say("Saving…")
    const saved = await saveWork(session, addBundle(result.bundle))
    onText("")
    onSaved({ ...saved, leftOut: result.dropped })
  }

  function choosePdf(file: File | undefined) {
    if (!file) return
    void task.run(async (say, signal) => {
      say("Getting the text out of the PDF…")
      const resume = await readPdf(file, signal)
      // Now it is in the field too, so nothing is lost if the next part fails.
      onText(resume)
      if (resume.length > MAX_RESUME_CHARS) throw new RequestFailure("refused", "The text is too long. Shorten it in the field below, then go on.", "too_large")
      await readAndSave(resume, say, signal)
    })
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void task.run((say, signal) => readAndSave(text, say, signal))
  }

  const { failure } = task
  const aiProblem = failure !== null && ["ai_down", "daily_limit", "limits_down", "invalid_output", "nothing_found"].includes(failure.kind === "ai_down" ? "ai_down" : failure.code)

  return (
    <AppPage title="Your resume" intro={task.doing ? undefined : "The text goes to Google Gemini, which lists what it says. The file itself is not kept. You check every line after this, and only what you confirm is used."}>
      {task.doing ? (
        <Working doing={task.doing} slow={task.slow} onStop={task.stop} />
      ) : (
        <>
          {failure && (
            <FailureNotice
              failure={failure}
              title={FILE_PROBLEM[failure.code] ?? (failure.code === "nothing_found" ? "Nothing found" : undefined)}
              action={
                aiProblem ? (
                  <Button type="button" variant="outline" onClick={onByHand}>
                    Type it by hand
                  </Button>
                ) : undefined
              }
            >
              {text ? "The text is still here." : null}
            </FailureNotice>
          )}
          <form onSubmit={submit} className="flex flex-col gap-7">
            <div className="flex flex-col items-start gap-2">
              <label className={cn(buttonVariants({ variant: text ? "outline" : "default" }), "cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring")}>
                Choose a PDF
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="sr-only"
                  onChange={(event) => {
                    choosePdf(event.target.files?.[0])
                    // So that the same file can be chosen again.
                    event.target.value = ""
                  }}
                />
              </label>
              <p className="text-sm text-muted-foreground">Up to 5 MB, with text that you can select.</p>
            </div>
            <Field
              long
              label={text ? "The text of your resume" : "Or paste the text"}
              value={text}
              onText={onText}
              className="max-h-[50vh] min-h-40 overflow-y-auto"
              problem={tooLong ? `This is ${text.length - MAX_RESUME_CHARS} characters too long. Remove the parts that matter least.` : null}
            />
            <div className="flex flex-wrap gap-3">
              <Button type="submit" variant={text ? "default" : "outline"} disabled={!text.trim() || tooLong}>
                {failure?.code === "nothing_found" || !failure ? "Find the facts" : "Try again"}
              </Button>
              <BackButton onBack={onBack} />
            </div>
          </form>
        </>
      )}
    </AppPage>
  )
}
