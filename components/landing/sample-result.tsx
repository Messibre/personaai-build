import type { ReactNode } from "react"
import { StateLabel } from "@/components/site/support"
import { cn } from "@/lib/utils"
import { FACTS, POSTING, RESULT, type SampleSentence } from "./sample"
import styles from "./sample-result.module.css"

/** The sentence with a small hook after it. The hook stays on the line of the last word. */
function Marked({ text }: { text: string }) {
  const cut = text.lastIndexOf(" ") + 1
  return (
    <span className="mark-supported">
      {text.slice(0, cut)}
      <span className="whitespace-nowrap">
        {text.slice(cut)}
        <svg aria-hidden viewBox="0 0 16 16" fill="none" className="ms-2 inline size-4 align-[-0.15em]">
          <path d="M3 2v7a3 3 0 0 0 3 3h7" stroke="var(--supported)" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </span>
    </span>
  )
}

function Sentence({ sentence, group, open = false }: { sentence: SampleSentence; group: "page" | "resume" | "note"; open?: boolean }) {
  const fact = FACTS[sentence.factId]
  return (
    <details name={`fact-${group}`} open={open} className={styles.sentence}>
      <summary className="-mx-2 min-h-11 rounded-sm px-2 py-2 leading-relaxed">
        <Marked text={sentence.text} />
      </summary>
      <div className={cn(styles.fact, "max-lg:thread max-lg:pb-3 font-sans")}>
        <p className="font-serif text-base leading-relaxed">{fact.text}</p>
        <p className="text-sm text-muted-foreground">{fact.source}</p>
        <StateLabel state={sentence.state} />
      </div>
    </details>
  )
}

function Sheet({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <div className="flex flex-col gap-2 lg:w-[38rem]">
      <h3 className="font-sans text-base font-semibold">{title}</h3>
      <div className={cn(styles.sheet, "rounded-sm border bg-card px-5 py-5 font-serif sm:px-8 sm:py-7", className)}>{children}</div>
    </div>
  )
}

export function SampleResult() {
  const [firstProject, ...otherProjects] = RESULT.page
  return (
    <section aria-labelledby="sample" className="flex flex-col gap-10">
      <div className="flex max-w-2xl flex-col gap-3">
        <h2 id="sample" className="text-3xl leading-tight tracking-tight sm:text-4xl">
          What Alex gets for one posting
        </h2>
        <p className="text-pretty text-lg leading-relaxed text-muted-foreground">
          The posting is “{POSTING.title}”. These are parts of the page, the resume and the note. Choose any sentence to see its fact.
        </p>
      </div>

      <div className="flex flex-col gap-9">
        <Sheet title="The page">
          <p className="pb-4 text-4xl font-medium tracking-tight">Alex Chen</p>
          <h4 className="text-xl font-semibold">{firstProject.name}</h4>
          {firstProject.sentences.map((sentence, index) => (
            <Sentence key={sentence.text} group="page" sentence={sentence} open={index === 0} />
          ))}
          {otherProjects.map((project) => (
            <div key={project.projectId} className="pt-4">
              <h4 className="text-xl font-semibold">{project.name}</h4>
              {project.sentences.map((sentence) => (
                <Sentence key={sentence.text} group="page" sentence={sentence} />
              ))}
            </div>
          ))}
        </Sheet>

        <Sheet title="The resume" className="lg:ms-10">
          {RESULT.resume.map(({ job, sentences }, index) => (
            <div key={job} className="not-first:pt-3">
              <h4 className="font-semibold">{job}</h4>
              <ul>
                {sentences.map((sentence, place) => (
                  <li key={sentence.text}>
                    <Sentence group="resume" sentence={sentence} open={index + place === 0} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </Sheet>

        <Sheet title="The note">
          <p className="pb-2">Hello,</p>
          {RESULT.note.map((sentence, index) => (
            <Sentence key={sentence.text} group="note" sentence={sentence} open={index === 1} />
          ))}
          <p className="pt-3">
            Best,
            <br />
            Alex Chen
          </p>
        </Sheet>
      </div>

      <div className="grid gap-10 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-3">
          <h3 className="text-xl">What was taken out</h3>
          <ul className="flex flex-col gap-4">
            {RESULT.removed.map((item) => (
              <li key={item.text}>
                <del className="mark-removed font-serif text-lg text-muted-foreground">{item.text}</del>
                <p className="font-medium text-destructive">{item.why}</p>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-3">
          <h3 className="text-xl">What the job asks for and Alex’s facts do not show</h3>
          <p className="font-serif text-lg">{RESULT.gaps.join(", ")}.</p>
          <p className="text-pretty text-muted-foreground">You are told. Nothing is written about them. If you have done the work, add the fact.</p>
        </div>
      </div>
    </section>
  )
}
