import { useCallback, useEffect, useRef, useState } from "react"
import type { ApplicationPatch, ApplicationView } from "@/lib/applications/requests"
import type { FactKind, Vault } from "@/lib/schemas/vault"
import { addOwnFact } from "@/lib/vault/ops"
import { editJob, newerJob, patchJob, recheckJob } from "./jobs"
import { findSentence, readingOf, type FactOwner, type ReadingSentence } from "./jobs-reading"
import { asFailure, RequestFailure } from "./request"
import type { VaultSession } from "./vault-session"

/** How long "Undo" stays. A removed sentence cannot be put back by the server, so it is sent only after this. */
export const UNDO_MS = 10_000

export type EditProblem =
  /** The facts do not say this. Nothing was saved. */
  | { kind: "unsupported"; text: string }
  /** The job changed in another tab. The newer one is on the screen. */
  | { kind: "changed" }
  | { kind: "failed"; text: string }

export interface Editing {
  sentence: ReadingSentence
  /** The newest version no longer has this sentence. The typed text is kept so it can be copied. */
  lost: boolean
  text: string
  factIds: string[]
  saving: boolean
  problem: EditProblem | null
}

export const sentenceId = (path: string) => `sentence-${path}`
export const undoId = (path: string) => `undo-${path}`

/** Everything that can be done to one open job. Changes go to the server one after the other, each on the newest version. */
export function useDesk(initial: ApplicationView, vault: Vault, session: VaultSession) {
  const [application, setApplication] = useState(initial)
  const [openPath, setOpenPath] = useState<string | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [removing, setRemoving] = useState<ReadingSentence | null>(null)
  const [busy, setBusy] = useState<"recheck" | "patch" | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [said, setSaid] = useState("")
  const [focus, setFocus] = useState<{ id: string } | null>(null)

  const newest = useRef(initial)
  const facts = useRef(vault)
  const tail = useRef<Promise<unknown>>(Promise.resolve())
  const pending = useRef<{ sentence: ReadingSentence; timer: ReturnType<typeof setTimeout> } | null>(null)
  useEffect(() => {
    facts.current = vault
  }, [vault])

  // After something on the screen was replaced, the focus goes where the user would look next.
  useEffect(() => {
    if (focus) document.getElementById(focus.id)?.focus()
  }, [focus])

  /** Shows a newer version. Paths move when a sentence goes away, so what is open moves with its text. */
  const accept = useCallback((next: ApplicationView) => {
    const before = readingOf(newest.current, facts.current)
    const now = readingOf(next, facts.current)
    newest.current = next
    setApplication(next)
    const follow = (path: string) => {
      const old = findSentence(before, { path, text: "" })
      return old && findSentence(now, old)
    }
    setOpenPath((path) => (path ? (follow(path)?.path ?? null) : null))
    setEditing((current) => {
      if (!current || current.lost) return current
      const sentence = findSentence(now, current.sentence)
      return sentence ? { ...current, sentence } : { ...current, lost: true }
    })
  }, [])

  const inTurn = useCallback(<T,>(work: () => Promise<T>): Promise<T> => {
    const next = tail.current.then(work, work)
    tail.current = next.catch(() => undefined)
    return next
  }, [])

  /** Null when it worked. A 409 loads the newer version before it answers. */
  const attempt = useCallback(
    (work: () => Promise<void>): Promise<RequestFailure | null> =>
      inTurn(async () => {
        try {
          await work()
          return null
        } catch (error) {
          const failure = asFailure(error)
          const newer = newerJob(failure)
          if (newer) accept(newer)
          return failure
        }
      }),
    [accept, inTurn],
  )

  /** Sends a removal that is still waiting for its Undo to end. Resolves when nothing is waiting any more. */
  const settle = useCallback(async (): Promise<void> => {
    const waiting = pending.current
    if (!waiting) return void (await tail.current)
    clearTimeout(waiting.timer)
    pending.current = null
    const failure = await attempt(async () => {
      const target = findSentence(readingOf(newest.current, facts.current), waiting.sentence)
      if (target?.text !== waiting.sentence.text) return
      accept((await editJob(newest.current.id, { version: newest.current.version, path: target.path, text: "", factIds: [] })).application)
    })
    setRemoving(null)
    if (failure) setProblem(`The sentence was not removed. ${failure.message}`)
  }, [accept, attempt])

  // Leaving must not lose a removal the user already saw happen.
  useEffect(() => {
    const leave = () => document.visibilityState === "hidden" && void settle()
    const warn = (event: BeforeUnloadEvent) => {
      if (pending.current) event.preventDefault()
    }
    document.addEventListener("visibilitychange", leave)
    window.addEventListener("beforeunload", warn)
    return () => {
      document.removeEventListener("visibilitychange", leave)
      window.removeEventListener("beforeunload", warn)
      void settle()
    }
  }, [settle])

  function remove(sentence: ReadingSentence) {
    void settle()
    setProblem(null)
    setRemoving(sentence)
    setSaid("Removed. You can undo it for ten seconds.")
    setFocus({ id: undoId(sentence.path) })
    pending.current = {
      sentence,
      timer: setTimeout(() => {
        const hadFocus = document.activeElement?.id === undoId(sentence.path)
        void settle().then(() => hadFocus && setFocus({ id: "results" }))
      }, UNDO_MS),
    }
  }

  function undoRemove() {
    if (!pending.current) return
    clearTimeout(pending.current.timer)
    setFocus({ id: sentenceId(pending.current.sentence.path) })
    pending.current = null
    setRemoving(null)
    setSaid("The sentence is back.")
  }

  function startEdit(sentence: ReadingSentence) {
    setProblem(null)
    setEditing({ sentence, lost: false, text: sentence.text, factIds: sentence.factIds, saving: false, problem: null })
  }

  function stopEdit() {
    if (editing && !editing.lost) setFocus({ id: sentenceId(editing.sentence.path) })
    setEditing(null)
  }

  const typeEdit = (text: string) => setEditing((current) => current && { ...current, text })

  async function saveEdit(text: string, factIds: string[], addFirst?: { owner: FactOwner; kind: FactKind }) {
    if (!editing || editing.saving || editing.lost) return
    if (text.trim() === "") return
    if (text.trim() === editing.sentence.text && !addFirst) return stopEdit()
    const { sentence } = editing
    let cited = factIds
    setEditing({ ...editing, text, factIds, saving: true, problem: null })
    await settle()
    const failure = await attempt(async () => {
      if (addFirst) {
        cited = [await addFact(session, addFirst.owner, text, addFirst.kind)]
        // Kept with the typed text, so another try does not add the fact a second time.
        setEditing((current) => current && { ...current, factIds: cited })
      }
      const target = findSentence(readingOf(newest.current, facts.current), sentence)
      if (!target) throw new RequestFailure("refused", "That sentence is no longer in this job.", "not_found")
      const { application: next, result } = await editJob(newest.current.id, { version: newest.current.version, path: target.path, text: text.trim(), factIds: cited })
      if (result.status === "unsupported") {
        setEditing((current) => current && { ...current, saving: false, problem: { kind: "unsupported", text: result.detail ?? "Your confirmed facts do not back this sentence up." } })
        return
      }
      setEditing(null)
      accept(next)
      setOpenPath(target.path)
      setFocus({ id: sentenceId(target.path) })
      setSaid(result.status === "not_checked" ? "Saved, but not checked yet. The page cannot go online until it is." : "Saved. It matches your facts.")
    })
    if (failure) {
      const next: EditProblem = failure.kind === "conflict" ? { kind: "changed" } : { kind: "failed", text: failure.message }
      setEditing((current) => current && { ...current, saving: false, problem: next })
    }
  }

  async function recheck() {
    if (busy) return
    setBusy("recheck")
    setProblem(null)
    await settle()
    const failure = await attempt(async () => {
      const before = newest.current.removed.length
      const next = await recheckJob(newest.current.id, newest.current.version)
      accept(next)
      const taken = Math.max(0, next.removed.length - before)
      setSaid(taken === 0 ? "Checked. Everything matches your facts." : `Checked. ${taken === 1 ? "One sentence" : `${taken} sentences`} did not pass. See “What was taken out”.`)
      setFocus({ id: "results" })
    })
    setBusy(null)
    if (failure) setProblem(failure.message)
  }

  async function patch(changes: Omit<ApplicationPatch, "version">): Promise<boolean> {
    setBusy("patch")
    setProblem(null)
    await settle()
    const failure = await attempt(async () => accept(await patchJob(newest.current.id, { version: newest.current.version, ...changes })))
    setBusy(null)
    if (failure) setProblem(failure.message)
    else setSaid("Saved.")
    return failure === null
  }

  return {
    application, openPath, editing, removing, busy, problem, said,
    toggleOpen: (path: string) => setOpenPath((current) => (current === path ? null : path)),
    open: setOpenPath,
    startEdit, stopEdit, typeEdit, saveEdit, remove, undoRemove, recheck, patch, settle,
  }
}

export type Desk = ReturnType<typeof useDesk>

/**
 * Adds the user's own words as a confirmed fact and waits until it is saved. Returns its id.
 * A fact with the same words is used again, so a second try after a failed save does not add it twice.
 */
export async function addFact(session: Pick<VaultSession, "change" | "retry" | "snapshot">, owner: FactOwner, text: string, kind: FactKind): Promise<string> {
  const factsOf = (vault: Vault) => [...vault.projects, ...vault.experience].filter((item) => item.id === owner.id).flatMap((item) => item.facts)
  const same = (vault: Vault) => factsOf(vault).filter((fact) => fact.confirmed && fact.text === text.trim()).at(-1)?.id
  const state = session.snapshot()
  const existing = state.status === "open" ? same(state.vault) : undefined
  if (existing) {
    await session.retry()
    return existing
  }
  let added = ""
  await session.change((current) => {
    const next = addOwnFact(current, { type: owner.type, id: owner.id }, text, kind)
    added = same(next) ?? ""
    return next
  })
  return added
}
