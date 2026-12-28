"use client"

import { Check } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Notice } from "@/components/site/notice"
import { Button } from "@/components/ui/button"
import type { TaskStage } from "@/lib/applications/requests"
import type { RequestFailure } from "@/lib/client/request"
import { cn } from "@/lib/utils"

const STAGES: { id: TaskStage; now: string; done: string; text: string }[] = [
  { id: "writing", now: "Writing", done: "Written", text: "A page, a resume and a note, from your confirmed facts only." },
  { id: "checking", now: "Checking every sentence", done: "Checked", text: "Each sentence is compared with its fact. What the fact does not say is taken out." },
  { id: "saving", now: "Saving", done: "Saved", text: "So you can come back to it." },
]
const SLOW_MS = 45_000

interface WritingStepProps {
  title: string
  /** What the server says it is doing. Null until it has said something. */
  stage: TaskStage | null
  stopping: boolean
  failure: RequestFailure | null
  note: string | null
  onStop: () => void
}

export function WritingStep({ title, stage, stopping, failure, note, onStop }: WritingStepProps) {
  const heading = useRef<HTMLHeadingElement>(null)
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    heading.current?.focus()
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => clearTimeout(timer)
  }, [])
  const at = STAGES.findIndex((item) => item.id === stage)

  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <h2 ref={heading} tabIndex={-1} className="text-2xl leading-snug outline-none">
        {title}
      </h2>
      <ol className="flex flex-col gap-6">
        {STAGES.map((item, index) => {
          const state = index < at ? "done" : index === at ? "now" : "later"
          return (
            <li key={item.id} aria-current={state === "now" ? "step" : undefined} className={cn("grid grid-cols-[1.5rem_1fr] gap-x-3", state === "later" && "text-muted-foreground")}>
              <span aria-hidden className="mt-1">
                {state === "done" && <Check className="size-5 text-supported" />}
                {state === "now" && <span className="mt-1.5 ms-1 block size-2.5 animate-pulse rounded-full bg-primary" />}
              </span>
              <span className={cn("font-serif text-xl", state === "now" && "font-medium")}>
                {state === "done" ? item.done : item.now}
                {state === "now" && "…"}
              </span>
              <span className="col-start-2 text-muted-foreground">{item.text}</span>
            </li>
          )
        })}
      </ol>
      {failure && (
        <Notice tone="caution" live title="It could not be stopped">
          {failure.message}
        </Notice>
      )}
      <div className="flex flex-col items-start gap-3">
        <Button type="button" variant="outline" onClick={onStop} aria-disabled={stopping}>
          {stopping ? "Stopping…" : "Stop"}
        </Button>
        <p className="text-muted-foreground">{slow ? "This takes longer than usual. It is still running." : "This usually takes less than a minute."} You can leave this page. Come back to “New job” to see the result.</p>
      </div>
      <p role="status" className="sr-only">
        {note ?? (at < 0 ? "Starting" : STAGES[at].now)}
      </p>
    </div>
  )
}
