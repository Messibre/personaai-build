"use client"

import { useSearchParams } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { AppHeader } from "@/components/site/app-header"
import { AppPage } from "@/components/site/app-page"
import { OpenVault } from "@/components/site/open-vault"
import { Button } from "@/components/ui/button"
import { applyChange } from "@/lib/client/change"
import { undoChange } from "@/lib/client/review"
import { useVault } from "@/lib/client/use-vault"
import type { Change, VaultSession } from "@/lib/client/vault-session"
import type { Vault } from "@/lib/schemas/vault"
import { AddForm, isAddKind } from "./add-form"
import { ItemScreen } from "./item-screen"
import { Overview } from "./overview"
import { useFocusTitle } from "./use-focus-title"

/** Makes a change. With a label it can be taken back. Returns a sentence when it was refused. */
export type Act = (change: Change, removed?: string) => string | null

/** The part that is open is in the address, so the back button works and a reload stays where it was. */
export function Work() {
  const { state } = useVault()
  if (state.status !== "open") {
    return (
      <AppPage title="My work">
        <OpenVault>{() => null}</OpenVault>
      </AppPage>
    )
  }
  return (
    <>
      <AppHeader />
      <main id="main" className="mx-auto flex w-full max-w-2xl flex-col gap-7 px-4 pb-28 pt-6 sm:px-6 md:pb-20 md:pt-12">
        <OpenVault>{({ vault }, session) => <Screens vault={vault} session={session} />}</OpenVault>
      </main>
    </>
  )
}

function Screens({ vault, session }: { vault: Vault; session: VaultSession }) {
  const { state } = useVault()
  const params = useSearchParams()
  const open = params.get("open")
  const add = params.get("add")
  const [taken, setTaken] = useState<{ what: string; before: Vault; after: Vault } | null>(null)
  const undoButton = useRef<HTMLButtonElement>(null)
  useFocusTitle(`${open ?? ""}/${add ?? ""}`)
  // What was removed had the focus, so "Undo" gets it.
  useEffect(() => {
    if (taken) undoButton.current?.focus({ preventScroll: true })
  }, [taken])

  const go = (query: string) => {
    setTaken(null)
    window.history.pushState(null, "", `/vault${query}`)
  }
  const act: Act = (change, removed) => {
    const result = applyChange(session, change)
    if (!result.ok) return result.message
    setTaken(removed ? { what: removed, before: result.before, after: result.after } : null)
    return null
  }

  const undo = taken && (
    <div role="status" className="flex items-center justify-between gap-3 border-y py-1.5">
      <p className="min-w-0">{taken.what}</p>
      <Button
        ref={undoButton}
        type="button"
        variant="ghost"
        className="shrink-0 text-primary"
        onClick={() => {
          act((now) => undoChange(now, taken.before, taken.after))
          document.querySelector<HTMLElement>("#main h1")?.focus()
        }}
      >
        Undo
      </Button>
    </div>
  )
  const link = state.status === "open" ? state.link : null

  if (isAddKind(add)) return <AddForm key={add} kind={add} act={act} onDone={(id) => window.history.replaceState(null, "", id ? `/vault?open=${encodeURIComponent(id)}` : "/vault")} />
  if (open) {
    return (
      <>
        {undo}
        <ItemScreen
          key={open}
          id={open}
          vault={vault}
          act={act}
          onRemoved={() => window.history.replaceState(null, "", "/vault")}
          onBack={() => go("")}
        />
      </>
    )
  }
  return (
    <>
      {undo}
      <Overview vault={vault} linkUnsaved={link !== null && !link.savedAt && !link.legacy} oldLink={link?.legacy ?? false} onOpen={(id) => go(`?open=${encodeURIComponent(id)}`)} onAdd={(kind) => go(`?add=${kind}`)} />
    </>
  )
}
