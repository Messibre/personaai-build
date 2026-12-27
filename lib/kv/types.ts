/** The one storage primitive. Vaults, links, sessions, applications, pages and limits all sit on it. */
export interface KV {
  get(key: string): Promise<string | null>
  mget(keys: readonly string[]): Promise<(string | null)[]>
  set(key: string, value: string, options?: { ttlSeconds?: number }): Promise<void>
  /** True only for the caller that created the key. */
  setIfAbsent(key: string, value: string, options?: { ttlSeconds?: number }): Promise<boolean>
  /**
   * Atomic replace of a JSON record that has a top-level numeric "version".
   * `expected` is the version the caller read, or null when the key must not exist yet.
   */
  replaceVersion(key: string, expected: number | null, value: string): Promise<boolean>
  del(...keys: string[]): Promise<void>
  /** Adds to a counter and returns the new value. The expiry is set once, when the counter starts. */
  increment(key: string, ttlSeconds: number): Promise<number>
  addToSet(key: string, member: string): Promise<void>
  removeFromSet(key: string, member: string): Promise<void>
  members(key: string): Promise<string[]>
}

/** Messages are safe to show: they never contain keys, values or paths. */
export class StorageError extends Error {
  constructor(
    readonly code: "config" | "io" | "corrupt",
    message: string,
  ) {
    super(message)
    this.name = "StorageError"
  }
}
