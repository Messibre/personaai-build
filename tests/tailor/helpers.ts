import { MockClient } from "@/lib/llm/mock"
import { rewriteForJob } from "@/lib/rewrite/rewrite"
import { draftTexts } from "@/lib/applications/draft-texts"
import type { Draft } from "@/lib/schemas/draft"
import type { Removed } from "@/lib/schemas/tailor"
import type { Vault } from "@/lib/schemas/vault"
import type { CheckedDraft, TailorDeps } from "@/lib/tailor/ports"
import { draftFollowingLeads, leadFollowingClient, uxJob, uxPicks } from "../rewrite/helpers"

export { loadAlexVault, loadResumeOnlyVault, uxJob, uxPicks } from "../outputs/helpers"

export const POSTING = `${"We are hiring a UX Engineer to build accessible, motion-aware interfaces with React and design systems. ".repeat(3)}`.trim()

export function unconfirmed(vault: Vault): Vault {
  return {
    ...vault,
    projects: vault.projects.map((project) => ({
      ...project,
      facts: project.facts.map((fact) => ({ ...fact, confirmed: false })),
    })),
  }
}

/** An answer of the fact checker where the AI check passed for everything that is left. */
export function checkedByAI(clean: Draft, removed: Removed[] = []): CheckedDraft {
  return { clean, removed, states: Object.fromEntries(draftTexts(clean).map((item) => [item.path, "ai" as const])) }
}

export function passThroughCheck(draft: Draft) {
  return Promise.resolve(checkedByAI(draft))
}

export function makeDeps(overrides: Partial<TailorDeps> = {}): TailorDeps {
  return {
    llm: leadFollowingClient(),
    analyzeJob: async () => ({ ok: true, data: uxJob }),
    detectGaps: () => [],
    pickProjects: (_job, vault) =>
      uxPicks.filter((pick) => vault.projects.some((project) => project.id === pick.projectId)),
    checkDraft: passThroughCheck,
    rewriteForJob,
    now: () => new Date("2026-01-01T00:00:00Z"),
    ...overrides,
  }
}

export { draftFollowingLeads, MockClient }
