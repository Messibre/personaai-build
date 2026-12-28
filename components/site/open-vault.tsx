"use client"

import Link from "next/link"
import type { ReactNode } from "react"
import { Notice } from "@/components/site/notice"
import { SaveStatus } from "@/components/site/save-status"
import { Button } from "@/components/ui/button"
import { useVault } from "@/lib/client/use-vault"
import type { VaultSession, VaultState } from "@/lib/client/vault-session"

type OpenState = Extract<VaultState, { status: "open" }>

/** Shows its content only when a vault is open in this browser. Every private page goes through it. */
export function OpenVault({ children }: { children: (state: OpenState, session: VaultSession) => ReactNode }) {
  const { state, session } = useVault()
  if (state.status === "loading") {
    return (
      <p role="status" className="py-10 text-muted-foreground">
        Opening your work…
      </p>
    )
  }
  if (state.status === "locked") {
    return (
      <div className="flex flex-col items-start gap-5">
        <p className="max-w-xl text-lg">
          No work is open on this device. If you already have a private link, open it here. It works like a house key: only someone who has it can get in.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/start">Start with your work</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/open">I have a private link</Link>
          </Button>
        </div>
      </div>
    )
  }
  if (state.status === "failed") {
    return (
      <Notice
        tone="problem"
        live
        title="Your work could not be opened"
        action={
          <Button type="button" variant="outline" onClick={() => void session.load()}>
            Try again
          </Button>
        }
      >
        {state.failure.message}
      </Notice>
    )
  }
  return (
    <>
      <SaveStatus state={state} session={session} />
      {children(state, session)}
    </>
  )
}
