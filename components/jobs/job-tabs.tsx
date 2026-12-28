"use client"

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react"
import { cn } from "@/lib/utils"

export const TABS = [
  { id: "page", label: "Page" },
  { id: "resume", label: "Resume" },
  { id: "note", label: "Note" },
] as const
export type TabId = (typeof TABS)[number]["id"]

export const tabFromHash = (hash: string): TabId => TABS.find((tab) => `#${tab.id}` === hash)?.id ?? "page"

/** The open tab is in the address, so it survives a reload and can be opened as a link. */
export function useTab(): [TabId, (tab: TabId) => void] {
  const [tab, setTab] = useState<TabId>(() => tabFromHash(typeof window === "undefined" ? "" : window.location.hash))
  useEffect(() => {
    const follow = () => setTab(tabFromHash(window.location.hash))
    window.addEventListener("hashchange", follow)
    return () => window.removeEventListener("hashchange", follow)
  }, [])
  const choose = useCallback((next: TabId) => {
    // Replaced, not added: "back" should leave the job, not walk through its tabs.
    window.history.replaceState(null, "", `#${next}`)
    setTab(next)
  }, [])
  return [tab, choose]
}

export function JobTabs({ tab, onChoose }: { tab: TabId; onChoose: (tab: TabId) => void }) {
  const list = useRef<HTMLDivElement>(null)

  function move(event: KeyboardEvent) {
    const at = TABS.findIndex((item) => item.id === tab)
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1 + TABS.length, Home: 0, End: TABS.length - 1 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    const target = TABS[next % TABS.length]
    onChoose(target.id)
    list.current?.querySelector<HTMLElement>(`#tab-${target.id}`)?.focus()
  }

  function click(event: MouseEvent, id: TabId) {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    onChoose(id)
  }

  return (
    <div ref={list} role="tablist" aria-label="Results" onKeyDown={move} className="flex border-b">
      {TABS.map(({ id, label }) => (
        <a
          key={id}
          id={`tab-${id}`}
          role="tab"
          href={`#${id}`}
          aria-selected={tab === id}
          aria-controls="results"
          tabIndex={tab === id ? 0 : -1}
          onClick={(event) => click(event, id)}
          onKeyDown={(event) => event.key === " " && (event.preventDefault(), onChoose(id))}
          className={cn(
            "-mb-px flex min-h-12 flex-1 items-center justify-center border-b-2 px-5 text-lg sm:flex-none",
            tab === id ? "border-primary font-semibold" : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
        </a>
      ))}
    </div>
  )
}
