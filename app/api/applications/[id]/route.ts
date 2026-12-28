import { problem } from "@/lib/api/private-route"
import { hasPublicPage } from "@/lib/applications/public-page"
import { applicationPatchSchema } from "@/lib/applications/requests"
import { conflict, saveAndView, viewResponse, withApplication } from "@/lib/applications/route"
import { deleteApplication } from "@/lib/applications/store"
import { ONE_MINUTE_MS, withGuards } from "@/lib/security/guard"
import { privateJson } from "@/lib/session/session"
import { readValidatedBody } from "@/lib/tailor/http"
import { reconcileSelection } from "@/lib/tailor/preferences"

export const runtime = "nodejs"

async function handleGet(request: Request): Promise<Response> {
  return withApplication(request, "application", async ({ record, stored }) => viewResponse(record, stored))
}

async function handlePatch(request: Request): Promise<Response> {
  return withApplication(request, "application", async (context) => {
    const body = await readValidatedBody(request, applicationPatchSchema)
    if (body instanceof Response) return body
    const { record, stored } = context
    if (body.version !== record.version) return conflict(record, stored)

    // The text and its check stay as they are. Text that rests on something the user now leaves out is
    // dropped from the outputs and blocks publishing until the job is checked again.
    const { version: _version, selection, ...changes } = body
    const next = {
      ...record,
      ...changes,
      ...(selection ? { selection: reconcileSelection(stored.vault, selection) } : {}),
      updatedAt: new Date().toISOString(),
    }
    if (next.company === "") delete next.company
    return saveAndView(next, context)
  })
}

async function handleDelete(request: Request): Promise<Response> {
  return withApplication(request, "application", async ({ record }) => {
    if (await hasPublicPage(record.vaultId, record.id)) {
      return problem(409, "has_page", "This job still has a public page. Take the page down first, then delete the job.")
    }
    await deleteApplication(record.vaultId, record.id)
    return privateJson({ deleted: true })
  })
}

export const GET = withGuards(handleGet, { route: "applications/get", max: 120, windowMs: ONE_MINUTE_MS })
export const PATCH = withGuards(handlePatch, { route: "applications/patch", max: 60, windowMs: ONE_MINUTE_MS })
export const DELETE = withGuards(handleDelete, { route: "applications/delete", max: 30, windowMs: ONE_MINUTE_MS })
