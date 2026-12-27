import type { JobAnalysis, RequirementCheck, SelectedProject, EvidenceItem } from "../types"

export interface LedgerEvidence {
  id: string
  projectId: string
  source: EvidenceItem["source"]
  skillIds: string[]
  snippet: string
  url?: string
}

export interface LedgerRequirement {
  id: string
  skillId: string
  label: string
  tier: "must" | "nice"
  quote: string
}

export interface EvidenceLedger {
  roleTitle: string
  values: string[]
  evidence: LedgerEvidence[]
  requirements: LedgerRequirement[]
  checks: RequirementCheck[]
  selectedProjects: SelectedProject[]
}

export function createLedger(
  analysis: JobAnalysis,
  checks: RequirementCheck[],
  selectedProjects: SelectedProject[],
  items: EvidenceItem[],
): EvidenceLedger {
  const requirements = [...analysis.mustHaveRequirements, ...analysis.niceToHaveRequirements].map((requirement, index) => ({
    id: `R${index + 1}`,
    skillId: requirement.skillId,
    label: requirement.label,
    tier: requirement.tier,
    quote: requirement.quote,
  }))
  const evidence = items.slice(0, 500).map((item, index) => ({
    id: `E${index + 1}`,
    projectId: item.projectId,
    source: item.source,
    skillIds: [item.skill],
    snippet: item.snippet.slice(0, 300),
  }))
  return {
    roleTitle: analysis.roleTitle,
    values: analysis.values,
    evidence,
    requirements,
    checks,
    selectedProjects,
  }
}
