import { adminPagesRequestSchema, answer, publishDeps, readBody, refusal } from "@/lib/publish/http"
import { requireAdmin } from "@/lib/security/admin"
import { adminPages, allowPublishing, takeDownPage } from "@/lib/publish/removal"
import { isPaused, setPaused } from "@/lib/publish/store"
import { ONE_MINUTE_MS, withRateLimit } from "@/lib/security/guard"
import { privateJson } from "@/lib/session/session"

export const runtime = "nodejs"
export const maxDuration = 60

function list(request: Request): Promise<Response> {
  return answer(async () => {
    const denied = await requireAdmin(request)
    if (denied) return denied
    const deps = publishDeps(request)
    return privateJson({ publishing: { allowed: deps.allowed(), paused: await isPaused(deps.kv) }, pages: await adminPages(deps) })
  })
}

function change(request: Request): Promise<Response> {
  return answer(async () => {
    const denied = await requireAdmin(request)
    if (denied) return denied
    const body = await readBody(request, adminPagesRequestSchema)
    if (!body.ok) return body.response
    const deps = publishDeps(request)
    if (body.data.action === "allow") {
      const allowed = await allowPublishing(body.data.page, deps)
      return allowed.ok ? privateJson({ page: allowed.page }) : refusal(allowed)
    }
    if (body.data.action !== "take_down") {
      await setPaused(body.data.action === "pause", deps.kv)
      return privateJson({ publishing: { allowed: deps.allowed(), paused: await isPaused(deps.kv) } })
    }
    const result = await takeDownPage(body.data.page, deps)
    return result.ok ? privateJson({ page: result.page }) : refusal(result)
  })
}

export const GET = withRateLimit(list, { route: "admin/pages", max: 30, windowMs: ONE_MINUTE_MS })
export const POST = withRateLimit(change, { route: "admin/pages-change", max: 30, windowMs: ONE_MINUTE_MS })
