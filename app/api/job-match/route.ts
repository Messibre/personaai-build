import { StorageError } from "@/lib/kv"
import { explainCompatibility } from "@/lib/job-match/ai/explanation"
import { analyzeJob } from "@/lib/job-match/analyzer"
import { fetchJobPosting } from "@/lib/job-match/fetch-job"
import { fetchProfileEvidence, resumeEvidence } from "@/lib/job-match/github-evidence"
import { fitBodyProblem, fitFailure, fitProblem } from "@/lib/job-match/http"
import { checkRequirements, selectProjects } from "@/lib/job-match/matcher"
import { calculateCompatibility } from "@/lib/job-match/report/compatibility"
import { createLedger } from "@/lib/job-match/report/ledger"
import { saveFitReport, toFitReport } from "@/lib/job-match/report/store"
import { jobMatchInputSchema } from "@/lib/job-match/schemas"
import { ONE_MINUTE_MS, withGuards } from "@/lib/security/guard"
import { readJsonBody } from "@/lib/api/read-json"
import { privateJson } from "@/lib/session/session"

export const runtime = "nodejs"
export const maxDuration = 60

/** The posting and the resume are at most 45,000 characters together, and one character can take four bytes. */
const MAX_BODY_BYTES = 200_000

export const POST = withGuards(handlePost, { route: "job-match", max: 5, windowMs: ONE_MINUTE_MS, daily: [{ name: "job_match", max: 50 }] })

async function handlePost(request: Request): Promise<Response> {
  const body = await readJsonBody(request, MAX_BODY_BYTES)
  if (!body.ok) return fitBodyProblem(body.response)
  const parsed = jobMatchInputSchema.safeParse(body.data)
  if (!parsed.success) return fitProblem(400, "INVALID_INPUT", parsed.error.issues[0]?.message ?? "Check what you typed and try again.")
  const input = parsed.data
  try {
    const jobText = input.jobText || (input.jobUrl ? await fetchJobPosting(input.jobUrl) : "")
    if (!jobText.trim()) return fitProblem(400, "JOB_REQUIRED", "Paste a job description or provide a job URL.")
    const profile = await fetchProfileEvidence(input.githubUsername, input.refresh)
    const analysis = await analyzeJob(jobText)
    const resumeItems = resumeEvidence(input.resumeText || "")
    const selectedProjects = selectProjects(profile, resumeItems, analysis)
    const { checks, summary } = checkRequirements(profile, resumeItems, analysis)
    const analysisId = crypto.randomUUID()
    const ledger = createLedger(analysis, checks, selectedProjects, [...profile.items, ...resumeItems])
    await keepReport(analysisId, ledger)
    const compatibility = calculateCompatibility(analysis, checks, selectedProjects, ledger.evidence.length)
    const explanation = await explainCompatibility(ledger, compatibility)
    const publicProjects = selectedProjects.map(({ score: _score, ...project }) => project)
    return privateJson({
      ok: true,
      analysis,
      compatibility,
      explanation,
      selectedProjects: publicProjects,
      requirementChecks: checks,
      summary,
      analysisId,
      profile: { login: profile.login, projectCount: profile.projects.length, fetchedAt: profile.fetchedAt },
      meta: { aiEnhanced: explanation.aiEnhanced, tasksRun: ["deterministic-analysis", "compatibility", "evidence-ledger", explanation.aiEnhanced ? "ai-explanation" : "template-explanation"], cached: false, fallbackUsed: explanation.fallbackUsed || false, fallbackReason: explanation.fallbackReason ?? null },
    })
  } catch (error) {
    return fitFailure(error, "job-match")
  }
}

/** The answer is still useful without storage. Only the cover letter then says that the check has expired. */
async function keepReport(id: string, ledger: ReturnType<typeof createLedger>): Promise<void> {
  try {
    await saveFitReport(id, toFitReport(ledger))
  } catch (error) {
    if (!(error instanceof StorageError)) throw error
    console.error(`[job-match] report not saved code=${error.code}`)
  }
}
