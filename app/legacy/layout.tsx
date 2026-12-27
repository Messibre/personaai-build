import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { connection } from "next/server"
import { legacyEnabled } from "@/lib/security/deployment"

export const metadata: Metadata = {
  title: "Old portfolio builder | PersonaAI",
  robots: { index: false, follow: false },
}

export default async function LegacyLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Asked for each request, so the switch works without a new build.
  await connection()
  if (!legacyEnabled()) notFound()
  return (
    <>
      <div role="note" className="border-b border-border bg-secondary px-4 py-3 text-center text-sm text-foreground">
        This is the old portfolio builder. The new one starts from your own work:{" "}
        <Link href="/vault" className="font-medium underline underline-offset-4">
          My work
        </Link>{" "}
        and{" "}
        <Link href="/jobs/new" className="font-medium underline underline-offset-4">
          New job
        </Link>
        .
      </div>
      {children}
    </>
  )
}
