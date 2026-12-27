import type { ApplicationRecord } from "@/lib/schemas/application"
import type { Vault } from "@/lib/schemas/vault"
import { blockedReason, textStandings } from "./check-stamp"
import { renderApplication } from "./render"
import type { ApplicationView, UnconfirmedCounts } from "./requests"

/** What the browser gets: no vault id, and outputs made from the vault as it is now. */
export function toApplicationView(record: ApplicationRecord, vault: Vault, now: Date = new Date()): ApplicationView {
  const { vaultId: _vaultId, ...visible } = record
  return {
    ...visible,
    outputs: renderApplication(record, vault),
    blocked: blockedReason(record, vault, now),
    leftOut: textStandings(record, vault).filter((item) => item.standing === "unbacked").map((item) => item.path),
  }
}

/** Counts what an import added and nobody has looked at yet. None of it is used until it is confirmed. */
export function countUnconfirmed(vault: Vault): UnconfirmedCounts {
  const open = (items: ReadonlyArray<{ confirmed?: boolean }>) => items.filter((item) => item.confirmed !== true).length
  return {
    name: vault.person.nameConfirmed === false ? 1 : 0,
    facts: open([...vault.projects, ...vault.experience].flatMap((item) => item.facts)),
    experience: open(vault.experience),
    education: open(vault.education),
    skills: open(vault.skills),
    projectDetails: vault.projects.filter((item) => (item.techs.length > 0 || item.primaryLanguage) && item.detailsConfirmed !== true).length,
  }
}
