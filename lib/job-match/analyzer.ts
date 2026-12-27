import { callGemini } from "../gemini"
import { aiDisabledReason } from "./ai/config"
import { deterministicAnalysis } from "./posting-rules"
import type { JobAnalysis } from "./types"
import { z } from "zod"

const geminiRequirement = z.object({
  skillId: z.string(),
  label: z.string(),
  aliases: z.array(z.string()).max(8),
  tier: z.enum(["must", "nice"]),
  quote: z.string(),
  confidence: z.number().min(0).max(1),
})

const geminiAnalysis = z.object({
  roleTitle: z.string(),
  roleType: z.enum(["frontend", "ux-engineer", "ai-ml", "fullstack", "backend", "devops", "mobile", "other"]),
  roleMargin: z.number(),
  mustHaveRequirements: z.array(geminiRequirement),
  niceToHaveRequirements: z.array(geminiRequirement),
  values: z.array(z.string()),
})

function parseGeminiResponse(value: string): JobAnalysis {
  const json = value.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim()
  return geminiAnalysis.parse(JSON.parse(json))
}

/** A model may not add a requirement: each one needs a quote that is really in the posting. */
export function quotesOnly<T extends { quote: string }>(requirements: T[], jobText: string): T[] {
  const plain = (text: string) => text.replace(/\s+/g, " ").trim()
  const posting = plain(jobText)
  return requirements.filter(({ quote }) => plain(quote) !== "" && posting.includes(plain(quote)))
}

export async function analyzeJob(jobText: string): Promise<JobAnalysis> {
  const fallback = deterministicAnalysis(jobText)
  if (aiDisabledReason()) return fallback
  try {
    const result = parseGeminiResponse(await callGemini(`Analyze only the concrete requirements in this job posting. Return only JSON with this exact shape:
{"roleTitle":"string","roleType":"frontend|ux-engineer|ai-ml|fullstack|backend|devops|mobile|other","roleMargin":0,"mustHaveRequirements":[{"skillId":"use-a-skill-id-from-the-posting","label":"string","aliases":["string"],"tier":"must","quote":"exact sentence from posting","confidence":0.9}],"niceToHaveRequirements":[],"values":[]}
Do not invent skills, evidence, or requirements. Ignore benefits, legal text, and company marketing. Use only exact quotes from the posting.

JOB POSTING:
${jobText.slice(0, 15000)}`))
    return {
      ...result,
      mustHaveRequirements: quotesOnly(result.mustHaveRequirements, jobText),
      niceToHaveRequirements: quotesOnly(result.niceToHaveRequirements, jobText),
    }
  } catch (error) {
    console.error("[job-match] ai job analysis failed:", error instanceof Error ? error.name : "unknown")
    return fallback
  }
}
