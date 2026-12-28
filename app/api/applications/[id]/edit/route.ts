import { problem } from "@/lib/api/private-route"
import { editText } from "@/lib/applications/edit"
import { editRequestSchema } from "@/lib/applications/requests"
import { conflict, saveAndView, viewResponse, withApplication } from "@/lib/applications/route"
import { AI_PER_CLIENT, ONE_MINUTE_MS, withGuards } from "@/lib/security/guard"
import { readValidatedBody } from "@/lib/tailor/http"
import { getTailorDeps } from "@/lib/tailor/wire"

export const runtime = "nodejs"
export const maxDuration = 120

/** Text the facts do not support is a normal answer (200, status "unsupported"), not an error. */
async function handle(request: Request): Promise<Response> {
  return withApplication(request, "edit", async (context) => {
    const body = await readValidatedBody(request, editRequestSchema)
    if (body instanceof Response) return body
    const { record, stored } = context
    if (body.version !== record.version) return conflict(record, stored)

    const edited = await editText({ ...context, deps: getTailorDeps() }, body)
    if (!edited.ok) return problem(edited.status, edited.code, edited.error)
    const extra = { result: edited.result }
    return edited.record ? saveAndView(edited.record, context, extra) : viewResponse(record, stored, extra)
  })
}

export const POST = withGuards(handle, { route: "applications/edit", max: 20, windowMs: ONE_MINUTE_MS, paid: true, daily: [AI_PER_CLIENT] })
