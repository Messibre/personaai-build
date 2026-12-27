import type { Vault } from "@/lib/schemas/vault"
import { checkVaultLimits } from "@/lib/vault/limits"
import { VaultOpError } from "@/lib/vault/ops"
import type { Change, VaultSession } from "./vault-session"

export type Changed = { ok: true; before: Vault; after: Vault } | { ok: false; message: string }

/**
 * Makes a change on the screen at once and saves it behind. A change that is not allowed is refused with a sentence
 * to show. A failed save is not an error here: SaveStatus shows it and can send it again.
 */
export function applyChange(session: VaultSession, change: Change): Changed {
  const state = session.snapshot()
  if (state.status !== "open") return { ok: false, message: "Your work is not open in this tab any more. Open your private link again." }
  const before = state.vault
  let after: Vault
  try {
    after = change(before)
  } catch (error) {
    if (error instanceof VaultOpError) return { ok: false, message: error.message }
    throw error
  }
  const tooMuch = checkVaultLimits(after, before)
  if (tooMuch) return { ok: false, message: tooMuch }
  session.change(() => after).catch(() => undefined)
  return { ok: true, before, after }
}
