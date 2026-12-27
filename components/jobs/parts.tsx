import type { ComponentProps, ReactNode } from "react"
import { Notice } from "@/components/site/notice"
import { Button } from "@/components/ui/button"
import type { RequestFailure } from "@/lib/client/request"
import { cn } from "@/lib/utils"

/** A failed load, with the way back. */
export function LoadProblem({ title, failure, onRetry }: { title: string; failure: RequestFailure; onRetry: () => void }) {
  return (
    <Notice
      tone="problem"
      live
      title={title}
      action={
        <Button type="button" variant="outline" onClick={onRetry}>
          Try again
        </Button>
      }
    >
      {failure.message}
    </Notice>
  )
}

export function Waiting({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="py-6 text-muted-foreground">
      {children}
    </p>
  )
}

/** A tick box or a round button with its words. The whole row can be tapped. */
export function ChoiceRow({ label, detail, className, ...input }: { label: ReactNode; detail?: ReactNode; className?: string } & ComponentProps<"input">) {
  return (
    <label className={cn("flex min-h-11 cursor-pointer items-start gap-3 py-2.5 has-disabled:cursor-default has-disabled:opacity-60", className)}>
      <input type="checkbox" {...input} className="mt-0.5 size-5 shrink-0 accent-primary" />
      <span className="min-w-0">
        <span className="block">{label}</span>
        {detail && <span className="block text-sm text-muted-foreground">{detail}</span>}
      </span>
    </label>
  )
}

export const textLink = "inline-flex min-h-11 items-center text-primary underline underline-offset-4 hover:decoration-2"

/** Words that open more, without a box around them. */
export function More({ summary, children, className, ...details }: { summary: ReactNode } & ComponentProps<"details">) {
  return (
    <details {...details} className={className}>
      <summary className="-mx-2 min-h-11 cursor-pointer rounded-sm px-2 py-2.5 marker:text-muted-foreground hover:bg-muted">{summary}</summary>
      {children}
    </details>
  )
}

export function PageFrame({ html, title, className }: { html: string; title: string; className?: string }) {
  // No rights at all: nothing in a page that we wrote can run or reach this site.
  return <iframe title={title} srcDoc={html} sandbox="" className={cn("h-[70vh] max-h-[48rem] min-h-96 w-full rounded-sm border bg-white", className)} />
}
