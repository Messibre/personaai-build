import { randomBytes, randomUUID } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { test as base, expect, type APIRequestContext, type APIResponse } from "@playwright/test"
import { SERVERS, type ServerInfo } from "../../playwright.config"
import type { ApplicationView, GenerateRequest, TaskEvent } from "../../lib/applications/requests"
import type { PageView } from "../../lib/schemas/page"
import type { Vault } from "../../lib/schemas/vault"

export { expect }

const visitor = () => `10.${randomBytes(3).join(".")}`

/** Each test is a new visitor with its own address, and fails when the page breaks its own script policy. */
export const test = base.extend<{ server: ServerInfo; policy: string[] }>({
  // Playwright wants an object pattern here, even when nothing is taken from it.
  // eslint-disable-next-line no-empty-pattern
  server: async ({}, use, info) => use(info.project.name === "faults" ? SERVERS.faults : info.project.name === "limits" ? SERVERS.limits : SERVERS.main),
  // eslint-disable-next-line no-empty-pattern
  extraHTTPHeaders: async ({}, use) => use({ "x-test-client": visitor() }),
  policy: [
    async ({ page }, use) => {
      const broken: string[] = []
      page.on("console", (message) => {
        if (/Content Security Policy/i.test(message.text())) broken.push(message.text())
      })
      page.on("pageerror", (error) => broken.push(`script error: ${error.name}: ${error.message}`))
      await use(broken)
      expect(broken, "script errors or blocked scripts").toEqual([])
    },
    { auto: true },
  ],
})

export const fixture = (...parts: string[]) => fs.readFileSync(path.join("fixtures", ...parts), "utf8")
export const JOB = { ux: fixture("jobs", "ux-engineer.txt"), frontend: fixture("jobs", "frontend-engineer.txt"), injected: fixture("jobs", "injected.txt") }

/** Everything in a sample vault confirmed, as if the user had been through the review. */
export function confirmed(vault: Vault): Vault {
  const facts = <T extends { facts: Vault["projects"][number]["facts"] }>(item: T) => ({ ...item, facts: item.facts.map((fact) => ({ ...fact, confirmed: true })) })
  return {
    ...vault,
    person: { ...vault.person, nameConfirmed: true },
    projects: vault.projects.map((item) => ({ ...facts(item), detailsConfirmed: true })),
    experience: vault.experience.map((item) => ({ ...facts(item), confirmed: true })),
    education: vault.education.map((item) => ({ ...item, confirmed: true })),
    skills: vault.skills.map((item) => ({ ...item, confirmed: true })),
  }
}
export const sampleVault = (name: "alex-chen" | "resume-only" = "alex-chen"): Vault => JSON.parse(fixture("vaults", `${name}.json`))

export async function ok<T>(response: APIResponse): Promise<T> {
  expect(response.ok(), `${response.url()} answered ${response.status()}`).toBe(true)
  return (await response.json()) as T
}

/** A vault made through the real API. The cookie stays in the context of `request`, so the page is open too. */
export async function openVault(request: APIRequestContext, content: Vault = confirmed(sampleVault())) {
  const created = await ok<{ vault: Vault; version: number; secret: string }>(await request.post("/api/vault", { data: {} }))
  const vault = { ...content, id: created.vault.id }
  const saved = await ok<{ vault: Vault; version: number }>(await request.put("/api/vault", { data: { vault, baseVersion: created.version } }))
  return { ...saved, secret: created.secret }
}

/** Writes one job through the real API, as the browser does. */
export async function writeJob(request: APIRequestContext, vault: Vault, postingText: string, changes: Partial<GenerateRequest> = {}) {
  const analysis = await ok<Pick<GenerateRequest, "job" | "picks">>(await request.post("/api/tailor/analyze", { data: { postingText } }))
  const body: GenerateRequest = {
    requestId: randomUUID(),
    postingText,
    job: analysis.job,
    picks: analysis.picks,
    selection: { experience: vault.experience.map((item) => item.id), education: vault.education.map((item) => item.id), contacts: [], github: false },
    template: "minimal-clean",
    colorScheme: "ocean",
    ...changes,
  }
  const response = await request.post("/api/tailor/generate", { data: body })
  const events = (await response.text()).trim().split("\n").map((line) => JSON.parse(line) as TaskEvent)
  const last = events.at(-1)
  if (last?.type !== "done") throw new Error(`The job was not written: ${JSON.stringify(last)}`)
  return (await ok<{ application: ApplicationView }>(await request.get(`/api/applications/${last.applicationId}`))).application
}

/** Looks at the page and agrees, as a person does. When it cannot be seen, asks anyway, to show that the server refuses. */
export async function askToPublish(request: APIRequestContext, job: ApplicationView, indexable = false): Promise<APIResponse> {
  const seen = await request.post("/api/pages/preview", { data: { applicationId: job.id, indexable } })
  const { buildId = "0".repeat(16) } = (await seen.json()) as { buildId?: string }
  return request.post("/api/pages", { data: { applicationId: job.id, applicationVersion: job.version, indexable, confirmPublic: true, buildId } })
}

export async function publish(request: APIRequestContext, job: ApplicationView, indexable = false): Promise<PageView> {
  const { page } = await ok<{ page: PageView }>(await askToPublish(request, job, indexable))
  return (await ok<{ page: PageView }>(await request.get(`/api/pages/${page.id}`))).page
}

interface FakeVercelState {
  projects: Record<string, unknown>
  aliases: Record<string, string>
  deployments: Record<string, { files: Record<string, string> }>
}
export function vercel({ dir }: ServerInfo): FakeVercelState {
  const file = path.join(dir, "fakes", "vercel.json")
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { projects: {}, aliases: {}, deployments: {} }
}

/** What a visitor of a public address gets right now, with the headers it is sent with. */
export function online(server: ServerInfo, url: string | undefined): { html: string; headers: Record<string, string> } | null {
  const state = vercel(server)
  const files = state.deployments[state.aliases[new URL(url ?? "https://none.invalid").hostname]]?.files
  if (!files) return null
  const rules = (JSON.parse(files["vercel.json"]) as { headers: { headers: { key: string; value: string }[] }[] }).headers
  return { html: files["index.html"], headers: Object.fromEntries(rules.flatMap((rule) => rule.headers).map(({ key, value }) => [key.toLowerCase(), value])) }
}

export const control = ({ dir }: ServerInfo, value: Record<string, unknown>) => fs.writeFileSync(path.join(dir, "fakes", "control.json"), JSON.stringify(value))

/** Puts a vault in storage the way the version before feat/hardening did. */
export function saveOldVault({ dir }: ServerInfo, vault: Vault = confirmed(sampleVault())): string {
  const id = randomBytes(12).toString("hex")
  fs.mkdirSync(path.join(dir, "data"), { recursive: true })
  fs.writeFileSync(path.join(dir, "data", `${id}.json`), JSON.stringify({ ...vault, id }))
  return id
}

/** Other tests run at the same time and delete their own files. A file that is gone holds nothing. */
function readIfThere(file: string): string {
  try {
    return fs.readFileSync(file, "utf8")
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return ""
    throw error
  }
}

/** Every byte the app has stored, to prove that something is really gone. */
export function storedText({ dir }: ServerInfo): string {
  const root = path.join(dir, "data")
  return fs.readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.endsWith(".tmp"))
    .map((entry) => `${entry.name}\n${readIfThere(path.join(entry.parentPath, entry.name))}`)
    .join("\n")
}
