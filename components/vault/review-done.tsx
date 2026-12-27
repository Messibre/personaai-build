import Link from "next/link"
import type { Ref } from "react"
import { Button } from "@/components/ui/button"
import { projectsWithQuestions } from "@/lib/client/questions"
import type { Vault } from "@/lib/schemas/vault"
import { CONFIRMED_BY_YOU_MEANING } from "@/lib/check/wording"
import { confirmedSummary } from "@/lib/vault/usable"
import { plural } from "./plural"

interface ReviewDoneProps {
  ref?: Ref<HTMLHeadingElement>
  vault: Vault
  decided: number
  skipped: number
  onSkipped: () => void
}

/** What the user has now, what they left, and one thing to do next. */
export function ReviewDone({ ref, vault, decided, skipped, onSkipped }: ReviewDoneProps) {
  const ready = confirmedSummary(vault)
  const [project] = projectsWithQuestions(vault)
  const rows = [
    ready.facts > 0 ? plural(ready.facts, "fact") : null,
    ready.projects > 0 ? plural(ready.projects, "project") : null,
    ready.experience > 0 ? plural(ready.experience, "job you had", "jobs you had") : null,
    ready.education > 0 ? plural(ready.education, "school or course", "schools and courses") : null,
    ready.skills > 0 ? plural(ready.skills, "skill") : null,
  ].filter((row) => row !== null)
  const canWrite = ready.facts > 0

  return (
    <div className="flex flex-col gap-7 pt-4">
      <div className="flex flex-col gap-2">
        <h1 ref={ref} tabIndex={-1} className="text-3xl leading-tight outline-none sm:text-4xl">
          {skipped > 0 ? "You are through, except for what you left" : decided > 0 ? "Everything is checked" : "Nothing to check"}
        </h1>
        {!canWrite && <p className="text-lg text-muted-foreground">There is no confirmed fact yet, so nothing can be written for a job.</p>}
      </div>
      {rows.length > 0 && (
        <section aria-labelledby="ready">
          <h2 id="ready" className="pb-2 font-sans text-base font-semibold">
            Ready to use
          </h2>
          <ul className="divide-y border-y font-serif text-xl">
            {rows.map((row) => (
              <li key={row} className="py-2.5">
                {row}
              </li>
            ))}
          </ul>
          <p className="pt-3 text-sm text-muted-foreground">{CONFIRMED_BY_YOU_MEANING}</p>
        </section>
      )}
      {!ready.name && canWrite && <p>Your name is not confirmed yet. It is needed before anything can be sent.</p>}
      {skipped > 0 && (
        <div className="flex flex-col items-start gap-3">
          <p>
            {plural(skipped, "thing")} left for later. {skipped === 1 ? "It is" : "They are"} not used until you decide.
          </p>
          <Button type="button" variant="outline" onClick={onSkipped}>
            Look at {skipped === 1 ? "it" : "them"} now
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        {canWrite ? (
          <Button asChild size="lg">
            <Link href="/jobs/new">Write for a job</Link>
          </Button>
        ) : (
          <Button asChild size="lg">
            <Link href="/vault">Go to my work</Link>
          </Button>
        )}
        {project && (
          <Link href={`/vault/questions?project=${encodeURIComponent(project.id)}`} className="inline-flex min-h-11 items-center text-primary underline underline-offset-4">
            Or say more about {project.name} first
          </Link>
        )}
      </div>
    </div>
  )
}
