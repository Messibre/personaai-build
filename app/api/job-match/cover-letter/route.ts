import { z } from "zod"
import { deterministicCoverLetter } from "@/lib/job-match/ai/cover-letter"
import { fitBodyProblem, fitFailure, fitProblem } from "@/lib/job-match/http"
import { getFitReport } from "@/lib/job-match/report/store"
import { ONE_MINUTE_MS, withGuards } from "@/lib/security/guard"
import { readJsonBody } from "@/lib/api/read-json"
import { privateJson } from "@/lib/session/session"

export const runtime = "nodejs"

const schema = z.object({
  analysisId: z.string().uuid(),
  options: z.object({
    tone: z.enum(["concise", "warm", "formal"]).default("warm"),
    length: z.enum(["short", "standard"]).default("standard"),
    featuredProjectId: z.string().max(200).optional(),
    addressGaps: z.boolean().default(false),
  }),
})

export const POST = withGuards(handlePost, { route: "job-match/cover-letter", max: 10, windowMs: ONE_MINUTE_MS })

async function handlePost(request: Request): Promise<Response> {
  const body = await readJsonBody(request, 5_000)
  if (!body.ok) return fitBodyProblem(body.response)
  const parsed = schema.safeParse(body.data)
  if (!parsed.success) return fitProblem(400, "INVALID_INPUT", "Invalid cover letter options.")
  try {
    const report = await getFitReport(parsed.data.analysisId)
    if (!report) return fitProblem(404, "ANALYSIS_EXPIRED", "This analysis expired. Run the job match again.")
    const result = deterministicCoverLetter(report, parsed.data.options)
    return privateJson({ ok: true, status: "fallback", ...result, options: parsed.data.options, meta: { aiEnhanced: false } })
  } catch (error) {
    return fitFailure(error, "cover-letter")
  }
}
