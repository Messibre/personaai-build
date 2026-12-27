import { CircleDashed } from "lucide-react"
import type { ReactNode } from "react"
import { StateLabel } from "@/components/site/support"
import { cn } from "@/lib/utils"
import styles from "./follow-fact.module.css"
import { FACTS, FOLLOWED, POSTING } from "./sample"

function Stop({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <li className={cn(styles.stop, "grid gap-x-12 gap-y-4 pb-12 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:pb-16")}>
      <div className="flex flex-col gap-2">
        <h3 className="text-xl leading-snug">{title}</h3>
        <p className="text-pretty leading-relaxed text-muted-foreground">{text}</p>
      </div>
      <div className="font-serif text-lg leading-relaxed">{children}</div>
    </li>
  )
}

/** How it works, told by following one fact from the resume to the application. */
export function FollowFact() {
  const fact = FACTS[FOLLOWED.sentence.factId]
  return (
    <section aria-labelledby="how" className="flex flex-col gap-10">
      <h2 id="how" className="max-w-2xl text-3xl leading-tight tracking-tight sm:text-4xl">
        How it works: follow one fact
      </h2>
      <ol className={styles.path}>
        <Stop title="It starts as a line in your resume." text="Bring a resume, your public GitHub repositories, or both. A resume is enough.">
          <p>
            {FOLLOWED.before}
            <mark className="bg-supported-soft text-foreground">{FOLLOWED.found}</mark>
            {FOLLOWED.after}
          </p>
        </Stop>
        <Stop title="You confirm it, or it is not used." text="You see each fact next to the text it came from. Fix it, confirm it or delete it.">
          <p>{fact.text}</p>
          <p className="font-sans text-base font-medium text-supported">Confirmed by Alex</p>
          <p className="pt-4 text-muted-foreground">{FACTS["fact_lf-metric"].text}</p>
          <p className="flex items-center gap-1.5 font-sans text-base font-medium text-caution">
            <CircleDashed aria-hidden className="size-4" />
            Not confirmed, so not used
          </p>
        </Stop>
        <Stop title="You paste a posting." text="The job decides which of your facts come first. It never adds new ones.">
          <p className="italic">{POSTING.matched}</p>
          <p className="font-sans text-base font-medium text-supported">Alex has a fact for this</p>
          <p className="pt-4 italic">{POSTING.missing}</p>
          <p className="font-sans text-base font-medium text-caution">No fact for this. Alex is told.</p>
        </Stop>
        <Stop title="A sentence is written, then checked." text="If the fact does not support the sentence, the sentence is taken out and you see why. If the check cannot run, your own fact is used, word for word.">
          <p>
            <span className="mark-supported">{FOLLOWED.sentence.text}</span>
          </p>
          <StateLabel state={FOLLOWED.sentence.state} className="font-sans text-base" />
        </Stop>
        <Stop title="You decide what leaves your desk." text="Edit the page, the resume and the note, and download them. Nothing is public until you publish a page and confirm it. You can take it down again.">
          <ul className="flex flex-col gap-1">
            <li>
              The page. <span className="text-muted-foreground">Only Alex can see it so far.</span>
            </li>
            <li>
              The resume. <span className="text-muted-foreground">Ready to download.</span>
            </li>
            <li>
              The note. <span className="text-muted-foreground">Ready to copy.</span>
            </li>
          </ul>
        </Stop>
      </ol>
    </section>
  )
}
