import { describe, expect, it, vi } from "vitest"
import type { GenerateRequest } from "@/lib/applications/requests"
import { RequestFailure } from "@/lib/client/request"
import { readEvents, runTask } from "@/lib/client/task-stream"

const body = { requestId: "11111111-1111-4111-8111-111111111111" } as GenerateRequest
const DONE = '{"type":"done","applicationId":"a1"}\n'
const WRITING = '{"type":"stage","stage":"writing"}\n'

function streamOf(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({ start: (controller) => (chunks.forEach((chunk) => controller.enqueue(chunk)), controller.close()) })
}
const answer = (text: string) => new Response(streamOf([new TextEncoder().encode(text)]))
const run = (open: (body: GenerateRequest, signal: AbortSignal) => Promise<Response>, signal = new AbortController().signal, onStage = vi.fn()) =>
  runTask(body, { signal, onStage, open, wait: async () => undefined })

describe("the progress stream", () => {
  it("reads events that the network cut anywhere, inside a letter too", async () => {
    const text = `${WRITING}{"type":"error","code":"ai_down","error":"Später","retry":true}\nnot json\n{"type":"stage","stage":"dancing"}\n`
    const events = []
    for await (const event of readEvents(streamOf([...new TextEncoder().encode(text)].map((byte) => Uint8Array.of(byte))))) events.push(event)
    expect(events).toEqual([
      { type: "stage", stage: "writing" },
      { type: "error", code: "ai_down", error: "Später", retry: true },
    ])
  })

  it("tells each stage and ends with the job", async () => {
    const onStage = vi.fn()
    const result = await run(async () => answer(`${WRITING}{"type":"stage","stage":"checking"}\n{"type":"stage","stage":"saving"}\n${DONE}`), undefined, onStage)
    expect(result).toEqual({ type: "done", applicationId: "a1" })
    expect(onStage.mock.calls.flat()).toEqual(["writing", "checking", "saving"])
  })

  it("joins the same task again after a cut, with the same request", async () => {
    const open = vi.fn(async (_body: GenerateRequest) => answer(open.mock.calls.length === 1 ? WRITING : DONE))
    expect(await run(open)).toEqual({ type: "done", applicationId: "a1" })
    expect(open.mock.calls.map(([sent]) => sent.requestId)).toEqual([body.requestId, body.requestId])
  })

  it("gives up after three cuts and lets the user decide", async () => {
    const open = vi.fn(async () => answer(WRITING))
    expect(await run(open)).toMatchObject({ type: "failed", again: true, failure: { kind: "offline", code: "cut_off" } })
    expect(open).toHaveBeenCalledTimes(3)
  })

  it.each([
    ["ai_down", "ai_down"],
    ["daily_limit", "limit"],
    ["too_many_requests", "limit"],
    ["limits_down", "down"],
    ["nothing_to_write", "refused"],
  ])("ends %s as %s without asking the server again", async (code, kind) => {
    const open = vi.fn(async () => answer(`${JSON.stringify({ type: "error", code, error: "No.", retry: false })}\n`))
    expect(await run(open)).toMatchObject({ type: "failed", again: false, failure: { kind, code, message: "No." } })
    expect(open).toHaveBeenCalledTimes(1)
  })

  it("does not ask again after a refusal, and says stopped when this tab stopped", async () => {
    const refuse = vi.fn(async () => Promise.reject(new RequestFailure("refused", "Too long.", "invalid")))
    expect(await run(refuse)).toMatchObject({ type: "failed", again: false })
    expect(refuse).toHaveBeenCalledTimes(1)
    const stop = new AbortController()
    expect(await run(async () => (stop.abort(), Promise.reject(new Error("aborted"))), stop.signal)).toEqual({ type: "stopped" })
  })
})
