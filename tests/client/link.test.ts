import { afterEach, describe, expect, it, vi } from "vitest"
import { heldLink, holdLink, nextPage, openOrCreateVault, privateLink, recoveryText, secretFrom, takeSecretFromAddress } from "@/lib/client/link"
import { VaultSession } from "@/lib/client/vault-session"
import { loadAlexVault } from "../vault/helpers"

const KEY = "iPU_oYEL426dN2s8gQH6Go9uFdZR-MX4pHn8k1lCLlg"

afterEach(() => {
  vi.unstubAllGlobals()
  holdLink(null)
})

describe("secretFrom", () => {
  it.each([
    [KEY, KEY],
    [`https://site.example/open#k=${KEY}`, KEY],
    [`  <https://site.example/open?next=/jobs#k=${KEY}>\n`, KEY],
    ["https://site.example/vault?id=my-old-vault", "my-old-vault"],
    [privateLink(KEY, "https://site.example"), KEY],
  ])("finds the key in %s", (typed, key) => expect(secretFrom(typed)).toBe(key))

  it.each(["", "short", "https://site.example/open", "#k=", "#k=%E0%A4%A", "#k=<script>alert(1)</script>", "two words here"])("finds none in %j", (typed) => expect(secretFrom(typed)).toBeNull())
})

it("only goes on to our own pages", () => {
  expect(nextPage("/jobs/new")).toBe("/jobs/new")
  for (const bad of ["https://evil.example", "//evil.example", "/jobs/../admin", "/admin", "javascript:alert(1)", null, undefined]) expect(nextPage(bad)).toBe("/vault")
})

it("takes the key out of the address without a new history entry", () => {
  const replaceState = vi.fn()
  vi.stubGlobal("window", { location: { hash: `#k=${KEY}`, pathname: "/open", search: "?next=/jobs" }, history: { state: { tree: 1 }, replaceState } })
  expect(takeSecretFromAddress()).toBe(KEY)
  expect(replaceState.mock.calls).toEqual([[{ tree: 1 }, "", "/open?next=/jobs"]])
})

it("the recovery file has the link and says what it is", () => {
  const text = recoveryText(privateLink(KEY, "https://site.example"), new Date("2026-12-27T10:00:00Z"))
  expect(text).toContain(`\nhttps://site.example/open#k=${KEY}\n`)
  expect(text).toContain("do not share it")
  expect(text).toContain("2026-12-27")
})

describe("openOrCreateVault", () => {
  const link = { createdAt: "2026-12-01T00:00:00.000Z", legacy: false }
  const vault = loadAlexVault()
  function server(get: () => Response) {
    const calls: string[] = []
    vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
      calls.push(`${init.method} ${path}`)
      return init.method === "GET" ? get() : Response.json({ vault, version: 1, link, secret: KEY }, { status: 201 })
    })
    return calls
  }

  it("makes one when nothing is open, and keeps the secret in memory only", async () => {
    const calls = server(() => Response.json({ error: "Open your link", code: "locked" }, { status: 401 }))
    const session = new VaultSession()
    await openOrCreateVault(session)
    expect(calls).toEqual(["GET /api/vault", "POST /api/vault"])
    expect(heldLink()).toEqual({ vaultId: vault.id, secret: KEY })
    expect(JSON.stringify(session.snapshot())).not.toContain(KEY)
  })

  it("uses the vault that another tab opened", async () => {
    const calls = server(() => Response.json({ vault, version: 4, link }))
    expect((await openOrCreateVault(new VaultSession())).id).toBe(vault.id)
    expect(calls).toEqual(["GET /api/vault"])
    expect(heldLink()).toBeNull()
  })

  it("never makes a second vault because the storage is down", async () => {
    const calls = server(() => Response.json({ error: "Down", code: "storage_down" }, { status: 503 }))
    await expect(openOrCreateVault(new VaultSession())).rejects.toMatchObject({ kind: "down" })
    expect(calls).toEqual(["GET /api/vault"])
  })
})
