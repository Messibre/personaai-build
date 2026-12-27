import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { FileKV, MemoryKV, UpstashKV, getKV, type KV } from "@/lib/kv"
import { createFakeUpstash, FAKE_TOKEN, FAKE_URL } from "../vault/fake-upstash"

const lanes: [string, () => KV][] = [
  ["memory", () => new MemoryKV()],
  ["file", () => new FileKV(fs.mkdtempSync(path.join(os.tmpdir(), "kv-")))],
  ["upstash", () => new UpstashKV(FAKE_URL, FAKE_TOKEN, createFakeUpstash().fetchImpl)],
]

describe.each(lanes)("%s KV", (_name, make) => {
  it("reads, writes and deletes", async () => {
    const kv = make()
    expect(await kv.get("a")).toBeNull()
    await kv.set("a", "1")
    await kv.set("b", "2")
    expect(await kv.mget(["a", "x", "b"])).toEqual(["1", null, "2"])
    await kv.del("a", "b")
    expect(await kv.get("a")).toBeNull()
  })

  it("lets only one caller create a key", async () => {
    const kv = make()
    const results = await Promise.all([kv.setIfAbsent("k", "x"), kv.setIfAbsent("k", "y"), kv.setIfAbsent("k", "z")])
    expect(results.filter(Boolean)).toHaveLength(1)
  })

  it("replaces a record only from the version that was read", async () => {
    const kv = make()
    expect(await kv.replaceVersion("v", 1, '{"version":2}')).toBe(false)
    expect(await kv.replaceVersion("v", null, '{"version":1}')).toBe(true)
    expect(await kv.replaceVersion("v", null, '{"version":1}')).toBe(false)
    const race = await Promise.all([kv.replaceVersion("v", 1, '{"version":2,"by":"a"}'), kv.replaceVersion("v", 1, '{"version":2,"by":"b"}')])
    expect(race.filter(Boolean)).toHaveLength(1)
  })

  it("counts without losing a step", async () => {
    const kv = make()
    const values = await Promise.all(Array.from({ length: 10 }, () => kv.increment("n", 60)))
    expect([...values].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  })

  it("keeps sets", async () => {
    const kv = make()
    await Promise.all(["a", "b", "a"].map((member) => kv.addToSet("s", member)))
    await kv.removeFromSet("s", "b")
    expect(await kv.members("s")).toEqual(["a"])
  })
})

it("forgets a value after its time", async () => {
  let now = 0
  const kv = new MemoryKV(() => now)
  await kv.set("a", "1", { ttlSeconds: 10 })
  await kv.increment("n", 10)
  now = 10_000
  expect(await kv.get("a")).toBeNull()
  expect(await kv.increment("n", 10)).toBe(1)
})

describe("getKV", () => {
  it("refuses to run on Vercel without lasting storage", () => {
    expect(() => getKV({ VERCEL: "1" })).toThrow("Storage is not available")
  })
  it("refuses a storage host that is not Upstash", () => {
    expect(() => getKV({ UPSTASH_REDIS_REST_URL: "https://upstash.io.evil.example", UPSTASH_REDIS_REST_TOKEN: "t" })).toThrow("upstash.io")
  })
})
