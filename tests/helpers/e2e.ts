import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { vi } from "vitest"
import type { LLMClient, LLMGenerateRequest, LLMResult } from "@/lib/llm/types"
import type { RewriteContext } from "@/lib/rewrite/context"
import type { GenerateRequest, TaskEvent, UnconfirmedCounts } from "@/lib/applications/requests"
import type { Draft } from "@/lib/schemas/draft"
import type { JobProfile, ProjectPick } from "@/lib/schemas/job"
import type { Gap } from "@/lib/schemas/tailor"
import type { ContentSelection } from "@/lib/schemas/tailoring-preferences"
import type { Vault } from "@/lib/schemas/vault"
import { startSession } from "@/lib/session/session"
import { createVault, loadVault, saveVault } from "@/lib/vault/repo"
import { COLOR_SCHEMES, type ColorScheme } from "@/lib/types"
import { draftFollowingLeads, readContextFromPrompt } from "../rewrite/helpers"

export const TEMPLATE = "bold-portrait" as const
export const COLOR_SCHEME = Object.keys(COLOR_SCHEMES)[0] as ColorScheme

export const JOBS = {
  ux: fs.readFileSync(path.resolve("fixtures/jobs/ux-engineer.txt"), "utf8"),
  frontend: fs.readFileSync(path.resolve("fixtures/jobs/frontend-engineer.txt"), "utf8"),
  ai: fs.readFileSync(path.resolve("fixtures/jobs/ai-engineer.txt"), "utf8"),
  injected: fs.readFileSync(path.resolve("fixtures/jobs/injected.txt"), "utf8"),
}

export function persona(name: string, file: "resume.txt" | "notion.md" | "github.json"): string {
  return fs.readFileSync(path.resolve("fixtures/personas", name, file), "utf8")
}

type Reply = string | LLMResult
type Handler = (req: LLMGenerateRequest) => Reply | Promise<Reply>

export interface ScriptHandlers {
  resume?: Handler
  questions?: Handler
  /** Defaults to a model that follows the lead facts exactly. */
  rewrite?: (context: RewriteContext, req: LLMGenerateRequest) => Draft | Reply | Promise<Draft | Reply>
  /** Defaults to "every sentence is supported". */
  entailment?: Handler
}

export interface ScriptedLLM {
  client: LLMClient
  prompts: LLMGenerateRequest[]
  rewritten: Draft[]
  allPromptText: () => string
}

/** One fake model that answers each pipeline call by recognising its system prompt, and records every request. */
export function scriptedLLM(handlers: ScriptHandlers = {}): ScriptedLLM {
  const prompts: LLMGenerateRequest[] = []
  const rewritten: Draft[] = []

  const normalize = (reply: Reply): LLMResult => (typeof reply === "string" ? { ok: true, text: reply } : reply)

  const client: LLMClient = {
    async generate(req) {
      prompts.push(req)
      const system = req.system ?? ""
      if (system.includes("extract structured career data")) {
        return normalize(handlers.resume ? await handlers.resume(req) : "{}")
      }
      if (system.includes("answer three questions")) {
        return normalize(handlers.questions ? await handlers.questions(req) : '{"answers":[]}')
      }
      if (system.includes("strict fact checker")) {
        if (handlers.entailment) return normalize(await handlers.entailment(req))
        const count = (req.prompt.match(/<sentence index=/g) ?? []).length
        const results = Array.from({ length: count }, (_, index) => ({ index, supported: true }))
        return normalize(JSON.stringify({ results }))
      }
      if (req.prompt.includes("BEGIN_CONTEXT_JSON")) {
        const context = readContextFromPrompt(req.prompt)
        const out = handlers.rewrite ? await handlers.rewrite(context, req) : draftFollowingLeads(context)
        if (typeof out === "string" || "ok" in out) return normalize(out as Reply)
        rewritten.push(out)
        return normalize(JSON.stringify(out))
      }
      return normalize("{}")
    },
  }

  return { client, prompts, rewritten, allPromptText: () => prompts.map((p) => `${p.system ?? ""}\n${p.prompt}`).join("\n") }
}

let ipCounter = 0
/** A fresh client address per call, so route rate limits only trip when a test means them to. */
export function freshIp(): string {
  ipCounter += 1
  return `10.${(ipCounter >> 16) & 255}.${(ipCounter >> 8) & 255}.${ipCounter & 255}`
}

