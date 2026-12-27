import { z } from "zod"
import { problem, withVault } from "@/lib/api/private-route"
import { getLLMClient } from "@/lib/llm"
import { DraftError, draftAnswers } from "@/lib/questions/draft"
import { privateJson } from "@/lib/session/session"
import { readValidatedBody } from "@/lib/tailor/http"

import { ONE_MINUTE_MS, withGuards } from "@/lib/security/guard"

export const runtime = "nodejs"
export const maxDuration = 120

const bodySchema = z.object({ projectId: z.string().min(1).max(128) }).strict()

function describe(error: DraftError): Response {
  if (error.detail.kind === "invalid_output") {
    return problem(502, "invalid_output", "The model returned a response we could not read. Please try again.")
  }
  switch (error.detail.error.kind) {
    case "rate_limited":
      return problem(429, "llm_rate_limited", "The AI service is busy. Please try again shortly.")
    case "timeout":
      return problem(504, "llm_timeout", "Drafting took too long. Please try again.")
    case "config":
      return problem(503, "llm_config", "The AI service is not configured.")
    default:
      return problem(502, "llm_unavailable", "The AI service is unavailable right now.")
  }
}

async function handle(request: Request): Promise<Response> {
  return withVault(request, "questions", async ({ vault }) => {
    const body = await readValidatedBody(request, bodySchema)
    if (body instanceof Response) return body
    const project = vault.projects.find((item) => item.id === body.projectId)
    if (!project) return problem(404, "not_found", "That project is not in your saved work. Save it first, then try again.")
    try {
      return privateJson({ drafts: await draftAnswers(getLLMClient(), project) })
    } catch (error) {
      if (error instanceof DraftError) return describe(error)
      throw error
    }
  })
}

export const POST = withGuards(handle, { route: "questions/draft", max: 20, windowMs: ONE_MINUTE_MS })
