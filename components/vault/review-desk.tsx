"use client"

import Link from "next/link"
import { useCallback, useEffect, useRef, useState } from "react"
import { AppHeader } from "@/components/site/app-header"
import { OpenVault } from "@/components/site/open-vault"
import { Button } from "@/components/ui/button"
import { applyChange } from "@/lib/client/change"
import { decide, NOTHING_DONE, reviewKey, reviewView, skip, takeBack, undoChange, type ReviewKey, type Step, type Verdict } from "@/lib/client/review"
import type { VaultSession } from "@/lib/client/vault-session"
import type { Vault } from "@/lib/schemas/vault"
import { fixItem, keepItem, removeItem, type ReviewItem, type ReviewValue } from "@/lib/vault/usable"
import { cn } from "@/lib/utils"
import { Evidence } from "./evidence"
import { FixForm } from "./fix-form"
import { ReviewDone } from "./review-done"
import { useReviewKeys } from "./use-review-keys"

export function ReviewDesk() {
  return (
    <>
      <AppHeader />
      <main id="main" className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 pb-52 pt-4 sm:px-6 md:pb-20 md:pt-10">
        <OpenVault>{({ vault }, session) => <Queue vault={vault} session={session} />}</OpenVault>
      </main>
    </>
  )
}

const QUESTION: Record<ReviewValue["kind"], string> = {
  fact: "Is this true?",
  experience: "Did you have this job?",
  education: "Is this true?",
  project_details: "Is this true?",
  skills: "Do you have these skills?",
  name: "Is this your name?",
}

const DID: Record<Step["did"], string> = { kept: "Kept", fixed: "Your version is saved", removed: "Removed", later: "Left for later" }

function said(step: Step | undefined): string {
  return step ? `${DID[step.did]}: ${step.item.text || "your name"}` : ""
}

