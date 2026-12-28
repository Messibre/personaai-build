"use client"

import Link from "next/link"
import { useRef, useState, type FormEvent, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { answered, QUESTION_COUNT } from "@/lib/client/questions"
import { CONFIRMED_BY_YOU_MEANING } from "@/lib/check/wording"
import type { Education, Experience, Fact, Project, Vault } from "@/lib/schemas/vault"
import { addOwnFact, addSkill, confirmEducation, confirmExperience, confirmProjectDetails, editEducation, editExperience, editProjectDetails, removeEducation, removeExperience, removeProject, removeSkill, type FactTarget } from "@/lib/vault/ops"
import type { ReviewValue } from "@/lib/vault/usable"
import { FactRow } from "./fact-row"
import { Field } from "./field"
import { FixForm } from "./fix-form"
import { Title } from "./overview"
import { plural } from "./plural"
import type { Act } from "./work"

interface ItemScreenProps {
  id: string
  vault: Vault
  act: Act
  onRemoved: () => void
  onBack: () => void
}

const back = "-ms-2 self-start px-2 font-normal text-muted-foreground"

export function ItemScreen({ id, vault, act, onRemoved, onBack }: ItemScreenProps) {
  const project = vault.projects.find((item) => item.id === id)
  const job = vault.experience.find((item) => item.id === id)
  return (
    <>
      <Button type="button" variant="ghost" className={back} onClick={onBack}>
        ← My work
      </Button>
      {project ? (
        <ProjectView project={project} act={act} onRemoved={onRemoved} />
      ) : job ? (
        <JobView job={job} act={act} onRemoved={onRemoved} />
      ) : id === "education" ? (
        <Schools schools={vault.education} act={act} />
      ) : id === "skills" ? (
        <Skills vault={vault} act={act} />
      ) : (
        <>
          <Title>This is not here any more</Title>
          <p>It was removed, maybe in another tab.</p>
        </>
      )}
    </>
  )
}

const dates = (start?: string, end?: string) => (start || end ? `${start ?? "?"} to ${end ?? "now"}` : "")

/** A line of details with one way to change it. */
function Details({ text, confirmed, value, act, onConfirm, onSave, change }: { text: string; confirmed: boolean; value: ReviewValue; act: Act; onConfirm: (vault: Vault) => Vault; onSave: (vault: Vault, value: ReviewValue) => Vault; change: string }) {
  const [fixing, setFixing] = useState(false)
  if (fixing) {
    return (
      <FixForm
        value={value}
        saveLabel="Save"
        onCancel={() => setFixing(false)}
        onSave={(mine) => {
          const refused = act((vault) => onSave(vault, mine))
          if (!refused) setFixing(false)
          return refused
        }}
      />
    )
  }
  return (
    <div className="flex flex-col gap-1">
      {text && <p className="text-pretty">{text}</p>}
      {!confirmed && text && <p className="text-sm font-medium text-caution">Not confirmed, so not used.</p>}
      <div className="flex flex-wrap gap-x-5">
        {!confirmed && text && (
          <Button type="button" variant="link" className="px-0 underline" onClick={() => act(onConfirm)}>
            This is right
          </Button>
        )}
        <Button type="button" variant="link" className="px-0 font-normal underline" onClick={() => setFixing(true)}>
          {change}
        </Button>
      </div>
    </div>
  )
}

function ProjectView({ project, act, onRemoved }: { project: Project; act: Act; onRemoved: () => void }) {
  const { techs, primaryLanguage, stats } = project
  const text = [primaryLanguage && `Mostly ${primaryLanguage}.`, techs.length > 0 && `Tools: ${techs.join(", ")}.`, stats && `${plural(stats.stars, "star")}, ${plural(stats.forks, "fork")}.`].filter(Boolean).join(" ")
  const done = answered(project)
  return (
    <>
      <div className="flex flex-col gap-3">
        <Title>{project.name}</Title>
        {project.url && (
          <a href={project.url} target="_blank" rel="noreferrer noopener" className="inline-flex min-h-11 items-center self-start text-primary underline underline-offset-4">
            {project.url.replace(/^https?:\/\//, "")}
          </a>
        )}
        <Details
          text={text}
          confirmed={project.detailsConfirmed === true}
          value={{ kind: "project_details", techs, primaryLanguage, stats }}
          act={act}
          change={text ? "Change language and tools" : "Add language and tools"}
          onConfirm={(vault) => confirmProjectDetails(vault, project.id)}
          onSave={(vault, value) => (value.kind === "project_details" ? editProjectDetails(vault, project.id, value) : vault)}
        />
      </div>
      <Facts facts={project.facts} target={{ type: "project", id: project.id }} act={act} />
      {done < QUESTION_COUNT && (
        <p>
          <Link href={`/vault/questions?project=${encodeURIComponent(project.id)}`} className="inline-flex min-h-11 items-center text-primary underline underline-offset-4">
            {done === 0 ? "Answer three short questions about it" : `Answer the other ${QUESTION_COUNT - done === 1 ? "question" : "two questions"} about it`}
          </Link>
          <span className="block text-muted-foreground">What was hard, what you decided, what came of it. A repository cannot tell that.</span>
        </p>
      )}
      <RemoveItem what="this project" facts={project.facts.length} act={act} label={`${project.name} removed.`} change={(vault) => removeProject(vault, project.id)} onRemoved={onRemoved} />
    </>
  )
}

function JobView({ job, act, onRemoved }: { job: Experience; act: Act; onRemoved: () => void }) {
  const { company, title, start, end } = job
  return (
    <>
      <div className="flex flex-col gap-3">
        <Title>{company}</Title>
        <Details
          text={[title, dates(start, end)].filter(Boolean).join(", ")}
          confirmed={job.confirmed === true}
          value={{ kind: "experience", company, title, start, end }}
          act={act}
          change="Change title, company and dates"
          onConfirm={(vault) => confirmExperience(vault, job.id)}
          onSave={(vault, value) => (value.kind === "experience" ? editExperience(vault, job.id, value) : vault)}
        />
      </div>
      <Facts facts={job.facts} target={{ type: "experience", id: job.id }} act={act} />
      <RemoveItem what="this job" facts={job.facts.length} act={act} label={`${company} removed.`} change={(vault) => removeExperience(vault, job.id)} onRemoved={onRemoved} />
    </>
  )
}

function RemoveItem({ what, facts, label, act, change, onRemoved }: { what: string; facts: number; label: string; act: Act; change: (vault: Vault) => Vault; onRemoved: () => void }) {
  return (
    <Button
      type="button"
      variant="link"
      className="self-start px-0 font-normal text-destructive underline"
      onClick={() => {
        if (!act(change, label)) onRemoved()
      }}
    >
      Remove {what}
      {facts > 0 && ` and its ${plural(facts, "fact")}`}
    </Button>
  )
}

function Facts({ facts, target, act }: { facts: Fact[]; target: FactTarget; act: Act }) {
  const [open, setOpen] = useState<string | null>(null)
  const waiting = facts.filter((fact) => !fact.confirmed)
  const ready = facts.filter((fact) => fact.confirmed)
  const list = (items: Fact[]) => (
    <ul className="divide-y border-y">
      {items.map((fact) => (
        <FactRow key={fact.id} fact={fact} open={open === fact.id} onToggle={() => setOpen(open === fact.id ? null : fact.id)} act={act} />
      ))}
    </ul>
  )
  return (
    <>
      {waiting.length > 0 && (
        <Group title="Still to check" note="Not used until you decide.">
          {list(waiting)}
        </Group>
      )}
      <Group title="Confirmed by you">
        {ready.length > 0 ? (
          <>
            {list(ready)}
            <p className="pt-2 text-sm text-muted-foreground">{CONFIRMED_BY_YOU_MEANING}</p>
          </>
        ) : (
          <p className="text-muted-foreground">Nothing yet.</p>
        )}
        <AddFact target={target} act={act} />
      </Group>
    </>
  )
}

function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="pb-2 font-sans text-base font-semibold">
        {title} {note && <span className="font-normal text-muted-foreground">{note}</span>}
      </h2>
      {children}
    </section>
  )
}

function AddFact({ target, act }: { target: FactTarget; act: Act }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const [problem, setProblem] = useState<string | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const close = () => {
    setOpen(false)
    setTimeout(() => button.current?.focus())
  }

  function save(event: FormEvent) {
    event.preventDefault()
    const refused = text.trim() ? act((vault) => addOwnFact(vault, target, text, target.type === "project" ? "built" : "role")) : "Write one thing you did."
    setProblem(refused)
    if (refused) return
    setText("")
    close()
  }
  if (!open) {
    return (
      <Button ref={button} type="button" variant="outline" className="mt-4" onClick={() => setOpen(true)}>
        Add a fact
      </Button>
    )
  }
  return (
    <form onSubmit={save} className="flex flex-col gap-4 pt-5">
      <Field long autoFocus label="One thing you did" value={text} onText={setText} problem={problem} maxLength={500} hint="One sentence that you can explain in an interview." />
      <div className="flex flex-wrap gap-3">
        <Button type="submit">Save the fact</Button>
        <Button type="button" variant="ghost" onClick={close}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

function Schools({ schools, act }: { schools: Education[]; act: Act }) {
  return (
    <>
      <Title>Education</Title>
      <ul className="divide-y border-y empty:hidden">
        {schools.map(({ id, institution, degree, start, end, confirmed }) => (
          <li key={id} className="flex flex-col gap-1 py-4">
            <p className="font-serif text-lg">{institution}</p>
            <Details
              text={[degree, dates(start, end)].filter(Boolean).join(", ") || "No degree or dates"}
              confirmed={confirmed === true}
              value={{ kind: "education", institution, degree, start, end }}
              act={act}
              change="Change it"
              onConfirm={(vault) => confirmEducation(vault, id)}
              onSave={(vault, value) => (value.kind === "education" ? editEducation(vault, id, value) : vault)}
            />
            <Button type="button" variant="link" className="self-start px-0 font-normal text-destructive underline" onClick={() => act((vault) => removeEducation(vault, id), `${institution} removed.`)}>
              Remove it
            </Button>
          </li>
        ))}
      </ul>
      <AddMore kind="school">Add a school or course</AddMore>
    </>
  )
}

function Skills({ vault, act }: { vault: Vault; act: Act }) {
  const [editing, setEditing] = useState(false)
  const ready = vault.skills.filter((skill) => skill.confirmed).map((skill) => skill.name)
  const waiting = vault.skills.filter((skill) => !skill.confirmed).map((skill) => skill.name)
  return (
    <>
      <Title>Skills</Title>
      {waiting.length > 0 && (
        <Group title="Still to check" note="Not used until you decide.">
          <p className="font-serif text-lg">{waiting.join(", ")}</p>
          <Link href="/vault/review" className="inline-flex min-h-11 items-center text-primary underline underline-offset-4">
            Check them
          </Link>
        </Group>
      )}
      <Group title="Confirmed by you">
        {editing ? (
          <FixForm
            value={{ kind: "skills", names: ready }}
            saveLabel="Save"
            onCancel={() => setEditing(false)}
            onSave={(value) => {
              if (value.kind !== "skills") return null
              const refused = act((now) => value.names.filter((name) => !ready.includes(name)).reduce(addSkill, ready.filter((name) => !value.names.includes(name)).reduce(removeSkill, now)))
              if (!refused) setEditing(false)
              return refused
            }}
          />
        ) : (
          <div className="flex flex-col items-start gap-4">
            <p className="font-serif text-lg">{ready.length > 0 ? ready.join(", ") : "Nothing yet."}</p>
            <Button type="button" variant="outline" onClick={() => setEditing(true)}>
              {ready.length > 0 ? "Change the list" : "Add skills"}
            </Button>
          </div>
        )}
      </Group>
    </>
  )
}

function AddMore({ kind, children }: { kind: string; children: string }) {
  return (
    <Button asChild variant="outline" className="self-start">
      <Link href={`/vault?add=${kind}`}>{children}</Link>
    </Button>
  )
}
