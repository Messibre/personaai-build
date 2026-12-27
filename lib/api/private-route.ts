import { StorageError } from "@/lib/kv"
import { privateJson, requireSession } from "@/lib/session/session"
import { loadVault, type StoredVault } from "@/lib/vault/repo"

export function problem(status: number, code: string, error: string, extra: Record<string, unknown> = {}): Response {
  return privateJson({ error, code, ...extra }, { status })
}

export const STORAGE_DOWN = "We cannot reach your saved work right now. Nothing was changed. Please try again."

/** Only the name of an error is logged: its message can hold text from a resume or a posting. */
export function failure(error: unknown, label: string): Response {
  if (error instanceof StorageError) {
    console.error(`[${label}] storage failed code=${error.code}`)
    return problem(503, "storage_down", STORAGE_DOWN)
  }
  console.error(`[${label}] failed error=${error instanceof Error ? error.name : "unknown"}`)
  return problem(500, "unexpected", "Something went wrong. Please try again.")
}

/** Opens the session, then loads that session's vault. A route never learns a vault id in any other way. */
export async function withVault(request: Request, label: string, run: (stored: StoredVault) => Promise<Response>): Promise<Response> {
  const access = await requireSession(request)
  if (!access.ok) return access.response
  try {
    const stored = await loadVault(access.session.vaultId)
    if (!stored) return problem(401, "locked", "Open your private link to continue.")
    return await run(stored)
  } catch (error) {
    return failure(error, label)
  }
}
