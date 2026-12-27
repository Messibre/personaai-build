import { problem, withVault } from "@/lib/api/private-route"
import { analyzeRequestSchema } from "@/lib/applications/requests"
import { countUnconfirmed } from "@/lib/applications/view"
import { ONE_MINUTE_MS, withGuards } from "@/lib/security/guard"
import { privateJson } from "@/lib/session/session"
import { readValidatedBody, stageErrorResponse } from "@/lib/tailor/http"
import { analyzeStage } from "@/lib/tailor/pipeline"
import { getTailorDeps, usableVault } from "@/lib/tailor/wire"

export const runtime = "nodejs"
export const maxDuration = 120

async function handle(request: Request): Promise<Response> {
  return withVault(request, "analyze", async ({ vault }) => {
    const body = await readValidatedBody(request, analyzeRequestSchema)
    if (body instanceof Response) return body

    const unconfirmed = countUnconfirmed(vault)
    const result = await analyzeStage(getTailorDeps(), { vault: usableVault(vault), postingText: body.postingText })
    if (result.ok) return privateJson({ ...result.data, unconfirmed })
    // The counts tell the user what to confirm when nothing can be used yet.
    if (result.error.code === "vault_empty") return problem(400, "vault_empty", result.error.message, { unconfirmed })
    return stageErrorResponse(result.error)
  })
}

export const POST = withGuards(handle, { route: "tailor/analyze", max: 10, windowMs: ONE_MINUTE_MS })
