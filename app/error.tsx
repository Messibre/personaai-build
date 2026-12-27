"use client"

import { Button } from "@/components/ui/button"

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main id="main" className="mx-auto flex max-w-2xl flex-col items-start gap-4 px-4 py-16 sm:px-6">
      <h1 className="text-3xl">Something went wrong on this page</h1>
      <p className="text-muted-foreground">Your saved work is safe. Please try again. If it happens again, open the page later.</p>
      <Button type="button" onClick={reset}>
        Try again
      </Button>
    </main>
  )
}
