import { after } from "next/server"
import type { TaskEvent } from "./requests"

/** Lets the work finish on the server when the browser goes away. Outside Next.js the process does that by itself. */
function keepRunning(work: Promise<void>): void {
  try {
    after(work)
  } catch {
    console.info("[events] not inside a Next.js request, nothing to keep alive")
  }
}

/** One JSON object per line. A lost connection stops the messages, not the work. */
export function eventStream(run: (emit: (event: TaskEvent) => void) => Promise<void>): Response {
  const encoder = new TextEncoder()
  let connected = true
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const emit = (event: TaskEvent) => {
        if (connected) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
      }
      keepRunning(
        run(emit).finally(() => {
          if (connected) controller.close()
          connected = false
        }),
      )
    },
    cancel() {
      connected = false
    },
  })
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  })
}
