import Link from "next/link"
import { plural } from "@/components/vault/plural"
import { Button } from "@/components/ui/button"
import type { Vault } from "@/lib/schemas/vault"
import { confirmedSummary } from "@/lib/vault/usable"

export type Way = "resume" | "github" | "hand"

const WAYS: { way: Way; title: string; text: string }[] = [
  { way: "resume", title: "A resume", text: "A PDF, or the text of it. This is enough on its own. Google Gemini reads it and lists what it says." },
  { way: "github", title: "A GitHub username", text: "We read public repositories: description, languages, topics and README. You do not sign in, and private ones stay private." },
  { way: "hand", title: "Neither. I will type it", text: "Your name and one project or job. A few minutes, and you can add more later." },
]

export function Choose({ vault, onChoose }: { vault: Vault | null; onChoose: (way: Way) => void }) {
  return (
    <div className="flex flex-col gap-8">
      {vault && <AlreadyOpen vault={vault} />}
      <ul className="divide-y border-y">
        {WAYS.map(({ way, title, text }) => (
          <li key={way}>
            <button type="button" onClick={() => onChoose(way)} className="group flex w-full flex-col gap-1 py-5 text-start">
              <span className="font-serif text-2xl text-primary underline decoration-1 underline-offset-4 group-hover:decoration-2">{title}</span>
              <span className="text-pretty text-muted-foreground">{text}</span>
            </button>
          </li>
        ))}
      </ul>
      {!vault && (
        <p className="text-muted-foreground">
          Did you start before?{" "}
          <Link href="/open" className="inline-flex min-h-11 items-center text-primary underline underline-offset-4">
            Open your private link
          </Link>
        </p>
      )}
    </div>
  )
}

function AlreadyOpen({ vault }: { vault: Vault }) {
  const { name, facts } = confirmedSummary(vault)
  return (
    <section aria-label="Work that is already open" className="flex flex-col items-start gap-4">
      <p className="text-lg">
        Work is already open on this device: <span className="font-serif font-medium">{name ? vault.person.name : "no name yet"}</span>, {plural(facts, "confirmed fact")}. What you add below goes to the same place.
      </p>
      <Button asChild>
        <Link href="/vault">Continue with it</Link>
      </Button>
    </section>
  )
}
