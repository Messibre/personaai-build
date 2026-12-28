import { describe, expect, it } from "vitest"
import { isRecord, readJsonBody, readLimitedBody } from "@/lib/api/read-json"

function jsonRequest(body: string, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/test", { method: "POST", body, headers })
}

describe("readJsonBody", () => {
  it("parses a valid JSON body", async () => {
    const result = await readJsonBody(jsonRequest('{"a":1}'))
    expect(result).toEqual({ ok: true, data: { a: 1 } })
  })

  it("returns a 400 response for malformed JSON", async () => {
    const result = await readJsonBody(jsonRequest("not json"))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.response.status).toBe(400)
  })

  it("returns a 413 response when the body exceeds the limit", async () => {
    const result = await readJsonBody(jsonRequest(JSON.stringify({ a: "x".repeat(100) })), 50)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.response.status).toBe(413)
  })

  it("rejects early when content-length already exceeds the limit", async () => {
    const result = await readJsonBody(jsonRequest("{}", { "content-length": "999999" }), 100)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.response.status).toBe(413)
  })

  it("measures size in bytes, not characters", async () => {
    // 40 three-byte characters = 120 bytes of UTF-8, but only 40 characters
    const result = await readJsonBody(jsonRequest(JSON.stringify({ a: "€".repeat(40) })), 100)
    expect(result.ok).toBe(false)
  })
})

describe("isRecord", () => {
  it("accepts plain objects only", () => {
    expect(isRecord({})).toBe(true)
    expect(isRecord([])).toBe(false)
    expect(isRecord(null)).toBe(false)
    expect(isRecord("str")).toBe(false)
  })
})

describe("readLimitedBody", () => {
  /** An upload that never ends. It counts what was really taken from it. */
  function endless(headers: Record<string, string> = {}) {
    const upload = { sent: 0, stopped: false }
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        upload.sent += 1_000
        controller.enqueue(new Uint8Array(1_000))
      },
      cancel() {
        upload.stopped = true
      },
    })
    const init: RequestInit & { duplex: "half" } = { method: "POST", body, headers, duplex: "half" }
    return { upload, request: new Request("http://localhost/api/test", init) }
  }

  it.each([{}, { "content-length": "10" }])("stops reading once it is over the limit, whatever Content-Length says: %o", async (headers) => {
    const { upload, request } = endless(headers as Record<string, string>)
    expect(await readLimitedBody(request, 5_000)).toBeNull()
    expect(upload.stopped).toBe(true)
    expect(upload.sent).toBeLessThan(10_000)
  })

  it("returns exactly the bytes that were sent, and nothing for an empty body", async () => {
    const bytes = new Uint8Array([1, 2, 3, 250])
    expect(await readLimitedBody(new Request("http://localhost/", { method: "POST", body: bytes }), 4)).toEqual(bytes)
    expect(await readLimitedBody(new Request("http://localhost/"), 4)).toEqual(new Uint8Array())
  })
})
