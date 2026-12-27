import { publishDeps, publishRequestSchema, readBody, refusal, withVault } from "@/lib/publish/http"
import { findOlderPages } from "@/lib/publish/removal"
import { listPages, publishPage } from "@/lib/publish/service"
import { ONE_MINUTE_MS, withRateLimit } from "@/lib/security/guard"
import { clientHash } from "@/lib/security/client-address"
import { privateJson } from "@/lib/session/session"

export const runtime = "nodejs"
export const maxDuration = 60

function list(request: Request): Promise<Response> {
  return withVault(request, async (vaultId) => {
    const deps = publishDeps(request)
    const older = await findOlderPages(vaultId, deps)
    const pages = await listPages(vaultId, deps.kv)
    return privateJson({ pages, ...(older === "unknown" ? { warning: "We could not check for pages you made with an older version. Please look again later." } : {}) })
  })
}

function publish(request: Request): Promise<Response> {
  return withVault(request, async (vaultId) => {
    const body = await readBody(request, publishRequestSchema)
    if (!body.ok) return body.response
    const result = await publishPage({ ...body.data, vaultId, client: clientHash(request) }, publishDeps(request))
    return result.ok ? privateJson({ page: result.page }, { status: 202 }) : refusal(result)
  })
}

export const GET = withRateLimit(list, { route: "pages", max: 60, windowMs: ONE_MINUTE_MS })
export const POST = withRateLimit(publish, { route: "pages/publish", max: 5, windowMs: ONE_MINUTE_MS, paid: true })
