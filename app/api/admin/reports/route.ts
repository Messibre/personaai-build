import { answer, publishDeps } from "@/lib/publish/http"
import { requireAdmin } from "@/lib/security/admin"
import { listReports } from "@/lib/publish/reports"
import { ONE_MINUTE_MS, withRateLimit } from "@/lib/security/guard"
import { privateJson } from "@/lib/session/session"

export const runtime = "nodejs"

function list(request: Request): Promise<Response> {
  return answer(async () => {
    const denied = await requireAdmin(request)
    return denied ?? privateJson({ reports: await listReports(publishDeps(request).kv) })
  })
}

export const GET = withRateLimit(list, { route: "admin/reports", max: 30, windowMs: ONE_MINUTE_MS })
