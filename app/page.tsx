import Link from "next/link"
import type { ReactNode } from "react"
import { FollowFact } from "@/components/landing/follow-fact"
import { Proof } from "@/components/landing/proof"
import { SampleResult } from "@/components/landing/sample-result"
import { JsonLd } from "@/components/public/json-ld"
import { textLink } from "@/components/public/public-page"
import { PublicFooter } from "@/components/site/public-footer"
import { PublicHeader } from "@/components/site/public-header"
import { Button } from "@/components/ui/button"
import { webApplicationData } from "@/lib/seo/json-ld"
import { publicMetadata } from "@/lib/seo/metadata"

const DESCRIPTION =
  "Save your real work once. Paste a job posting. Get a portfolio page, a resume and a short note for that job, built from facts you confirmed."

export const generateMetadata = () =>
  publicMetadata({ path: "/", title: "PersonaAI: a page, resume and note for each job, from your own facts", description: DESCRIPTION })

const START = "Start with your work"

function PlainList({ items }: { items: readonly { lead: string; text: ReactNode }[] }) {
  return (
    <ul className="flex flex-col">
      {items.map(({ lead, text }) => (
        <li key={lead} className="border-t py-4 text-pretty leading-relaxed">
          <strong className="font-semibold">{lead}</strong> <span className="text-muted-foreground">{text}</span>
        </li>
      ))}
    </ul>
  )
}

export default function Home() {
  return (
    <>
      <PublicHeader />
      <main id="main">
        <JsonLd data={webApplicationData(DESCRIPTION)} />
        <div className="mx-auto flex max-w-5xl flex-col gap-x-12 gap-y-3 px-4 pb-5 pt-2 sm:px-6 md:gap-y-8 md:pb-10 md:pt-8 lg:flex-row lg:items-end lg:justify-between">
          <h1 className="text-[clamp(1.75rem,8.7vw,2.125rem)] leading-[1.1] tracking-tight sm:text-5xl lg:shrink-0 lg:text-[3.5rem]">
            Write to each job. <br />
            Say only what you did.
          </h1>
          <div className="flex max-w-md flex-col gap-3 md:gap-4 lg:max-w-sm">
            <p className="text-pretty leading-snug text-muted-foreground md:text-lg md:leading-relaxed">
              Save your work once. Paste a posting. Get a page, a resume and a note, built from facts you confirmed.
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <Button asChild size="lg" className="px-4 text-base md:px-5">
                <Link href="/start">{START}</Link>
              </Button>
              <Link href="/vault" className={`${textLink} inline-flex min-h-11 items-center`}>
                Open saved work
              </Link>
            </div>
          </div>
        </div>
        <Proof />

        <div className="mx-auto flex max-w-5xl flex-col gap-24 px-4 pb-24 pt-20 sm:px-6 md:gap-32 md:pb-32 md:pt-28">
          <FollowFact />
          <SampleResult />

          <div className="grid gap-x-16 gap-y-16 md:grid-cols-2">
            <section aria-labelledby="limits" className="flex flex-col gap-5">
              <h2 id="limits" className="text-3xl leading-tight tracking-tight">
                What it cannot do
              </h2>
              <PlainList
                items={[
                  { lead: "It does not verify your facts.", text: "“Confirmed by you” means that you said so. Nobody else looked." },
                  { lead: "The check can be wrong.", text: "It can take out a true sentence, and it can miss a small exaggeration. Read everything before you send it." },
                  { lead: "It does not apply for you.", text: "It writes. You send." },
                  { lead: "It is a free beta.", text: "Things can change or stop working. The owner of this site may ask you for an access code." },
                ]}
              />
            </section>
            <section aria-labelledby="data" className="flex flex-col gap-5">
              <h2 id="data" className="text-3xl leading-tight tracking-tight">
                What happens to your data
              </h2>
              <PlainList
                items={[
                  { lead: "You get one private link, not an account.", text: "Anyone who has the link can open your work. If you lose it, we cannot recover it." },
                  { lead: "Your work stays until you delete it.", text: "You can download it or delete it in Settings." },
                  { lead: "Google Gemini writes the drafts.", text: "It gets the posting, your confirmed facts, and your resume text when you import it." },
                  { lead: "No tracking cookies.", text: "Visits are counted on public pages only." },
                ]}
              />
              <p>
                <Link href="/privacy" className={`${textLink} inline-flex min-h-11 items-center`}>
                  Read what is stored, where and for how long
                </Link>
              </p>
            </section>
          </div>

          <section aria-labelledby="begin" className="flex flex-col items-start gap-6">
            <h2 id="begin" className="max-w-2xl text-4xl leading-tight tracking-tight sm:text-5xl">
              Have a resume and a posting? That is enough.
            </h2>
            <Button asChild size="lg" className="px-5">
              <Link href="/start">{START}</Link>
            </Button>
          </section>
        </div>
      </main>
      <PublicFooter />
    </>
  )
}
