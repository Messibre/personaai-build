import type { ReactNode } from "react"
import { PublicFooter } from "@/components/site/public-footer"
import { PublicHeader } from "@/components/site/public-header"

interface PublicPageProps {
  title: string
  intro: ReactNode
  children: ReactNode
}

/** The frame for the plain public pages: text first, no boxes. */
export function PublicPage({ title, intro, children }: PublicPageProps) {
  return (
    <>
      <PublicHeader />
      <main id="main" className="mx-auto flex w-full max-w-5xl flex-col gap-12 px-4 pb-20 pt-8 sm:px-6 md:gap-16 md:pt-14">
        <div className="flex max-w-2xl flex-col gap-4">
          <h1 className="text-4xl leading-tight tracking-tight sm:text-5xl">{title}</h1>
          <div className="text-pretty text-lg leading-relaxed text-muted-foreground">{intro}</div>
        </div>
        {children}
      </main>
      <PublicFooter />
    </>
  )
}

/** A heading with its text beside it on a wide screen, and under it on a phone. */
export function PublicRow({ id, title, level = 2, children }: { id?: string; title: string; level?: 2 | 3; children: ReactNode }) {
  const Heading = level === 2 ? "h2" : "h3"
  return (
    <section id={id} className="grid gap-x-10 gap-y-3 border-t py-7 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Heading className="text-xl leading-snug">{title}</Heading>
      <div className="flex max-w-prose flex-col gap-3 text-pretty leading-relaxed">{children}</div>
    </section>
  )
}

export const textLink = "font-medium text-primary underline decoration-1 underline-offset-4 hover:decoration-2"
