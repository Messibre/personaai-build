import type { KV } from "./types"

interface Entry {
  value: string
  expiresAt?: number
}

export function versionOf(raw: string | null): number | null {
  if (raw === null) return null
  const parsed: unknown = JSON.parse(raw)
  const version = (parsed as { version?: unknown } | null)?.version
  return typeof version === "number" ? version : -1
}

export class MemoryKV implements KV {
  protected readonly entries = new Map<string, Entry>()
  protected readonly sets = new Map<string, Set<string>>()

  /** With `maxKeys`, the oldest keys are forgotten first, so memory cannot grow without end. */
  constructor(
    private readonly now: () => number = Date.now,
    private readonly maxKeys = Infinity,
  ) {}

  private live(key: string): Entry | undefined {
    const entry = this.entries.get(key)
    if (entry?.expiresAt !== undefined && entry.expiresAt <= this.now()) {
      this.entries.delete(key)
      return undefined
    }
    return entry
  }

  private put(key: string, value: string, ttlSeconds?: number): void {
    this.entries.set(key, { value, ...(ttlSeconds ? { expiresAt: this.now() + ttlSeconds * 1000 } : {}) })
    if (this.entries.size <= this.maxKeys) return
    for (const old of [...this.entries.keys()]) this.live(old)
    for (const old of this.entries.keys()) {
      if (this.entries.size <= this.maxKeys) break
      this.entries.delete(old)
    }
  }

  async get(key: string) {
    return this.live(key)?.value ?? null
  }
  async mget(keys: readonly string[]) {
    return keys.map((key) => this.live(key)?.value ?? null)
  }
  async set(key: string, value: string, options: { ttlSeconds?: number } = {}) {
    this.put(key, value, options.ttlSeconds)
  }
  async setIfAbsent(key: string, value: string, options: { ttlSeconds?: number } = {}) {
    if (this.live(key)) return false
    this.put(key, value, options.ttlSeconds)
    return true
  }
  async replaceVersion(key: string, expected: number | null, value: string) {
    if (versionOf(this.live(key)?.value ?? null) !== expected) return false
    this.put(key, value)
    return true
  }
  async del(...keys: string[]) {
    for (const key of keys) {
      this.entries.delete(key)
      this.sets.delete(key)
    }
  }
  async increment(key: string, ttlSeconds: number) {
    const entry = this.live(key)
    const next = Number(entry?.value ?? 0) + 1
    if (entry) entry.value = String(next)
    else this.put(key, String(next), ttlSeconds)
    return next
  }
  async addToSet(key: string, member: string) {
    this.sets.set(key, (this.sets.get(key) ?? new Set<string>()).add(member))
  }
  async removeFromSet(key: string, member: string) {
    this.sets.get(key)?.delete(member)
  }
  async members(key: string) {
    return [...(this.sets.get(key) ?? [])]
  }
}
