"use client"

import { Notice } from "@/components/site/notice"
import { Button } from "@/components/ui/button"
import type { Clash } from "@/lib/client/merge-vault"
import type { VaultSession, VaultState } from "@/lib/client/vault-session"

/** The error is kept in the state and shown here, so the button itself has nothing to do with it. */
const shownInState = () => undefined

function ClashChoice({ clash, session }: { clash: Clash; session: VaultSession }) {
  const settle = (choice: "mine" | "theirs" | "both") => void session.settle(clash, choice).catch(shownInState)
  return (
    <Notice tone="caution" live title={`${clash.where} was changed in two tabs`}>
      <p>Your other changes are saved. Which version of this one do you want?</p>
      <dl className="my-3 grid gap-3 sm:grid-cols-2">
        <div>
          <dt className="text-sm text-muted-foreground">This tab</dt>
          <dd className="font-serif">{clash.mine}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Saved from the other tab</dt>
          <dd className="font-serif">{clash.theirs}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => settle("mine")}>
          Use this tab
        </Button>
        <Button type="button" variant="outline" onClick={() => settle("theirs")}>
          Keep the saved one
        </Button>
        {clash.keepBoth && (
          <Button type="button" variant="outline" onClick={() => settle("both")}>
            Keep both
          </Button>
        )}
      </div>
    </Notice>
  )
}

export function SaveStatus({ state, session }: { state: Extract<VaultState, { status: "open" }>; session: VaultSession }) {
  return (
    <>
      {/* Always in the page, so a screen reader hears it when the text changes. */}
      <p role="status" className="sr-only">
        {state.saving ? "Saving" : state.failure ? "" : "Saved"}
      </p>
      {state.failure && (
        <Notice
          tone="problem"
          live
          title="Your last change is not saved yet"
          action={
            <Button type="button" variant="outline" disabled={state.saving} onClick={() => void session.retry().catch(shownInState)}>
              {state.saving ? "Saving…" : "Save again"}
            </Button>
          }
        >
          {state.failure.message} Keep this tab open until it is saved.
        </Notice>
      )}
      {state.clashes.map((clash) => (
        <ClashChoice key={clash.id} clash={clash} session={session} />
      ))}
    </>
  )
}
