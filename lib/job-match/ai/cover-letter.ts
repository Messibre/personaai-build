import type { FitReport } from "../report/store"

export interface CoverLetterOptions {
  tone: "concise" | "warm" | "formal"
  length: "short" | "standard"
  featuredProjectId?: string
  addressGaps: boolean
}

export function deterministicCoverLetter(report: FitReport, options: CoverLetterOptions): { text: string; placeholders: string[]; wordCount: number } {
  const project = report.projects.find((item) => item.id === options.featuredProjectId) || report.projects[0]
  const projectLine = project ? `My project ${project.name} demonstrates ${project.covers.join(" and ") || "relevant work"}, supported by the available project evidence.` : "My available project evidence is limited, so I would welcome the opportunity to discuss the relevant work directly."
  const gapLine = options.addressGaps && report.firstGap ? `I have not used ${report.firstGap} in a verified project, and I am learning it without presenting it as production experience.` : ""
  const text = `{{FULL_NAME}}\n\nDear {{HIRING_MANAGER|Hiring Team}},\n\nI am applying for the ${report.roleTitle} role at {{COMPANY}}. My background includes work related to ${report.topRequirement || "the role's core requirements"}.\n\n${projectLine}\n\n${gapLine}${gapLine ? "\n\n" : ""}I would be glad to discuss how this evidence connects to your stated needs${report.firstValue ? `, especially ${report.firstValue}` : ""}.\n\nRegards,\n{{FULL_NAME}}`
  const placeholders = [...text.matchAll(/\{\{[^}]+\}\}/g)].map((match) => match[0])
  return { text, placeholders, wordCount: text.split(/\s+/).filter(Boolean).length }
}
