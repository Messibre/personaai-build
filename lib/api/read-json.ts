export const DEFAULT_MAX_BODY_BYTES = 1_048_576 // ~1 MB

export type JsonBodyResult =
  | { ok: true; data: unknown }
  | { ok: false; response: Response }

/**
 * Reads a request body and stops as soon as it is over the limit, so a huge upload never sits in memory.
 * Content-Length may be missing or false, so it can only make us refuse earlier. Null means "too large".
 */
export async function readLimitedBody(request: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(request.headers.get("content-length")) > maxBytes) return null
  if (request.body === null) return new Uint8Array()
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    total += part.value.byteLength
    if (total > maxBytes) {
      await reader.cancel()
      return null
    }
    chunks.push(part.value)
  }
  const body = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.byteLength
  }
  return body
}

function refuse(status: number, error: string, code: string): JsonBodyResult {
  return { ok: false, response: Response.json({ error, code }, { status, headers: { "Cache-Control": "no-store" } }) }
}

/** Reads a JSON body with a size cap. On a problem it returns the answer to send: 413 or 400. */
export async function readJsonBody(request: Request, maxBytes: number = DEFAULT_MAX_BODY_BYTES): Promise<JsonBodyResult> {
  const body = await readLimitedBody(request, maxBytes)
  if (!body) return refuse(413, "That is too much text to send at once.", "too_large")
  try {
    return { ok: true, data: JSON.parse(new TextDecoder().decode(body)) }
  } catch {
    return refuse(400, "This request could not be read. Reload the page and try again.", "invalid_body")
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
