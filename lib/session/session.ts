import { randomBytes } from "node:crypto"
import { getKV, keys, sha256, StorageError, type KV } from "@/lib/kv"

/*
 * There are no accounts. A private link holds one secret in its # part, which browsers never send
 * to a server on their own. /open posts it once, and gets this cookie back.
 * Only hashes of the secret and of the cookie are stored.
 */

export interface Session {
  vaultId: string
  /** Hash of the private link this session came from. The session dies when that link is replaced. */
  linkHash: string
}

export const SESSION_SECONDS = 30 * 24 * 60 * 60

/** Sent by our pages so a tab that still shows another vault cannot write into this one. */
export const VAULT_REF_HEADER = "x-vault-ref"

export function createSecret(): string {
  return randomBytes(32).toString("base64url")
}

/** The __Host- prefix makes browsers insist on https, the root path and no other domain. */
function isSecure(request: Request): boolean {
  const host = new URL(request.url).hostname
  return process.env.NODE_ENV === "production" && host !== "localhost" && host !== "127.0.0.1"
}

function cookieName(secure: boolean): string {
  return secure ? "__Host-vault" : "vault_session"
}

function cookie(request: Request, value: string, maxAge: number): string {
  const secure = isSecure(request)
  return `${cookieName(secure)}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`
}

function readToken(request: Request): string | null {
  const name = cookieName(isSecure(request))
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=")
    if (key === name) return /^[A-Za-z0-9_-]{43}$/.test(rest.join("=")) ? rest.join("=") : null
  }
  return null
}

/** Returns the Set-Cookie value. The link record must exist already. */
export async function startSession(request: Request, session: Session, kv: KV = getKV()): Promise<string> {
  const token = createSecret()
  await kv.set(keys.session(sha256(token)), JSON.stringify(session), { ttlSeconds: SESSION_SECONDS })
  return cookie(request, token, SESSION_SECONDS)
}

/** Forgets this device. Returns the Set-Cookie value that clears the cookie. */
export async function endSession(request: Request, kv: KV = getKV()): Promise<string> {
  const token = readToken(request)
  if (token) await kv.del(keys.session(sha256(token)))
  return cookie(request, "", 0)
}

export async function readSession(request: Request, kv: KV = getKV()): Promise<Session | null> {
  const token = readToken(request)
  if (!token) return null
  const raw = await kv.get(keys.session(sha256(token)))
  if (raw === null) return null
  const session = JSON.parse(raw) as Session
  const link = await kv.get(keys.link(session.linkHash))
  if (link === null || (JSON.parse(link) as { vaultId?: string }).vaultId !== session.vaultId) return null
  return session
}

const NO_STORE = { "Cache-Control": "no-store" }

export function privateJson(body: unknown, init: { status?: number; headers?: Record<string, string> } = {}): Response {
  return Response.json(body, { status: init.status ?? 200, headers: { ...NO_STORE, ...init.headers } })
}

/** A browser always sends Origin on a cross-site POST, so a mismatch is another site using our cookie. */
export function isCrossSite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site")
  if (site && site !== "same-origin" && site !== "none") return true
  const origin = request.headers.get("origin")
  if (origin === null) return false
  const host = request.headers.get("host") ?? new URL(request.url).host
  return !URL.canParse(origin) || new URL(origin).host !== host
}

export type SessionResult = { ok: true; session: Session } | { ok: false; response: Response }

/** Use at the top of every private route. */
export async function requireSession(request: Request, kv?: KV): Promise<SessionResult> {
  const refuse = (status: number, code: string, error: string): SessionResult => ({ ok: false, response: privateJson({ error, code }, { status }) })
  if (isCrossSite(request)) return refuse(403, "cross_site", "This request came from another site.")
  let session: Session | null
  try {
    session = await readSession(request, kv ?? getKV())
  } catch (error) {
    if (!(error instanceof StorageError)) throw error
    return refuse(503, "storage_down", "We cannot reach your saved work right now. Nothing was changed. Please try again.")
  }
  if (!session) return refuse(401, "locked", "Open your private link to continue.")
  const expected = request.headers.get(VAULT_REF_HEADER)
  if (expected && expected !== session.vaultId) {
    return refuse(409, "other_vault", "Another vault was opened in this browser. Reload this page before you change anything.")
  }
  return { ok: true, session }
}
