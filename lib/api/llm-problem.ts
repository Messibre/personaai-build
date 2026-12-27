import type { LLMError } from "@/lib/llm/types"
import { problem } from "./private-route"

/** What the user hears when a call to the AI did not work. Nothing from the provider is passed on. */
export function llmProblem(error: LLMError): Response {
  switch (error.kind) {
    case "daily_limit":
      return problem(429, "daily_limit", "The AI limit for this site is used up for today. Please try again tomorrow. You can still write everything by hand.")
    case "limits_down":
      return problem(503, "limits_down", "The AI cannot be used right now. Nothing was changed. Please try again in a few minutes.")
    case "rate_limited":
      return problem(429, "too_many_requests", "The AI service is busy. Please try again in a minute.")
    case "timeout":
      return problem(503, "ai_down", "The AI took too long to answer. Please try again.")
    default:
      return problem(503, "ai_down", "The AI is not available right now. Please try again later. You can still write everything by hand.")
  }
}
