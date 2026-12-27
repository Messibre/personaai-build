import { stampDraft } from "@/lib/applications/check-stamp"
import { draftTexts } from "@/lib/applications/draft-texts"
import type { ApplicationRecord } from "@/lib/schemas/application"
import type { Draft } from "@/lib/schemas/draft"
import type { SentenceState } from "@/lib/schemas/tailor"
import type { Vault } from "@/lib/schemas/vault"
import { outputVault } from "@/lib/tailor/output-vault"
import { confirmDetails, selectEverything } from "../helpers/e2e"
import { CANVAS_FLOW, loadAlexVault, uxJob } from "../rewrite/helpers"

export const NOW = new Date("2026-06-01T10:00:00.000Z")
export const BUILT = "GPU-accelerated infinite canvas and diagramming engine built with WebGL and React"

export function sampleVault(): Vault {
  return confirmDetails(loadAlexVault())
}

/** One sentence in every section. The note rests on a fact of the job at LoomFlow. */
export function sampleDraft(): Draft {
  return {
    tagline: "UX Engineer building canvas tools",
    about: [{ text: "I built a canvas editor handling 50k+ vector nodes at 60 FPS.", factIds: ["fact_dos-metric"] }],
    projects: [
      {
        projectId: CANVAS_FLOW,
        sentences: [
          { text: BUILT, factIds: ["fact_cf-built"] },
          { text: "Rendering 10,000+ DOM nodes as SVG had become a bottleneck", factIds: ["fact_cf-hard"] },
        ],
      },
    ],
    resumeBullets: [{ text: "Mentored 8 senior engineers", factIds: ["fact_dos-mentor"] }],
    note: [{ text: "At LoomFlow I reduced Time to Interactive from 4.2s to 1.1s.", factIds: ["fact_lf-outcome"] }],
  }
}

/** A saved job that passed its check at NOW. */
export function sampleRecord(vault: Vault = sampleVault(), changes: Partial<ApplicationRecord> = {}, state: SentenceState = "ai"): ApplicationRecord {
  const draft = changes.draft ?? sampleDraft()
  const selection = changes.selection ?? selectEverything(vault)
  return {
    version: 1,
    id: "11111111-1111-4111-8111-111111111111",
    vaultId: vault.id,
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    company: "Northwind Studio",
    postingText: "We need a UX engineer.",
    postingHash: "a".repeat(64),
    job: uxJob,
    gaps: [],
    picks: [{ projectId: CANVAS_FLOW, matchedRequirementIds: [], score: 1 }],
    selection,
    template: "minimal-clean",
    colorScheme: "ocean",
    draft,
    removed: [],
    check: stampDraft({
      draft,
      states: Object.fromEntries(draftTexts(draft).map((item) => [item.path, state])),
      vault: outputVault(vault, selection),
      vaultVersion: 1,
      now: NOW,
    }),
    ...changes,
  }
}
