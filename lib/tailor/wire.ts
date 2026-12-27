import { checkDraft as checkDraftWithoutStates } from "@/lib/check/check-draft"
import { draftTexts, rebuildDraft, type CheckedText } from "@/lib/applications/draft-texts"
import { analyzeJob } from "@/lib/job/analyze"
import { detectGaps } from "@/lib/job/gaps"
import { pickProjects } from "@/lib/job/pick"
import { getLLMClient } from "@/lib/llm"
import { rewriteForJob } from "@/lib/rewrite/rewrite"
import type { Vault } from "@/lib/schemas/vault"
import { getConfirmedFacts } from "@/lib/vault/ops"
import type { TailorDeps } from "./ports"

// lead: swap after merging hardening/truth -> export { usableVault } from "@/lib/vault/usable"
export function usableVault(vault: Vault): Vault {
  const confirmed = <T extends { confirmed?: boolean }>(items: T[]) => items.filter((item) => item.confirmed === true)
  return {
    ...vault,
    projects: vault.projects.map((project) => ({
      id: project.id,
      name: project.name,
      ...(project.url ? { url: project.url } : {}),
      ...(project.detailsConfirmed ? { primaryLanguage: project.primaryLanguage, stats: project.stats, detailsConfirmed: true } : {}),
      techs: project.detailsConfirmed ? project.techs : [],
      facts: confirmed(project.facts),
    })),
    experience: confirmed(vault.experience).map((item) => ({ ...item, facts: confirmed(item.facts) })),
    education: confirmed(vault.education),
    skills: confirmed(vault.skills),
  }
}

/**
 * lead: swap after merging hardening/truth -> use checkDraft from "@/lib/check/check-draft" directly.
 * Until then nothing counts as checked by AI: text that is not word for word a confirmed fact is
 * replaced by its fact, or marked "not_checked" when the user typed it.
 */
const checkDraft: TailorDeps["checkDraft"] = async (draft, vault, llm, options = {}) => {
  const { clean, removed } = await checkDraftWithoutStates(draft, vault, llm, { jobTitle: options.jobTitle })
  const facts = new Map(getConfirmedFacts(vault).map((fact) => [fact.id, fact.text]))
  const texts = draftTexts(clean).flatMap((item): CheckedText[] => {
    if (item.factIds.some((id) => facts.get(id) === item.text)) return [{ ...item, state: "exact" }]
    if (options.onUnavailable !== "use_exact_fact") return [{ ...item, state: "not_checked" }]
    const id = item.factIds.find((factId) => facts.has(factId))
    return id ? [{ ...item, text: facts.get(id) ?? "", factIds: [id], state: "exact" }] : []
  })
  const { draft: settled, states } = rebuildDraft(texts)
  return { clean: settled, removed, states }
}

/** The one place that connects the pipeline to real implementations. */
export function getTailorDeps(): TailorDeps {
  return {
    llm: getLLMClient(),
    analyzeJob,
    detectGaps,
    pickProjects,
    checkDraft,
    rewriteForJob,
    now: () => new Date(),
  }
}
