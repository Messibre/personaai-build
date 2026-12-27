import type { ReactNode } from "react"
import { cn } from "@/lib/utils"
import { AppHeader } from "./app-header"

interface AppPageProps {
  title: string
  /** One or two plain sentences under the title. */
  intro?: ReactNode
  /** The one main action, beside the title on a wide screen. */
  action?: ReactNode
  /** Reading and typing screens are narrow. Results are wide. */
  wide?: boolean
  children: ReactNode
}

export function AppPage({ title, intro, action, wide = false, children }: AppPageProps) {
  return (
    <>
      <AppHeader />
      <main id="main" className={cn("mx-auto flex w-full flex-col gap-8 px-4 pb-32 pt-8 sm:px-6 md:pb-20 md:pt-12", wide ? "max-w-5xl" : "max-w-2xl")}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex max-w-xl flex-col gap-2">
            <h1 className="text-3xl leading-tight sm:text-4xl">{title}</h1>
            {intro && <p className="text-pretty text-muted-foreground">{intro}</p>}
          </div>
          {action}
        </div>
        {children}
      </main>
    </>
  )
}
