"use client"

import Link from "next/link"
import { AppPage } from "@/components/site/app-page"
import { OpenVault } from "@/components/site/open-vault"
import { NewLink } from "@/components/settings/new-link"
import { SaveLink } from "@/components/settings/save-link"
import { useFocusTitle } from "@/components/vault/use-focus-title"
import { Button } from "@/components/ui/button"
import { useHeldLink } from "@/lib/client/use-held-link"
import { useVault } from "@/lib/client/use-vault"
import { reviewItems } from "@/lib/vault/usable"
import { plural } from "@/components/vault/plural"

export interface Outcome {
  toReview: number
  changed: boolean
  /** Things the resume reader named but that we could not find in the text. */
  leftOut: number
}

/** After the first save: the private link, once. After a later one: only what happened. */
export function Saved({ outcome }: { outcome: Outcome | null }) {
  const { state } = useVault()
  const vault = state.status === "open" ? state.vault : null
  const secret = useHeldLink(vault?.id)
  const checked = state.status === "open" && Boolean(state.link.savedAt || state.link.legacy)
  const title = state.status !== "open" ? "Your work" : secret ? "Save your private link" : !checked ? "Make sure you can come back" : outcome?.changed === false ? "Nothing new there" : "Your work is saved"
  useFocusTitle(title)
  const toReview = vault ? reviewItems(vault).length : 0

  const next = (
    <Button asChild variant={checked ? "default" : "ghost"} className={checked ? "self-start" : "-ms-4 self-start"}>
      <Link href={toReview > 0 ? "/vault/review" : "/vault"}>
        {checked ? (toReview > 0 ? `Check ${plural(toReview, "thing")} we found` : "Go to my work") : "Not now, remind me later"}
      </Link>
    </Button>
  )

  return (
    <AppPage
      title={title}
      intro={
        secret
          ? "There is no account and no password here. This link is the only way back to your work. It works like a house key: whoever has it can get in, and we do not keep a copy."
          : vault && !checked
            ? "You have not checked that you saved your private link, and we can show a link only once. If you do not have it, make a new one."
            : undefined
      }
    >
      <OpenVault>
        {(open, session) => (
          <>
            {checked && outcome?.changed === false && <p className="text-lg">All of this was in your work already. Nothing was changed.</p>}
            {checked && toReview > 0 && <p className="text-lg">Next: read what we found, one thing at a time. Only what you confirm is ever used.</p>}
            {outcome && outcome.leftOut > 0 && (
              <p>
                We left out {plural(outcome.leftOut, "thing")} because {outcome.leftOut === 1 ? "it was" : "they were"} not in your resume word for word. If something is missing, you can add it by hand.
              </p>
            )}
            {secret ? <SaveLink secret={secret} session={session} /> : !checked && <NewLink vaultId={open.vault.id} session={session} main />}
            {next}
          </>
        )}
      </OpenVault>
    </AppPage>
  )
}
