import fs from "node:fs/promises"
import path from "node:path"
import { sha256 } from "./keys"
import { versionOf } from "./memory"
import { StorageError, type KV } from "./types"

interface Row {
  key: string
  value?: string
  members?: string[]
  expiresAt?: number
}

// Next.js can load this module more than once in one process, so the queues live on globalThis.
const QUEUES = Symbol.for("personaai.file-kv-queues")
const shared = globalThis as { [QUEUES]?: Map<string, Promise<unknown>> }
const queues = (shared[QUEUES] ??= new Map())

/** Local development and tests only: one small file per key, one writer at a time per key. */
export class FileKV implements KV {
  constructor(private readonly dir: string) {}

  private file(key: string): string {
    return path.join(/*turbopackIgnore: true*/ this.dir, `${sha256(key)}.json`)
  }

  private exclusive<T>(key: string, work: () => Promise<T>): Promise<T> {
    const name = this.file(key)
    const previous = queues.get(name) ?? Promise.resolve()
    const run = previous.then(work, work)
    const settled = run.then(
      () => undefined,
      () => undefined,
    )
    queues.set(name, settled)
    void settled.then(() => {
      if (queues.get(name) === settled) queues.delete(name)
    })
    return run
  }

  private async read(key: string): Promise<Row | null> {
    let raw: string
    try {
      raw = await fs.readFile(this.file(key), "utf8")
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null
      throw new StorageError("io", "Storage could not be read.")
    }
    let row: Row
    try {
      row = JSON.parse(raw) as Row
    } catch {
      throw new StorageError("corrupt", "A stored record is damaged.")
    }
    return row.expiresAt !== undefined && row.expiresAt <= Date.now() ? null : row
  }

  private async write(row: Row): Promise<void> {
    const target = this.file(row.key)
    const temporary = `${target}.${crypto.randomUUID()}.tmp`
    try {
      await fs.mkdir(/*turbopackIgnore: true*/ this.dir, { recursive: true })
      await fs.writeFile(temporary, JSON.stringify(row), { mode: 0o600 })
      await fs.rename(temporary, target)
    } catch {
      throw new StorageError("io", "Storage could not be written.")
    }
  }

  async get(key: string) {
    return (await this.read(key))?.value ?? null
  }
  async mget(keys: readonly string[]) {
    return Promise.all(keys.map((key) => this.get(key)))
  }
  async set(key: string, value: string, options: { ttlSeconds?: number } = {}) {
    await this.exclusive(key, () => this.write(rowOf(key, value, options.ttlSeconds)))
  }
  async setIfAbsent(key: string, value: string, options: { ttlSeconds?: number } = {}) {
    return this.exclusive(key, async () => {
      if (await this.read(key)) return false
      await this.write(rowOf(key, value, options.ttlSeconds))
      return true
    })
  }
  async replaceVersion(key: string, expected: number | null, value: string) {
    return this.exclusive(key, async () => {
      if (versionOf((await this.read(key))?.value ?? null) !== expected) return false
      await this.write({ key, value })
      return true
    })
  }
  async del(...keys: string[]) {
    await Promise.all(
      keys.map((key) =>
        this.exclusive(key, async () => {
          await this.remove(key)
        }),
      ),
    )
  }
  private async remove(key: string) {
    try {
      await fs.rm(this.file(key), { force: true })
    } catch {
      throw new StorageError("io", "Storage could not be written.")
    }
  }
  async increment(key: string, ttlSeconds: number) {
    return this.exclusive(key, async () => {
      const row = await this.read(key)
      const next = Number(row?.value ?? 0) + 1
      await this.write(row ? { ...row, value: String(next) } : rowOf(key, String(next), ttlSeconds))
      return next
    })
  }
  private async changeSet(key: string, change: (members: Set<string>) => void) {
    await this.exclusive(key, async () => {
      const members = new Set((await this.read(key))?.members ?? [])
      change(members)
      // As in Redis, a set without members does not exist.
      if (members.size === 0) await this.remove(key)
      else await this.write({ key, members: [...members] })
    })
  }
  async addToSet(key: string, member: string) {
    await this.changeSet(key, (members) => members.add(member))
  }
  async removeFromSet(key: string, member: string) {
    await this.changeSet(key, (members) => members.delete(member))
  }
  async members(key: string) {
    return (await this.read(key))?.members ?? []
  }
}

function rowOf(key: string, value: string, ttlSeconds?: number): Row {
  return { key, value, ...(ttlSeconds ? { expiresAt: Date.now() + ttlSeconds * 1000 } : {}) }
}
