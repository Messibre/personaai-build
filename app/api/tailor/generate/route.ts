import { withVault } from "@/lib/api/private-route"
import { eventStream } from "@/lib/applications/event-stream"
import { generateProblem, isKnownTask, runGenerateTask } from "@/lib/applications/generate-task"
import { generateRequestSchema } from "@/lib/applications/requests"
import { AI_PER_CLIENT, ONE_MINUTE_MS, withGuards } from "@/lib/security/guard"
import { readValidatedBody, stageErrorResponse } from "@/lib/tailor/http"
import { getTailorDeps } from "@/lib/tailor/wire"

export const runtime = "nodejs"
export const maxDuration = 300

async function handle(request: Request): Promise<Response> {
  return withVault(request, "generate", async (stored) => {
    const body = await readValidatedBody(request, generateRequestSchema)
    if (body instanceof Response) return body
    if (!(await isKnownTask(stored.vault.id, body.requestId))) {
      const found = generateProblem({ request: body, stored })
      if (found) return stageErrorResponse(found)
    }
    return eventStream((emit) => runGenerateTask({ request: body, stored, deps: getTailorDeps() }, emit))
  })
}

export const POST = withGuards(handle, { route: "tailor/generate", max: 5, windowMs: ONE_MINUTE_MS, paid: true, daily: [AI_PER_CLIENT] })
