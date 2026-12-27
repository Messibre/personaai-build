"use client"

import { ChevronDown } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import type { Fact } from "@/lib/schemas/vault"
import { confirmFact, editFact, removeFact } from "@/lib/vault/ops"
import { cn } from "@/lib/utils"
import { Evidence } from "./evidence"
import { FixForm } from "./fix-form"
import type { Act } from "./work"

/** Closed, a fact is only its text. Open, it shows where it came from and what can be done with it. */
export function FactRow({ fact, open, onToggle, act }: { fact: Fact; open: boolean; onToggle: () => void; act: Act }) {
  const [fixing, setFixing] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const panel = `fact-${fact.id}`

  if (open && fixing) {
    return (
      <li className="py-4">
        <FixForm
          value={{ kind: "fact", text: fact.text }}
          onCancel={() => setFixing(false)}
          onSave={(value) => {
            const refused = value.kind === "fact" ? act((vault) => editFact(vault, fact.id, value.text)) : null
            if (!refused) setFixing(false)
            return refused
          }}
        />
      </li>
    )
  }
  return (
    <li>
      <button type="button" aria-expanded={open} aria-controls={panel} onClick={onToggle} className="flex min-h-13 w-full items-start justify-between gap-3 py-3 text-start">
        <span className={cn("font-serif text-lg leading-snug", open && fact.confirmed && "mark-supported")}>{fact.text}</span>
        <ChevronDown aria-hidden className={cn("mt-1 size-4 shrink-0 text-muted-foreground", open && "rotate-180")} />
      </button>
      <div id={panel} hidden={!open} className="flex flex-col gap-3 pb-4">
        <Evidence text={fact.text} source={fact.source} evidence={fact.evidence} />
        {problem && (
          <p role="alert" className="text-destructive">
            {problem}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {!fact.confirmed && (
            <Button type="button" onClick={() => setProblem(act((vault) => confirmFact(vault, fact.id)))}>
              Keep
            </Button>
          )}
          <Button type="button" variant="outline" onClick={() => setFixing(true)}>
            {fact.confirmed ? "Change" : "Fix"}
          </Button>
          <Button type="button" variant="outline" onClick={() => setProblem(act((vault) => removeFact(vault, fact.id), "Fact removed."))}>
            Remove
          </Button>
        </div>
      </div>
    </li>
  )
}
