import { withVault } from "@/lib/api/private-route"
import { cancelGenerateTask } from "@/lib/applications/generate-task"
import { cancelRequestSchema } from "@/lib/applications/requests"
import { ONE_MINUTE_MS, withGuards } from "@/lib/security/guard"
import { privateJson } from "@/lib/session/session"
import { readValidatedBody } from "@/lib/tailor/http"

export const runtime = "nodejs"

async function handle(request: Request): Promise<Response> {
  return withVault(request, "cancel", async ({ vault }) => {
    const body = await readValidatedBody(request, cancelRequestSchema)
    if (body instanceof Response) return body
    return privateJson({ cancelled: await cancelGenerateTask(vault.id, body.requestId) })
  })
}

export const POST = withGuards(handle, { route: "tailor/cancel", max: 30, windowMs: ONE_MINUTE_MS })
