import { getKV, keys, MemoryKV, upstashConfig, type KV } from "@/lib/kv"
import { privateJson } from "@/lib/session/session"
import { clientHash, dailyHash } from "./client-address"
import { isProduction } from "./deployment"

/*
 * Limits are counted in shared storage, because each server only sees part of the traffic.
 * Two kinds: a "strict" limit stops the request when nobody can count. It is used where a request costs
 * money or makes something public. Other limits fall back to counting in the memory of this server.
 */

export type LimitCode = "too_many_requests" | "daily_limit" | "limits_down"
export type LimitResult = { ok: true } | { ok: false; code: LimitCode; retryAfterSeconds: number }

const OK: LimitResult = { ok: true }
const DAY_SECONDS = 24 * 60 * 60
const MAX_LOCAL_KEYS = 10_000

// Next.js can load this module more than once in one process, so the counters live on globalThis.
const LOCAL = Symbol.for("personaai.local-limits")
const shared = globalThis as { [LOCAL]?: KV }
function localCounters(): KV {
  return (shared[LOCAL] ??= new MemoryKV(() => Date.now(), MAX_LOCAL_KEYS))
}
/** For tests. */
export function resetLocalLimits(): void {
  delete shared[LOCAL]
}

async function withCounters<T>(strict: boolean, work: (kv: KV) => Promise<T>): Promise<T | null> {
  if (upstashConfig()) {
    try {
      return await work(getKV())
    } catch {
      console.error("[limits] shared counters cannot be reached")
      return strict ? null : work(localCounters())
    }
  }
  return strict && isProduction() ? null : work(localCounters())
}

export interface Limit {
  name: string
  /** Who is counted: a hash from clientHash, or an id. It is hashed before it is stored. */
  subject: string
  max: number
  windowSeconds: number
  strict?: boolean
}

/** Counts one use. The window starts with the first use. */
export async function takeLimit({ name, subject, max, windowSeconds, strict = false }: Limit): Promise<LimitResult> {
  const count = await withCounters(strict, (kv) => kv.increment(keys.limit(name, dailyHash(subject), `${windowSeconds}s`), windowSeconds))
  if (count === null) return { ok: false, code: "limits_down", retryAfterSeconds: 60 }
  return count <= max ? OK : { ok: false, code: "too_many_requests", retryAfterSeconds: windowSeconds }
}

/* ---------- daily caps ---------- */

/** Caps for the whole site. Each can be changed with an environment variable. 0 stops the feature. */
const DAILY = {
  gemini: { variable: "MAX_DAILY_GEMINI_CALLS", max: 500 },
  new_vault: { variable: "MAX_DAILY_NEW_VAULTS", max: 200 },
  publish: { variable: "MAX_DAILY_PUBLISHES", max: 50 },
} as const
export type DailyName = keyof typeof DAILY

export function dailyMax(name: DailyName): number {
  const { variable, max } = DAILY[name]
  const value = process.env[variable]?.trim() ?? ""
  return /^\d{1,9}$/.test(value) ? Number(value) : max
}

async function takeDay(name: string, subject: string, max: number, strict = true): Promise<LimitResult> {
  const now = new Date()
  const count = await withCounters(strict, (kv) => kv.increment(keys.limit(`day-${name}`, subject, now.toISOString().slice(0, 10)), DAY_SECONDS))
  if (count === null) return { ok: false, code: "limits_down", retryAfterSeconds: 60 }
  if (count <= max) return OK
  const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
  return { ok: false, code: "daily_limit", retryAfterSeconds: Math.max(1, Math.ceil((midnight - now.getTime()) / 1000)) }
}

/** Counts one use for one client today. */
export async function takeClientDay(name: string, request: Request, max: number, strict = true): Promise<LimitResult> {
  return takeDay(name, clientHash(request), max, strict)
}

/**
 * Counts one use for the whole site today. Call it right before the thing that costs, and do nothing when it is not ok.
 * With `client`, that person's own daily limit is checked first, so one person cannot use up the site's.
 */
export async function takeDaily(name: DailyName, client?: { request: Request; max: number }): Promise<LimitResult> {
  if (client) {
    const own = await takeClientDay(name, client.request, client.max)
    if (!own.ok) return own
  }
  return takeDay(name, "site", dailyMax(name))
}

const MESSAGES: Record<LimitCode, [status: number, text: string]> = {
  too_many_requests: [429, "Too many requests. Please wait a moment and try again."],
  daily_limit: [429, "The limit for today is reached. Please try again tomorrow."],
  limits_down: [503, "This is not available right now. Nothing was changed. Please try again in a few minutes."],
}

export function limitResponse(result: Exclude<LimitResult, { ok: true }>): Response {
  const [status, error] = MESSAGES[result.code]
  return privateJson({ error, code: result.code }, { status, headers: { "Retry-After": String(result.retryAfterSeconds) } })
}

/* ---------- wrong tries ---------- */

const MAX_WRONG_TRIES = 10
const WRONG_WINDOW_SECONDS = 15 * 60

/**
 * Compares a code or token someone typed. Every try is counted before it is compared, so a burst of guesses
 * is counted too. A right one is remembered for this client, so normal use never adds up to a lock.
 * Too many tries lock even the right one out for a while.
 */
export async function tryCode(name: string, request: Request, isRight: boolean, code: string): Promise<"right" | "wrong" | Response> {
  const client = clientHash(request)
  const counter = keys.limit(`wrong-${name}`, client, `${WRONG_WINDOW_SECONDS}s`)
  const known = keys.limit(`right-${name}`, dailyHash(`${client}:${code}`), `${WRONG_WINDOW_SECONDS}s`)
  if (isRight && (await withCounters(false, (kv) => kv.get(known))) !== null) return "right"
  const tries = await withCounters(false, (kv) => kv.increment(counter, WRONG_WINDOW_SECONDS))
  if (tries === null || tries > MAX_WRONG_TRIES) return limitResponse({ ok: false, code: "too_many_requests", retryAfterSeconds: WRONG_WINDOW_SECONDS })
  if (!isRight) return "wrong"
  await withCounters(false, async (kv) => {
    await kv.set(known, "1", { ttlSeconds: WRONG_WINDOW_SECONDS })
    await kv.del(counter)
  })
  return "right"
}
