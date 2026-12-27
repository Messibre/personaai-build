import { BETA_CODE_HEADER, clearBetaCode, getBetaCode, notifyAccessRequired } from "@/lib/security/beta-code"

/** Says which vault this tab shows, so a tab left open on another vault is refused, not mixed up. */
const VAULT_REF_HEADER = "x-vault-ref"
let vaultRef: string | null = null

export function setVaultRef(ref: string | null): void {
  vaultRef = ref
}

export type FailureKind = "offline" | "locked" | "access_code" | "limit" | "conflict" | "ai_down" | "down" | "refused"

/** Every failed request in the product becomes one of these. `message` is ready to show. */
export class RequestFailure extends Error {
  constructor(
    readonly kind: FailureKind,
    message: string,
    readonly code: string,
    /** The rest of the answer, for example the newer version after a 409. */
    readonly body: Record<string, unknown> = {},
  ) {
    super(message)
    this.name = "RequestFailure"
  }
}

const KIND_BY_CODE: Record<string, FailureKind> = {
  locked: "locked",
  access_code: "access_code",
  other_vault: "locked",
  version_conflict: "conflict",
  too_many_requests: "limit",
  daily_limit: "limit",
  ai_down: "ai_down",
  storage_down: "down",
  limits_down: "down",
}

function kindOf(status: number, code: string): FailureKind {
  if (Object.hasOwn(KIND_BY_CODE, code)) return KIND_BY_CODE[code]
  if (status === 401) return "access_code"
  if (status === 429) return "limit"
  return status >= 500 ? "down" : "refused"
}

function waitText(header: string | null): string {
  const seconds = Number.parseInt(header ?? "", 10)
  if (!Number.isFinite(seconds) || seconds <= 0) return ""
  if (seconds < 90) return ` You can try again in ${seconds} seconds.`
  const minutes = Math.ceil(seconds / 60)
  return minutes < 90 ? ` You can try again in about ${minutes} minutes.` : ` You can try again in about ${Math.ceil(minutes / 60)} hours.`
}

export async function failureFrom(response: Response): Promise<RequestFailure> {
  let body: Record<string, unknown> = {}
  try {
    const parsed: unknown = await response.json()
    if (typeof parsed === "object" && parsed !== null) body = parsed as Record<string, unknown>
  } catch {
    // Not JSON, for example an error page from the host. The status still says enough.
  }
  const code = typeof body.code === "string" ? body.code : `http_${response.status}`
  const kind = kindOf(response.status, code)
  if (kind === "access_code") {
    clearBetaCode()
    notifyAccessRequired()
  }
  const text = typeof body.error === "string" && body.error ? body.error : "Something went wrong on our side. Please try again."
  return new RequestFailure(kind, kind === "limit" ? text + waitText(response.headers.get("retry-after")) : text, code, body)
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
  /** Sent as JSON, or as a form when it is FormData. */
  body?: unknown
  signal?: AbortSignal
}

/** Sends a request to this site and returns the raw answer. Throws RequestFailure, or AbortError when stopped. */
export async function send(path: `/api/${string}`, { method = "GET", body, signal }: RequestOptions = {}): Promise<Response> {
  const headers = new Headers()
  const code = getBetaCode()
  if (code) headers.set(BETA_CODE_HEADER, code)
  if (vaultRef) headers.set(VAULT_REF_HEADER, vaultRef)
  const isForm = body instanceof FormData
  if (body !== undefined && !isForm) headers.set("content-type", "application/json")
  let response: Response
  try {
    const payload = body === undefined || isForm ? body : JSON.stringify(body)
    // The start is written out here, so this can never call another site.
    response = await fetch(`/api/${path.slice("/api/".length)}`, { method, headers, signal, cache: "no-store", body: payload })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new RequestFailure("offline", "We cannot reach the site. Check your connection and try again. Nothing you typed is lost.", "offline")
  }
  if (!response.ok) throw await failureFrom(response)
  return response
}

export async function request<T>(path: `/api/${string}`, options?: RequestOptions): Promise<T> {
  return (await (await send(path, options)).json()) as T
}

/** For anything caught in a click handler. */
export function asFailure(error: unknown): RequestFailure {
  return error instanceof RequestFailure ? error : new RequestFailure("refused", "Something went wrong on this page. Please try again.", "unexpected")
}
