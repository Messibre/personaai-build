import { answer, publishDeps, readBody } from "@/lib/publish/http"
import { reportRequestSchema, saveReport } from "@/lib/publish/reports"
import { ONE_MINUTE_MS, withRateLimit } from "@/lib/security/guard"
import { clientHash } from "@/lib/security/client-address"
import { crossSiteResponse, isCrossSite, privateJson } from "@/lib/session/session"

export const runtime = "nodejs"

const DAILY = { client: 10, everyone: 300 } as const

function report(request: Request): Promise<Response> {
  return answer(async () => {
    if (isCrossSite(request)) return crossSiteResponse()
    const body = await readBody(request, reportRequestSchema)
    if (!body.ok) return body.response
    const { kv, now, withinDailyCap } = publishDeps(request)
    const allowed =
      (await withinDailyCap("report-client", clientHash(request), DAILY.client, kv, now())) &&
      (await withinDailyCap("report-all", "all", DAILY.everyone, kv, now()))
    if (!allowed) return privateJson({ error: "Too many reports were sent today. Please try again tomorrow.", code: "daily_limit" }, { status: 429 })
    await saveReport(body.data, kv, now())
    return privateJson({ ok: true })
  })
}

export const POST = withRateLimit(report, { route: "report", max: 5, windowMs: ONE_MINUTE_MS })
