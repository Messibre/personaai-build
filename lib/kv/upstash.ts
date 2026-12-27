import { StorageError, type KV } from "./types"

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>
type Arg = string | number

const TIMEOUT_MS = 5_000

const REPLACE_VERSION = `
local current = redis.call('GET', KEYS[1])
if ARGV[1] == '' then
  if current then return 0 end
else
  if not current then return 0 end
  if tostring(cjson.decode(current)['version']) ~= ARGV[1] then return 0 end
end
redis.call('SET', KEYS[1], ARGV[2])
return 1`

const INCREMENT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return count`

/** Upstash over HTTPS. The host comes from the environment and must end in .upstash.io. */
export class UpstashKV implements KV {
  private readonly origin: string
  private readonly fetchImpl: FetchLike

  constructor(
    url: string,
    private readonly token: string,
    fetchImpl?: FetchLike,
  ) {
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      throw new StorageError("config", "The storage address must be an https URL ending in .upstash.io.")
    }
    const hostOk = parsed.hostname.endsWith(".upstash.io") && parsed.hostname.length > ".upstash.io".length
    if (parsed.protocol !== "https:" || !hostOk || parsed.username || parsed.password) {
      throw new StorageError("config", "The storage address must be an https URL ending in .upstash.io.")
    }
    this.origin = parsed.origin
    this.fetchImpl = fetchImpl ?? globalThis.fetch.bind(globalThis)
  }

  private async command(...args: Arg[]): Promise<unknown> {
    let response: Response
    try {
      response = await this.fetchImpl(this.origin, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
        body: JSON.stringify(args),
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch {
      throw new StorageError("io", "Storage is unreachable.")
    }
    if (!response.ok) throw new StorageError("io", `Storage returned status ${response.status}.`)
    let body: { result?: unknown; error?: string } | null
    try {
      body = (await response.json()) as typeof body
    } catch {
      throw new StorageError("io", "Storage returned an unexpected response.")
    }
    if (!body || typeof body !== "object" || body.error) throw new StorageError("io", "Storage rejected the request.")
    return body.result
  }

  async get(key: string) {
    const value = await this.command("GET", key)
    return typeof value === "string" ? value : null
  }
  async mget(keys: readonly string[]) {
    if (keys.length === 0) return []
    const values = await this.command("MGET", ...keys)
    return keys.map((_, index) => (Array.isArray(values) && typeof values[index] === "string" ? (values[index] as string) : null))
  }
  async set(key: string, value: string, options: { ttlSeconds?: number } = {}) {
    await this.command("SET", key, value, ...(options.ttlSeconds ? ["EX", options.ttlSeconds] : []))
  }
  async setIfAbsent(key: string, value: string, options: { ttlSeconds?: number } = {}) {
    return (await this.command("SET", key, value, "NX", ...(options.ttlSeconds ? ["EX", options.ttlSeconds] : []))) === "OK"
  }
  async replaceVersion(key: string, expected: number | null, value: string) {
    return (await this.command("EVAL", REPLACE_VERSION, 1, key, expected === null ? "" : String(expected), value)) === 1
  }
  async del(...keys: string[]) {
    if (keys.length > 0) await this.command("DEL", ...keys)
  }
  async increment(key: string, ttlSeconds: number) {
    return Number(await this.command("EVAL", INCREMENT, 1, key, ttlSeconds))
  }
  async addToSet(key: string, member: string) {
    await this.command("SADD", key, member)
  }
  async removeFromSet(key: string, member: string) {
    await this.command("SREM", key, member)
  }
  async members(key: string) {
    const values = await this.command("SMEMBERS", key)
    return Array.isArray(values) ? values.filter((value): value is string => typeof value === "string") : []
  }
}
