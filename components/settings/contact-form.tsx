"use client"

import { useState, type FormEvent } from "react"
import { Field } from "@/components/vault/field"
import { Button } from "@/components/ui/button"
import { applyChange } from "@/lib/client/change"
import type { VaultSession } from "@/lib/client/vault-session"
import type { Vault } from "@/lib/schemas/vault"
import { DEFAULT_VAULT_NAME } from "@/lib/vault/ops"
import { nameNeedsConfirm } from "@/lib/vault/usable"
import { contactOf, saveContact } from "./contact"

export function ContactForm({ vault, session }: { vault: Vault; session: VaultSession }) {
  const saved = contactOf(vault)
  const [typed, setTyped] = useState(saved)
  const [problem, setProblem] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const changed = typed.name !== saved.name || typed.email !== saved.email || typed.links !== saved.links
  const found = nameNeedsConfirm(vault) && vault.person.name !== DEFAULT_VAULT_NAME ? vault.person.name : null

  function save(event: FormEvent) {
    event.preventDefault()
    const result = applyChange(session, (current) => saveContact(current, typed))
    setProblem(result.ok ? null : result.message)
    setDone(result.ok)
    if (result.ok) setTyped(contactOf(result.after))
  }
  const set = (part: Partial<typeof typed>) => {
    setTyped({ ...typed, ...part })
    setDone(false)
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-5">
      <div className="flex flex-col items-start gap-2">
        <div className="w-full">
          <Field
            label="Name"
            value={typed.name}
            onText={(name) => set({ name })}
            autoComplete="name"
            maxLength={200}
            hint={nameNeedsConfirm(vault) ? "You have not confirmed your name yet. Nothing can be sent for a job until you do." : undefined}
          />
        </div>
        {found && typed.name !== found && (
          <Button type="button" variant="outline" onClick={() => set({ name: found })}>
            Use “{found}” from your resume
          </Button>
        )}
      </div>
      <Field label="Email" optional type="email" value={typed.email} onText={(email) => set({ email })} autoComplete="email" />
      <Field label="Links" optional long value={typed.links} onText={(links) => set({ links })} hint="One on each line, for example your site or LinkedIn." className="font-sans" />
      <p className="text-pretty text-muted-foreground">
        Your name is on every resume, note and page. For each job you choose if your email and links are shown too. On a page that you publish, everyone can read them.
      </p>
      {problem && (
        <p role="alert" className="text-destructive">
          {problem}
        </p>
      )}
      <div className="flex items-center gap-4">
        <Button type="submit" variant="outline" disabled={!changed}>
          Save details
        </Button>
        <p role="status" className="text-supported">
          {done && !changed ? "Details changed." : ""}
        </p>
      </div>
    </form>
  )
}
