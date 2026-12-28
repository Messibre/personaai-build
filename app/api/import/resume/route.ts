import { z } from "zod"
import { llmProblem } from "@/lib/api/llm-problem"
import { failure, problem } from "@/lib/api/private-route"
import { MAX_RESUME_CHARS, extractResume, type ResumeExtractionError } from "@/lib/ingest/resume"
import { getLLMClient } from "@/lib/llm"
import { privateJson } from "@/lib/session/session"
import { readValidatedBody } from "@/lib/tailor/http"

import { AI_PER_CLIENT, ONE_MINUTE_MS, withGuards } from "@/lib/security/guard"

export const runtime = "nodejs"
export const maxDuration = 120

const bodySchema = z.object({ text: z.string() })

function describe(error: ResumeExtractionError): Response {
  switch (error.kind) {
    case "too_large":
      return problem(413, "too_large", `Resume text is too long. The limit is ${MAX_RESUME_CHARS.toLocaleString("en-US")} characters.`)
    case "empty":
      return problem(400, "empty", "Resume text is empty.")
    case "invalid_output":
      return problem(502, "invalid_output", "The model returned a response we could not read. Please try again.")
    case "llm":
      return llmProblem(error.error)
  }
}

async function handle(request: Request): Promise<Response> {
  try {
    const body = await readValidatedBody(request, bodySchema)
    if (body instanceof Response) return body
    const result = await extractResume(getLLMClient(), body.text)
    return result.ok ? privateJson(result.data) : describe(result.error)
  } catch (error) {
    return failure(error, "import/resume")
  }
}

export const POST = withGuards(handle, { route: "import/resume", max: 5, windowMs: ONE_MINUTE_MS, paid: true, daily: [AI_PER_CLIENT] })
