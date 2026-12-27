"use client"

import Link from "next/link"
import { createContext, useContext, type ReactNode } from "react"
import { SentenceText, StateLabel } from "@/components/site/support"
import { Button } from "@/components/ui/button"
import { CONFIRMED_BY_YOU_LABEL, STATE_WORDING } from "@/lib/check/wording"
import { sentenceId, undoId, type Desk } from "@/lib/client/jobs-desk"
import type { FactOwner, ReadingSentence } from "@/lib/client/jobs-reading"
import type { Vault } from "@/lib/schemas/vault"
import { cn } from "@/lib/utils"
import styles from "./desk.module.css"
import { textLink } from "./parts"
import { SentenceEditor } from "./sentence-editor"

export interface DeskView {
  desk: Desk
  vault: Vault
  owners: FactOwner[]
}
export const DeskContext = createContext<DeskView | null>(null)
export function useDeskView(): DeskView {
  const view = useContext(DeskContext)
  if (!view) throw new Error("This needs a job around it.")
  return view
}

function Hook({ state }: { state: ReadingSentence["state"] }) {
  const checked = state !== "not_checked"
  return (
    <svg aria-hidden viewBox="0 0 16 16" fill="none" className="ms-2 inline size-4 align-[-0.15em]">
      <path d="M3 2v7a3 3 0 0 0 3 3h7" stroke={checked ? "var(--supported)" : "var(--caution)"} strokeWidth="2" strokeLinecap="round" strokeDasharray={checked ? undefined : "1 3.5"} />
    </svg>
  )
}

/** The underlined words. The hook after them stays on the line of the last word. */
function Marked({ text, state }: Pick<ReadingSentence, "text" | "state">) {
  const cut = text.lastIndexOf(" ") + 1
  return (
    <SentenceText state={state}>
      {text.slice(0, cut)}
      <span className={text.length - cut < 24 ? "whitespace-nowrap" : undefined}>
        {text.slice(cut)}
        <Hook state={state} />
      </span>
    </SentenceText>
  )
}

/** The facts under one sentence. */
export function Facts({ sentence, children }: { sentence: ReadingSentence; children?: ReactNode }) {
  const { state, facts, path, text } = sentence
  // Word for word the same: showing it twice would only look like a mistake.
  const same = state === "exact" && facts.length === 1 && facts[0].text === text
  return (
    <div data-state={state} className={cn(styles.fact, "flex flex-col gap-2 font-sans text-base max-lg:thread max-lg:pb-4")}>
      {facts.map((fact) => (
        <div key={fact.id}>
          <p className={same ? undefined : "font-serif leading-relaxed"}>{same ? "This is your fact, word for word." : fact.text}</p>
          <p className="text-sm text-muted-foreground">
            {fact.source}. {CONFIRMED_BY_YOU_LABEL}.
          </p>
        </div>
      ))}
      {facts.length === 0 && <p>{path === "tagline" ? "This line sums up your confirmed facts. It does not rest on one of them." : "The fact behind this is not in your work any more."}</p>}
      <div>
        <StateLabel state={state} />
        {state !== "exact" && <p className="text-sm text-muted-foreground">{STATE_WORDING[state]}</p>}
      </div>
      {children}
    </div>
  )
}

/** One sentence of the results. Choose it to see its fact, change it or take it out. */
export function Sentence({ sentence }: { sentence: ReadingSentence }) {
  const { desk } = useDeskView()
  const { path, text, state, leftOut } = sentence
  if (desk.editing && !desk.editing.lost && desk.editing.sentence.path === path) return <SentenceEditor editing={desk.editing} />
  if (desk.removing?.path === path) {
    return (
      <p className="flex flex-wrap items-center justify-between gap-x-4 py-2 leading-relaxed">
        <SentenceText state="removed">{text}</SentenceText>
        <Button id={undoId(path)} type="button" variant="outline" size="sm" className="font-sans" onClick={desk.undoRemove}>
          Undo
        </Button>
      </p>
    )
  }
  const open = desk.openPath === path
  return (
    <div className={styles.sentence}>
      <button
        type="button"
        id={sentenceId(path)}
        aria-expanded={open}
        onClick={() => desk.toggleOpen(path)}
        className={cn("-mx-2 block min-h-11 w-[calc(100%+1rem)] rounded-sm px-2 py-2 text-start leading-relaxed", open ? (state === "not_checked" ? "bg-caution-soft" : "bg-supported-soft") : "hover:bg-muted", leftOut && "text-muted-foreground")}
      >
        <Marked text={text} state={leftOut ? "not_checked" : state} />
        {leftOut ? <span className="block font-sans text-sm text-caution">Left out: a fact behind it changed</span> : state === "not_checked" && <span className="block font-sans text-sm text-caution">Not checked</span>}
      </button>
      {open && (
        <Facts sentence={sentence}>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => desk.startEdit(sentence)}>
              Edit
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => desk.remove(sentence)}>
              Remove
            </Button>
          </div>
        </Facts>
      )}
    </div>
  )
}

/** A fact that is printed as it is, for example under a past job. It is changed where the facts are. */
export function PlainFact({ id, text, source }: { id: string; text: string; source: string }) {
  const { desk } = useDeskView()
  const path = `fact:${id}`
  const open = desk.openPath === path
  const sentence: ReadingSentence = { path, text, factIds: [id], facts: [{ id, text, source, ownerId: "" }], state: "exact", leftOut: false }
  return (
    <div className={styles.sentence}>
      <button
        type="button"
        id={sentenceId(path)}
        aria-expanded={open}
        onClick={() => desk.toggleOpen(path)}
        className={cn("-mx-2 block min-h-11 w-[calc(100%+1rem)] rounded-sm px-2 py-2 text-start leading-relaxed", open ? "bg-supported-soft" : "hover:bg-muted")}
      >
        <Marked text={text} state="exact" />
      </button>
      {open && (
        <Facts sentence={sentence}>
          <Link href="/vault" className={textLink}>
            Change it in My work
          </Link>
        </Facts>
      )}
    </div>
  )
}
