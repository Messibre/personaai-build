import path from "node:path"
import { FileKV } from "./file"
import { StorageError, type KV } from "./types"
import { UpstashKV } from "./upstash"

export * from "./types"
export { keys, sha256 } from "./keys"
export { MemoryKV } from "./memory"
export { FileKV } from "./file"
export { UpstashKV } from "./upstash"

type Env = Record<string, string | undefined>

export function upstashConfig(env: Env = process.env): { url: string; token: string } | null {
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN
  return url && token ? { url, token } : null
}

export function dataDir(env: Env = process.env): string {
  return path.resolve(/*turbopackIgnore: true*/ env.VAULT_DATA_DIR || "data/vaults")
}

/**
 * Upstash when it is configured, local files when not on Vercel. On Vercel without Upstash there is
 * nowhere lasting to write, so this fails instead of losing data.
 */
export function getKV(env: Env = process.env): KV {
  const upstash = upstashConfig(env)
  if (upstash) return new UpstashKV(upstash.url, upstash.token)
  if (!env.VERCEL) return new FileKV(path.join(/*turbopackIgnore: true*/ dataDir(env), "kv"))
  throw new StorageError("config", "Storage is not available on this deployment.")
}
