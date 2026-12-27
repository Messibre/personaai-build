import type { JobAnalysis, MatchSummary, RequirementCheck, SelectedProject } from "@/lib/job-match/types"
import { guardedFetch, type ApiPath } from "@/lib/security/guarded-fetch"
import { OFFLINE, problemFrom, UNREADABLE, type Problem } from "../request-problem"

export interface FitInput {
  jobText?: string
  jobUrl?: string
  githubUsername: string
  resumeText?: string
  refresh?: boolean
}

/** The parts of the answer that this page shows. The route sends more. */
export interface FitResult {
  analysisId: string
  analysis: Pick<JobAnalysis, "roleTitle">
  compatibility: { label: string; confidence: string }
  explanation: { paragraph: string; aiEnhanced?: boolean }
  selectedProjects: Omit<SelectedProject, "score">[]
  requirementChecks: RequirementCheck[]
  summary: Pick<MatchSummary, "mustHave">
}

export type Answer<T> = { ok: true; data: T } | { ok: false; problem: Problem }

const REQUIRED = ["analysisId", "analysis", "compatibility", "explanation", "selectedProjects", "requirementChecks", "summary"] as const

/** Never throws, except when the person pressed Stop (AbortError). */
async function post<T>(path: ApiPath, body: object, isWhole: (data: Record<string, unknown>) => boolean, signal?: AbortSignal): Promise<Answer<T>> {
  let response: Response
  try {
    response = await guardedFetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal })
  } catch (error) {
    if (signal?.aborted) throw error
    return { ok: false, problem: OFFLINE }
  }
  if (!response.ok) return { ok: false, problem: await problemFrom(response) }
  try {
    const data = (await response.json()) as Record<string, unknown> | null
    if (data?.ok === true && isWhole(data)) return { ok: true, data: data as T }
  } catch (error) {
    if (signal?.aborted) throw error
  }
  return { ok: false, problem: UNREADABLE }
}

export function requestFit(input: FitInput, signal?: AbortSignal): Promise<Answer<FitResult>> {
  return post("/api/job-match", input, (data) => REQUIRED.every((key) => Boolean(data[key])), signal)
}

export function requestLetter(analysisId: string): Promise<Answer<{ text: string }>> {
  const options = { tone: "warm", length: "standard", addressGaps: false }
  return post("/api/job-match/cover-letter", { analysisId, options }, (data) => typeof data.text === "string" && data.text !== "")
}
