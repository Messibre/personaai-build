import type { Metadata } from "next"
import { AdminPanel } from "@/components/admin/admin-panel"
import { Wordmark } from "@/components/site/wordmark"
import { ThemeToggle } from "@/components/theme-toggle"

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } }

export default function AdminPage() {
  return (
    <>
      <header className="border-b">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-2 sm:px-6">
          <Wordmark />
          <ThemeToggle />
        </div>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 pb-20 pt-8 sm:px-6 md:pt-12">
        <h1 className="text-3xl leading-tight sm:text-4xl">Admin</h1>
        <AdminPanel />
      </main>
    </>
  )
}
