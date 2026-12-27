import { toggle } from "@/lib/client/jobs-form"
import type { ContentSelection } from "@/lib/schemas/tailoring-preferences"
import type { Vault } from "@/lib/schemas/vault"
import { usableVault } from "@/lib/vault/usable"
import { ChoiceRow } from "./parts"

interface IncludeChoicesProps {
  vault: Vault
  selection: ContentSelection
  onChange: (selection: ContentSelection) => void
  disabled?: boolean
}

const count = (chosen: number, all: number, one: string, many: string) =>
  all === 0 ? "" : chosen === 0 ? `no ${many}` : chosen === all ? (all === 1 ? `1 ${one}` : `all ${all} ${many}`) : `${chosen} of ${all} ${many}`

/** "All 3 past jobs, no education, no contacts" */
export function includeSummary(vault: Vault, selection: ContentSelection): string {
  const usable = usableVault(vault)
  const contacts = usable.person.links.length + (usable.person.email ? 1 : 0)
  const text = [
    count(usable.experience.filter((item) => selection.experience.includes(item.id)).length, usable.experience.length, "past job", "past jobs"),
    count(usable.education.filter((item) => selection.education.includes(item.id)).length, usable.education.length, "school or course", "schools or courses"),
    count(selection.contacts.length, contacts, "contact", "contacts"),
    selection.github && usable.github ? "GitHub link" : "",
  ].filter(Boolean).join(", ")
  return text ? text[0].toUpperCase() + text.slice(1) : "Nothing else to include yet"
}

export function IncludeChoices({ vault, selection, onChange, disabled }: IncludeChoicesProps) {
  const usable = usableVault(vault)
  const contacts = [...(usable.person.email ? [{ value: "email", label: usable.person.email }] : []), ...usable.person.links.map((link) => ({ value: link, label: link.replace(/^https?:\/\//, "") }))]
  return (
    <div className="flex flex-col gap-5 pb-3">
      {usable.experience.length > 0 && (
        <fieldset disabled={disabled}>
          <legend className="font-semibold">Past jobs</legend>
          {usable.experience.map((item) => (
            <ChoiceRow
              key={item.id}
              label={`${item.title}, ${item.company}`}
              detail={item.facts.length === 0 ? "No facts under it yet" : undefined}
              checked={selection.experience.includes(item.id)}
              onChange={() => onChange({ ...selection, experience: toggle(selection.experience, item.id) })}
            />
          ))}
        </fieldset>
      )}
      {usable.education.length > 0 && (
        <fieldset disabled={disabled}>
          <legend className="font-semibold">Education</legend>
          {usable.education.map((item) => (
            <ChoiceRow
              key={item.id}
              label={[item.degree, item.institution].filter(Boolean).join(", ")}
              checked={selection.education.includes(item.id)}
              onChange={() => onChange({ ...selection, education: toggle(selection.education, item.id) })}
            />
          ))}
        </fieldset>
      )}
      {(contacts.length > 0 || usable.github) && (
        <fieldset disabled={disabled}>
          <legend className="font-semibold">Contacts</legend>
          <p className="text-sm text-muted-foreground">Off until you choose them. They would be on the resume, and on the page if you put it online.</p>
          {contacts.map(({ value, label }) => (
            <ChoiceRow key={value} label={label} checked={selection.contacts.includes(value)} onChange={() => onChange({ ...selection, contacts: toggle(selection.contacts, value) })} />
          ))}
          {usable.github && (
            <ChoiceRow label={`GitHub link, ${usable.github.username}`} checked={selection.github} onChange={() => onChange({ ...selection, github: !selection.github })} />
          )}
        </fieldset>
      )}
    </div>
  )
}
