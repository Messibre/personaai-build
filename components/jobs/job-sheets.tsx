"use client"

import { useEffect, useState, type FormEvent, type ReactNode } from "react"
import { CopyButton } from "@/components/outputs/copy-button"
import { ResumeActions, ResumePreview } from "@/components/outputs/resume-view"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { factIndex } from "@/lib/client/jobs-fit"
import { resumeModelOf, type Reading, type ReadingSentence } from "@/lib/client/jobs-reading"
import { outputFileStem } from "@/lib/outputs/filename"
import { cn } from "@/lib/utils"
import styles from "./desk.module.css"
import { More, PageFrame } from "./parts"
import { PlainFact, Sentence, useDeskView } from "./sentence"

function Sheet({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn(styles.sheet, "rounded-sm border bg-card px-5 py-6 font-serif text-lg sm:px-8 sm:py-8", className)}>{children}</div>
}

const List = ({ items }: { items: readonly ReadingSentence[] }) => items.map((item) => <Sentence key={item.path} sentence={item} />)

export function PageSheet({ reading }: { reading: Reading }) {
  const { vault, desk } = useDeskView()
  return (
    <>
      <Sheet>
        <p className="text-3xl font-medium tracking-tight">{vault.person.name}</p>
        {reading.tagline && <Sentence sentence={reading.tagline} />}
        {reading.about.length > 0 && (
          <div className="pt-4">
            <h3 className="text-xl font-semibold">About</h3>
            <List items={reading.about} />
          </div>
        )}
        {reading.projects.map((project) => (
          <div key={project.id} className="pt-5">
            <h3 className="text-xl font-semibold">{project.name}</h3>
            <List items={project.sentences} />
          </div>
        ))}
      </Sheet>
      <section aria-labelledby="look" className="flex flex-col gap-3">
        <h2 id="look" className="text-xl">
          How the page looks
        </h2>
        <PageFrame html={desk.application.outputs.portfolioHtml} title="Preview of your page" />
      </section>
    </>
  )
}

export function ResumeSheetView({ reading, waiting }: { reading: Reading; waiting: boolean }) {
  const { vault, desk } = useDeskView()
  const { application } = desk
  const model = resumeModelOf(application, vault)
  const facts = [...factIndex(vault).values()]
  return (
    <>
      <ResumeActions text={application.outputs.resumeText} fileStem={outputFileStem(vault.person.name, application.job.title)} waiting={waiting} />
      <Sheet>
        <p className="text-3xl font-medium tracking-tight">{model.name}</p>
        {(model.email || model.links.length > 0) && <p className="font-sans text-sm text-muted-foreground">{[model.email, ...model.links.map((link) => link.label)].filter(Boolean).join(", ")}</p>}
        {reading.tagline && <Sentence sentence={reading.tagline} />}
        {reading.resume.length > 0 && (
          <div className="pt-4">
            <h3 className="text-xl font-semibold">Highlights</h3>
            <List items={reading.resume} />
          </div>
        )}
        {reading.projects.length > 0 && (
          <div className="pt-5">
            <h3 className="text-xl font-semibold">Projects</h3>
            {reading.projects.map((project) => (
              <div key={project.id} className="pt-2">
                <h4 className="font-serif font-semibold">{project.name}</h4>
                {/* The resume prints the first three of each project, as the server does. */}
                <List items={project.sentences.slice(0, 3)} />
              </div>
            ))}
          </div>
        )}
        {model.experience.length > 0 && (
          <div className="pt-5">
            <h3 className="text-xl font-semibold">Experience</h3>
            {model.experience.map((role, index) => (
              <div key={index} className="pt-2">
                <h4 className="font-serif font-semibold">
                  {role.title}, {role.company}
                </h4>
                {role.dates && <p className="font-sans text-sm text-muted-foreground">{role.dates}</p>}
                {role.bullets.map((bullet) => {
                  const fact = facts.find((item) => item.text.replace(/\s+/g, " ").trim() === bullet)
                  return fact ? <PlainFact key={fact.id} {...fact} /> : <p key={bullet}>{bullet}</p>
                })}
              </div>
            ))}
          </div>
        )}
        {model.skills.length > 0 && (
          <div className="pt-5">
            <h3 className="text-xl font-semibold">Skills</h3>
            <p className="pt-1">{model.skills.join(", ")}</p>
          </div>
        )}
        {model.education.length > 0 && (
          <div className="pt-5">
            <h3 className="text-xl font-semibold">Education</h3>
            {model.education.map((item, index) => (
              <p key={index} className="pt-1">
                {[item.degree, item.institution].filter(Boolean).join(", ")} {item.dates && <span className="font-sans text-sm text-muted-foreground">{item.dates}</span>}
              </p>
            ))}
          </div>
        )}
      </Sheet>
      <section aria-labelledby="printed" className="flex flex-col gap-3">
        <h2 id="printed" className="text-xl">
          How it prints
        </h2>
        <ResumePreview html={application.outputs.resumeHtml} model={model} />
      </section>
    </>
  )
}

export function NoteSheet({ reading, waiting }: { reading: Reading; waiting: boolean }) {
  const { desk, vault } = useDeskView()
  const { noteText, noteWordCount } = desk.application.outputs
  if (reading.note.length === 0) {
    return <p className="max-w-2xl text-lg">There is no note. None of your facts could be tied to this job in a sentence. A greeting with nothing after it would not help you.</p>
  }
  const company = desk.application.company
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <CopyButton text={noteText} label="Copy the note" main disabled={waiting || noteText === ""} />
        <p className="text-muted-foreground">{noteWordCount} words</p>
      </div>
      <Sheet>
        <p className="pb-2">{company ? `Hi ${company} team,` : "Hello,"}</p>
        <List items={reading.note} />
        <p className="pt-3">
          Best,
          <br />
          {vault.person.name}
        </p>
      </Sheet>
      <CompanyField company={company ?? ""} />
    </>
  )
}

function CompanyField({ company }: { company: string }) {
  const { desk } = useDeskView()
  const [text, setText] = useState(company)
  useEffect(() => setText(company), [company])
  function save(event: FormEvent) {
    event.preventDefault()
    if (text.trim() !== company && !desk.busy) void desk.patch({ company: text.trim() })
  }
  return (
    <More className="max-w-md" summary={company ? "Change the company name" : "Add the company name to the greeting"}>
      <form onSubmit={save} className="flex gap-2 pb-2">
        <Input aria-label="Company" value={text} maxLength={200} onChange={(event) => setText(event.target.value)} autoComplete="off" />
        <Button type="submit" variant="outline" disabled={text.trim() === company}>
          {desk.busy === "patch" ? "Saving…" : "Save"}
        </Button>
      </form>
    </More>
  )
}
