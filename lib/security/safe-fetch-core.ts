import http from "node:http"
import https from "node:https"
import { Readable, Transform } from "node:stream"

/*
 * Only lib/security/safe-fetch.ts and its test may import this file. It takes the network rules as an
 * argument so a test can reach a local server; safe-fetch.ts always passes the real rules.
 */

export type SafeFetchErrorCode =
  | "invalid_url"
  | "blocked_host"
  | "host_not_allowed"
  | "dns_failed"
  | "too_many_redirects"
  | "too_large"
  | "network"

export class SafeFetchError extends Error {
  constructor(
    message: string,
    public readonly code: SafeFetchErrorCode,
    options?: { cause?: unknown },
  ) {
    super(message, options)
    this.name = "SafeFetchError"
  }
}

export interface SafeFetchOptions {
  headers?: Record<string, string>
  /** For the whole request: name lookup, redirects and body. */
  timeoutMs?: number
  maxRedirects?: number
  /** Checked for the first address and again for every redirect. */
  isHostAllowed?: (hostname: string) => boolean
  /** The body stream fails once it is larger than this. */
  maxBytes?: number
}

export interface Address {
  address: string
  family: number
}

export interface NetPolicy {
  resolve(hostname: string): Promise<Address[]>
  isBlocked(address: string): boolean
  /** Throws for an address that must not be opened. */
  check(value: string | URL): URL
}

const DEFAULT_TIMEOUT_MS = 8_000
const DEFAULT_MAX_REDIRECTS = 3
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024
const CREDENTIAL_HEADERS = /^(authorization|cookie|proxy-authorization)$/i
const NO_BODY = new Set([204, 205, 304])

async function publicAddresses(url: URL, policy: NetPolicy, signal: AbortSignal): Promise<Address[]> {
  let addresses: Address[]
  try {
    addresses = await Promise.race([policy.resolve(url.hostname.replace(/^\[|\]$/g, "")), aborted(signal)])
  } catch (error) {
    if (signal.aborted) throw unreachable(error)
    throw new SafeFetchError("The host could not be resolved.", "dns_failed", { cause: error })
  }
  if (addresses.length === 0 || addresses.some((entry) => policy.isBlocked(entry.address))) {
    throw new SafeFetchError("Private or local addresses cannot be fetched.", "blocked_host")
  }
  return addresses
}

function aborted(signal: AbortSignal): Promise<never> {
  return new Promise((_resolve, reject) => {
    if (signal.aborted) reject(signal.reason)
    else signal.addEventListener("abort", () => reject(signal.reason), { once: true })
  })
}

function unreachable(cause: unknown): SafeFetchError {
  return cause instanceof SafeFetchError ? cause : new SafeFetchError("The URL could not be reached.", "network", { cause })
}

/** Opens the connection to an address that was already checked. The name is never looked up a second time. */
function open(url: URL, addresses: Address[], headers: Record<string, string>, signal: AbortSignal): Promise<http.IncomingMessage> {
  return new Promise((resolve, reject) => {
    const request = (url.protocol === "https:" ? https : http).request(url, {
      method: "GET",
      headers: { ...headers, "Accept-Encoding": "identity" },
      agent: false,
      signal,
      lookup: (_hostname, options, callback) => {
        if (options.all) callback(null, addresses)
        else callback(null, addresses[0].address, addresses[0].family)
      },
    })
    request.on("response", resolve)
    request.on("error", (error) => reject(unreachable(error)))
    request.end()
  })
}

function toResponse(message: http.IncomingMessage, maxBytes: number): Response {
  const headers = new Headers()
  for (let index = 0; index < message.rawHeaders.length; index += 2) headers.append(message.rawHeaders[index], message.rawHeaders[index + 1])
  const status = message.statusCode ?? 502
  if (NO_BODY.has(status)) {
    message.resume()
    return new Response(null, { status, headers })
  }
  let total = 0
  const limited = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      total += chunk.byteLength
      if (total > maxBytes) done(new SafeFetchError("The response is too large.", "too_large"))
      else done(null, chunk)
    },
  })
  message.on("error", (error) => limited.destroy(unreachable(error)))
  limited.on("close", () => message.destroy())
  // If the reader has gone away there is nobody left to tell, but Node still needs a listener.
  limited.on("error", () => undefined)
  message.pipe(limited)
  return new Response(Readable.toWeb(limited) as ReadableStream<Uint8Array>, { status, headers })
}

export async function fetchChecked(input: string | URL, options: SafeFetchOptions, policy: NetPolicy): Promise<Response> {
  const signal = AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS
  let headers = { ...options.headers }
  let url = policy.check(input)

  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (options.isHostAllowed && !options.isHostAllowed(url.hostname)) throw new SafeFetchError("This host is not allowed.", "host_not_allowed")
    const message = await open(url, await publicAddresses(url, policy, signal), headers, signal)
    const status = message.statusCode ?? 0
    const location = message.headers.location

    if (status >= 300 && status < 400 && location) {
      message.destroy()
      if (!URL.canParse(location, url)) throw new SafeFetchError("Invalid URL.", "invalid_url")
      const next = policy.check(new URL(location, url))
      if (next.origin !== url.origin) headers = Object.fromEntries(Object.entries(headers).filter(([name]) => !CREDENTIAL_HEADERS.test(name)))
      url = next
      continue
    }
    if (!["", "identity"].includes((message.headers["content-encoding"] ?? "").toLowerCase())) {
      message.destroy()
      throw new SafeFetchError("The answer is compressed in a way we did not ask for.", "network")
    }
    return toResponse(message, options.maxBytes ?? DEFAULT_MAX_BYTES)
  }
  throw new SafeFetchError("Too many redirects.", "too_many_redirects")
}
