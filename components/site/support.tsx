import { Check, CircleDashed } from "lucide-react"
import type { ReactNode } from "react"
import type { SentenceState } from "@/lib/schemas/tailor"
import { cn } from "@/lib/utils"

/** What each state is called everywhere in the product. None of them means that PersonaAI verified the fact. */
export const STATE_LABEL: Record<SentenceState, string> = {
  exact: "Your own words",
  ai: "Matches your facts",
  not_checked: "Not checked",
}

/** The underline is for the eye. The label beside it says the same in words. */
export function StateLabel({ state, className }: { state: SentenceState; className?: string }) {
  const checked = state !== "not_checked"
  const Icon = checked ? Check : CircleDashed
  return (
    <span className={cn("inline-flex items-center gap-1 text-sm font-medium", checked ? "text-supported" : "text-caution", className)}>
      <Icon aria-hidden className="size-4 shrink-0" />
      {STATE_LABEL[state]}
    </span>
  )
}

/** A fact at the end of the line that comes down from its sentence. */
export function FactLine({ source, children, className }: { source?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("thread", className)}>
      <p className="font-serif leading-relaxed">{children}</p>
      {source && <p className="text-sm text-muted-foreground">{source}</p>}
    </div>
  )
}

export function SentenceText({ state, children }: { state: SentenceState | "removed"; children: ReactNode }) {
  if (state === "removed") return <del className="mark-removed text-muted-foreground">{children}</del>
  return <span className={state === "not_checked" ? "mark-unchecked" : "mark-supported"}>{children}</span>
}
