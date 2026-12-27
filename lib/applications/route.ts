import { z } from "zod"
import { problem, withVault } from "@/lib/api/private-route"
import type { ApplicationRecord } from "@/lib/schemas/application"
import { privateJson } from "@/lib/session/session"
import type { StoredVault } from "@/lib/vault/repo"
import { getApplication, saveApplication } from "./store"
import { toApplicationView } from "./view"

/** The guards pass only the request on, so the id is read from the address: /api/applications/<id>/... */
function idFrom(request: Request): string | null {
  const id = z.uuid().safeParse(new URL(request.url).pathname.split("/")[3])
  return id.success ? id.data.toLowerCase() : null
}

export interface ApplicationContext {
  record: ApplicationRecord
  stored: StoredVault
}

/** Opens the session, its vault and one of its jobs. A job of another vault looks the same as no job. */
export function withApplication(request: Request, label: string, run: (context: ApplicationContext) => Promise<Response>): Promise<Response> {
  return withVault(request, label, async (stored) => {
    const id = idFrom(request)
    const record = id && (await getApplication(stored.vault.id, id))
    return record ? run({ record, stored }) : problem(404, "not_found", "This job could not be found.")
  })
}

export function viewResponse(record: ApplicationRecord, stored: StoredVault, extra: Record<string, unknown> = {}): Response {
  return privateJson({ application: toApplicationView(record, stored.vault), ...extra })
}

export function conflict(record: ApplicationRecord | null, { vault }: StoredVault): Response {
  if (!record) return problem(404, "not_found", "This job could not be found.")
  return problem(409, "version_conflict", "This job was changed somewhere else. We loaded the newest version. Please make your change again.", {
    application: toApplicationView(record, vault),
  })
}

export async function saveAndView(next: ApplicationRecord, { record, stored }: ApplicationContext, extra: Record<string, unknown> = {}): Promise<Response> {
  const saved = await saveApplication(next, record.version)
  return saved.ok ? viewResponse(saved.record, stored, extra) : conflict(await getApplication(stored.vault.id, record.id), stored)
}
