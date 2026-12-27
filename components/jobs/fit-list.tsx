import { FactLine } from "@/components/site/support"
import { listWords, type FitLine } from "@/lib/client/jobs-fit"

function Lines({ lines }: { lines: readonly FitLine[] }) {
  return (
    <ul className="flex flex-col gap-4">
      {lines.map((line) => (
        <li key={line.id}>
          <p className="flex flex-wrap items-baseline gap-x-3">
            <span className="font-serif text-lg leading-snug">{line.fact ? <span className="mark-supported">{line.label}</span> : line.label}</span>
            {!line.fact && <span className="text-caution">No fact for this</span>}
            {/* A skill with the same name says nothing new, so it needs no line of its own. */}
            {line.fact?.text === line.label && <span className="text-muted-foreground">{line.fact.source}</span>}
          </p>
          {line.fact && line.fact.text !== line.label && <FactLine source={line.fact.source}>{line.fact.text}</FactLine>}
          {line.close.length > 0 && <p className="text-sm text-muted-foreground">You have something close: {listWords(line.close)}</p>}
        </li>
      ))}
    </ul>
  )
}

/** The job's own list, with the user's facts written under it. Required things come first. */
export function FitList({ lines }: { lines: readonly FitLine[] }) {
  const groups = [
    { title: "The job requires", lines: lines.filter((line) => line.required) },
    { title: "Nice to have", lines: lines.filter((line) => !line.required) },
  ].filter((group) => group.lines.length > 0)
  if (groups.length === 0) return <p className="text-muted-foreground">We found no clear list of requirements in this posting. Choose what to show yourself.</p>
  return (
    <div className="flex flex-col gap-8">
      {groups.map((group) => (
        <section key={group.title} className="flex flex-col gap-4">
          <h3 className="flex flex-wrap items-baseline justify-between gap-x-4 border-b pb-2 font-sans font-semibold">
            {group.title}
            <span className="font-normal text-muted-foreground">
              {group.lines.filter((line) => line.fact).length} of {group.lines.length} in your facts
            </span>
          </h3>
          <Lines lines={group.lines} />
        </section>
      ))}
    </div>
  )
}
