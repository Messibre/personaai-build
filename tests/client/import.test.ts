import { afterEach, describe, expect, it, vi } from "vitest"
import { addBundle, githubName, isEmptyBundle, matchingRepos, MAX_RESUME_CHARS, saveWork } from "@/lib/client/import"
import { VaultSession } from "@/lib/client/vault-session"
import * as resume from "@/lib/ingest/resume"
import type { Project, Vault } from "@/lib/schemas/vault"
import type { GitHubRepo } from "@/lib/types"
import { VAULT_LIMITS } from "@/lib/vault/limits"
import { loadAlexVault } from "../vault/helpers"

afterEach(() => vi.unstubAllGlobals())

it("uses the same resume limit as the server", () => expect(MAX_RESUME_CHARS).toBe(resume.MAX_RESUME_CHARS))

it("reads a GitHub name in the ways people paste it", () => {
  for (const typed of ["octo-cat", " @octo-cat ", "https://github.com/octo-cat", "github.com/octo-cat/repo?tab=x", "https://www.github.com/octo-cat/"]) expect(githubName(typed)).toBe("octo-cat")
  for (const typed of ["", "two words", "a_b", "-x", "https://evil.example/octo", "x".repeat(40)]) expect(githubName(typed)).toBeNull()
})

it("finds a repository by name, text, language or topic", () => {
  const repo = (name: string, more: Partial<GitHubRepo> = {}): GitHubRepo => ({ name, description: null, language: null, stargazers_count: 0, forks_count: 0, html_url: "", fork: false, topics: [], homepage: null, ...more })
  const repos = [repo("canvas", { language: "Go" }), repo("tokens", { description: "Design things", topics: ["css"] })]
  expect(matchingRepos(repos, "go").map((item) => item.name)).toEqual(["canvas"])
  expect(matchingRepos(repos, "DESIGN css").map((item) => item.name)).toEqual(["tokens"])
  expect(matchingRepos(repos, "")).toHaveLength(2)
})

it("knows when nothing was found", () => {
  expect(isEmptyBundle({ projects: [], skills: [], experience: [], education: [] })).toBe(true)
  expect(isEmptyBundle({ skills: [{ name: "Go", source: "resume", confirmed: false }] })).toBe(false)
})

describe("saveWork", () => {
  const link = { createdAt: "2026-12-01T00:00:00.000Z", legacy: false }
  const project = (name: string): Project => ({ id: `p-${name}`, name, techs: [], facts: [{ id: `f-${name}`, text: `Built ${name}`, kind: "built", source: "github", confirmed: true }] })
  function open(vault: Vault, put: "ok" | "offline" = "ok") {
    const puts: Vault[] = []
    vi.stubGlobal("fetch", async (_path: string, init: RequestInit) => {
      if (put === "offline") throw new TypeError("offline")
      const body = JSON.parse(String(init.body)) as { vault: Vault; baseVersion: number }
      puts.push(body.vault)
      return Response.json({ vault: body.vault, version: body.baseVersion + 1 })
    })
    const session = new VaultSession()
    session.open({ vault, version: 1, link })
    return { session, puts }
  }

  it("adds imported work, unconfirmed, and says how much there is to check", async () => {
    const { session, puts } = open(loadAlexVault())
    const result = await saveWork(session, addBundle({ projects: [project("new-one")] }))
    expect(result.changed).toBe(true)
    expect(result.toReview).toBeGreaterThan(0)
    expect(puts[0].projects.at(-1)).toMatchObject({ name: "new-one", facts: [{ confirmed: false }] })
  })

  it("saves nothing when all of it was there already", async () => {
    const vault = loadAlexVault()
    const { session, puts } = open(vault)
    expect(await saveWork(session, addBundle({ projects: [vault.projects[0]] }))).toMatchObject({ changed: false })
    expect(puts).toEqual([])
  })

  it("refuses work that is over a limit before it is on the screen", async () => {
    const vault = loadAlexVault()
    const { session } = open(vault)
    const projects = Array.from({ length: VAULT_LIMITS.projects + 1 }, (_, index) => project(`n${index}`))
    await expect(saveWork(session, addBundle({ projects }))).rejects.toMatchObject({ code: "too_much" })
    expect(session.snapshot()).toMatchObject({ vault, failure: null })
  })

  it("keeps the work on the screen when only the save fails", async () => {
    const { session } = open(loadAlexVault(), "offline")
    await saveWork(session, addBundle({ projects: [project("new-one")] }))
    const state = session.snapshot()
    expect(state).toMatchObject({ status: "open", failure: { kind: "offline" } })
    expect(state.status === "open" && state.vault.projects.at(-1)?.name).toBe("new-one")
  })
})
