import { withVault } from "@/lib/api/private-route"
import { listApplications, toApplicationSummary } from "@/lib/applications/store"
import { ONE_MINUTE_MS, withGuards } from "@/lib/security/guard"
import { privateJson } from "@/lib/session/session"

export const runtime = "nodejs"

async function handle(request: Request): Promise<Response> {
  return withVault(request, "applications", async ({ vault }) => {
    const records = await listApplications(vault.id)
    const saved = new Set(records.map((record) => record.postingHash))
    // Entries from before results were saved. They have a title and a date, but nothing to open.
    const older = vault.applications.filter((entry) => !saved.has(entry.jobTextHash))
    return privateJson({ applications: records.map(toApplicationSummary), older })
  })
}

export const GET = withGuards(handle, { route: "applications/list", max: 60, windowMs: ONE_MINUTE_MS })
