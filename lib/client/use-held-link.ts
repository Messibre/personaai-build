"use client"

import { useSyncExternalStore } from "react"
import { heldLink, onHeldLink } from "./link"

/** The new link of this vault, while this tab still knows it. Null after a reload, or once it was checked. */
export function useHeldLink(vaultId: string | undefined): string | null {
  const held = useSyncExternalStore(onHeldLink, heldLink, () => null)
  return held && held.vaultId === vaultId ? held.secret : null
}
