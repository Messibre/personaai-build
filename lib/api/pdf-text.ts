/**
 * The parser prints warnings that quote the file. It has two parts, each with its own setting: one reads a
 * global, the other only listens to a "configure" message that it never gets when it runs without a worker.
 */
async function silenceParser(): Promise<void> {
  const shared = globalThis as { PDFJS?: { verbosity?: number } }
  shared.PDFJS = Object.assign(shared.PDFJS ?? {}, { verbosity: 0 })
  const { WorkerMessageHandler } = (await import("pdf-parse/lib/pdf.js/v1.10.100/build/pdf.worker.js")).default
  WorkerMessageHandler.setup(
    {
      on: (message, handler) => {
        if (message === "configure") handler({ verbosity: 0 })
      },
    },
    {},
  )
}

/** Null when the file cannot be read. The parser's own messages can quote the file, so they are never logged. */
export async function readPdfText(pdf: Uint8Array): Promise<string | null> {
  try {
    await silenceParser()
    // Dynamic import keeps pdf-parse out of the module graph until it is needed.
    const pdfParse = (await import("pdf-parse")).default
    return (await pdfParse(pdf)).text?.trim() ?? ""
  } catch (error) {
    console.warn(`[parse-resume] unreadable PDF error=${error instanceof Error ? error.name : "unknown"}`)
    return null
  }
}
