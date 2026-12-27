"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import { Field } from "@/components/vault/field"
import { Button } from "@/components/ui/button"
import type { ReviewValue } from "@/lib/vault/usable"
import { addNames, splitNames } from "./names"

interface FixFormProps {
  value: ReviewValue
  saveLabel?: string
  cancelLabel?: string
  /** Returns a sentence when it cannot be saved. The text stays in the field then. */
  onSave: (value: ReviewValue) => string | null
  onCancel: () => void
}

/** The right fields for each kind of thing. Used in the review and in My work. */
export function FixForm({ value, saveLabel = "Save my version", cancelLabel = "Cancel", onSave, onCancel }: FixFormProps) {
  const form = useRef<HTMLFormElement>(null)
  const [draft, setDraft] = useState(value)
  const [extra, setExtra] = useState("")
  const [problem, setProblem] = useState<string | null>(null)

  // The user pressed "Fix", so the field is where they want to be, with the cursor at the end.
  useEffect(() => {
    const field = form.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>("textarea, input:not([type=checkbox])")
    field?.focus()
    field?.setSelectionRange?.(field.value.length, field.value.length)
  }, [])

  function save(event: FormEvent) {
    event.preventDefault()
    if (draft.kind === "skills") setProblem(onSave({ kind: "skills", names: addNames(draft.names, extra) }))
    else setProblem(onSave(draft))
  }

  function fields() {
    switch (draft.kind) {
      case "name":
        return <Field label="Your name" value={draft.name} onText={(name) => setDraft({ ...draft, name })} autoComplete="name" maxLength={200} />
      case "fact":
        return <Field long label="In your own words" value={draft.text} onText={(text) => setDraft({ ...draft, text })} maxLength={500} className="text-lg" />
      case "experience":
        return (
          <>
            <Field label="Job title" value={draft.title} onText={(title) => setDraft({ ...draft, title })} maxLength={200} />
            <Field label="Company" value={draft.company} onText={(company) => setDraft({ ...draft, company })} maxLength={200} />
            <Dates start={draft.start} end={draft.end} onStart={(start) => setDraft({ ...draft, start })} onEnd={(end) => setDraft({ ...draft, end })} />
          </>
        )
      case "education":
        return (
          <>
            <Field label="School or course" value={draft.institution} onText={(institution) => setDraft({ ...draft, institution })} maxLength={200} />
            <Field label="Degree or subject" optional value={draft.degree ?? ""} onText={(degree) => setDraft({ ...draft, degree })} maxLength={200} />
            <Dates start={draft.start} end={draft.end} onStart={(start) => setDraft({ ...draft, start })} onEnd={(end) => setDraft({ ...draft, end })} />
          </>
        )
      case "project_details":
        return (
          <>
            <Field label="Main language" optional value={draft.primaryLanguage ?? ""} onText={(primaryLanguage) => setDraft({ ...draft, primaryLanguage })} maxLength={100} />
            <ToolsField techs={draft.techs} onText={(techs) => setDraft({ ...draft, techs })} />
            {value.kind === "project_details" && value.stats && (
              <label className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  checked={draft.stats !== undefined}
                  onChange={(event) => setDraft({ ...draft, stats: event.target.checked ? value.stats : undefined })}
                  className="size-5 shrink-0 accent-primary"
                />
                May show {value.stats.stars} stars and {value.stats.forks} forks
              </label>
            )}
          </>
        )
      case "skills":
        return (
          <>
            <fieldset>
              <legend className="font-semibold">Untick what is not true</legend>
              <div className="grid grid-cols-2 gap-x-4 pt-1 sm:grid-cols-3">
                {(value.kind === "skills" ? value.names : []).map((name) => (
                  <label key={name} className="flex min-h-11 items-center gap-3 font-serif text-lg">
                    <input
                      type="checkbox"
                      checked={draft.names.includes(name)}
                      onChange={(event) => setDraft({ ...draft, names: event.target.checked ? [...draft.names, name] : draft.names.filter((other) => other !== name) })}
                      className="size-5 shrink-0 accent-primary"
                    />
                    {name}
                  </label>
                ))}
              </div>
            </fieldset>
            <Field label="Add a skill" optional value={extra} onText={setExtra} hint="Put a comma between two skills." />
          </>
        )
    }
  }

  return (
    <form
      ref={form}
      onSubmit={save}
      onKeyDown={(event) => {
        if (event.key === "Escape") onCancel()
      }}
      className="flex flex-col gap-5"
    >
      {fields()}
      {problem && (
        <p role="alert" className="text-destructive">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit">{saveLabel}</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {cancelLabel}
        </Button>
      </div>
    </form>
  )
}

/** Keeps the text as typed, so that a comma at the end does not jump away. */
export function ToolsField({ techs, onText }: { techs: string[]; onText: (techs: string[]) => void }) {
  const [typed, setTyped] = useState(techs.join(", "))
  return (
    <Field
      label="Tools"
      optional
      value={typed}
      onText={(text) => {
        setTyped(text)
        onText(splitNames(text))
      }}
      hint="Put a comma between two tools."
    />
  )
}

function Dates({ start, end, onStart, onEnd }: { start?: string; end?: string; onStart: (text: string) => void; onEnd: (text: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-4">
      <Field label="From" optional value={start ?? ""} onText={onStart} maxLength={50} />
      <Field label="To" optional value={end ?? ""} onText={onEnd} maxLength={50} />
    </div>
  )
}
