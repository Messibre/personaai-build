import { problem } from "@/lib/api/private-route"
import { recheck } from "@/lib/applications/edit"
import { recheckRequestSchema } from "@/lib/applications/requests"
import { conflict, saveAndView, withApplication } from "@/lib/applications/route"
import { AI_PER_CLIENT, ONE_MINUTE_MS, withGuards } from "@/lib/security/guard"
import { readValidatedBody } from "@/lib/tailor/http"
import { getTailorDeps } from "@/lib/tailor/wire"

export const runtime = "nodejs"
export const maxDuration = 120

async function handle(request: Request): Promise<Response> {
  return withApplication(request, "recheck", async (context) => {
    const body = await readValidatedBody(request, recheckRequestSchema)
    if (body instanceof Response) return body
    if (body.version !== context.record.version) return conflict(context.record, context.stored)

    const checked = await recheck({ ...context, deps: getTailorDeps() })
    return checked.ok ? saveAndView(checked.record, context) : problem(checked.status, checked.code, checked.error)
  })
}

export const POST = withGuards(handle, { route: "applications/recheck", max: 10, windowMs: ONE_MINUTE_MS, paid: true, daily: [AI_PER_CLIENT] })
