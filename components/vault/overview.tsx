import { Check, CircleDashed } from "lucide-react"
import Link from "next/link"
import type { ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { projectsWithQuestions } from "@/lib/client/questions"
import type { Vault } from "@/lib/schemas/vault"
import { countFacts } from "@/lib/ingest/summary"
import { confirmedSummary, nameNeedsConfirm } from "@/lib/vault/usable"
import type { AddKind } from "./add-form"
import { plural } from "./plural"

interface OverviewProps {
  vault: Vault
  linkUnsaved: boolean
  oldLink: boolean
  onOpen: (id: string) => void
  onAdd: (kind: AddKind) => void
}

const inlineLink = "inline-flex min-h-11 items-center text-primary underline underline-offset-4"

/** One look: what is ready, what is left, and an index of everything. Nothing is edited here. */
export function Overview({ vault, linkUnsaved, oldLink, onOpen, onAdd }: OverviewProps) {
  const { facts, toReview } = confirmedSummary(vault)
  const [project] = projectsWithQuestions(vault)
  const empty = vault.projects.length + vault.experience.length + vault.education.length + vault.skills.length === 0

  if (empty) {
    return (
      <>
        <Title>My work</Title>
        <p className="max-w-xl text-lg">Nothing is here yet. Bring a resume or your GitHub repositories, or type your first project by hand.</p>
        <Button asChild className="self-start">
          <Link href="/start">Add your work</Link>
        </Button>
      </>
    )
  }

  const schools = vault.education.filter((item) => !item.confirmed).length
  const skills = vault.skills.filter((item) => !item.confirmed).length
  return (
    <>
      <div className="flex flex-col gap-4">
        <Title>My work</Title>
        <p className="text-pretty font-serif text-xl leading-snug">
          {facts === 0 ? "No confirmed facts yet." : `${plural(facts, "confirmed fact")}, ready to use.`} {toReview > 0 && <span className="inline-block">{plural(toReview, "thing")} still to check.</span>}
        </p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <Button asChild>{toReview > 0 ? <Link href="/vault/review">Check {toReview === 1 ? "it" : "them"} now</Link> : <Link href="/jobs/new">Write for a job</Link>}</Button>
          {toReview === 0 && project && (
            <Link href={`/vault/questions?project=${encodeURIComponent(project.id)}`} className={inlineLink}>
              Say more about {project.name}
            </Link>
          )}
        </div>
      </div>

      {(linkUnsaved || oldLink) && (
        <p className="border-s-2 border-caution ps-4">
          {oldLink ? "Your private link is an old one, and it may still be in a browser history." : "You have not checked that you saved your private link. It is the only way back in."}{" "}
          <Link href="/settings#link" className={inlineLink}>
            {oldLink ? "Make a new link" : "Do it now"}
          </Link>
        </p>
      )}

      <Index title="Projects" add="Add a project" onAdd={() => onAdd("project")}>
        {vault.projects.map((item) => {
          const count = countFacts(item.facts)
          return <Row key={item.id} id={item.id} name={item.name} total={count.total} open={count.unconfirmed} details={!item.detailsConfirmed && Boolean(item.techs.length || item.primaryLanguage || item.stats)} onOpen={onOpen} />
        })}
      </Index>
      <Index title="Where you worked" add="Add a job" onAdd={() => onAdd("job")}>
        {vault.experience.map((item) => {
          const count = countFacts(item.facts)
          return <Row key={item.id} id={item.id} name={item.company} note={item.title} total={count.total} open={count.unconfirmed} details={!item.confirmed} onOpen={onOpen} />
        })}
      </Index>
      <Index title="More about you">
        <Row id="education" name="Education" total={vault.education.length} open={schools} unit="entry" onOpen={vault.education.length > 0 ? onOpen : () => onAdd("school")} />
        <Row id="skills" name="Skills" total={vault.skills.length} open={skills} unit="skill" onOpen={vault.skills.length > 0 ? onOpen : () => onAdd("skill")} />
        <li>
          <Link href={nameNeedsConfirm(vault) ? "/vault/review#name" : "/settings#details"} className={row}>
            <span className="min-w-0 font-serif text-lg">Name and contact</span>
            {nameNeedsConfirm(vault) ? <State ok={false}>to check</State> : <span className="truncate text-sm text-muted-foreground">{vault.person.name}</span>}
          </Link>
        </li>
      </Index>
      <p>
        <Link href="/start" className={inlineLink}>
          Add from a resume or GitHub
        </Link>
      </p>
    </>
  )
}

const row = "flex min-h-13 w-full items-center justify-between gap-4 py-2 text-start hover:bg-muted"

export function Title({ children }: { children: ReactNode }) {
  return (
    <h1 tabIndex={-1} className="text-3xl leading-tight outline-none sm:text-4xl">
      {children}
    </h1>
  )
}

function Index({ title, add, onAdd, children }: { title: string; add?: string; onAdd?: () => void; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <div className="flex min-h-11 items-center justify-between gap-4">
        <h2 className="font-sans text-base font-semibold">{title}</h2>
        {add && (
          <Button type="button" variant="link" className="px-0 font-normal" onClick={onAdd}>
            {add}
          </Button>
        )}
      </div>
      <ul className="divide-y border-y empty:hidden">{children}</ul>
    </section>
  )
}

function State({ ok, children }: { ok: boolean; children: ReactNode }) {
  const Icon = ok ? Check : CircleDashed
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 text-sm font-medium ${ok ? "text-supported" : "text-caution"}`}>
      <Icon aria-hidden className="size-4" />
      {children}
    </span>
  )
}

interface RowProps {
  id: string
  name: string
  note?: string
  total: number
  /** How many are not confirmed. */
  open: number
  /** The title, dates or tools are not confirmed. */
  details?: boolean
  unit?: "entry" | "skill"
  onOpen: (id: string) => void
}

function Row({ id, name, note, total, open, details = false, unit, onOpen }: RowProps) {
  const many = { entry: "entries", skill: "skills" }
  return (
    <li>
      <button type="button" onClick={() => onOpen(id)} className={row}>
        <span className="min-w-0">
          <span className="font-serif text-lg">{name}</span>
          {note && <span className="block truncate text-sm text-muted-foreground">{note}</span>}
        </span>
        {total === 0 && !details ? (
          <span className="shrink-0 text-sm text-muted-foreground">{unit ? "Add" : "no facts yet"}</span>
        ) : open === 0 ? (
          <State ok={!details}>{details ? "details to check" : unit ? plural(total, unit, many[unit]) : plural(total, "fact")}</State>
        ) : (
          <State ok={false}>
            {total - open} of {total} confirmed
          </State>
        )}
      </button>
    </li>
  )
}
