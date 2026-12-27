"use client"

import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import type { Vault } from "@/lib/schemas/vault"
import { addEducation, addExperience, addProject, addSkill, VaultOpError } from "@/lib/vault/ops"
import { Field } from "./field"
import { splitNames } from "./names"
import { Title } from "./overview"
import type { Act } from "./work"

const FORMS = {
  project: {
    title: "Add a project",
    fields: [
      { name: "name", label: "Name of the project" },
      { name: "url", label: "Link to it", optional: true },
      { name: "language", label: "Main language", optional: true },
      { name: "tools", label: "Tools", optional: true, hint: "Put a comma between two tools." },
    ],
  },
  job: {
    title: "Add a job you had",
    fields: [
      { name: "title", label: "Job title" },
      { name: "company", label: "Company" },
      { name: "start", label: "From", optional: true, hint: "As you would write it on a resume, for example “March 2021”." },
      { name: "end", label: "To", optional: true },
    ],
  },
  school: {
    title: "Add a school or course",
    fields: [
      { name: "institution", label: "School or course" },
      { name: "degree", label: "Degree or subject", optional: true },
      { name: "start", label: "From", optional: true },
      { name: "end", label: "To", optional: true },
    ],
  },
  skill: { title: "Add skills", fields: [{ name: "skills", label: "Skills", hint: "Put a comma between two skills." }] },
} satisfies Record<string, { title: string; fields: { name: string; label: string; optional?: boolean; hint?: string }[] }>

export type AddKind = keyof typeof FORMS
export const isAddKind = (value: string | null): value is AddKind => value !== null && Object.hasOwn(FORMS, value)

/** Typed by the user, so it is confirmed. Returns the vault and what to show next. */
export function addTyped(vault: Vault, kind: AddKind, typed: Record<string, string>): { vault: Vault; open: string } {
  const text = (name: string) => typed[name] ?? ""
  switch (kind) {
    case "project": {
      const url = text("url").trim()
      const next = addProject(vault, { name: text("name"), url: url && !/^[a-z][a-z\d+.-]*:/i.test(url) ? `https://${url}` : url, primaryLanguage: text("language"), techs: splitNames(text("tools")) })
      return { vault: next, open: next.projects[next.projects.length - 1].id }
    }
    case "job": {
      const next = addExperience(vault, { title: text("title"), company: text("company"), start: text("start"), end: text("end") })
      return { vault: next, open: next.experience[next.experience.length - 1].id }
    }
    case "school":
      return { vault: addEducation(vault, { institution: text("institution"), degree: text("degree"), start: text("start"), end: text("end") }), open: "education" }
    case "skill": {
      const names = splitNames(text("skills"))
      if (names.length === 0) throw new VaultOpError("Write at least one skill.")
      return { vault: names.reduce(addSkill, vault), open: "skills" }
    }
  }
}

export function AddForm({ kind, act, onDone }: { kind: AddKind; act: Act; onDone: (open: string | null) => void }) {
  const { title, fields } = FORMS[kind]
  const [typed, setTyped] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<string | null>(null)

  function save(event: FormEvent) {
    event.preventDefault()
    let open = ""
    const refused = act((vault) => {
      const added = addTyped(vault, kind, typed)
      open = added.open
      return added.vault
    })
    setProblem(refused)
    if (!refused) onDone(open)
  }
  return (
    <>
      <Title>{title}</Title>
      <form onSubmit={save} className="flex flex-col gap-5">
        {fields.map(({ name, ...field }) => (
          <Field key={name} {...field} value={typed[name] ?? ""} onText={(text) => setTyped({ ...typed, [name]: text })} maxLength={kind === "skill" ? undefined : name === "url" ? 2000 : name === "start" || name === "end" ? 50 : 200} autoComplete="off" />
        ))}
        {problem && (
          <p role="alert" className="text-destructive">
            {problem}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit">{title}</Button>
          <Button type="button" variant="ghost" onClick={() => onDone(null)}>
            Cancel
          </Button>
        </div>
      </form>
    </>
  )
}
