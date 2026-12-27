import dns from "node:dns/promises"
import { isPublicIp, parseIp } from "./ip"
import { fetchChecked, SafeFetchError, type NetPolicy, type SafeFetchOptions } from "./safe-fetch-core"

export { SafeFetchError, type SafeFetchOptions } from "./safe-fetch-core"

/** True for every address that is not on the public internet. False for a host name: resolve that first. */
export function isPrivateAddress(address: string): boolean {
  const bytes = parseIp(address)
  return bytes !== null && !isPublicIp(bytes)
}

// Two labels or more, letters, digits and inner hyphens. No trailing dot, no underscore, no single names like "intranet".
const HOST_PATTERN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const LOCAL_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa", ".lan", ".onion"]

export function assertPublicHttpUrl(value: string | URL): URL {
  let url: URL
  try {
    url = new URL(value)
  } catch (error) {
    throw new SafeFetchError("Invalid URL.", "invalid_url", { cause: error })
  }
  if (!["http:", "https:"].includes(url.protocol)) throw new SafeFetchError("Only http(s) URLs can be fetched.", "invalid_url")
  if (url.username || url.password) throw new SafeFetchError("URLs with credentials cannot be fetched.", "invalid_url")
  // The default port is already removed by URL, so this leaves 80 and 443 only.
  if (!["", "80", "443"].includes(url.port)) throw new SafeFetchError("Only ports 80 and 443 can be fetched.", "invalid_url")

  // URL has already turned forms like 127.1, 0x7f.1 and 2130706433 into a dotted address.
  const isIp = parseIp(url.hostname) !== null
  const isLocalName = !HOST_PATTERN.test(url.hostname) || LOCAL_SUFFIXES.some((suffix) => url.hostname.endsWith(suffix))
  if (isIp ? isPrivateAddress(url.hostname) : isLocalName) {
    throw new SafeFetchError("Private or local addresses cannot be fetched.", "blocked_host")
  }
  return url
}

const PUBLIC_INTERNET: NetPolicy = {
  resolve: (hostname) => dns.lookup(hostname, { all: true }),
  isBlocked: isPrivateAddress,
  check: assertPublicHttpUrl,
}

/**
 * GET for a URL a user, a document or a model had a say in. Every hop must be a public http(s) address,
 * and the connection goes to exactly the address that was checked.
 */
export async function safeFetch(input: string | URL, options: SafeFetchOptions = {}): Promise<Response> {
  return fetchChecked(input, options, PUBLIC_INTERNET)
}

export async function readLimitedText(response: Response, maxBytes: number): Promise<string> {
  const reader = response.body?.getReader()
  if (!reader) return ""
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const part = await reader.read()
    if (part.done) break
    total += part.value.byteLength
    if (total > maxBytes) {
      await reader.cancel()
      throw new SafeFetchError("The response is too large.", "too_large")
    }
    chunks.push(part.value)
  }
  return new TextDecoder().decode(Buffer.concat(chunks))
}
