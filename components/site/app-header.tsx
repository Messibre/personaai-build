"use client"

import { BookOpenText, BriefcaseBusiness, Globe, Settings } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { ThemeToggle } from "@/components/theme-toggle"
import { cn } from "@/lib/utils"
import { Wordmark } from "./wordmark"

const PLACES = [
  { href: "/vault", label: "My work", icon: BookOpenText },
  { href: "/jobs", label: "Jobs", icon: BriefcaseBusiness },
  { href: "/pages", label: "My pages", icon: Globe },
  { href: "/settings", label: "Settings", icon: Settings },
] as const

/** One header for every private page. On a phone the four places sit at the bottom, near the thumb. */
export function AppHeader() {
  const pathname = usePathname()
  return (
    <header className="border-b print:hidden">
      <div className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-2 sm:px-6">
        <Wordmark />
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)] md:static md:border-0 md:bg-transparent md:p-0"
        >
          <ul className="grid grid-cols-4 md:flex md:gap-1">
            {PLACES.map(({ href, label, icon: Icon }) => {
              const current = pathname === href || pathname.startsWith(`${href}/`)
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "flex min-h-14 flex-col items-center justify-center gap-0.5 border-t-2 text-xs md:min-h-11 md:border-b-2 md:border-t-0 md:px-3 md:text-base",
                      current ? "border-primary font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Icon aria-hidden className="size-5 md:hidden" />
                    {label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
        <div className="ms-auto">
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}
