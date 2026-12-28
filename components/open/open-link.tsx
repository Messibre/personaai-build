"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react"
import { NewLink } from "@/components/settings/new-link"
import { SaveLink } from "@/components/settings/save-link"
import { AppPage } from "@/components/site/app-page"
import { Notice } from "@/components/site/notice"
import { FailureNotice } from "@/components/vault/failure-notice"
import { Field } from "@/components/vault/field"
import { useFocusTitle } from "@/components/vault/use-focus-title"
import { Button } from "@/components/ui/button"
import { holdLink, nextPage, secretFrom, takeSecretFromAddress } from "@/lib/client/link"
import { forgetTypedText } from "@/lib/client/typed-text"
import { asFailure, request, type RequestFailure } from "@/lib/client/request"
import { useHeldLink } from "@/lib/client/use-held-link"
import { useVault } from "@/lib/client/use-vault"

type Step =
  | { name: "ask" }
  | { name: "opening" }
  | { name: "wrong" }
  /** The key stays in memory, so "Try again" does not need the link again. */
  | { name: "failed"; failure: RequestFailure; secret: string }
  /** The link belongs to other work than what is open here. It could also be somebody else's link. */
  | { name: "other_work"; secret: string }
  | { name: "old_link" }

const HOW_TO_FIX = "It may be cut off, or it was replaced by a newer link. Look for the newest link you saved, and copy all of it."

export function OpenLink() {
  const router = useRouter()
  const next = nextPage(useSearchParams().get("next"))
  const { state, session } = useVault()
  const [step, setStep] = useState<Step>({ name: "ask" })
  const [typed, setTyped] = useState("")
  const [problem, setProblem] = useState<string | null>(null)
  const started = useRef(false)
  const newSecret = useHeldLink(state.status === "open" ? state.vault.id : undefined)
  useFocusTitle(step.name === "failed" ? "ask" : step.name)

  const open = useCallback(
    async (secret: string, replace = false) => {
      setStep({ name: "opening" })
      try {
        const { legacy } = await request<{ legacy: boolean }>("/api/session", { method: "POST", body: { secret, replace } })
        // The tab may still show other work. Forget it before the new one is loaded.
        const before = session.snapshot()
        session.close()
        holdLink(null)
        await session.load()
        const now = session.snapshot()
        if (now.status === "failed") throw now.failure
        // Text from before could be somebody else's, and would end up in this work.
        if (before.status !== "open" || now.status !== "open" || before.vault.id !== now.vault.id) forgetTypedText()
        if (legacy) setStep({ name: "old_link" })
        else router.replace(next)
      } catch (error) {
        const failure = asFailure(error)
        setStep(failure.code === "bad_link" ? { name: "wrong" } : failure.code === "other_work_open" ? { name: "other_work", secret } : { name: "failed", failure, secret })
      }
    },
    [next, router, session],
  )

  // A layout effect runs before every other effect of the page, so the key leaves the address first.
  useLayoutEffect(() => {
    const read = () => {
      const hadKey = window.location.hash !== ""
      const secret = takeSecretFromAddress()
      if (secret) {
        started.current = true
        void open(secret)
      } else if (hadKey && !started.current) setStep({ name: "wrong" })
    }
    read()
    window.addEventListener("hashchange", read)
    return () => window.removeEventListener("hashchange", read)
  }, [open])

  // Next.js remembers the address it started with. Once it listens, tell it that the key is gone.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (window.location.pathname === "/open") window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search)
    })
    return () => clearTimeout(timer)
  }, [])

  function submit(event: FormEvent) {
    event.preventDefault()
    const secret = secretFrom(typed)
    setProblem(secret ? null : "There is no key in this text. A private link has “#k=” and a long code at the end.")
    if (secret) void open(secret)
  }

  if (step.name === "opening") {
    return (
      <AppPage title="Opening your work">
        <p role="status" className="text-muted-foreground">
          This takes a moment…
        </p>
      </AppPage>
    )
  }

  if (step.name === "other_work") {
    return (
      <AppPage
        title="This link opens other work"
        intro="It does not belong to the work that is open on this device. Go on only if this is your own link. If somebody sent it to you, what you type next would go into their work."
      >
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/vault" replace>
              Stay in my work
            </Link>
          </Button>
          <Button type="button" variant="outline" onClick={() => void open(step.secret, true)}>
            Open the other work
          </Button>
        </div>
        <p className="text-muted-foreground">To come back later you need the private link of the work that is open now.</p>
      </AppPage>
    )
  }

  if (step.name === "old_link" && state.status === "open") {
    const { legacy } = state.link
    return (
      <AppPage
        title={newSecret ? "Save your new link" : legacy ? "Your link is an old one" : "Your new link works"}
        intro={
          newSecret
            ? "The old link has stopped working. You see the new one only now, so save it in a safe place."
            : legacy
              ? "Your work is open. But old links had the key in the address, so it may still be in the browser history of every device where you used it. Anyone who finds it there can open your work."
              : "You checked that you saved it. The old link opens nothing now."
        }
      >
        {newSecret ? <SaveLink secret={newSecret} session={session} /> : legacy && <NewLink vaultId={state.vault.id} session={session} main />}
        <Button asChild variant={newSecret || legacy ? "ghost" : "default"} className={newSecret || legacy ? "-ms-4 self-start" : "self-start"}>
          <Link href={next} replace>
            {newSecret ? "Go on, I will check it later" : legacy ? "Go on with the old link" : "Go to my work"}
          </Link>
        </Button>
      </AppPage>
    )
  }

  return (
    <AppPage
      title={step.name === "wrong" ? "This link does not open anything" : "Open your work"}
      intro={step.name === "wrong" ? HOW_TO_FIX : "Paste the private link you saved when you started. It works like a house key."}
    >
      {step.name === "failed" && (
        <FailureNotice
          failure={step.failure}
          action={
            <Button type="button" variant="outline" onClick={() => void open(step.secret)}>
              Try again
            </Button>
          }
        />
      )}
      {step.name === "ask" && state.status === "open" && (
        <Notice
          title="Work is already open on this device"
          action={
            <Button asChild variant="outline">
              <Link href={next}>Go to my work</Link>
            </Button>
          }
        >
          If you open another link, this device shows that work instead.
        </Notice>
      )}
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Private link or key" value={typed} onText={setTyped} problem={problem} autoComplete="off" autoCapitalize="none" spellCheck={false} />
        <Button type="submit" className="self-start" disabled={!typed.trim()}>
          Open my work
        </Button>
      </form>
      <div className="flex flex-col gap-2 border-t pt-6">
        <h2 className="text-xl">Lost your link?</h2>
        <p className="text-muted-foreground">If your work is still open on another device, go to Settings there and make a new link. Otherwise we cannot open it for you, because we do not keep the link.</p>
        <Link href="/start" className="inline-flex min-h-11 items-center self-start text-primary underline underline-offset-4">
          Start again with your work
        </Link>
      </div>
    </AppPage>
  )
}
