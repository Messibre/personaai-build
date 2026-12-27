import { saveApplication } from "@/lib/applications/store"
import { keys, MemoryKV, sha256 } from "@/lib/kv"
import { blockedReason, draftHash, withinDailyCap, type RenderOptions } from "@/lib/publish/ports"
import type { PublishDeps, PublishInput } from "@/lib/publish/service"
import { openPublishedPage, type FetchLike } from "@/lib/publish/vercel"
import type { ApplicationRecord } from "@/lib/schemas/application"
import { sentencePath } from "@/lib/schemas/tailor"
import type { Vault } from "@/lib/schemas/vault"
import { reconcileSelection } from "@/lib/tailor/preferences"
import { e } from "@/lib/templates"
import type { StoredVault } from "@/lib/vault/repo"
import { draftFor, loadAlexVault, uxJob, uxPicks } from "../outputs/helpers"

export const START = Date.parse("2026-12-27T10:00:00.000Z")
export const VAULT_ID = "vault-internal-id-0001"
export const APP_A = "11111111-1111-4111-8111-111111111111"
export const APP_B = "22222222-2222-4222-8222-222222222222"
/** The provider's own words. They must never show up in an answer or a log. */
export const PROVIDER_SECRET = "internal provider detail 8841"

/** A record exactly as the server saves it after a full check. */
export function checkedApplication(vault: Vault, overrides: Partial<ApplicationRecord> = {}): ApplicationRecord {
  const picks = overrides.picks ?? uxPicks.filter((pick) => vault.projects.some((project) => project.id === pick.projectId))
  const draft = overrides.draft ?? draftFor(vault, uxJob, picks)
  const facts = [...vault.projects, ...vault.experience].flatMap((item) => item.facts)
  const used = new Set([...draft.about, ...draft.projects.flatMap((project) => project.sentences), ...draft.resumeBullets, ...draft.note].flatMap((sentence) => sentence.factIds))
  const paths = [
    ...(draft.tagline.trim() ? [sentencePath("tagline")] : []),
    ...draft.about.map((_, index) => sentencePath("about", index)),
    ...draft.projects.flatMap((project) => project.sentences.map((_, index) => sentencePath("projects", index, project.projectId))),
    ...draft.resumeBullets.map((_, index) => sentencePath("resumeBullets", index)),
    ...draft.note.map((_, index) => sentencePath("note", index)),
  ]
  const at = new Date(START).toISOString()
  return {
    version: 1,
    id: APP_A,
    vaultId: VAULT_ID,
    createdAt: at,
    updatedAt: at,
    company: "Northwind",
    postingText: "posting",
    postingHash: sha256("posting"),
    job: uxJob,
    gaps: [],
    picks,
    selection: reconcileSelection(vault),
    template: "minimal-clean",
    colorScheme: "ocean",
    draft,
    removed: [],
    check: {
      checkedAt: at,
      expiresAt: new Date(START + 7 * 86_400_000).toISOString(),
      vaultVersion: 1,
      draftHash: draftHash(draft),
      facts: Object.fromEntries(facts.filter((fact) => used.has(fact.id)).map((fact) => [fact.id, sha256(fact.text)])),
      states: Object.fromEntries(paths.map((path) => [path, "exact" as const])),
    },
    ...overrides,
  }
}

type Mode = "ok" | "down" | "fail_build" | "slow_build" | "stale_alias" | "refuse_delete" | "stale_delete" | "no_answer"

interface FakeProject {
  id: string
  name: string
  /** The deployment production points at. */
  current?: string
}

interface FakeDeployment {
  id: string
  project: string
  failed: boolean
  html: string
  vercelJson: string
}

/** A small Vercel with projects, deployments and public addresses. Same shapes as tests/browser/fakes.mjs. */
export class FakeVercel {
  mode: Mode = "ok"
  readonly projects = new Map<string, FakeProject>()
  readonly deployments = new Map<string, FakeDeployment>()
  /** Public address -> the html a visitor gets. */
  readonly sites = new Map<string, string>()
  /** `<name>.vercel.app` addresses that belong to a stranger. */
  ownedByOthers: (host: string) => boolean = () => false
  readonly calls: string[] = []
  opened: string[] = []
  beforeDeploy: () => Promise<void> = async () => undefined
  private next = 1

  hostFor(project: string): string {
    const host = `${project}.vercel.app`
    return this.ownedByOthers(host) ? `${project}-team.vercel.app` : host
  }

  deployed(project?: string): FakeDeployment[] {
    return [...this.deployments.values()].filter((item) => !project || item.project === project)
  }

  addOldPage(name: string, html = "<h1>Old page</h1>"): string {
    const host = this.hostFor(name)
    this.projects.set(name, { id: `prj_${name}`, name, current: "dpl_old" })
    this.sites.set(host, html)
    return host
  }

