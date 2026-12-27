import type { z } from "zod"
import { StorageError } from "@/lib/kv"
import { readJsonBody } from "@/lib/api/read-json"
import { privateJson, requireSession, type Session } from "@/lib/session/session"
import type { LinkRecord } from "./repo"

export function problem(status: number, code: string, error: string, extra: Record<string, unknown> = {}): Response {
  return privateJson({ error, code, ...extra }, { status })
}

export const locked = () => problem(401, "locked", "Open your private link to continue.")

/** Only a code is logged: an error message can hold text from a vault. */
export function storageFailure(error: unknown): Response {
  if (!(error instanceof StorageError)) {
    console.error(`[vault] failed error=${error instanceof Error ? error.name : "unknown"}`)
    return problem(500, "unexpected", "Something went wrong. Please try again.")
  }
  console.error(`[vault] storage failed code=${error.code}`)
  if (error.code === "corrupt") return problem(500, "unreadable", "Your saved work could not be read. It was not changed. Please contact us.")
  return problem(503, "storage_down", "We cannot reach your saved work right now. Please try again.")
}

/** Runs the handler with the open vault's session. The vault id never comes from the request. */
export function withSession(handler: (request: Request, session: Session) => Promise<Response>): (request: Request) => Promise<Response> {
  return async (request) => {
    const access = await requireSession(request)
    if (!access.ok) return access.response
    try {
      return await handler(request, access.session)
    } catch (error) {
      return storageFailure(error)
    }
  }
}

export async function readBody<T>(request: Request, schema: z.ZodType<T>, maxBytes = 10_000): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  const body = await readJsonBody(request, maxBytes)
  if (!body.ok) return body
  const parsed = schema.safeParse(body.data)
  if (parsed.success) return { ok: true, data: parsed.data }
  // Zod messages say what is wrong with a field. They do not repeat what the user typed.
  const issues = parsed.error.issues.slice(0, 20).map((issue) => ({ path: issue.path.join("."), message: issue.message }))
  return { ok: false, response: problem(400, "invalid_body", "Some of this could not be saved. Check it and try again.", { issues }) }
}

export function linkView({ createdAt, legacy, savedAt }: LinkRecord): { createdAt: string; legacy: boolean; savedAt?: string } {
  return { createdAt, legacy: legacy === true, ...(savedAt ? { savedAt } : {}) }
}
