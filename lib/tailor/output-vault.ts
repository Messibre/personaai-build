import type { ContentSelection } from "@/lib/schemas/tailoring-preferences"
import type { Vault } from "@/lib/schemas/vault"
import { selectedVault } from "./selected-vault"
import { usableVault } from "./wire"

/** The only vault that prompts, checks and outputs may see: what the user chose, and only what they confirmed. */
export function outputVault(vault: Vault, selection: ContentSelection): Vault {
  return usableVault(selectedVault(vault, selection))
}
