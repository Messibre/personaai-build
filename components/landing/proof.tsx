import type { ReactNode } from "react"
import { cn } from "@/lib/utils"
import styles from "./proof.module.css"
import { FACTS, HERO, POSTING } from "./sample"

function Row({ label, children, className, labelClass }: { label: string; children: ReactNode; className?: string; labelClass?: string }) {
  return (
    <div className={cn("grid gap-x-8 gap-y-0.5 md:grid-cols-[6.5rem_minmax(0,1fr)]", className)}>
      <dt className={cn("text-sm text-muted-foreground md:text-base", labelClass)}>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/** The first thing people see: one sentence, the fact behind it, and one sentence that had no fact. */
export function Proof() {
  const fact = FACTS[HERO.sentence.factId]
  return (
    <figure aria-label="Sample: one line from a job posting, the sentence written for it, the fact behind it, and a sentence that was taken out" className={cn(styles.sheet, "border-y bg-card")}>
      <div className="col-start-2 px-4 pb-4 pt-4 sm:px-6 md:pb-6 md:pt-9">
        <dl className="flex flex-col gap-3 md:gap-7">
          <Row label="The job asks" labelClass="md:pt-0.5">
            <p className="font-serif text-base italic leading-snug md:text-xl">{POSTING.hero}</p>
          </Row>
          <Row label="You send" labelClass="md:pt-5">
            <p className="font-serif text-2xl leading-[1.35] tracking-tight md:text-[2.75rem] md:leading-[1.3]">
              <span className={styles.under}>{HERO.sentence.text}</span>
            </p>
          </Row>
          <Row label="The fact" className="-mt-2.5 md:-mt-7" labelClass="max-md:sr-only md:pt-9">
            <div className={styles.line}>
              <div className={styles.fact}>
                <p className="font-serif text-base leading-snug md:text-xl">{fact.text}</p>
                <p className="text-sm text-muted-foreground md:pt-0.5 md:text-base">
                  {fact.source}. <span className="text-supported">Confirmed by Alex.</span>
                </p>
              </div>
            </div>
          </Row>
          <Row label="Taken out" labelClass="md:pt-1.5">
            <p className="flex flex-wrap items-baseline gap-x-4 font-serif text-lg leading-snug md:text-2xl">
              <del className={cn(styles.strike, "text-muted-foreground")}>{HERO.removed.text}</del>
              <span className={cn(styles.reason, "font-sans text-base font-medium text-destructive")}>{HERO.removed.why}</span>
            </p>
          </Row>
        </dl>
        <figcaption className="pt-3 text-sm text-muted-foreground md:ps-[8.5rem] md:pt-6">Sample. Alex Chen is an invented person, and the job is invented too.</figcaption>
      </div>
    </figure>
  )
}
