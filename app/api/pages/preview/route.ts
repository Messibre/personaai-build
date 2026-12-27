import { previewRequestSchema, publishDeps, readBody, refusal, withVault } from "@/lib/publish/http"
import { previewPage } from "@/lib/publish/service"
import { ONE_MINUTE_MS, withRateLimit } from "@/lib/security/guard"
import { privateJson } from "@/lib/session/session"

export const runtime = "nodejs"

function preview(request: Request): Promise<Response> {
  return withVault(request, async (vaultId) => {
    const body = await readBody(request, previewRequestSchema)
    if (!body.ok) return body.response
    const result = await previewPage({ ...body.data, vaultId }, publishDeps(request))
    return result.ok ? privateJson({ html: result.html, buildId: result.buildId, publicInfo: result.publicInfo }) : refusal(result)
  })
}

export const POST = withRateLimit(preview, { route: "pages/preview", max: 30, windowMs: ONE_MINUTE_MS })
