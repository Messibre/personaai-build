import { DELETE, GET, POST, PUT } from "@/app/api/vault/route"
import type { Vault } from "@/lib/schemas/vault"
import { freshIp } from "./e2e"

export function apiRequest(route: string, method: string, options: { cookie?: string; body?: unknown; headers?: Record<string, string> } = {}): Request {
  const { cookie, body, headers } = options
  return new Request(`http://localhost${route}`, {
    method,
    headers: { "x-forwarded-for": freshIp(), ...(cookie ? { cookie } : {}), ...headers },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  })
}

export function cookieOf(response: Response): string {
  return (response.headers.get("set-cookie") ?? "").split(";")[0]
}

export interface OpenVault {
  cookie: string
  secret: string
  vault: Vault
  version: number
}

export async function newVault(name = "Alex Chen"): Promise<OpenVault> {
  const response = await POST(apiRequest("/api/vault", "POST", { body: { name } }))
  if (response.status !== 201) throw new Error(`could not create a vault: ${response.status}`)
  const body = (await response.json()) as { secret: string; vault: Vault; version: number }
  return { cookie: cookieOf(response), ...body }
}

export const getVault = (cookie?: string) => GET(apiRequest("/api/vault", "GET", { cookie }))
export const putVault = (cookie: string, vault: unknown, baseVersion: number, headers?: Record<string, string>) =>
  PUT(apiRequest("/api/vault", "PUT", { cookie, body: { vault, baseVersion }, headers }))
export const deleteVault = (cookie: string, removePages: boolean) =>
  DELETE(apiRequest("/api/vault", "DELETE", { cookie, body: { confirm: "delete", removePages } }))

/** Creates a vault through the routes and fills it with this content. */
export async function vaultWithContent(content: Vault): Promise<OpenVault> {
  const opened = await newVault(content.person.name)
  const saved = await putVault(opened.cookie, { ...content, id: opened.vault.id }, opened.version)
  if (saved.status !== 200) throw new Error(`could not save: ${saved.status} ${await saved.text()}`)
  return { ...opened, ...((await saved.json()) as { vault: Vault; version: number }) }
}
