import { z } from "zod"
import { getKV, keys } from "@/lib/kv"
import { pageUrl } from "@/lib/schemas/page"
import { vaultSchema } from "@/lib/schemas/vault"
import { ONE_MINUTE_MS, withGuards, withRateLimit } from "@/lib/security/guard"
import { limitResponse, takeDaily } from "@/lib/security/limits"
import { crossSiteResponse, endAllSessions, endSession, isCrossSite, privateJson, startSession, type Session } from "@/lib/session/session"
import { reconcilePreferences } from "@/lib/tailor/preferences"
import { deleteTasks, listPublicPages } from "@/lib/vault/contents"
import { linkView, locked, problem, readBody, storageFailure, withSession } from "@/lib/vault/http"
import { deleteAllApplications } from "@/lib/applications/store"
import { removePagesForVault, type RemovedPage } from "@/lib/publish"
import { createVault, loadVault, readLink, removeVault, saveVault } from "@/lib/vault/repo"

export const runtime = "nodejs"
/** Deleting can take a page offline and wait until its address is gone. */
export const maxDuration = 60

const MAX_VAULT_BYTES = 1_000_000

const createSchema = z.object({ name: z.string().trim().min(1).max(200).optional() }).strict()
const saveSchema = z.object({ vault: vaultSchema, baseVersion: z.number().int().positive() }).strict()
const deleteSchema = z.object({ confirm: z.literal("delete"), removePages: z.boolean() }).strict()

export const POST = withGuards(create, { route: "vault/create", max: 5, windowMs: ONE_MINUTE_MS, daily: [{ name: "new_vault", max: 10 }] })
export const GET = withRateLimit(withSession(read), { route: "vault/get", max: 120, windowMs: ONE_MINUTE_MS })
export const PUT = withRateLimit(withSession(save), { route: "vault/put", max: 60, windowMs: ONE_MINUTE_MS })
export const DELETE = withRateLimit(withSession(remove), { route: "vault/delete", max: 5, windowMs: ONE_MINUTE_MS })

async function create(request: Request): Promise<Response> {
  if (isCrossSite(request)) return crossSiteResponse()
  const body = await readBody(request, createSchema)
  if (!body.ok) return body.response
  const allowed = await takeDaily("new_vault")
  if (!allowed.ok) return limitResponse(allowed)
  try {
    const { stored, secret, linkHash } = await createVault(body.data.name ?? "")
    const link = await readLink(linkHash)
    if (!link) return locked()
    const cookie = await startSession(request, { vaultId: stored.vault.id, linkHash })
    return privateJson({ vault: stored.vault, version: stored.version, link: linkView(link), secret }, { status: 201, headers: { "Set-Cookie": cookie } })
  } catch (error) {
    return storageFailure(error)
  }
}

async function read(_request: Request, session: Session): Promise<Response> {
  const [stored, link] = await Promise.all([loadVault(session.vaultId), readLink(session.linkHash)])
  if (!stored || !link) return locked()
  return privateJson({ vault: stored.vault, version: stored.version, link: linkView(link) })
}

async function save(request: Request, session: Session): Promise<Response> {
  const body = await readBody(request, saveSchema, MAX_VAULT_BYTES)
  if (!body.ok) return body.response
  const { vault, baseVersion } = body.data
  if (vault.id !== session.vaultId) {
    return problem(409, "other_vault", "Another vault was opened in this browser. Reload this page before you change anything.")
  }
  const preferences = vault.tailoringPreferences
  const result = await saveVault(preferences ? { ...vault, tailoringPreferences: reconcilePreferences(vault, preferences) } : vault, baseVersion)
  if (result.ok) return privateJson({ vault: result.stored.vault, version: result.stored.version })
  switch (result.code) {
    case "version_conflict":
      return problem(409, "version_conflict", "This was changed somewhere else. Look at the newer copy before you save.", {
        vault: result.current.vault,
        version: result.current.version,
      })
    case "too_much":
      return problem(400, "too_much", result.message)
    case "not_found":
      return locked()
  }
}

/**
 * Pages go first: if they cannot be handled, nothing else is deleted. The session and the link go last,
 * so a delete that stops half way can be repeated from the same page.
 */
async function remove(request: Request, session: Session): Promise<Response> {
  const body = await readBody(request, deleteSchema)
  if (!body.ok) return body.response
  const { vaultId, linkHash } = session
  const kv = getKV()

  const pages: RemovedPage[] = body.data.removePages
    ? await removePagesForVault(vaultId)
    : (await listPublicPages(vaultId, kv)).map((page) => ({ url: pageUrl(page) ?? "", jobTitle: page.jobTitle, removed: false }))
  await removeVault(vaultId, kv)
  await deleteTasks(vaultId, kv)
  await deleteAllApplications(vaultId, kv)
  await endAllSessions(vaultId, kv)
  await kv.del(keys.link(linkHash))
  return privateJson({ deleted: true, pages }, { headers: { "Set-Cookie": await endSession(request, kv) } })
}
