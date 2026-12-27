import { privateJson } from "@/lib/session/session"

export type BodyResult = { ok: true; data: unknown } | { ok: false; response: Response }

/**
 * Reads a JSON body and stops as soon as it is over the limit. Content-Length can be missing or false,
 * so it is only used to refuse earlier.
 */
// lead: swap for readJsonBody in lib/api/read-json.ts after merging hardening/applications, which reads the same way.
export async function readJson(request: Request, maxBytes: number): Promise<BodyResult> {
  const refuse = (status: number, code: string, error: string): BodyResult => ({ ok: false, response: privateJson({ error, code }, { status }) })
  const tooLarge = () => refuse(413, "too_large", "That is too much text to send at once.")
  if (Number(request.headers.get("content-length")) > maxBytes) return tooLarge()

  const reader = request.body?.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (let part = await reader?.read(); part && !part.done; part = await reader?.read()) {
    total += part.value.byteLength
    if (total > maxBytes) {
      await reader?.cancel()
      return tooLarge()
    }
    chunks.push(part.value)
  }
  try {
    return { ok: true, data: JSON.parse(Buffer.concat(chunks).toString("utf8")) }
  } catch {
    return refuse(400, "invalid_body", "This request could not be read. Reload the page and try again.")
  }
}
