import { createHmac } from "node:crypto"
import { upstashConfig } from "@/lib/kv"
import { parseIp } from "./ip"

type Env = Record<string, string | undefined>

/** Vercel overwrites these two on every request, so a caller cannot set them. */
const VERCEL_HEADERS = ["x-vercel-forwarded-for", "x-real-ip"]
const UNKNOWN = "unknown"

/**
 * Only a header that our own platform writes counts. Without one, everybody shares one bucket: that is
 * stricter than believing a header a caller can make up.
 */
function clientAddress(request: Request, env: Env): string {
  const names = env.VERCEL ? VERCEL_HEADERS : env.TRUSTED_IP_HEADER ? [env.TRUSTED_IP_HEADER] : []
  for (const name of names) {
    // A proxy adds the address it saw at the end. Anything before that came from the caller.
    const bytes = parseIp(request.headers.get(name)?.split(",").at(-1) ?? "")
    // One IPv6 customer gets a whole /64, so the last 8 bytes say nothing about who it is.
    if (bytes) return Buffer.from(bytes.length === 16 ? bytes.subarray(0, 8) : bytes).toString("hex")
  }
  return UNKNOWN
}

/** A value for a counter key. It changes every day and cannot be turned back without the storage token. */
export function dailyHash(value: string, env: Env = process.env): string {
  const day = new Date().toISOString().slice(0, 10)
  return createHmac("sha256", upstashConfig(env)?.token ?? "local").update(`${day}:${value}`).digest("hex")
}

export function clientHash(request: Request, env: Env = process.env): string {
  return dailyHash(clientAddress(request, env), env)
}
