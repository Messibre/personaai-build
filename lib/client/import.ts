import { mergeImport, MAX_IMPORT_REPOS, type ImportBundle } from "@/lib/ingest/merge"
import type { ResumeExtraction } from "@/lib/ingest/resume"
import type { Project, Vault } from "@/lib/schemas/vault"
import type { GitHubProfile, GitHubRepo } from "@/lib/types"
import { checkVaultLimits } from "@/lib/vault/limits"
import { reviewItems } from "@/lib/vault/usable"
import { openOrCreateVault } from "./link"
import { asFailure, request, RequestFailure } from "./request"
import type { VaultSession } from "./vault-session"

export { MAX_IMPORT_REPOS }
/** The same number as in lib/ingest/resume.ts, which must stay on the server. A test compares them. */
export const MAX_RESUME_CHARS = 30_000

export interface RepoList {
  profile: GitHubProfile
  repos: GitHubRepo[]
}

/** People paste a name, "@name" or the address of their profile. */
export function githubName(typed: string): string | null {
  const text = typed.trim().replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "").replace(/^@/, "")
  const name = text.split(/[/?#]/)[0]
  return /^[a-z\d](?:[a-z\d-]{0,38})$/i.test(name) ? name : null
}

export const listRepos = (username: string, signal: AbortSignal) => request<RepoList>("/api/github", { method: "POST", body: { username }, signal })

export async function readRepos(username: string, repoNames: string[], signal: AbortSignal): Promise<ImportBundle> {
  const projects = await request<Project[]>("/api/import/repos", { method: "POST", body: { username, repoNames }, signal })
  return { projects, githubUsername: username }
}

export async function readPdf(file: File, signal: AbortSignal): Promise<string> {
  const form = new FormData()
  form.append("file", file)
  return (await request<{ text: string }>("/api/parse-resume", { method: "POST", body: form, signal })).text
}

export async function readResume(text: string, signal: AbortSignal): Promise<{ bundle: ImportBundle; dropped: number }> {
  const { dropped, ...bundle } = await request<ResumeExtraction>("/api/import/resume", { method: "POST", body: { text }, signal })
  return { bundle, dropped }
}

export const isEmptyBundle = ({ projects, experience, skills, education }: ImportBundle) =>
  [projects, experience, skills, education].every((list) => !list?.length)

export function matchingRepos(repos: GitHubRepo[], search: string): GitHubRepo[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean)
  return repos.filter((repo) => {
    const text = [repo.name, repo.description, repo.language, ...repo.topics].join(" ").toLowerCase()
    return words.every((word) => text.includes(word))
  })
}

/**
 * Puts imported or typed work into the open vault, or into a new one. Resolves with what is waiting for review.
 * When only the save fails, the work is still on the screen: SaveStatus says so and can send it again.
 */
export async function saveWork(session: VaultSession, apply: (vault: Vault) => Vault): Promise<{ toReview: number; changed: boolean }> {
  const before = await openOrCreateVault(session)
  const after = apply(before)
  const tooMuch = checkVaultLimits(after, before)
  if (tooMuch) throw new RequestFailure("refused", tooMuch, "too_much")
  if (after !== before) {
    await session.change(apply).catch((error: unknown) => {
      if (asFailure(error).kind === "locked") throw error
    })
  }
  return { toReview: reviewItems(after).length, changed: after !== before }
}

export const addBundle = (bundle: ImportBundle) => (vault: Vault) => mergeImport(vault, bundle)