function Queue({ vault, session }: { vault: Vault; session: VaultSession }) {
  const [state, setState] = useState(NOTHING_DONE)
  const [fixing, setFixing] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [heard, setHeard] = useState("")
  const [keysOn, setKeysOn] = useReviewKeys()
  const title = useRef<HTMLHeadingElement>(null)
  const { current, position, total, groups, skipped } = reviewView(vault, state)
  const nameless = current?.value.kind === "name" && current.text === ""
  const editing = current !== null && (fixing || nameless)

  // The job screens link here with #name when only the name is missing.
  useEffect(() => {
    if (window.location.hash === "#name") setState((now) => ({ ...now, shown: "name" }))
  }, [])

  const toTitle = () => setTimeout(() => title.current?.focus({ preventScroll: true }))

  /** Shows the next item at once. Saving happens behind it. */
  const answer = useCallback(
    (item: ReviewItem, did: Verdict, change: (vault: Vault) => Vault): string | null => {
      const result = applyChange(session, change)
      if (!result.ok) return result.message
      const step = { did, item, before: result.before, after: result.after }
      const next = decide(state, step)
      setState(next)
      setFixing(false)
      setProblem(null)
      window.scrollTo(0, 0)
      const upNext = reviewView(result.after, next).current
      setHeard(`${DID[did]}. ${upNext ? `Next: ${upNext.text}` : "That was the last one."}`)
      if (did === "fixed" || !upNext) toTitle()
      return null
    },
    [session, state],
  )

  function undo() {
    const back = takeBack(state)
    if (!back) return
    const { step } = back
    if (step.did !== "later") {
      const result = applyChange(session, (now) => undoChange(now, step.before, step.after))
      if (!result.ok) return setProblem(result.message)
    }
    setState(back.state)
    setFixing(false)
    setProblem(null)
    setHeard(`Taken back. ${step.item.text}`)
    toTitle()
  }

  function press(key: ReviewKey) {
    if (key === "undo") return undo()
    if (!current || editing) return
    switch (key) {
      case "keep":
        return setProblem(answer(current, "kept", (now) => keepItem(now, current)))
      case "remove":
        return setProblem(answer(current, "removed", (now) => removeItem(now, current)))
      case "fix":
        return setFixing(true)
      case "later": {
        const next = skip(state, current)
        setState(next)
        setProblem(null)
        window.scrollTo(0, 0)
        const upNext = reviewView(vault, next).current
        setHeard(`Left for later. ${upNext ? `Next: ${upNext.text}` : "That was the last one."}`)
        if (!upNext) toTitle()
      }
    }
  }

  const latest = useRef(press)
  useEffect(() => {
    latest.current = press
  })
  useEffect(() => {
    if (!keysOn) return
    const listen = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (event.defaultPrevented || target?.closest("input, textarea, select, [contenteditable]")) return
      const key = reviewKey(event)
      if (!key) return
      event.preventDefault()
      latest.current(key)
    }
    window.addEventListener("keydown", listen)
    return () => window.removeEventListener("keydown", listen)
  }, [keysOn])

  const undoRow = (
    <div className="flex min-h-11 items-center justify-between gap-3 text-sm text-muted-foreground">
      <p className="min-w-0 truncate">{said(state.history.at(-1))}</p>
      <Button type="button" variant="ghost" size="sm" className={cn("shrink-0 text-primary", state.history.length === 0 && "invisible")} onClick={undo}>
        Undo{keysOn && <Key>U</Key>}
      </Button>
    </div>
  )
  const live = (
    <p role="status" className="sr-only">
      {heard}
    </p>
  )

  if (!current) {
    return (
      <>
        {live}
        <ReviewDone ref={title} vault={vault} decided={state.decided} skipped={skipped} onSkipped={() => setState({ ...state, later: [], group: null })} />
        {state.history.length > 0 && undoRow}
      </>
    )
  }

  const { value } = current
  const factsBelow = value.kind === "experience" ? (vault.experience.find((item) => item.id === current.targetId)?.facts.length ?? 0) : 0
  return (
    <>
      {live}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-4">
          <label className="min-w-0">
            <span className="sr-only">Go to another project or job</span>
            <select
              value={current.group}
              onChange={(event) => {
                setFixing(false)
                setProblem(null)
                setState({ ...state, group: event.target.value, shown: null })
              }}
              className="min-h-11 max-w-full cursor-pointer truncate bg-background pe-2 font-semibold"
            >
              {groups.map(({ name, left }) => (
                <option key={name} value={name}>
                  {name} ({left} left)
                </option>
              ))}
            </select>
          </label>
          <p className="shrink-0 tabular-nums text-muted-foreground">
            {position} of {total}
          </p>
        </div>
        <div aria-hidden className="h-0.5 bg-border">
          <div className="h-full bg-supported transition-[width]" style={{ width: `${((position - 1) / total) * 100}%` }} />
        </div>
      </div>

      <div id={value.kind === "name" ? "name" : undefined} className="flex flex-col gap-4 pt-2 md:min-h-80 md:pt-8">
        <h1 ref={title} tabIndex={-1} className="font-sans text-base font-normal text-muted-foreground outline-none">
          {nameless ? "What is your name?" : QUESTION[value.kind]}
        </h1>
        {editing ? (
          <FixForm
            key={current.id}
            value={value}
            saveLabel={nameless ? "Save my name" : undefined}
            cancelLabel={nameless ? "Later" : undefined}
            onSave={(mine) => answer(current, "fixed", (now) => fixItem(now, current, mine))}
            onCancel={() => {
              if (nameless) setState(skip(state, current))
              setFixing(false)
              toTitle()
            }}
          />
        ) : (
          <>
            <p className={cn("text-pretty font-serif leading-snug", current.text.length > 180 ? "text-xl sm:text-2xl" : current.text.length > 90 ? "text-2xl sm:text-3xl" : "text-3xl sm:text-4xl sm:leading-tight")}>{current.text}</p>
            <Evidence text={current.text} source={current.source} evidence={current.evidence} />
            {factsBelow > 0 && (
              <p className="text-muted-foreground">
                {factsBelow === 1 ? "The fact" : `The ${factsBelow} facts`} from this job can be used only when the job itself is right. Removing it removes {factsBelow === 1 ? "it" : "them"} too.
              </p>
            )}
          </>
        )}
        {problem && (
          <p role="alert" className="text-destructive">
            {problem}
          </p>
        )}
      </div>

      {/* Fixed above the phone navigation, so the thumb finds the same button for every item. */}
      {!editing && (
        <div className="fixed inset-x-0 bottom-[calc(3.4rem+env(safe-area-inset-bottom))] z-30 border-t bg-background px-4 pb-4 pt-1 sm:px-6 md:sticky md:bottom-0 md:px-0 md:pb-3">
          <div className="mx-auto max-w-2xl">
            {undoRow}
            <div className="flex gap-2">
              <Button type="button" size="lg" className="min-h-14 flex-1 px-3" onClick={() => press("keep")}>
                Keep{keysOn && <Key>K</Key>}
              </Button>
              <Button type="button" variant="outline" className="min-h-14 px-3.5 sm:px-5" onClick={() => press("fix")}>
                Fix{keysOn && <Key>F</Key>}
              </Button>
              <Button type="button" variant="outline" className="min-h-14 px-3.5 sm:px-5" onClick={() => press("remove")}>
                Remove{keysOn && <Key>R</Key>}
              </Button>
              <Button type="button" variant="ghost" className="min-h-14 px-2.5 sm:px-5" onClick={() => press("later")}>
                Later{keysOn && <Key>L</Key>}
              </Button>
            </div>
            <Button type="button" variant="link" size="sm" className="hidden px-0 font-normal text-muted-foreground lg:inline-flex" onClick={() => setKeysOn(!keysOn)}>
              {keysOn ? "Turn off the keyboard keys" : "Turn on the keyboard keys K, F, R, L and U"}
            </Button>
          </div>
        </div>
      )}
      <Link href="/vault" className="hidden min-h-11 items-center self-start text-muted-foreground underline underline-offset-4 md:inline-flex">
        Stop here. What you did is saved.
      </Link>
    </>
  )
}

/** Only on wide screens, where there is a keyboard. */
function Key({ children }: { children: string }) {
  return (
    <kbd aria-hidden className="ms-1 hidden rounded-sm border border-current px-1.5 font-sans text-xs opacity-70 lg:inline">
      {children}
    </kbd>
  )
}
