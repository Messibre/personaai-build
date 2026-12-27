import { ONE_MINUTE_MS, withRateLimit } from "@/lib/security/guard"
import { readJsonBody } from "@/lib/api/read-json"
import { crossSiteResponse, endSession, isCrossSite, privateJson, readSession, startSession } from "@/lib/session/session"
import { problem, storageFailure } from "@/lib/vault/http"
import { openLink } from "@/lib/vault/repo"

export const runtime = "nodejs"

/*
 * Opens a private link. The limit is strict because old links were ids that a person could choose.
 * Every wrong secret gets the same answer, whatever is wrong with it.
 * Other work that is open on this device is closed only with `replace: true`, after the person agreed.
 */
export const POST = withRateLimit(open, { route: "session/open", max: 10, windowMs: 10 * ONE_MINUTE_MS, daily: [{ name: "open_link", max: 60 }] })
export const DELETE = withRateLimit(close, { route: "session/close", max: 30, windowMs: ONE_MINUTE_MS })

async function open(request: Request): Promise<Response> {
  if (isCrossSite(request)) return crossSiteResponse()
  const body = await readJsonBody(request, 1_000)
  const { secret, replace } = ((body.ok ? body.data : null) ?? {}) as { secret?: unknown; replace?: unknown }
  try {
    const opened = typeof secret === "string" ? await openLink(secret) : null
    if (!opened) return problem(404, "bad_link", "This link does not work. Check that you copied all of it.")
    // Someone could send a link to their own vault, and the person would then type their facts into it.
    if (replace !== true) {
      const current = await readSession(request)
      if (current && current.vaultId !== opened.vaultId) return problem(409, "other_work_open", "Other work is open on this device. Nothing was changed.")
    }
    const cookie = await startSession(request, { vaultId: opened.vaultId, linkHash: opened.linkHash })
    return privateJson({ vaultRef: opened.vaultId, legacy: opened.legacy }, { headers: { "Set-Cookie": cookie } })
  } catch (error) {
    return storageFailure(error)
  }
}

async function close(request: Request): Promise<Response> {
  if (isCrossSite(request)) return crossSiteResponse()
  return privateJson({ ok: true }, { headers: { "Set-Cookie": await endSession(request) } })
}
