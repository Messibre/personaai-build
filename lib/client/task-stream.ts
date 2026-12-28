import type { GenerateRequest, TaskEvent, TaskStage } from "@/lib/applications/requests"
import { asFailure, request, RequestFailure, send, type FailureKind } from "./request"

export type TaskResult =
  | { type: "done"; applicationId: string }
  /** `again` says that the same request may be sent once more. It then joins the running task or gets the saved result. */
  | { type: "failed"; failure: RequestFailure; again: boolean }
  /** This tab stopped listening. */
  | { type: "stopped" }

const STAGES: readonly TaskStage[] = ["writing", "checking", "saving"]

function eventFrom(line: string): TaskEvent | null {
  let value: unknown
  try {
    value = JSON.parse(line)
  } catch {
    // Half a line, because the connection was cut. The caller sees that no last event came.
    return null
  }
  if (typeof value !== "object" || value === null) return null
  const event = value as Record<string, unknown>
  if (event.type === "stage" && STAGES.includes(event.stage as TaskStage)) return { type: "stage", stage: event.stage as TaskStage }
  if (event.type === "done" && typeof event.applicationId === "string") return { type: "done", applicationId: event.applicationId }
  if (event.type === "error" && typeof event.error === "string") {
    return { type: "error", code: String(event.code), error: event.error, retry: event.retry === true }
  }
  return null
}

/** One event per line, however the network cuts the text into pieces. */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<TaskEvent> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let rest = ""
  try {
    for (;;) {
      const { done, value } = await reader.read()
      rest += done ? decoder.decode() : decoder.decode(value, { stream: true })
      const lines = rest.split("\n")
      rest = done ? "" : (lines.pop() ?? "")
      for (const line of lines) {
        const event = line.trim() ? eventFrom(line) : null
        if (event) yield event
      }
      if (done) return
    }
  } finally {
    reader.releaseLock()
  }
}

const KIND: Record<string, FailureKind> = { ai_down: "ai_down", daily_limit: "limit", too_many_requests: "limit", limits_down: "down", storage_down: "down" }

const CUT_OFF = new RequestFailure("offline", "The connection was lost while we were writing. It may still be running. Try again to see the result. You do not start it twice.", "cut_off")

export interface TaskOptions {
  signal: AbortSignal
  onStage: (stage: TaskStage) => void
  open?: (body: GenerateRequest, signal: AbortSignal) => Promise<Response>
  wait?: (ms: number) => Promise<void>
}

const openStream = (body: GenerateRequest, signal: AbortSignal) => send("/api/tailor/generate", { method: "POST", body, signal })
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** After this many cuts the user decides. Each try counts against the limit for one minute. */
const REJOINS = 2

/**
 * Runs one task to its end. When the connection is cut it asks again with the same request id, which
 * joins the running task and never pays twice.
 */
export async function runTask(body: GenerateRequest, { signal, onStage, open = openStream, wait = pause }: TaskOptions): Promise<TaskResult> {
  for (let cuts = 0; ; cuts += 1) {
    try {
      const response = await open(body, signal)
      if (response.body) {
        for await (const event of readEvents(response.body)) {
          if (event.type === "stage") onStage(event.stage)
          else if (event.type === "done") return event
          else return { type: "failed", failure: new RequestFailure(KIND[event.code] ?? "refused", event.error, event.code), again: event.retry }
        }
      }
    } catch (error) {
      if (signal.aborted) return { type: "stopped" }
      // A refusal from the server is an answer. Only a broken stream is worth joining again.
      if (error instanceof RequestFailure) return { type: "failed", failure: asFailure(error), again: error.kind !== "refused" }
    }
    if (signal.aborted) return { type: "stopped" }
    if (cuts >= REJOINS) return { type: "failed", failure: CUT_OFF, again: true }
    await wait(1500)
  }
}

/** False when it is too late: the result is being saved or is there already. */
export async function cancelTask(requestId: string): Promise<boolean> {
  const answer = await request<{ cancelled: boolean }>("/api/tailor/cancel", { method: "POST", body: { requestId } })
  return answer.cancelled
}
