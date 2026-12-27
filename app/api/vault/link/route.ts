import { z } from "zod"
import { ONE_MINUTE_MS, withRateLimit } from "@/lib/security/guard"
import { privateJson, startSession, type Session } from "@/lib/session/session"
import { linkView, locked, problem, readBody, withSession } from "@/lib/vault/http"
import { markLinkSaved, readLink, replaceLink } from "@/lib/vault/repo"

export const runtime = "nodejs"

const confirmSchema = z.object({ secret: z.string().max(200) }).strict()

/** Makes a new private link. The old one, and every device that used it, is locked out. */
export const POST = withRateLimit(withSession(replace), { route: "vault/new-link", max: 5, windowMs: ONE_MINUTE_MS, daily: [{ name: "new_link", max: 30 }] })
/** The user pastes the link back, to prove that they saved it. */
export const PATCH = withRateLimit(withSession(confirm), { route: "vault/confirm-link", max: 10, windowMs: ONE_MINUTE_MS })

async function replace(request: Request, session: Session): Promise<Response> {
  const { secret, linkHash } = await replaceLink(session.vaultId, session.linkHash)
  const link = await readLink(linkHash)
  if (!link) return locked()
  const cookie = await startSession(request, { vaultId: session.vaultId, linkHash })
  return privateJson({ secret, link: linkView(link) }, { headers: { "Set-Cookie": cookie } })
}

async function confirm(request: Request, session: Session): Promise<Response> {
  const body = await readBody(request, confirmSchema)
  if (!body.ok) return body.response
  if (!(await markLinkSaved(body.data.secret, session.linkHash))) return problem(400, "wrong_link", "This is not the link for this vault. Copy it again.")
  const link = await readLink(session.linkHash)
  return link ? privateJson({ link: linkView(link) }) : locked()
}
