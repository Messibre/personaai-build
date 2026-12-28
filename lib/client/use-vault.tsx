"use client"

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react"
import { useForgetWithOtherTabs } from "./typed-text"
import { VaultSession, type VaultState } from "./vault-session"

const VaultContext = createContext<VaultSession | null>(null)

/** One open vault for all private pages, so moving between them does not load it again. */
export function VaultProvider({ children }: { children: ReactNode }) {
  const [session] = useState(() => new VaultSession())
  useForgetWithOtherTabs()
  useEffect(() => {
    void session.load()
  }, [session])

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      const state = session.snapshot()
      if (state.status === "open" && (state.saving || state.failure)) event.preventDefault()
    }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [session])

  return <VaultContext value={session}>{children}</VaultContext>
}

export function useVault(): { state: VaultState; session: VaultSession } {
  const session = useContext(VaultContext)
  if (!session) throw new Error("useVault needs a VaultProvider above it.")
  return { session, state: useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot) }
}