  readonly fetch: FetchLike = async (input, init) => {
    const url = new URL(input)
    if (url.hostname !== "api.vercel.com") {
      this.opened.push(url.hostname)
      if (this.mode === "no_answer") throw new TypeError("fetch failed")
      const html = this.sites.get(url.hostname)
      return html === undefined ? new Response("not found", { status: 404 }) : new Response(html, { status: 200 })
    }
    const method = init.method ?? "GET"
    this.calls.push(`${method} ${url.pathname}`)
    const missing = () => Response.json({ error: { code: "not_found" } }, { status: 404 })
    const broken = () => Response.json({ error: { code: "internal", message: PROVIDER_SECRET } }, { status: 500 })
    if (this.mode === "down") return broken()
    const [, kind, key] = url.pathname.split("/").filter(Boolean).map(decodeURIComponent)
    const body = typeof init.body === "string" ? JSON.parse(init.body) : {}

    if (kind === "projects" && method === "POST") {
      if (this.projects.has(body.name)) return Response.json({ error: { code: "conflict" } }, { status: 409 })
      this.projects.set(body.name, { id: `prj_${body.name}`, name: body.name })
      return Response.json(this.projects.get(body.name))
    }
    if (kind === "projects" && method === "DELETE") {
      if (this.mode === "refuse_delete") return broken()
      if (!this.projects.delete(key)) return missing()
      if (this.mode !== "stale_delete") this.sites.delete(this.hostFor(key))
      return new Response(null, { status: 204 })
    }
    if (kind === "projects") {
      const show = (project: FakeProject) => ({
        id: project.id,
        name: project.name,
        ...(project.current ? { targets: { production: { id: project.current, alias: [this.hostFor(project.name)] } } } : {}),
      })
      if (!key) return Response.json({ projects: [...this.projects.values()].filter((item) => item.name.includes(url.searchParams.get("search") ?? "")).map(show) })
      const project = this.projects.get(key)
      return project ? Response.json(show(project)) : missing()
    }
    if (kind === "deployments" && method === "POST") {
      await this.beforeDeploy()
      const project: FakeProject = this.projects.get(body.project) ?? { id: `prj_${body.project}`, name: body.project }
      this.projects.set(project.name, project)
      const file = (name: string) => body.files.find((item: { file: string }) => item.file === name).data as string
      const made: FakeDeployment = { id: `dpl_${this.next++}`, project: project.name, failed: this.mode === "fail_build", html: file("index.html"), vercelJson: file("vercel.json") }
      this.deployments.set(made.id, made)
      if (!made.failed) {
        project.current = made.id
        if (this.mode !== "stale_alias") this.sites.set(this.hostFor(project.name), made.html)
      }
      return Response.json({ id: made.id, readyState: "QUEUED" })
    }
    const found = this.deployments.get(key)
    if (!found) return missing()
    if (this.mode === "slow_build") return Response.json({ id: found.id, readyState: "BUILDING" })
    return Response.json({ id: found.id, readyState: found.failed ? "ERROR" : "READY", url: `${found.id}.vercel.app`, alias: found.failed ? [] : [this.hostFor(found.project)] })
  }
}

/** A plain, safe page. The real templates are tested by their own suite. */
export function simplePage(record: ApplicationRecord, vault: Vault, options: RenderOptions): string {
  const text = [...record.draft.about, ...record.draft.projects.flatMap((project) => project.sentences)].map((sentence) => `<p>${e(sentence.text)}</p>`).join("")
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${e(vault.person.name)}</title><meta name="personaai-build" content="${options.buildId}"></head><body><h1>${e(vault.person.name)}</h1><h2>${record.colorScheme}</h2>${text}<a href="${e(options.reportUrl)}">Report this page</a><script>document.title</script></body></html>`
}

export async function setUp(options: { legacyHash?: string; vault?: Vault } = {}) {
  const clock = { now: START }
  const kv = new MemoryKV(() => clock.now)
  const vercel = new FakeVercel()
  const vault: Vault = { ...(options.vault ?? loadAlexVault()), id: VAULT_ID }
  const stored: StoredVault = { version: 1, vault, meta: { createdAt: vault.createdAt, ...(options.legacyHash ? { legacyHash: options.legacyHash } : {}) } }
  await kv.set(keys.vault(VAULT_ID), JSON.stringify(stored))
  await saveApplication(checkedApplication(vault), null, kv)
  await saveApplication(checkedApplication(vault, { id: APP_B, company: "Contoso", colorScheme: "forest" }), null, kv)

  const deps: PublishDeps = {
    kv,
    vercel: { token: "tok", fetchImpl: vercel.fetch },
    now: () => clock.now,
    wait: async () => undefined,
    openPage: (host) => openPublishedPage(host, vercel.fetch),
    allowed: () => true,
    withinDailyCap,
    blockedReason,
    render: simplePage,
    reportUrl: (pageId) => `https://app.example/report?page=${pageId}`,
  }
  const input = (overrides: Partial<PublishInput> = {}): PublishInput => ({
    vaultId: VAULT_ID, applicationId: APP_A, applicationVersion: 1, indexable: false, confirmPublic: true, client: "client-1", ...overrides,
  })
  /** Changes what the page says, the way an edit in the app does. Returns the new version. */
  const change = async (applicationId: string, colorScheme: ApplicationRecord["colorScheme"]) => {
    const current = JSON.parse((await kv.get(keys.application(VAULT_ID, applicationId))) ?? "") as ApplicationRecord
    await saveApplication({ ...current, colorScheme }, current.version, kv)
    return current.version + 1
  }
  return { clock, kv, vercel, vault, stored, deps, input, change }
}