export function postRequest(route: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`http://localhost${route}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": freshIp(), ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  })
}

export type RouteHandler = (request: Request) => Promise<Response>

/** One browser with an open private link: it sends the session cookie, never a vault or a vault id. */
export interface Browser {
  vaultId: string
  cookie: string
  call(handler: RouteHandler, method: string, route: string, body?: unknown, headers?: Record<string, string>): Promise<Response>
  vault(): Promise<Vault>
  /** Saves like PUT /api/vault does: only on top of the version that was read. */
  save(change: (vault: Vault) => Vault): Promise<Vault>
}

export async function openBrowser(start: Vault | string): Promise<Browser> {
  const { stored, linkHash } = await createVault(typeof start === "string" ? start : start.person.name)
  const vaultId = stored.vault.id
  const cookie = (await startSession(new Request("http://localhost/"), { vaultId, linkHash })).split(";")[0]
  const read = async () => {
    const current = await loadVault(vaultId)
    if (!current) throw new Error("the vault is gone")
    return current
  }
  const browser: Browser = {
    vaultId,
    cookie,
    call: (handler, method, route, body, headers = {}) =>
      handler(
        new Request(`http://localhost${route}`, {
          method,
          headers: { "content-type": "application/json", "x-forwarded-for": freshIp(), cookie, ...headers },
          ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
        }),
      ),
    vault: async () => (await read()).vault,
    save: async (change) => {
      const { vault, version } = await read()
      const saved = await saveVault({ ...change(vault), id: vaultId }, version)
      if (!saved.ok) throw new Error(`the vault was not saved: ${saved.code}`)
      return saved.stored.vault
    },
  }
  if (typeof start !== "string") await browser.save(() => start)
  return browser
}

/** The user looked at every imported job title, school and tool list and pressed OK. Facts are left alone. */
export function confirmDetails(vault: Vault): Vault {
  return {
    ...vault,
    projects: vault.projects.map((item) => ({ ...item, detailsConfirmed: true })),
    experience: vault.experience.map((item) => ({ ...item, confirmed: true })),
    education: vault.education.map((item) => ({ ...item, confirmed: true })),
  }
}

export interface Analysis {
  job: JobProfile
  gaps: Gap[]
  picks: ProjectPick[]
  unconfirmed: UnconfirmedCounts
}

/** Everything the user could tick, ticked. */
export function selectEverything(vault: Vault): ContentSelection {
  return {
    experience: vault.experience.map((item) => item.id),
    education: vault.education.map((item) => item.id),
    contacts: [...vault.person.links, "email"],
    github: true,
  }
}

export function generateBody(vault: Vault, analysis: Pick<Analysis, "job" | "picks">, postingText: string, changes: Partial<GenerateRequest> = {}): GenerateRequest {
  return {
    requestId: crypto.randomUUID(),
    postingText,
    job: analysis.job,
    picks: analysis.picks,
    selection: selectEverything(vault),
    template: TEMPLATE,
    colorScheme: COLOR_SCHEME,
    ...changes,
  }
}

export async function readEvents(response: Response): Promise<TaskEvent[]> {
  return (await response.text()).split("\n").filter(Boolean).map((line) => JSON.parse(line) as TaskEvent)
}

/** The id of the saved job. Fails with the events when the task did not finish. */
export async function finishedId(response: Response): Promise<string> {
  const events = await readEvents(response)
  const last = events.at(-1)
  if (last?.type !== "done") throw new Error(`the task did not finish: ${JSON.stringify(events)}`)
  return last.applicationId
}

/** Local-dev env: file store in a fresh temp dir, gates open, no Upstash, not on Vercel. */
export function isolatedEnv(extra: Record<string, string> = {}): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-vaults-"))
  vi.stubEnv("VAULT_DATA_DIR", dir)
  vi.stubEnv("VERCEL", "")
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "")
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "")
  vi.stubEnv("KV_REST_API_URL", "")
  vi.stubEnv("KV_REST_API_TOKEN", "")
  vi.stubEnv("BETA_ACCESS_CODE", "")
  vi.stubEnv("ADMIN_TOKEN", "")
  vi.stubEnv("LLM_PROVIDER", "mock")
  for (const [key, value] of Object.entries(extra)) vi.stubEnv(key, value)
  return dir
}

export function confirmedFactIds(vault: Vault): Set<string> {
  return new Set(
    [...vault.projects.flatMap((p) => p.facts), ...vault.experience.flatMap((e) => e.facts)]
      .filter((fact) => fact.confirmed)
      .map((fact) => fact.id),
  )
}

export function allFactIds(vault: Vault): Set<string> {
  return new Set([...vault.projects.flatMap((p) => p.facts), ...vault.experience.flatMap((e) => e.facts)].map((f) => f.id))
}

export function draftSentences(draft: Draft) {
  return [...draft.about, ...draft.projects.flatMap((p) => p.sentences), ...draft.resumeBullets, ...draft.note]
}

export function draftText(draft: Draft): string {
  return [draft.tagline, ...draftSentences(draft).map((s) => s.text)].join("\n")
}

/** Text a reader sees in an HTML document: scripts, styles and tags removed. */
export function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
}

export async function json<T = Record<string, unknown>>(response: Response): Promise<T> {
  return (await response.json()) as T
}
