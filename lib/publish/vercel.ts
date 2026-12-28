// Fixed provider host: no user input ever reaches the hostname, so this is not an SSRF surface.
// safeFetch is GET-only, so the calls to Vercel go through fetch against this constant.
const VERCEL_API = "https://api.vercel.com"
const TIMEOUT_MS = 20_000
const OPEN_TIMEOUT_MS = 8_000
const MAX_OPENED_BYTES = 1_000_000
/** One label only, so a name such as "x.evil.vercel.app" or "evil.com" can never be opened. */
const PUBLISHED_HOST = /^[a-z0-9-]+\.vercel\.app$/

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>

export class PublishError extends Error {
  constructor(
    message: string,
    /** no_answer: nobody knows whether it was done. */
    readonly code: "config" | "provider" | "auth" | "no_answer",
  ) {
    super(message)
    this.name = "PublishError"
  }
}

export interface VercelConfig {
  token: string
  teamId?: string
  fetchImpl?: FetchLike
}

export type DeploymentState = "building" | "ready" | "failed" | "missing"

export interface Deployment {
  state: DeploymentState
  /** Addresses Vercel says belong to this deployment. */
  hosts: string[]
  readyAt?: number
}

export interface VercelProject {
  name: string
  production?: { deploymentId?: string; hosts: string[] }
}

export function configFromEnv(env: Record<string, string | undefined> = process.env): VercelConfig | null {
  const token = env.VERCEL_TOKEN
  return token ? { token, ...(env.VERCEL_TEAM_ID ? { teamId: env.VERCEL_TEAM_ID } : {}) } : null
}

function url(path: string, config: VercelConfig): string {
  return `${VERCEL_API}${path}${config.teamId ? `${path.includes("?") ? "&" : "?"}teamId=${encodeURIComponent(config.teamId)}` : ""}`
}

