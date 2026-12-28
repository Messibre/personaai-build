"use client"

import { useState } from "react"
import { FailureNotice } from "@/components/vault/failure-notice"
import { Button } from "@/components/ui/button"
import { makeNewLink } from "@/lib/client/link"
import { asFailure, type RequestFailure } from "@/lib/client/request"
import type { VaultSession } from "@/lib/client/vault-session"

/** Asks first, because every other device is locked out at once. */
export function NewLink({ vaultId, session, main = false }: { vaultId: string; session: VaultSession; main?: boolean }) {
  const [asking, setAsking] = useState(false)
  const [working, setWorking] = useState(false)
  const [failure, setFailure] = useState<RequestFailure | null>(null)

  async function make() {
    setWorking(true)
    setFailure(null)
    try {
      await makeNewLink(session, vaultId)
      setAsking(false)
    } catch (error) {
      setFailure(asFailure(error))
    } finally {
      setWorking(false)
    }
  }

  if (!asking) {
    return (
      <Button type="button" variant={main ? "default" : "outline"} className="self-start" onClick={() => setAsking(true)}>
        Make a new link
      </Button>
    )
  }
  return (
    <div className="flex flex-col gap-4 border-s-2 border-input ps-4">
      <p>The old link stops working at once, everywhere. Other devices where your work is open are locked. This device stays open.</p>
      {failure && <FailureNotice failure={failure} />}
      <div className="flex flex-wrap gap-3">
        <Button type="button" autoFocus disabled={working} onClick={() => void make()}>
          {working ? "Making it…" : "Replace the old link"}
        </Button>
        <Button type="button" variant="ghost" disabled={working} onClick={() => setAsking(false)}>
          Keep the old link
        </Button>
      </div>
    </div>
  )
}
