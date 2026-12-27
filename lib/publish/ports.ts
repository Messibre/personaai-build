import { createHash, timingSafeEqual } from "node:crypto"
import { getKV, keys, sha256, StorageError, type KV } from "@/lib/kv"
import { clientKey } from "@/lib/security/rate-limit"

/*
 * Stand-ins for code other agents own. Everything the merge has to swap is in this one file.
 * Each stand-in is at least as strict as the real thing: when unsure, it says no.
 */

type Env = Record<string, string | undefined>

// lead: swap after merging hardening/access (lib/security/limits.ts). Throws when storage is down, so callers must refuse.
export async function withinDailyCap(name: string, subject: string, max: number, kv: KV, now: number): Promise<boolean> {
  const day = new Date(now).toISOString().slice(0, 10)
  return (await kv.increment(keys.limit(name, sha256(subject), day), 2 * 24 * 60 * 60)) <= max
}

// lead: swap after merging hardening/access (lib/security/limits.ts). Any value we do not know stops publishing.
export function publishingAllowed(env: Env = process.env): boolean {
  const value = env.PUBLISHING_ENABLED?.trim().toLowerCase()
  return !value || value === "true"
}

const MAX_WRONG_TOKENS = 10
const WRONG_TOKEN_SECONDS = 15 * 60

// lead: swap after merging hardening/access (lib/security/admin.ts)
export async function requireAdmin(request: Request): Promise<Response | null> {
  const refuse = (status: number, code: string, error: string) => Response.json({ error, code }, { status, headers: { "Cache-Control": "no-store" } })
  const expected = process.env.ADMIN_TOKEN
  if (!expected) return refuse(503, "admin_off", "The admin tools are not set up.")
  const digest = (value: string) => createHash("sha256").update(value).digest()
  const given = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1]
  try {
    const kv = getKV()
    const window = String(Math.floor(Date.now() / (WRONG_TOKEN_SECONDS * 1000)))
    const key = keys.limit("admin-wrong", clientKey(request, "admin"), window)
    // The right token is refused too once the limit is reached, so guessing gives no signal.
    if (Number((await kv.get(key)) ?? 0) >= MAX_WRONG_TOKENS) return refuse(429, "too_many_requests", "Too many wrong tokens. Please wait 15 minutes.")
    if (given && timingSafeEqual(digest(given), digest(expected))) return null
    await kv.increment(key, WRONG_TOKEN_SECONDS)
  } catch (error) {
    if (!(error instanceof StorageError)) throw error
    return refuse(503, "limits_down", "The admin tools cannot be reached right now. Please try again.")
  }
  return refuse(401, "unauthorized", "The admin token is not right.")
}
