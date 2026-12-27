import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { mergeVaults } from "@/lib/client/merge-vault"
import { VaultSession, type VaultAnswer } from "@/lib/client/vault-session"
import type { Vault } from "@/lib/schemas/vault"
import { loadAlexVault } from "../vault/helpers"

const base = loadAlexVault()
const [first, second] = base.projects

function withFact(vault: Vault, projectId: string, factId: string, text: string): Vault {
  return {
    ...vault,
    projects: vault.projects.map((project) =>
      project.id === projectId ? { ...project, facts: project.facts.map((fact) => (fact.id === factId ? { ...fact, text } : fact)) } : project,
    ),
  }
}
const factText = (vault: Vault, projectId: string, factId: string) =>
  vault.projects.find((item) => item.id === projectId)?.facts.find((fact) => fact.id === factId)?.text

describe("mergeVaults", () => {
  it("keeps changes to different things from both tabs without asking", () => {
    const mine = withFact(base, first.id, first.facts[0].id, "Changed here")
    const theirs: Vault = { ...withFact(base, second.id, second.facts[0].id, "Changed there"), experience: base.experience.slice(1) }
    const { vault, clashes } = mergeVaults(base, mine, theirs)
    expect(clashes).toEqual([])
    expect(factText(vault, first.id, first.facts[0].id)).toBe("Changed here")
    expect(factText(vault, second.id, second.facts[0].id)).toBe("Changed there")
    expect(vault.experience).toEqual(theirs.experience)
    expect(vault.education).toEqual(base.education)
  })

  it("asks when both tabs changed one fact, and can keep both", () => {
    const id = first.facts[0].id
    const { vault, clashes } = mergeVaults(base, withFact(base, first.id, id, "Mine"), withFact(base, first.id, id, "Theirs"))
    expect(factText(vault, first.id, id)).toBe("Theirs")
    expect(clashes).toMatchObject([{ where: first.name, mine: "Mine", theirs: "Theirs" }])
    expect(factText(clashes[0].useMine(vault), first.id, id)).toBe("Mine")
    const both = clashes[0].keepBoth?.(vault).projects[0].facts.map((fact) => fact.text)
    expect(both).toEqual(expect.arrayContaining(["Mine", "Theirs"]))
  })

  it("keeps a fact that one tab removed and the other changed", () => {
    const id = first.facts[0].id
    const removed: Vault = { ...base, projects: base.projects.map((item) => (item.id === first.id ? { ...item, facts: item.facts.slice(1) } : item)) }
    const changed = withFact(base, first.id, id, "Changed")
    expect(factText(mergeVaults(base, removed, changed).vault, first.id, id)).toBe("Changed")
    expect(factText(mergeVaults(base, changed, removed).vault, first.id, id)).toBe("Changed")
    expect(factText(mergeVaults(base, removed, base).vault, first.id, id)).toBeUndefined()
  })

  it("keeps things added in both tabs", () => {
    const add = (id: string): Vault => ({ ...base, projects: [...base.projects, { id, name: id, techs: [], facts: [] }] })
    const ids = mergeVaults(base, add("mine"), add("theirs")).vault.projects.map((item) => item.id)
    expect(ids).toEqual([...base.projects.map((item) => item.id), "theirs", "mine"])
  })

  it("asks about a job title changed in both tabs", () => {
    const title = (value: string): Vault => ({ ...base, experience: base.experience.map((item, index) => (index === 0 ? { ...item, title: value } : item)) })
    const { vault, clashes } = mergeVaults(base, title("Mine"), title("Theirs"))
    expect(vault.experience[0].title).toBe("Theirs")
    expect(clashes[0].useMine(vault).experience[0]).toEqual({ ...base.experience[0], title: "Mine" })
  })
})

describe("VaultSession", () => {
  /** A small server with the same version rule as the real one. */
  let server: { vault: Vault; version: number }
  let mode: "ok" | "offline"
  const link = { createdAt: base.createdAt, legacy: false }

  beforeEach(() => {
    server = { vault: base, version: 1 }
    mode = "ok"
    vi.stubGlobal("fetch", async (_path: string, init: RequestInit) => {
      if (mode === "offline") throw new TypeError("failed")
      if (init.method === "GET") return Response.json({ ...server, link } satisfies VaultAnswer)
      const body = JSON.parse(String(init.body)) as { vault: Vault; baseVersion: number }
      if (body.baseVersion !== server.version) return Response.json({ error: "Changed elsewhere", code: "version_conflict", ...server }, { status: 409 })
      server = { vault: body.vault, version: server.version + 1 }
      return Response.json(server)
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  const opened = async () => {
    const session = new VaultSession()
    await session.load()
    return session
  }
  const vaultOf = (session: VaultSession) => {
    const state = session.snapshot()
    if (state.status !== "open") throw new Error(state.status)
    return state
  }

  it("ignores a slow answer from before another vault was opened", async () => {
    let answer: (response: Response) => void = () => undefined
    vi.stubGlobal("fetch", () => new Promise<Response>((resolve) => (answer = resolve)))
    const session = new VaultSession()
    const slow = session.load()
    session.open({ ...server, link })
    answer(Response.json({ error: "Locked", code: "locked" }, { status: 401 }))
    await slow
    expect(session.snapshot().status).toBe("open")
  })

  it("saves quick changes in order and loses none", async () => {
    const session = await opened()
    const [a, b] = first.facts
    await Promise.all([
      session.change((vault) => withFact(vault, first.id, a.id, "One")),
      session.change((vault) => withFact(vault, first.id, b.id, "Two")),
    ])
    expect(factText(server.vault, first.id, a.id)).toBe("One")
    expect(factText(server.vault, first.id, b.id)).toBe("Two")
    expect(vaultOf(session)).toMatchObject({ saving: false, failure: null })
  })

  it("merges with another tab and saves again", async () => {
    const [one, two] = [await opened(), await opened()]
    await one.change((vault) => withFact(vault, first.id, first.facts[0].id, "Tab one"))
    await two.change((vault) => withFact(vault, second.id, second.facts[0].id, "Tab two"))
    expect(factText(server.vault, first.id, first.facts[0].id)).toBe("Tab one")
    expect(factText(server.vault, second.id, second.facts[0].id)).toBe("Tab two")
    expect(vaultOf(two).clashes).toEqual([])
  })

  it("asks about a clash and saves the choice", async () => {
    const [one, two] = [await opened(), await opened()]
    const id = first.facts[0].id
    await one.change((vault) => withFact(vault, first.id, id, "Tab one"))
    await two.change((vault) => withFact(vault, first.id, id, "Tab two"))
    const [clash] = vaultOf(two).clashes
    expect(factText(server.vault, first.id, id)).toBe("Tab one")
    await two.settle(clash, "mine")
    expect(factText(server.vault, first.id, id)).toBe("Tab two")
    expect(vaultOf(two).clashes).toEqual([])
  })

  it("keeps the change on the screen when the network is gone, and sends it later", async () => {
    const session = await opened()
    const id = first.facts[0].id
    mode = "offline"
    await expect(session.change((vault) => withFact(vault, first.id, id, "Offline"))).rejects.toMatchObject({ kind: "offline" })
    expect(factText(vaultOf(session).vault, first.id, id)).toBe("Offline")
    expect(vaultOf(session).failure?.kind).toBe("offline")
    mode = "ok"
    await session.retry()
    expect(factText(server.vault, first.id, id)).toBe("Offline")
  })
})
