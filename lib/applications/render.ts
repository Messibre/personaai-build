import { buildNote, countWords } from "@/lib/outputs/note"
import { buildResumeHtml, buildResumeModel, buildResumePlainText } from "@/lib/outputs/resume"
import { buildTemplateData } from "@/lib/rewrite/to-template"
import type { ApplicationRecord } from "@/lib/schemas/application"
import type { Vault } from "@/lib/schemas/vault"
import { outputVault } from "@/lib/tailor/output-vault"
import { buildPortfolioHtml } from "@/lib/templates"
import type { TemplateData } from "@/lib/templates/shared/types"
import type { PortfolioConfig } from "@/lib/types"
import { textStandings } from "./check-stamp"
import { draftFromTexts } from "./draft-texts"
import type { ApplicationOutputs } from "./requests"

const SECTIONS: PortfolioConfig["sections"] = ["about", "skills", "projects", "experience", "education", "github-stats", "contact"]

/** Extra facts about a published page. The preview has none. */
export interface PortfolioExtras {
  buildId?: string
  pageId?: string
  indexable?: boolean
  reportUrl?: string
}

// lead: the templates branch adds this second argument. Then call buildPortfolioHtml directly.
const buildPage: (data: TemplateData, extras?: PortfolioExtras) => string = buildPortfolioHtml

/**
 * What every output starts from: the vault as it is now, and only text whose facts still stand.
 * If the user leaves out a job or deletes a fact, text that rests on it is gone from every output at
 * once, not only after the next check.
 */
function sources(record: ApplicationRecord, vault: Vault) {
  const draft = draftFromTexts(textStandings(record, vault).filter((item) => item.standing !== "unbacked"))
  const shown = new Set(draft.projects.map((project) => project.projectId))
  return {
    vault: outputVault(vault, record.selection),
    draft,
    job: record.job,
    picks: record.picks.filter((pick) => shown.has(pick.projectId)),
  }
}

export function renderPortfolio(record: ApplicationRecord, vault: Vault, extras?: PortfolioExtras): string {
  const config: PortfolioConfig = { template: record.template, colorScheme: record.colorScheme, sections: [...SECTIONS], socialLinks: {} }
  return buildPage(buildTemplateData({ ...sources(record, vault), config }), extras)
}

export function renderApplication(record: ApplicationRecord, vault: Vault): ApplicationOutputs {
  const input = sources(record, vault)
  const resume = buildResumeModel(input)
  const note = buildNote({ ...input, company: record.company }).text
  return {
    portfolioHtml: renderPortfolio(record, vault),
    resumeHtml: buildResumeHtml(resume),
    resumeText: buildResumePlainText(resume),
    noteText: note,
    noteWordCount: countWords(note),
  }
}
