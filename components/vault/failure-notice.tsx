import type { ReactNode } from "react"
import { Notice } from "@/components/site/notice"
import type { FailureKind, RequestFailure } from "@/lib/client/request"

const TITLE: Record<FailureKind, string> = {
  offline: "No connection",
  locked: "Your work is locked",
  access_code: "This needs an access code",
  limit: "Please wait a little",
  conflict: "This was changed somewhere else",
  ai_down: "The AI is not available",
  down: "This is not available right now",
  refused: "That did not work",
}

export function FailureNotice({ failure, title, action, children }: { failure: RequestFailure; title?: string; action?: ReactNode; children?: ReactNode }) {
  return (
    <Notice tone={failure.kind === "limit" || failure.kind === "access_code" ? "caution" : "problem"} live title={title ?? TITLE[failure.kind]} action={action}>
      {failure.message} {children}
    </Notice>
  )
}
