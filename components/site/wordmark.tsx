import Link from "next/link"

export function Wordmark() {
  return (
    <Link href="/" className="inline-flex min-h-11 items-center gap-2 font-serif text-xl font-semibold tracking-tight">
      <svg aria-hidden viewBox="0 0 24 20" fill="none" className="h-5 w-6 shrink-0">
        <path d="M3 4h18" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M5 8v4.5a3 3 0 0 0 3 3h13" stroke="var(--supported)" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      PersonaAI
    </Link>
  )
}
