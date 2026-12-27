import Link from "next/link"
import { PublicHeader } from "@/components/site/public-header"
import { Button } from "@/components/ui/button"

export default function NotFound() {
  return (
    <>
      <PublicHeader />
      <main id="main" className="mx-auto flex max-w-2xl flex-col items-start gap-4 px-4 py-16 sm:px-6">
        <h1 className="text-3xl">This page does not exist</h1>
        <p className="text-muted-foreground">The address may be wrong, or the page was moved. Your saved work is not affected.</p>
        <Button asChild>
          <Link href="/">Go to the start page</Link>
        </Button>
      </main>
    </>
  )
}
