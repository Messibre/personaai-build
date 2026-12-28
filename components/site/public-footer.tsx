import Link from "next/link"

const LINKS = [
  { href: "/job-match", label: "Quick fit check" },
  { href: "/help", label: "Help" },
  { href: "/privacy", label: "Privacy" },
  { href: "/report", label: "Report a page" },
] as const

export function PublicFooter() {
  return (
    <footer className="border-t">
      <nav aria-label="More" className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        <ul className="flex flex-wrap gap-x-6 text-muted-foreground">
          {LINKS.map(({ href, label }) => (
            <li key={href}>
              <Link href={href} className="inline-flex min-h-11 items-center underline-offset-4 hover:text-foreground hover:underline">
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  )
}
