import type { FitReport } from "./report/store"

export interface LetterOptions {
  featuredProjectId?: string
  addressGaps: boolean
}

/** Built from the report by fixed rules. It may say only what the check found in public projects, and never what a person feels, plans or learns. */
export function fitLetter(report: FitReport, options: LetterOptions): { text: string; placeholders: string[]; wordCount: number } {
  const project = report.projects.find((item) => item.id === options.featuredProjectId) ?? report.projects[0]
  const text = [
    "{{FULL_NAME}}",
    "Dear {{HIRING_MANAGER|Hiring Team}},",
    `I am applying for the ${report.roleTitle} role at {{COMPANY}}.`,
    project?.covers.length ? `My public project ${project.name} shows ${project.covers.join(" and ")}.` : "",
    options.addressGaps && report.firstGap ? `My public projects do not show ${report.firstGap}.` : "",
    "I would be glad to talk about the role and about my work.",
    "Regards,\n{{FULL_NAME}}",
  ].filter(Boolean).join("\n\n")
  return { text, placeholders: text.match(/\{\{[^}]+\}\}/g) ?? [], wordCount: text.split(/\s+/).filter(Boolean).length }
}
