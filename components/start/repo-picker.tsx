"use client"

import { useState } from "react"
import { Field } from "@/components/vault/field"
import { Button } from "@/components/ui/button"
import { matchingRepos, MAX_IMPORT_REPOS } from "@/lib/client/import"
import type { GitHubRepo } from "@/lib/types"
import { BackButton } from "./back-button"
import { plural } from "@/components/vault/plural"

const FIRST = 12

interface RepoPickerProps {
  repos: GitHubRepo[]
  chosen: string[]
  onChange: (names: string[]) => void
  onAdd: () => void
  onBack: () => void
}

export function RepoPicker({ repos, chosen, onChange, onAdd, onBack }: RepoPickerProps) {
  const [search, setSearch] = useState("")
  const [all, setAll] = useState(false)
  const found = matchingRepos(repos, search)
  const shown = all ? found : found.slice(0, FIRST)
  const full = chosen.length >= MAX_IMPORT_REPOS

  if (repos.length === 0) {
    return (
      <div className="flex flex-col items-start gap-5">
        <p className="text-lg">This account has no public repositories. A resume works too, or you can type your work by hand.</p>
        <BackButton onBack={onBack}>Try another name</BackButton>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-5">
      {repos.length > 6 && <Field label="Search" type="search" value={search} onText={setSearch} autoComplete="off" />}
      <div>
        <p role="status" className="sr-only">
          {search ? plural(found.length, "repository", "repositories") : ""}
        </p>
        {found.length === 0 && <p className="py-4">No repository matches “{search}”.</p>}
        <ul className="divide-y border-y empty:hidden">
          {shown.map((repo) => {
            const on = chosen.includes(repo.name)
            const facts = [repo.fork ? "Fork of someone else’s project" : null, repo.language].filter(Boolean)
            return (
              <li key={repo.name}>
                <label className="flex cursor-pointer gap-3 py-3.5 has-disabled:cursor-default has-disabled:opacity-60">
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={!on && full}
                    onChange={() => onChange(on ? chosen.filter((name) => name !== repo.name) : [...chosen, repo.name])}
                    className="mt-0.5 size-5 shrink-0 accent-primary"
                  />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="font-semibold">{repo.name}</span>
                    {repo.description && <span className="line-clamp-2 font-serif">{repo.description}</span>}
                    {facts.length > 0 && <span className="text-sm text-muted-foreground">{facts.join(". ")}</span>}
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
        {found.length > shown.length && (
          <Button type="button" variant="link" className="px-0 underline" onClick={() => setAll(true)}>
            Show all {found.length}
          </Button>
        )}
      </div>
      {/* Stays in reach above the phone navigation while the list scrolls. */}
      <div className="sticky bottom-[calc(3.6rem+env(safe-area-inset-bottom))] -mx-4 flex flex-col gap-2 border-t bg-background px-4 py-3 sm:mx-0 sm:px-0 md:bottom-0">
        <p role="status" className="text-sm text-muted-foreground">
          {full ? `That is ${MAX_IMPORT_REPOS}, the most for one time.` : chosen.length === 0 ? "Nothing chosen yet." : `${chosen.length} of up to ${MAX_IMPORT_REPOS} chosen.`}
        </p>
        <div className="flex flex-wrap gap-3">
          <Button type="button" disabled={chosen.length === 0} onClick={onAdd}>
            {chosen.length === 0 ? "Read them" : `Read ${plural(chosen.length, "repository", "repositories")}`}
          </Button>
          <BackButton onBack={onBack}>Other account</BackButton>
        </div>
      </div>
    </div>
  )
}
