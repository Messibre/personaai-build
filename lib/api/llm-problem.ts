import type { LLMError } from "@/lib/llm/types"
import { problem } from "./private-route"

export type LLMProblemCode = "daily_limit" | "limits_down" | "too_many_requests" | "ai_down"

/** What the user hears when a call to the AI did not work. Nothing from the provider is passed on. */
export function llmProblemText(error: LLMError): { status: number; code: LLMProblemCode; message: string } {
  switch (error.kind) {
    case "daily_limit":
      return { status: 429, code: "daily_limit", message: "The AI limit for this site is used up for today. Please try again tomorrow." }
    case "limits_down":
      return { status: 503, code: "limits_down", message: "The AI cannot be used right now. Nothing was changed. Please try again in a few minutes." }
    case "rate_limited":
      return { status: 429, code: "too_many_requests", message: "The AI service is busy. Please try again in a minute." }
    case "timeout":
      return { status: 503, code: "ai_down", message: "The AI took too long to answer. Please try again." }
    default:
      return { status: 503, code: "ai_down", message: "The AI is not available right now. Please try again in a few minutes." }
  }
}

/** For importing and for answers, where the user can also type. */
export function llmProblem(error: LLMError): Response {
  const { status, code, message } = llmProblemText(error)
  return problem(status, code, code === "daily_limit" || code === "ai_down" ? `${message} You can still write everything by hand.` : message)
}
