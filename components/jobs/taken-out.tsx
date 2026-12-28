import Link from "next/link"
import { FactLine, SentenceText } from "@/components/site/support"
import { REMOVED_WORDING } from "@/lib/check/wording"
import type { Gap, Removed } from "@/lib/schemas/tailor"
import { More } from "./parts"

const PLACE: Record<Removed["section"], string> = { tagline: "First line", about: "Page", project: "Page", resume: "Resume", note: "Note" }

/** The same sentence can be refused in more than one place. It is one thing to read. */
export function groupRemoved(removed: readonly Removed[]): { gone: Removed[]; replaced: Removed[] } {
  const once = [...new Map(removed.map((item) => [`${item.text}\n${item.replacedWith ?? ""}`, item])).values()]
  return { gone: once.filter((item) => !item.replacedWith), replaced: once.filter((item) => item.replacedWith) }
}

/** The server reports a project that lost all its sentences as one more entry. That is a message, not a sentence somebody wrote. */
const EMPTY_PROJECT = /^(.+): no sentence could be backed by your confirmed facts\.$/

function Reason({ item }: { item: Removed }) {
  return (
    <p className="text-sm text-muted-foreground">
      {PLACE[item.section]}. {REMOVED_WORDING[item.reason]}
      {item.detail && <> Not found in them: “{item.detail}”.</>}
    </p>
  )
}

export function TakenOut({ removed }: { removed: readonly Removed[] }) {
  const { gone, replaced } = groupRemoved(removed)
  return (
    <section aria-labelledby="taken-out" className="flex flex-col gap-3">
      <h2 id="taken-out" className="text-xl">
        What was taken out
      </h2>
      {gone.length === 0 && <p className="text-muted-foreground">{replaced.length === 0 ? "Nothing. Every sentence that was written passed the check." : "Nothing is missing. Some sentences went back to your own words."}</p>}
      {gone.length > 0 && (
        <ul className="divide-y border-y">
          {gone.map((item) => {
            const project = item.section === "project" ? EMPTY_PROJECT.exec(item.text)?.[1] : undefined
            return (
              <li key={item.text} className="py-3">
                {project ? (
                  <p>
                    <span className="font-serif">{project}</span> is not shown, because no sentence about it passed the check.
                  </p>
                ) : (
                  <>
                    <p className="font-serif leading-relaxed">
                      <SentenceText state="removed">{item.text}</SentenceText>
                    </p>
                    <Reason item={item} />
                  </>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {replaced.length > 0 && (
        <More summary={replaced.length === 1 ? "1 sentence went back to your own words" : `${replaced.length} sentences went back to your own words`}>
          <p className="text-muted-foreground">We were not sure the new wording says the same, so your fact is shown as you wrote it.</p>
          <ul className="mt-3 divide-y border-y">
            {replaced.map((item) => (
              <li key={`${item.text}${item.replacedWith}`} className="py-3">
                <p className="font-serif leading-relaxed">
                  <SentenceText state="removed">{item.text}</SentenceText>
                </p>
                <FactLine source="Your own fact, shown instead">{item.replacedWith}</FactLine>
                <Reason item={item} />
              </li>
            ))}
          </ul>
        </More>
      )}
    </section>
  )
}

export function NotShown({ gaps }: { gaps: readonly Gap[] }) {
  if (gaps.length === 0) return null
  const groups = [
    { title: "Required", items: gaps.filter((gap) => gap.level === "must") },
    { title: "Nice to have", items: gaps.filter((gap) => gap.level !== "must") },
  ].filter((group) => group.items.length > 0)
  return (
    <section aria-labelledby="not-shown" className="flex flex-col gap-3">
      <h2 id="not-shown" className="text-xl">
        What the job asks for and you did not show
      </h2>
      <dl className="flex flex-col gap-2">
        {groups.map((group) => (
          <div key={group.title}>
            <dt className="text-sm text-muted-foreground">{group.title}</dt>
            <dd className="font-serif text-lg">{group.items.map((gap) => gap.label).join(", ")}</dd>
          </div>
        ))}
      </dl>
      <p className="text-muted-foreground">
        Nothing is written about these. If you have done the work,{" "}
        <Link href="/vault" className="text-primary underline underline-offset-4">
          add the fact
        </Link>
        .
      </p>
    </section>
  )
}