async function call(path: string, config: VercelConfig, init: { method?: string; body?: unknown } = {}): Promise<{ status: number; json: Record<string, unknown> }> {
  const target = url(path, config)
  const fetchImpl: FetchLike = config.fetchImpl ?? ((input, options) => fetch(`${VERCEL_API}${input.slice(VERCEL_API.length)}`, options))
  let response: Response
  try {
    response = await fetchImpl(target, {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    throw new PublishError("The publishing service could not be reached.", "no_answer")
  }
  if (response.status === 401 || response.status === 403) {
    throw new PublishError("The publishing credentials were rejected for this team.", "auth")
  }
  let json: Record<string, unknown> = {}
  try {
    json = ((await response.json()) ?? {}) as Record<string, unknown>
  } catch {
    // An empty body is fine for some responses, such as a delete.
  }
  return { status: response.status, json }
}

function hostsIn(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && PUBLISHED_HOST.test(item)) : []
}

/** Creates the project with deployment protection off so the public link opens without a login. */
export async function ensureProject(name: string, config: VercelConfig): Promise<void> {
  const created = await call("/v10/projects", config, { method: "POST", body: { name, ssoProtection: null } })
  if (created.status === 200 || created.status === 201) return
  const code = (created.json.error as { code?: string } | undefined)?.code
  if (created.status === 409 || code === "conflict" || code === "project_already_exists") return
  throw new PublishError("The publishing service could not create the site.", "provider")
}

export async function createDeployment(name: string, html: string, vercelJson: string, config: VercelConfig): Promise<{ id: string }> {
  const created = await call("/v13/deployments?skipAutoDetectionConfirmation=1", config, {
    method: "POST",
    body: {
      name,
      project: name,
      target: "production",
      files: [
        { file: "index.html", data: html, encoding: "utf-8" },
        { file: "vercel.json", data: vercelJson, encoding: "utf-8" },
      ],
      projectSettings: { framework: null },
    },
  })
  const id = created.json.id
  if ((created.status !== 200 && created.status !== 201) || typeof id !== "string") {
    throw new PublishError("The publishing service did not accept the site.", "provider")
  }
  return { id }
}

export async function getDeployment(id: string, config: VercelConfig): Promise<Deployment> {
  const found = await call(`/v13/deployments/${encodeURIComponent(id)}`, config)
  if (found.status === 404) return { state: "missing", hosts: [] }
  if (found.status !== 200) throw new PublishError("The publishing status could not be read.", "provider")
  const raw = String(found.json.readyState ?? found.json.status ?? "")
  if (raw === "ERROR" || raw === "CANCELED" || raw === "DELETED") return { state: "failed", hosts: [] }
  if (raw !== "READY") return { state: "building", hosts: [] }
  const { ready } = found.json
  return { state: "ready", hosts: hostsIn(found.json.alias), ...(typeof ready === "number" ? { readyAt: ready } : {}) }
}

function toProject(json: Record<string, unknown>): VercelProject | null {
  if (typeof json.name !== "string") return null
  const production = (json.targets as { production?: { id?: unknown; alias?: unknown } | null } | undefined)?.production
  return {
    name: json.name,
    ...(production ? { production: { hosts: hostsIn(production.alias), ...(typeof production.id === "string" ? { deploymentId: production.id } : {}) } } : {}),
  }
}

export async function getProject(name: string, config: VercelConfig): Promise<VercelProject | null> {
  const found = await call(`/v9/projects/${encodeURIComponent(name)}`, config)
  if (found.status === 404) return null
  if (found.status !== 200) throw new PublishError("The site could not be looked up.", "provider")
  return toProject(found.json)
}

export async function searchProjects(text: string, config: VercelConfig): Promise<VercelProject[]> {
  const found = await call(`/v10/projects?limit=100&search=${encodeURIComponent(text)}`, config)
  if (found.status !== 200 || !Array.isArray(found.json.projects)) throw new PublishError("The sites could not be listed.", "provider")
  return found.json.projects.flatMap((item: unknown) => (item && typeof item === "object" ? (toProject(item as Record<string, unknown>) ?? []) : []))
}

/** Deleting a project also takes down every address it has. "Not found" means it is already gone. */
export async function deleteProject(name: string, config: VercelConfig): Promise<void> {
  // The token can delete every project of the team, so only names this app makes are ever sent.
  if (!/^portfolio-[a-z0-9-]+$/.test(name)) throw new PublishError("This site was not made here.", "config")
  const deleted = await call(`/v9/projects/${encodeURIComponent(name)}`, config, { method: "DELETE" })
  if (![200, 202, 204, 404].includes(deleted.status)) throw new PublishError("The publishing service could not remove the site.", "provider")
}

/** `status` is 0 when nothing answered. */
export interface OpenedPage {
  status: number
  html: string
}

async function readCapped(response: Response): Promise<string> {
  const reader = response.body?.getReader()
  if (!reader) return ""
  const chunks: Uint8Array[] = []
  let size = 0
  while (size < MAX_OPENED_BYTES) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    size += value.byteLength
  }
  if (size >= MAX_OPENED_BYTES) await reader.cancel()
  return Buffer.concat(chunks).subarray(0, MAX_OPENED_BYTES).toString("utf8")
}

/** Opens a public page the way a visitor would, without our token. Redirects are not followed. */
export async function openPublishedPage(host: string, fetchImpl?: FetchLike): Promise<OpenedPage> {
  if (!PUBLISHED_HOST.test(host)) throw new PublishError("This is not an address made by this app.", "config")
  const open: FetchLike = fetchImpl ?? ((pageAddress, init) => fetch(pageAddress, init))
  try {
    const response = await open(`https://${host}/`, {
      headers: { Accept: "text/html" },
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(OPEN_TIMEOUT_MS),
    })
    return { status: response.status, html: await readCapped(response) }
  } catch {
    return { status: 0, html: "" }
  }
}
