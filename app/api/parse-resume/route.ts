import { failure, problem } from "@/lib/api/private-route"
import { readPdfText } from "@/lib/api/pdf-text"
import { readLimitedBody } from "@/lib/api/read-json"
import { ONE_MINUTE_MS, withGuards } from "@/lib/security/guard"
import { privateJson } from "@/lib/session/session"

// pdf-parse relies on Node Buffer APIs, so this route must run on the Node.js runtime.
export const runtime = "nodejs"

const MAX_FILE_BYTES = 5 * 1024 * 1024
/** The form around the file adds a little. */
const MAX_BODY_BYTES = MAX_FILE_BYTES + 16 * 1024
const PDF_MAGIC = "%PDF-"

const TOO_LARGE = "This file is over 5 MB. Try a smaller PDF."

async function readForm(request: Request, body: Uint8Array<ArrayBuffer>): Promise<FormData | null> {
  try {
    return await new Response(body, { headers: { "Content-Type": request.headers.get("content-type") ?? "" } }).formData()
  } catch {
    return null
  }
}

async function readResume(request: Request): Promise<Response> {
  const body = await readLimitedBody(request, MAX_BODY_BYTES)
  if (!body) return problem(413, "too_large", TOO_LARGE)
  const file = (await readForm(request, body))?.get("file")
  if (!(file instanceof File)) return problem(400, "invalid_body", "Choose a PDF file first.")
  if (file.size > MAX_FILE_BYTES) return problem(413, "too_large", TOO_LARGE)

  // Not a Buffer: its slice() shares memory, and the parser then misreads some files.
  const pdf = new Uint8Array(await file.arrayBuffer())
  // file.type comes from the browser, so the content is checked too.
  if (file.type !== "application/pdf" || new TextDecoder("latin1").decode(pdf.subarray(0, PDF_MAGIC.length)) !== PDF_MAGIC) {
    return problem(400, "not_pdf", "Only PDF files are accepted.")
  }

  const text = await readPdfText(pdf)
  if (text === null) {
    return problem(422, "unreadable", "This PDF could not be read. It may be damaged or locked with a password. Export it again, or paste the text instead.")
  }
  if (!text) return problem(422, "no_text", "This PDF has no text in it. It may be a scan. Paste the text of your resume instead.")
  return privateJson({ text })
}

async function handlePost(request: Request): Promise<Response> {
  try {
    return await readResume(request)
  } catch (error) {
    return failure(error, "parse-resume")
  }
}

export const POST = withGuards(handlePost, { route: "parse-resume", max: 5, windowMs: ONE_MINUTE_MS })
