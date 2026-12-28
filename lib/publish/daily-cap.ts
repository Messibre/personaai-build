import { keys, sha256, type KV } from "@/lib/kv"

/** Counts one use today. Throws when storage is down, so callers must refuse. */
export async function withinDailyCap(name: string, subject: string, max: number, kv: KV, now: number): Promise<boolean> {
  const day = new Date(now).toISOString().slice(0, 10)
  return (await kv.increment(keys.limit(name, sha256(subject), day), 2 * 24 * 60 * 60)) <= max
}
