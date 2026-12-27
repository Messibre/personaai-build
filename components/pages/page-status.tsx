"use client"

import { Check, ExternalLink } from "lucide-react"
import { CopyButton } from "@/components/outputs/copy-button"
import { progressOf } from "@/lib/client/pages"
import type { PageView } from "@/lib/schemas/page"
import { cn } from "@/lib/utils"

/** Only for a page that the server called live. */
export function PageAddress({ page }: { page: PageView }) {
  if (page.status !== "live" || !page.url) return null
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
      <p className="min-w-0">
        <span className="flex items-center gap-1 font-medium text-supported">
          <Check aria-hidden className="size-4" />
          Online
        </span>
        <a href={page.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-primary underline underline-offset-4">
          <span>{page.url.replace("https://", "")}</span>
          <ExternalLink aria-hidden className="size-4 shrink-0" />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      </p>
      <CopyButton text={page.url} label="Copy the link" />
    </div>
  )
}

const STEPS = [
  { id: "putting_online", text: "Putting it online" },
  { id: "checking", text: "Opening the address to see if it shows this version" },
] as const

export function PageProgress({ page }: { page: PageView }) {
  const at = STEPS.findIndex((step) => step.id === progressOf(page))
  return (
    <ol className="flex flex-col gap-3">
      {STEPS.map((step, index) => (
        <li key={step.id} aria-current={index === at ? "step" : undefined} className={cn("grid grid-cols-[1.5rem_1fr] gap-x-3 font-serif text-xl", index > at && "text-muted-foreground")}>
          <span aria-hidden className="mt-1">
            {index < at && <Check className="size-5 text-supported" />}
            {index === at && <span className="ms-1 mt-1.5 block size-2.5 animate-pulse rounded-full bg-primary" />}
          </span>
          {step.text}
          {index === at && "…"}
        </li>
      ))}
    </ol>
  )
}
