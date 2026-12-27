import Link from "next/link"
import { Button } from "@/components/ui/button"
import { ThemeToggle } from "@/components/theme-toggle"
import { Wordmark } from "./wordmark"

export function PublicHeader() {
  return (
    <header className="mx-auto flex w-full max-w-5xl items-center gap-1 px-4 py-2 sm:px-6">
      <Wordmark />
      <nav aria-label="Main" className="ms-auto flex items-center gap-1">
        <Button asChild variant="ghost" className="hidden sm:inline-flex">
          <Link href="/job-match">Quick fit check</Link>
        </Button>
        <Button asChild variant="ghost" className="px-2 sm:px-4">
          <Link href="/vault">My work</Link>
        </Button>
        <ThemeToggle />
      </nav>
    </header>
  )
}
