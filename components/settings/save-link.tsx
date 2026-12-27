"use client"

import { useId, useRef, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { confirmLinkSaved, downloadFile, privateLink, RECOVERY_FILE, recoveryText } from "@/lib/client/link"
import { asFailure } from "@/lib/client/request"
import type { VaultSession } from "@/lib/client/vault-session"

/** Shows the new link, helps to save it, and checks that it was saved. The link is gone from here after that. */
export function SaveLink({ secret, session, onSaved }: { secret: string; session: VaultSession; onSaved?: () => void }) {
  const fieldId = useId()
  const field = useRef<HTMLInputElement>(null)
  const linkText = useRef<HTMLParagraphElement>(null)
  const [typed, setTyped] = useState("")
  const [checking, setChecking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [done, setDone] = useState("")
  const link = privateLink(secret, window.location.origin)

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setDone("Copied. Now paste it somewhere safe.")
    } catch {
      // The browser said no. Select the link, so that copying by hand is one step.
      if (linkText.current) window.getSelection()?.selectAllChildren(linkText.current)
      setDone("Your browser did not allow copying. The link is selected, so you can copy it yourself.")
    }
  }

  async function check(event: FormEvent) {
    event.preventDefault()
    setChecking(true)
    setProblem(null)
    try {
      await confirmLinkSaved(session, typed)
      onSaved?.()
    } catch (error) {
      const failure = asFailure(error)
      setProblem(failure.code === "wrong_link" ? "This is not your new link. Copy it from the place where you saved it, and check that all of it is there." : failure.message)
      setChecking(false)
      field.current?.focus()
    }
  }

  return (
    <div className="flex flex-col gap-7">
      <div className="flex flex-col gap-3">
        <p ref={linkText} className="select-all rounded-md border bg-card px-4 py-3 text-sm leading-relaxed break-all">
          {link}
        </p>
        <div className="flex flex-wrap gap-3">
          <Button type="button" onClick={() => void copy()}>
            Copy the link
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              downloadFile(RECOVERY_FILE, new Blob([recoveryText(link, new Date())], { type: "text/plain" }))
              setDone(`Downloaded as ${RECOVERY_FILE}.`)
            }}
          >
            Download it as a file
          </Button>
        </div>
        <p role="status" className="min-h-6 text-sm text-supported">
          {done}
        </p>
      </div>
      <form onSubmit={(event) => void check(event)} className="flex flex-col gap-2">
        <label htmlFor={fieldId} className="font-semibold">
          Did you really save it?
        </label>
        <p id={`${fieldId}-help`} className="text-muted-foreground">
          Open the place where you saved it, copy the link from there and paste it here.
        </p>
        <div className="flex gap-2">
          <Input
            ref={field}
            id={fieldId}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={problem ? true : undefined}
            aria-describedby={`${fieldId}-help ${fieldId}-problem`}
          />
          <Button type="submit" variant="outline" disabled={checking || !typed.trim()}>
            {checking ? "Checking…" : "Check"}
          </Button>
        </div>
        <p id={`${fieldId}-problem`} role="alert" className="text-destructive empty:hidden">
          {problem}
        </p>
      </form>
    </div>
  )
}
