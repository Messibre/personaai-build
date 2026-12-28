import { CircleAlert, Info, TriangleAlert } from "lucide-react"
import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

const TONES = {
  info: { box: "bg-muted", icon: Info, colour: "text-muted-foreground" },
  caution: { box: "bg-caution-soft", icon: TriangleAlert, colour: "text-caution" },
  problem: { box: "bg-removed-soft", icon: CircleAlert, colour: "text-destructive" },
} as const

interface NoticeProps {
  tone?: keyof typeof TONES
  title: string
  children?: ReactNode
  /** A button that fixes it, when there is one. */
  action?: ReactNode
  /** Read out at once. Use it for something that just happened, not for text that was on the page from the start. */
  live?: boolean
}

/** Says what happened and what to do next. Used for errors, limits, offline, expired and "AI is down". */
export function Notice({ tone = "info", title, children, action, live = false }: NoticeProps) {
  const { box, icon: Icon, colour } = TONES[tone]
  return (
    <div role={live ? (tone === "problem" ? "alert" : "status") : undefined} className={cn("flex gap-3 rounded-md p-4", box)}>
      <Icon aria-hidden className={cn("mt-0.5 size-5 shrink-0", colour)} />
      <div className="flex min-w-0 flex-col items-start gap-2">
        <p className="font-semibold">{title}</p>
        {children && <div className="text-pretty">{children}</div>}
        {action}
      </div>
    </div>
  )
}
